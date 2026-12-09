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

const GENERIC_RESEND_RESPONSE = {
  sent: true,
  cooldownSeconds: RESEND_COOLDOWN_SECONDS,
  message: "If an unverified account exists for this email, a verification code has been sent.",
};

/**
 * POST /api/auth/resend-otp
 * Body: { email }
 * Enforces 60s cooldown and 5/hour limit, and always returns a generic response
 * so attackers cannot enumerate existing or already-verified emails.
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

    // 1. Enforce cooldown (60s) & hourly limit (5/hr) uniformly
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

    if (user && !user.emailVerified && !user.isBlocked) {
      const { otp } = await createAndStoreOtp(user.email, "verify-email", {
        recordRateLimit: false,
      });
      const emailResult = await sendOtpEmail(user.email, user.name, otp);

      if (!emailResult.sent && process.env.NODE_ENV === "production") {
        await Otp.deleteMany({ email: user.email, purpose: "verify-email" });
        return NextResponse.json({ error: emailResult.error }, { status: 502 });
      }
      await recordOtpRequest(user.email);
    } else {
      // Log rate-limit check even for non-existent / verified emails to preserve anti-enumeration
      await recordOtpRequest(email);
    }

    return NextResponse.json(GENERIC_RESEND_RESPONSE, { status: 200 });
  } catch (error) {
    console.error("Resend OTP error:", error);
    return NextResponse.json(
      { error: "Unable to resend verification code right now. Please try again." },
      { status: 500 }
    );
  }
}
