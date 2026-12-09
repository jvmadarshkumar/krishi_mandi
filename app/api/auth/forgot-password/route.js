import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import {
  checkOtpRateLimit,
  createAndStoreOtp,
  recordOtpRequest,
  RESEND_COOLDOWN_SECONDS,
} from "@/lib/otp";
import { sendOtpEmail } from "@/lib/mailer";
import Otp from "@/models/Otp";
import User from "@/models/User";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const GENERIC_RESET_RESPONSE = {
  sent: true,
  cooldownSeconds: RESEND_COOLDOWN_SECONDS,
  message: "If an account exists for this email, a password reset code has been sent.",
};

/**
 * POST /api/auth/forgot-password
 * Body: { email }
 * Sends a 6-digit password reset OTP for both normal email (credentials) and
 * Google-linked accounts, while enforcing 60s cooldown + 5/hour caps uniformly
 * and returning a generic response so email existence is never disclosed.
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
    if (!email || !EMAIL_REGEX.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }

    await connectDB();

    // Enforce cooldown (60s) & hourly limit (5/hr) before looking up account details
    const rateCheck = await checkOtpRateLimit(email, { enforceCooldown: true });
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: rateCheck.error,
          reason: rateCheck.reason,
          retryAfterSeconds: rateCheck.retryAfterSeconds,
        },
        { status: 429 }
      );
    }

    const user = await User.findOne({ email });

    // Send reset OTP to active accounts (both credentials and Google-only users)
    if (user && !user.isBlocked) {
      const { otp } = await createAndStoreOtp(user.email, "reset-password", {
        recordRateLimit: false,
      });
      const emailResult = await sendOtpEmail(
        user.email,
        user.name,
        otp,
        "reset-password"
      );

      if (!emailResult.sent && process.env.NODE_ENV === "production") {
        await Otp.deleteMany({ email: user.email, purpose: "reset-password" });
        return NextResponse.json({ error: emailResult.error }, { status: 502 });
      }
      await recordOtpRequest(user.email);
    } else {
      // Log request uniformly when missing/blocked to prevent account enumeration
      await recordOtpRequest(email);
    }

    return NextResponse.json(GENERIC_RESET_RESPONSE, { status: 200 });
  } catch (error) {
    console.error("Forgot password error:", error);
    return NextResponse.json(
      { error: "Unable to send password reset code right now. Please try again." },
      { status: 500 }
    );
  }
}
