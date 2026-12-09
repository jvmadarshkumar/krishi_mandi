import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { checkOtpRateLimit, createAndStoreOtp, recordOtpRequest } from "@/lib/otp";
import { sendOtpEmail } from "@/lib/mailer";
import Otp from "@/models/Otp";
import User from "@/models/User";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * POST /api/auth/signup
 * Validates user input, creates an unverified User (or refreshes unverified user),
 * sends a 6-digit OTP email, and returns { needsVerification: true, email }
 * without setting the login cookie.
 */
export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    // 1. Validate required fields
    if (!name) {
      return NextResponse.json({ error: "Full name is required." }, { status: 400 });
    }

    if (!email || !EMAIL_REGEX.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters long." },
        { status: 400 }
      );
    }

    await connectDB();
    const existingUser = await User.findOne({ email });

    // 2. Reject only already-verified accounts with 409 Conflict
    if (existingUser && existingUser.emailVerified) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    if (existingUser && existingUser.isBlocked) {
      return NextResponse.json(
        { error: "Your account has been blocked. Please contact support." },
        { status: 403 }
      );
    }

    // 3. Enforce hourly OTP cap (allowing re-signup for unverified email)
    const rateCheck = await checkOtpRateLimit(email, { enforceCooldown: false });
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: rateCheck.error, retryAfterSeconds: rateCheck.retryAfterSeconds },
        { status: 429 }
      );
    }

    // 4. Create new unverified user OR update credentials cleanly if existing user is unverified
    const passwordHash = await hashPassword(password);
    let targetUser = existingUser;

    if (targetUser) {
      targetUser.name = name;
      targetUser.passwordHash = passwordHash;
      // Ignore any role sent by the client; admin promotion only happens after verification
      targetUser.role = "farmer";
      await targetUser.save();
    } else {
      targetUser = await User.create({
        name,
        email,
        passwordHash,
        emailVerified: false,
        authProvider: "credentials",
        role: "farmer",
        isBlocked: false,
        loginCount: 0,
      });
    }

    // 5. Store hashed 6-digit OTP & send email (no login cookie until OTP verification)
    const { otp } = await createAndStoreOtp(targetUser.email, "verify-email", {
      recordRateLimit: false,
    });
    const emailResult = await sendOtpEmail(targetUser.email, targetUser.name, otp);

    if (!emailResult.sent && process.env.NODE_ENV === "production") {
      await Otp.deleteMany({ email: targetUser.email, purpose: "verify-email" });
      return NextResponse.json({ error: emailResult.error }, { status: 502 });
    }
    await recordOtpRequest(targetUser.email);

    return NextResponse.json(
      {
        needsVerification: true,
        email: targetUser.email,
      },
      { status: existingUser ? 200 : 201 }
    );
  } catch (error) {
    if (error?.code === 11000) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    console.error("Signup error:", error);
    return NextResponse.json(
      { error: "Unable to create account right now. Please try again." },
      { status: 500 }
    );
  }
}
