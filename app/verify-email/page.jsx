"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Leaf,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Sprout,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { SurfaceReveal } from "@/components/ui/motion-primitives";
import { HarvestIllustration } from "@/components/cards/HarvestIllustration";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useTranslation } from "@/components/LanguageProvider";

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

function VerifyEmailInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefersReducedMotion = useReducedMotion();
  const { t, tApiError } = useTranslation();

  const email = (searchParams.get("email") || "").trim().toLowerCase();
  const maskedEmail = maskEmail(email);

  const [digits, setDigits] = useState(INITIAL_DIGITS);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isVerified, setIsVerified] = useState(false);

  const [errorMessage, setErrorMessage] = useState("");
  const [attemptsLeft, setAttemptsLeft] = useState(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [cooldownSeconds, setCooldownSeconds] = useState(60);

  const inputRefs = useRef([]);
  const redirectTimerRef = useRef(null);

  // Focus first OTP box cleanly on initial mount when email is present
  useEffect(() => {
    if (email && inputRefs.current[0]) {
      inputRefs.current[0].focus();
    }
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, [email]);

  // 1-second resend countdown timer
  useEffect(() => {
    if (!email || isVerified || cooldownSeconds <= 0) return;

    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [email, isVerified, cooldownSeconds]);

  const submitCode = async (code) => {
    if (!email || isVerifying || isVerified) return;

    const cleanCode = String(code || "").trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setErrorMessage(t("errors.otpInvalid"));
      return;
    }

    setIsVerifying(true);
    setErrorMessage("");
    setStatusMessage("");
    setAttemptsLeft(null);

    try {
      const response = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp: cleanCode }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(tApiError(data?.error, "errors.otpVerifyFailed"));
        if (typeof data?.attemptsLeft === "number" && data.attemptsLeft > 0) {
          setAttemptsLeft(data.attemptsLeft);
        }
        if (data?.reason === "max_attempts") {
          setDigits(INITIAL_DIGITS);
          inputRefs.current[0]?.focus();
        }
        return;
      }

      // Success animation then navigate cleanly to admin portal or dashboard
      setIsVerified(true);
      window.dispatchEvent(new Event("krishi-auth-changed"));
      redirectTimerRef.current = setTimeout(() => {
        router.push(data?.user?.role === "admin" ? "/admin" : "/dashboard");
        router.refresh();
      }, prefersReducedMotion ? 250 : 1100);
    } catch {
      setErrorMessage(t("errors.otpNetworkError"));
    } finally {
      setIsVerifying(false);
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
      const nextFocus = Math.min(5, index + cleanDigits.length - 1);
      inputRefs.current[nextFocus]?.focus();
      return;
    }

    const singleDigit = cleanDigits.slice(-1);
    const next = [...digits];
    next[index] = singleDigit;
    setDigits(next);

    if (singleDigit && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index, event) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      setErrorMessage("");
      setAttemptsLeft(null);
      const next = [...digits];

      if (next[index]) {
        next[index] = "";
        setDigits(next);
        return;
      }

      if (index > 0) {
        next[index - 1] = "";
        setDigits(next);
        inputRefs.current[index - 1]?.focus();
      }
      return;
    }

    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < 5) {
      event.preventDefault();
      inputRefs.current[index + 1]?.focus();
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
    inputRefs.current[focusIdx]?.focus();
  };

  const handleFormSubmit = (event) => {
    event.preventDefault();
    submitCode(digits.join(""));
  };

  const handleResend = async () => {
    if (!email || isResending || cooldownSeconds > 0) return;
    setIsResending(true);
    setErrorMessage("");
    setStatusMessage("");
    setAttemptsLeft(null);

    try {
      const response = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(tApiError(data?.error, "errors.otpResendFailed"));
        if (typeof data?.retryAfterSeconds === "number" && data.retryAfterSeconds > 0) {
          setCooldownSeconds(data.retryAfterSeconds);
        }
        return;
      }

      setDigits(INITIAL_DIGITS);
      setCooldownSeconds(data?.cooldownSeconds || 60);
      setStatusMessage(t("verifyEmail.resendSuccess"));
      inputRefs.current[0]?.focus();
    } catch {
      setErrorMessage(t("errors.otpNetworkError"));
    } finally {
      setIsResending(false);
    }
  };

  const joinedOtp = digits.join("");

  return (
    <section className="flex-1 flex items-center justify-center px-gutter-md md:px-page-margin py-gutter-xl relative overflow-hidden">
      {/* Subtle Floating Leaf Motifs (matches /auth style) */}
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
              {t("verifyEmail.badge")}
            </span>
            <h1 className="font-headline text-display-md-mobile md:text-headline-lg text-on-forest-green text-balance">
              {t("verifyEmail.sideTitleStart")}
              <span className="text-harvest-gold">{t("verifyEmail.sideTitleHighlight")}</span>
              {t("verifyEmail.sideTitleEnd")}
            </h1>
          </div>

          <div className="rounded-2xl overflow-hidden border border-harvest-gold/25 bg-dark-surface-container-low relative z-10">
            <HarvestIllustration variant="basket" className="h-52" />
          </div>

          <div className="glass-panel rounded-xl p-gutter-md relative z-10">
            <p className="font-body text-body-md text-on-forest-green text-pretty">
              {t("verifyEmail.sideDesc")}
            </p>
          </div>
        </aside>

        {/* Right Cream Card: OTP Input & Verification States */}
        <section className="lg:col-span-7 p-gutter-md sm:p-gutter-xl flex flex-col justify-center gap-gutter-md bg-light-surface-container-low min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm">
              <MailCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {t("verifyEmail.badge")}
            </span>
            <LanguageSwitcher surface="light" variant="segmented" />
          </div>

          {!email ? (
            <div className="flex flex-col gap-gutter-md py-gutter-lg">
              <h2 className="font-headline text-headline-md text-forest-green">
                {t("verifyEmail.missingEmailTitle")}
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {t("verifyEmail.missingEmailDesc")}
              </p>
              <Link
                href="/auth?tab=signup"
                className={buttonVariants({ variant: "harvest", size: "pill" })}
              >
                <span>{t("verifyEmail.backToAuth")}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          ) : isVerified ? (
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
                {t("verifyEmail.successTitle")}
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
                {t("verifyEmail.successDesc")}
              </p>
            </motion.div>
          ) : (
            <form onSubmit={handleFormSubmit} className="flex flex-col gap-gutter-md" noValidate>
              <div>
                <h2 className="font-headline text-headline-md text-forest-green">
                  {t("verifyEmail.title")}
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant mt-1 break-words">
                  {t("verifyEmail.subtitlePrefix")}{" "}
                  <span className="font-mono text-forest-green font-semibold">
                    {maskedEmail}
                  </span>
                </p>
              </div>

              {/* 6 Separate Digit Boxes */}
              <div
                role="group"
                aria-label={t("verifyEmail.otpGroupAria")}
                className="flex items-center justify-between sm:justify-start gap-1.5 sm:gap-gutter-sm pt-gutter-xs"
              >
                {digits.map((digit, idx) => (
                  <input
                    key={idx}
                    id={`otp-digit-${idx + 1}`}
                    name={`otpDigit${idx + 1}`}
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={1}
                    autoComplete={idx === 0 ? "one-time-code" : "off"}
                    aria-label={t("verifyEmail.digitAria", { index: idx + 1 })}
                    value={digit}
                    disabled={isVerifying}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                    onPaste={handlePaste}
                    onFocus={(e) => e.target.select()}
                    className="w-10 h-12 sm:w-12 sm:h-14 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest text-center font-mono text-mono-lg text-forest-green tabular-nums shadow-xs transition-colors duration-state-change outline-none focus:border-forest-green focus:ring-2 focus:ring-harvest-gold/60 disabled:opacity-50"
                  />
                ))}
              </div>

              <p className="font-label text-label-sm text-light-on-surface-variant">
                {t("verifyEmail.validDurationNote")}
              </p>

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

              {statusMessage && (
                <div
                  role="status"
                  className="rounded-xl bg-light-secondary-container text-light-on-secondary-container px-gutter-md py-3 font-body text-body-md"
                >
                  {statusMessage}
                </div>
              )}

              <Button
                type="submit"
                variant="harvest"
                size="pill"
                disabled={isVerifying || joinedOtp.length < 6}
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>{t("verifyEmail.verifyingBtn")}</span>
                  </>
                ) : (
                  <>
                    <span>{t("verifyEmail.verifyBtn")}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </Button>

              {/* Resend Countdown + Wrong Email Link */}
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/40">
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={isResending || cooldownSeconds > 0}
                  className="inline-flex items-center gap-1.5 font-label text-label-lg text-forest-green hover:text-light-secondary disabled:opacity-55 disabled:cursor-not-allowed transition-colors"
                >
                  <RefreshCw
                    className={`w-4 h-4 shrink-0 ${isResending ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  <span>
                    {isResending
                      ? t("verifyEmail.resendingBtn")
                      : cooldownSeconds > 0
                        ? t("verifyEmail.resendWait", { seconds: cooldownSeconds })
                        : t("verifyEmail.resendBtn")}
                  </span>
                </button>

                <Link
                  href="/auth?tab=signup"
                  className="font-label text-label-sm text-light-secondary hover:underline"
                >
                  {t("verifyEmail.wrongEmailLink")}
                </Link>
              </div>
            </form>
          )}
        </section>
      </SurfaceReveal>
    </section>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <section className="flex-1 flex items-center justify-center px-gutter-md py-gutter-xl">
          <div className="w-full max-w-5xl h-96 rounded-2xl bg-light-surface-container animate-pulse border border-light-outline-variant/40" />
        </section>
      }
    >
      <VerifyEmailInner />
    </Suspense>
  );
}
