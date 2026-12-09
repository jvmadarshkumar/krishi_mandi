import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import {
  AUTH_COOKIE_NAME,
  formatSafeUser,
  getAuthCookieOptions,
  recordLoginLog,
  resolveVerifiedRole,
  signAuthToken,
  verifyPassword,
} from "@/lib/auth";
import { checkOtpRateLimit, createAndStoreOtp, recordOtpRequest } from "@/lib/otp";
import { sendOtpEmail } from "@/lib/mailer";
import Otp from "@/models/Otp";
import User from "@/models/User";

/**
 * POST /api/auth/login
 * Verifies password, blocks suspended users, gates unverified users into OTP verification (403),
 * updates lastLoginAt/loginCount, includes role in JWT, and sets httpOnly session cookie.
 */
export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    await connectDB();
    const user = await User.findOne({ email });

    if (!user) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    // Accounts created via Google have no passwordHash set
    if (!user.passwordHash) {
      return NextResponse.json(
        { error: "This account uses Google login." },
        { status: 400 }
      );
    }

    const isPasswordValid = await verifyPassword(password, user.passwordHash);
    if (!isPasswordValid) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    // Reject blocked accounts cleanly
    if (user.isBlocked) {
      return NextResponse.json(
        { error: "Your account has been blocked. Please contact support." },
        { status: 403 }
      );
    }

    // Do not log in unverified users; send fresh OTP and return 403 { needsVerification, email }
    if (!user.emailVerified) {
      const rateCheck = await checkOtpRateLimit(user.email, { enforceCooldown: false });
      if (!rateCheck.allowed) {
        return NextResponse.json(
          {
            error: rateCheck.error,
            retryAfterSeconds: rateCheck.retryAfterSeconds,
          },
          { status: 429 }
        );
      }

      const { otp } = await createAndStoreOtp(user.email, "verify-email", {
        recordRateLimit: false,
      });
      const emailResult = await sendOtpEmail(user.email, user.name, otp);

      if (!emailResult.sent && process.env.NODE_ENV === "production") {
        await Otp.deleteMany({ email: user.email, purpose: "verify-email" });
        return NextResponse.json({ error: emailResult.error }, { status: 502 });
      }
      await recordOtpRequest(user.email);

      return NextResponse.json(
        {
          needsVerification: true,
          email: user.email,
          error: "Please verify your email before logging in.",
        },
        { status: 403 }
      );
    }

    // Verified login: assign admin if listed in ADMIN_EMAILS, record login metadata & log entry
    user.role = resolveVerifiedRole(user.email, user.role);
    user.lastLoginAt = new Date();
    user.loginCount = (user.loginCount || 0) + 1;
    await user.save();

    await recordLoginLog(request, user._id, "credentials");

    const token = signAuthToken({
      userId: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role || "farmer",
    });

    const response = NextResponse.json({ user: formatSafeUser(user) }, { status: 200 });
    response.cookies.set(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
    return response;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Unable to log in right now. Please try again." },
      { status: 500 }
    );
  }
}
