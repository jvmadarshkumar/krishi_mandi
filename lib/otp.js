import crypto from "crypto";
import bcrypt from "bcryptjs";
import Otp, { OtpRequestLog } from "@/models/Otp";

export const OTP_EXPIRY_MINUTES = 10;
export const MAX_OTP_ATTEMPTS = 5;
export const RESEND_COOLDOWN_SECONDS = 60;
export const MAX_OTP_PER_HOUR = 5;

/**
 * Generate a cryptographically random 6-digit numeric OTP string (e.g. "048291").
 */
export function generateOtpCode() {
  return crypto.randomInt(0, 1000000).toString().padStart(6, "0");
}

/**
 * Mask an email address for UI display (e.g. "kumar@gmail.com" -> "ku***@gmail.com").
 */
export function maskEmail(rawEmail) {
  const email = String(rawEmail || "").trim().toLowerCase();
  const atIndex = email.indexOf("@");
  if (atIndex <= 0) return email;

  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex);
  const visiblePrefix = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visiblePrefix}***${domain}`;
}

/**
 * Check whether an email is currently allowed to request another OTP
 * under the 60-second resend cooldown and max 5 requests/hour policy.
 */
export async function checkOtpRateLimit(rawEmail, { enforceCooldown = true } = {}) {
  const email = String(rawEmail || "").trim().toLowerCase();
  const now = Date.now();
  const oneHourAgo = new Date(now - 60 * 60 * 1000);

  const recentLogs = await OtpRequestLog.find({
    email,
    createdAt: { $gte: oneHourAgo },
  })
    .sort({ createdAt: -1 })
    .lean();

  // 1. Check max 5 OTP requests per email per hour
  if (recentLogs.length >= MAX_OTP_PER_HOUR) {
    const oldestTime = new Date(recentLogs[recentLogs.length - 1].createdAt).getTime();
    const retryAfterSeconds = Math.max(1, Math.ceil((oldestTime + 60 * 60 * 1000 - now) / 1000));
    return {
      allowed: false,
      reason: "hourly_limit",
      retryAfterSeconds,
      error: "Too many OTP requests. Please try again in an hour.",
    };
  }

  // 2. Check 60-second cooldown since last request
  if (enforceCooldown && recentLogs.length > 0) {
    const latestTime = new Date(recentLogs[0].createdAt).getTime();
    const elapsedSeconds = (now - latestTime) / 1000;
    if (elapsedSeconds < RESEND_COOLDOWN_SECONDS) {
      const retryAfterSeconds = Math.max(1, Math.ceil(RESEND_COOLDOWN_SECONDS - elapsedSeconds));
      return {
        allowed: false,
        reason: "cooldown",
        retryAfterSeconds,
        error: "Please wait before requesting a new verification code.",
      };
    }
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingThisHour: MAX_OTP_PER_HOUR - recentLogs.length,
  };
}

/**
 * Record an OTP request attempt in MongoDB for hourly/cooldown tracking.
 */
export async function recordOtpRequest(rawEmail) {
  const email = String(rawEmail || "").trim().toLowerCase();
  await OtpRequestLog.create({ email, createdAt: new Date() });
}

/**
 * Generate a 6-digit OTP, store only its bcrypt hash (10-minute expiry),
 * clear prior active OTPs for this email/purpose, and log the request timestamp.
 */
export async function createAndStoreOtp(
  rawEmail,
  purpose = "verify-email",
  { recordRateLimit = true } = {}
) {
  const email = String(rawEmail || "").trim().toLowerCase();
  const otp = generateOtpCode();
  const otpHash = await bcrypt.hash(otp, 10);
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

  // Replace any older unverified OTP for the same email & purpose
  await Otp.deleteMany({ email, purpose });
  await Otp.create({
    email,
    otpHash,
    purpose,
    expiresAt,
    attempts: 0,
  });

  if (recordRateLimit) {
    await recordOtpRequest(email);
  }
  return { otp, expiresAt };
}

/**
 * Verify a submitted 6-digit OTP against the stored bcrypt hash.
 * Enforces expiry (10 min) and max 5 wrong attempts (deleting OTP when exhausted).
 */
export async function verifyStoredOtp(rawEmail, submittedOtp, purpose = "verify-email") {
  const email = String(rawEmail || "").trim().toLowerCase();
  const cleanOtp = String(submittedOtp || "").trim();

  if (!/^\d{6}$/.test(cleanOtp)) {
    return {
      valid: false,
      reason: "invalid_format",
      attemptsLeft: null,
      error: "Please enter a valid 6-digit verification code.",
    };
  }

  const doc = await Otp.findOne({ email, purpose }).sort({ createdAt: -1 });
  if (!doc) {
    return {
      valid: false,
      reason: "expired_or_missing",
      attemptsLeft: null,
      error: "Verification code expired or not found. Please request a new code.",
    };
  }

  // Enforce expiration timestamp strictly (in addition to MongoDB TTL cleanup)
  if (doc.expiresAt.getTime() <= Date.now()) {
    await Otp.deleteMany({ email, purpose });
    return {
      valid: false,
      reason: "expired_or_missing",
      attemptsLeft: 0,
      error: "Verification code expired or not found. Please request a new code.",
    };
  }

  const isMatch = await bcrypt.compare(cleanOtp, doc.otpHash);
  if (isMatch) {
    await Otp.deleteMany({ email, purpose });
    return { valid: true };
  }

  // Track wrong guesses up to MAX_OTP_ATTEMPTS (5), then delete OTP
  const nextAttempts = (doc.attempts || 0) + 1;
  if (nextAttempts >= MAX_OTP_ATTEMPTS) {
    await Otp.deleteOne({ _id: doc._id });
    return {
      valid: false,
      reason: "max_attempts",
      attemptsLeft: 0,
      error: "Too many wrong attempts. Please request a new code.",
    };
  }

  await Otp.updateOne({ _id: doc._id }, { $set: { attempts: nextAttempts } });
  return {
    valid: false,
    reason: "wrong_code",
    attemptsLeft: MAX_OTP_ATTEMPTS - nextAttempts,
    error: "Incorrect verification code. Please check and try again.",
  };
}
