"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Leaf,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sprout,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { InputField } from "@/components/ui/input";
import { SurfaceReveal } from "@/components/ui/motion-primitives";
import { HarvestIllustration } from "@/components/cards/HarvestIllustration";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useTranslation } from "@/components/LanguageProvider";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INITIAL_DIGITS = ["", "", "", "", "", ""];

/**
 * Mask an email cleanly for display (e.g. "kumar@gmail.com" -> "ku***@gmail.com").
 */
function maskEmail(rawEmail) {
  const clean = String(rawEmail || "").trim().toLowerCase();
  const atIndex = clean.indexOf("@");
  if (atIndex <= 0) return clean;
  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***${domain}`;
}

function ForgotPasswordInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefersReducedMotion = useReducedMotion();
  const { t, tApiError } = useTranslation();

  // Prefill email if the user clicked "Forgot password?" after typing their email on /auth
  const [email, setEmail] = useState(() => (searchParams.get("email") || "").trim().toLowerCase());
  const [step, setStep] = useState("request"); // "request" | "reset" | "success"
  const [digits, setDigits] = useState(INITIAL_DIGITS);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [isSending, setIsSending] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  const [errorMessage, setErrorMessage] = useState("");
  const [statusKey, setStatusKey] = useState("");
  const [attemptsLeft, setAttemptsLeft] = useState(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const otpRefs = useRef([]);
  const redirectTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  // 1-second resend countdown timer when waiting between code requests
  useEffect(() => {
    if (step !== "reset" || cooldownSeconds <= 0) return;

    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [step, cooldownSeconds]);

  /**
   * Step 1 & Resend: Request a 6-digit password reset OTP for either an email/password
   * or Google-linked account.
   */
  const requestResetOtp = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setErrorMessage(t("errors.authEmailInvalid"));
      return;
    }

    setIsSending(true);
    setErrorMessage("");
    setStatusKey("");
    setAttemptsLeft(null);

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(tApiError(data?.error, "errors.forgotSendFailed"));
        if (typeof data?.retryAfterSeconds === "number" && data.retryAfterSeconds > 0) {
          setCooldownSeconds(data.retryAfterSeconds);
        }
        return;
      }

      setEmail(cleanEmail);
      setDigits(INITIAL_DIGITS);
      setCooldownSeconds(data?.cooldownSeconds || 60);
      setStatusKey("forgotPassword.sentInfo");
      setStep("reset");
      requestAnimationFrame(() => otpRefs.current[0]?.focus());
    } catch {
      setErrorMessage(t("errors.forgotNetworkError"));
    } finally {
      setIsSending(false);
    }
  };

  const handleRequestSubmit = (event) => {
    event.preventDefault();
    if (!isSending) {
      requestResetOtp();
    }
  };

  const handleDigitChange = (index, rawValue) => {
    const cleanDigits = rawValue.replace(/\D/g, "");
    setErrorMessage("");
    setAttemptsLeft(null);

    // Handle multi-digit mobile autofill or multi-character paste into a box
    if (cleanDigits.length >= 3 || (cleanDigits.length > 1 && !digits[index])) {
      const next = [...digits];
      for (let offset = 0; offset < 6 && index + offset < 6; offset += 1) {
        next[index + offset] = cleanDigits[offset] || next[index + offset];
      }
      setDigits(next);
      const focusIdx = Math.min(5, index + cleanDigits.length - 1);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    const single = cleanDigits.slice(-1);
    const next = [...digits];
    next[index] = single;
    setDigits(next);

    if (single && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index, event) => {
    if (event.key === "Backspace") {
      if (digits[index]) {
        const next = [...digits];
        next[index] = "";
        setDigits(next);
        return;
      }
      if (index > 0) {
        event.preventDefault();
        const next = [...digits];
        next[index - 1] = "";
        setDigits(next);
        otpRefs.current[index - 1]?.focus();
      }
      return;
    }

    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      otpRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < 5) {
      event.preventDefault();
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (event) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;

    const next = [...INITIAL_DIGITS];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setDigits(next);
    setErrorMessage("");
    setAttemptsLeft(null);

    const focusIdx = Math.min(5, Math.max(0, pasted.length - 1));
    otpRefs.current[focusIdx]?.focus();
  };

  /**
   * Step 2: Verify the 6-digit OTP and save the new password (works for both email & Google users).
   */
  const handleResetSubmit = async (event) => {
    event.preventDefault();
    if (isResetting || step !== "reset") return;

    const cleanCode = digits.join("").trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setErrorMessage(t("errors.otpInvalid"));
      return;
    }

    if (newPassword.length < 6) {
      setErrorMessage(t("errors.authPasswordMin"));
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage(t("errors.forgotPasswordMismatch"));
      return;
    }

    setIsResetting(true);
    setErrorMessage("");
    setStatusKey("");
    setAttemptsLeft(null);

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          otp: cleanCode,
          newPassword,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(tApiError(data?.error, "errors.resetPasswordFailed"));
        if (typeof data?.attemptsLeft === "number" && data.attemptsLeft > 0) {
          setAttemptsLeft(data.attemptsLeft);
        }
        if (data?.reason === "max_attempts") {
          setDigits(INITIAL_DIGITS);
          otpRefs.current[0]?.focus();
        }
        return;
      }

      // Show success animation, update navbar auth context, and redirect cleanly to dashboard
      setStep("success");
      window.dispatchEvent(new Event("krishi-auth-changed"));
      redirectTimerRef.current = setTimeout(() => {
        router.push("/dashboard");
        router.refresh();
      }, prefersReducedMotion ? 250 : 1100);
    } catch {
      setErrorMessage(t("errors.forgotNetworkError"));
    } finally {
      setIsResetting(false);
    }
  };

  const handleUseDifferentEmail = () => {
    setStep("request");
    setDigits(INITIAL_DIGITS);
    setNewPassword("");
    setConfirmPassword("");
    setErrorMessage("");
    setStatusKey("");
    setAttemptsLeft(null);
  };

  const handleGoogleAnchorClick = (event) => {
    if (isSending || isResetting || isGoogleLoading) {
      event.preventDefault();
      return;
    }
    setIsGoogleLoading(true);
  };

  const maskedEmail = maskEmail(email);
  const joinedOtp = digits.join("");

  return (
    <section className="flex-1 flex items-center justify-center px-gutter-md md:px-page-margin py-gutter-xl relative overflow-hidden">
      {/* Subtle Floating Leaf Motifs (matches /auth & /verify-email style) */}
      <motion.span
        aria-hidden="true"
        animate={prefersReducedMotion ? undefined : { y: [0, -8, 0], rotate: [0, 6, 0] }}
        transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
        className="hidden md:flex absolute top-12 left-8 text-leaf-green/20 pointer-events-none select-none"
      >
        <Leaf className="w-14 h-14" />
      </motion.span>
      <motion.span
        aria-hidden="true"
        animate={prefersReducedMotion ? undefined : { y: [0, -8, 0], rotate: [0, -6, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
        className="hidden md:flex absolute bottom-14 right-10 text-harvest-gold/30 pointer-events-none select-none"
      >
        <Sprout className="w-11 h-11" />
      </motion.span>

      <SurfaceReveal className="w-full max-w-5xl rounded-2xl overflow-hidden bg-warm-cream border border-light-outline-variant/50 cream-shadow grid grid-cols-1 lg:grid-cols-12 relative z-10">
        {/* Left Forest-Green Brand Panel */}
        <aside className="lg:col-span-5 bg-forest-green text-on-forest-green p-gutter-lg md:p-gutter-xl flex flex-col justify-between gap-gutter-lg grain-overlay relative overflow-hidden">
          <Leaf
            aria-hidden="true"
            className="w-14 h-14 absolute -top-2 -right-2 text-harvest-gold/15 pointer-events-none"
          />

          <div className="flex flex-col gap-gutter-md relative z-10">
            <span className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full glass-panel font-label text-label-sm text-harvest-gold">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t("forgotPassword.badge")}
            </span>
            <h1 className="font-headline text-display-md-mobile md:text-headline-lg text-on-forest-green text-balance">
              {t("forgotPassword.sideTitleStart")}
              <span className="text-harvest-gold">{t("forgotPassword.sideTitleHighlight")}</span>
              {t("forgotPassword.sideTitleEnd")}
            </h1>
          </div>

          <div className="rounded-2xl overflow-hidden border border-harvest-gold/25 bg-dark-surface-container-low relative z-10">
            <HarvestIllustration variant="basket" className="h-52" />
          </div>

          <div className="glass-panel rounded-xl p-gutter-md relative z-10">
            <p className="font-body text-body-md text-on-forest-green text-pretty">
              {t("forgotPassword.sideDesc")}
            </p>
          </div>
        </aside>

        {/* Right Cream Card: Step 1 (Request Code + Google Option), Step 2 (OTP + New Password), Step 3 (Success) */}
        <section className="lg:col-span-7 p-gutter-md sm:p-gutter-xl flex flex-col justify-center gap-gutter-md bg-light-surface-container-low min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm">
              <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {t("forgotPassword.badge")}
            </span>
            <LanguageSwitcher surface="light" variant="segmented" />
          </div>

          {step === "success" ? (
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}
              className="py-gutter-xl flex flex-col items-center text-center gap-gutter-md"
            >
              <motion.span
                initial={prefersReducedMotion ? false : { scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.35, ease: [0.2, 0, 0, 1], delay: 0.05 }}
                className="w-16 h-16 rounded-full bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shadow-sm"
              >
                <CheckCircle2 className="w-9 h-9" aria-hidden="true" />
              </motion.span>
              <h2 className="font-headline text-headline-lg text-forest-green">
                {t("forgotPassword.successTitle")}
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
                {t("forgotPassword.successDesc")}
              </p>
            </motion.div>
          ) : step === "request" ? (
            <div className="flex flex-col gap-gutter-md">
              <form onSubmit={handleRequestSubmit} className="flex flex-col gap-gutter-md" noValidate>
                <div>
                  <h2 className="font-headline text-headline-md text-forest-green">
                    {t("forgotPassword.titleRequest")}
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                    {t("forgotPassword.subtitleRequest")}
                  </p>
                </div>

                <InputField
                  id="forgot-email"
                  name="email"
                  type="email"
                  label={t("forgotPassword.emailLabel")}
                  icon={Mail}
                  placeholder={t("forgotPassword.emailPlaceholder")}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setErrorMessage("");
                  }}
                  disabled={isSending || isGoogleLoading}
                  required
                />

                {errorMessage && (
                  <div
                    role="alert"
                    className="rounded-xl bg-light-error-container text-light-on-error-container px-gutter-md py-3 font-body text-body-md flex items-start gap-gutter-sm"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <Button
                  type="submit"
                  variant="harvest"
                  size="pill"
                  disabled={isSending || isGoogleLoading || cooldownSeconds > 0}
                >
                  {isSending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>{t("forgotPassword.sendingCodeBtn")}</span>
                    </>
                  ) : cooldownSeconds > 0 ? (
                    <span>{t("forgotPassword.resendCountdown", { seconds: cooldownSeconds })}</span>
                  ) : (
                    <>
                      <span>{t("forgotPassword.sendCodeBtn")}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </form>

              {/* Direct Google Sign-In Shortcut + Helpful Clarification for Google Users */}
              <div className="flex items-center gap-gutter-sm pt-gutter-xs">
                <span className="flex-1 h-px bg-light-outline-variant/60" />
                <span className="font-label text-label-sm text-light-on-surface-variant text-center">
                  {t("forgotPassword.googleDivider")}
                </span>
                <span className="flex-1 h-px bg-light-outline-variant/60" />
              </div>

              <a
                href="/api/auth/google"
                onClick={handleGoogleAnchorClick}
                aria-disabled={isSending || isGoogleLoading}
                aria-busy={isGoogleLoading}
                className={`${buttonVariants({ variant: "creamOutline", size: "pill" })} w-full border ${
                  isSending || isGoogleLoading ? "pointer-events-none opacity-60" : ""
                }`}
              >
                {isGoogleLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>{t("auth.redirectingGoogle")}</span>
                  </>
                ) : (
                  <>
                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                      />
                    </svg>
                    <span>{t("forgotPassword.googleBtn")}</span>
                  </>
                )}
              </a>

              <p className="rounded-xl bg-light-surface-container px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant text-pretty">
                {t("forgotPassword.googleTip")}
              </p>

              <div className="pt-gutter-xs border-t border-light-outline-variant/40 flex justify-center">
                <Link
                  href="/auth"
                  className="inline-flex items-center gap-1.5 font-label text-label-lg text-forest-green hover:text-light-secondary hover:underline"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t("forgotPassword.backToLogin")}</span>
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleResetSubmit} className="flex flex-col gap-gutter-md" noValidate>
              <div>
                <h2 className="font-headline text-headline-md text-forest-green">
                  {t("forgotPassword.titleReset")}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                  <p className="font-body text-body-md text-light-on-surface-variant break-words">
                    {t("forgotPassword.subtitleResetPrefix")}{" "}
                    <span className="font-mono text-forest-green font-semibold">
                      {maskedEmail}
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={handleUseDifferentEmail}
                    className="font-label text-label-sm text-light-secondary hover:underline"
                  >
                    {t("forgotPassword.changeEmailLink")}
                  </button>
                </div>
              </div>

              {statusKey && (
                <div
                  role="status"
                  className="rounded-xl bg-light-secondary-container text-light-on-secondary-container px-gutter-md py-3 font-body text-body-md"
                >
                  {t(statusKey)}
                </div>
              )}

              {/* 6 Separate Numeric OTP Boxes */}
              <div>
                <div
                  role="group"
                  aria-label={t("verifyEmail.otpGroupAria")}
                  className="flex items-center justify-between sm:justify-start gap-1.5 sm:gap-gutter-sm"
                >
                  {digits.map((digit, idx) => (
                    <input
                      key={idx}
                      id={`reset-otp-digit-${idx + 1}`}
                      name={`resetOtpDigit${idx + 1}`}
                      ref={(el) => {
                        otpRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={1}
                      autoComplete={idx === 0 ? "one-time-code" : "off"}
                      aria-label={t("verifyEmail.digitAria", { index: idx + 1 })}
                      value={digit}
                      disabled={isResetting}
                      onChange={(e) => handleDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                      onPaste={handlePaste}
                      onFocus={(e) => e.target.select()}
                      className="w-10 h-12 sm:w-12 sm:h-14 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest text-center font-mono text-mono-lg text-forest-green tabular-nums shadow-xs transition-colors duration-state-change outline-none focus:border-forest-green focus:ring-2 focus:ring-harvest-gold/60 disabled:opacity-50"
                    />
                  ))}
                </div>
                <p className="font-label text-label-sm text-light-on-surface-variant mt-2">
                  {t("verifyEmail.validDurationNote")}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <InputField
                  id="reset-new-password"
                  name="newPassword"
                  type="password"
                  label={t("forgotPassword.newPasswordLabel")}
                  icon={Lock}
                  placeholder={t("forgotPassword.newPasswordPlaceholder")}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setErrorMessage("");
                  }}
                  disabled={isResetting}
                  required
                />

                <InputField
                  id="reset-confirm-password"
                  name="confirmPassword"
                  type="password"
                  label={t("forgotPassword.confirmPasswordLabel")}
                  icon={Lock}
                  placeholder={t("forgotPassword.confirmPasswordPlaceholder")}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setErrorMessage("");
                  }}
                  disabled={isResetting}
                  required
                />
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-xl bg-light-error-container text-light-on-error-container px-gutter-md py-3 font-body text-body-md flex items-start gap-gutter-sm"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p>{errorMessage}</p>
                    {typeof attemptsLeft === "number" && attemptsLeft > 0 && (
                      <p className="font-label text-label-sm mt-1">
                        {t("verifyEmail.attemptsRemaining", { count: attemptsLeft })}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <Button
                type="submit"
                variant="harvest"
                size="pill"
                disabled={isResetting || joinedOtp.length < 6}
              >
                {isResetting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>{t("forgotPassword.resettingBtn")}</span>
                  </>
                ) : (
                  <>
                    <span>{t("forgotPassword.resetBtn")}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </Button>

              {/* Resend Countdown + Back to Login Link */}
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/40">
                <button
                  type="button"
                  onClick={requestResetOtp}
                  disabled={isSending || cooldownSeconds > 0}
                  className="inline-flex items-center gap-1.5 font-label text-label-lg text-forest-green hover:text-light-secondary disabled:opacity-55 disabled:cursor-not-allowed transition-colors"
                >
                  <RefreshCw
                    className={`w-4 h-4 shrink-0 ${isSending ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span>
                    {isSending
                      ? t("verifyEmail.resendingBtn")
                      : cooldownSeconds > 0
                        ? t("verifyEmail.resendWait", { seconds: cooldownSeconds })
                        : t("verifyEmail.resendBtn")}
                  </span>
                </button>

                <Link
                  href="/auth"
                  className="font-label text-label-sm text-light-secondary hover:underline"
                >
                  {t("forgotPassword.backToLogin")}
                </Link>
              </div>
            </form>
          )}
        </section>
      </SurfaceReveal>
    </section>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense
      fallback={
        <section className="flex-1 flex items-center justify-center px-gutter-md py-gutter-xl">
          <div className="w-full max-w-5xl h-96 rounded-2xl bg-light-surface-container animate-pulse border border-light-outline-variant/40" />
        </section>
      }
    >
      <ForgotPasswordInner />
    </Suspense>
  );
}
