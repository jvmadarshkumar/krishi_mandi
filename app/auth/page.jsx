"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Leaf,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sprout,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { InputField } from "@/components/ui/input";
import { SurfaceReveal } from "@/components/ui/motion-primitives";
import { HarvestIllustration } from "@/components/cards/HarvestIllustration";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useTranslation } from "@/components/LanguageProvider";

const OAUTH_ERROR_KEY_MAP = {
  google_failed: "errors.googleAuthFailed",
  blocked: "errors.apiAccountBlocked",
  state_mismatch: "errors.googleStateMismatch",
};

export default function AuthPage() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const { t, tApiError } = useTranslation();

  const [mode, setMode] = useState("login");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [oauthErrorCode, setOauthErrorCode] = useState("");
  const [infoMessage, setInfoMessage] = useState("");

  // Login form fields
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Signup form fields
  const [signupName, setSignupName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupConfirm, setSignupConfirm] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const errParam = params.get("error")?.trim() || "";

    if (tabParam === "signup" || errParam) {
      const id = requestAnimationFrame(() => {
        if (tabParam === "signup") setMode("signup");
        if (errParam) setOauthErrorCode(errParam);
      });
      return () => cancelAnimationFrame(id);
    }
  }, []);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setErrorMessage("");
    setOauthErrorCode("");
    setInfoMessage("");
  };

  const handleGoogleAnchorClick = (event) => {
    if (isSubmitting || isGoogleLoading) {
      event.preventDefault();
      return;
    }
    setIsGoogleLoading(true);
    setErrorMessage("");
    setOauthErrorCode("");
    setInfoMessage("");
  };

  const oauthErrorMessage = oauthErrorCode
    ? t(OAUTH_ERROR_KEY_MAP[oauthErrorCode] || "errors.googleAuthFailed")
    : "";

  // Handle Login submission via POST /api/auth/login
  const handleLoginSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage("");
    setOauthErrorCode("");
    setInfoMessage("");

    if (!loginEmail.trim() || !loginPassword) {
      setErrorMessage(t("errors.authMissingFields"));
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        if (response.status === 403 && data?.needsVerification && data?.email) {
          router.push(`/verify-email?email=${encodeURIComponent(data.email)}`);
          return;
        }
        setErrorMessage(tApiError(data?.error, "errors.authLoginFailed"));
        return;
      }

      // Notify Navbar and navigate to admin portal or farmer dashboard
      window.dispatchEvent(new Event("krishi-auth-changed"));
      router.push(data?.user?.role === "admin" ? "/admin" : "/dashboard");
      router.refresh();
    } catch {
      setErrorMessage(t("errors.authLoginNetwork"));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Sign up submission via POST /api/auth/signup
  const handleSignupSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage("");
    setOauthErrorCode("");
    setInfoMessage("");

    if (!signupName.trim()) {
      setErrorMessage(t("errors.authNameRequired"));
      return;
    }

    if (!signupEmail.trim()) {
      setErrorMessage(t("errors.authEmailInvalid"));
      return;
    }

    if (signupPassword.length < 6) {
      setErrorMessage(t("errors.authPasswordMin"));
      return;
    }

    if (signupPassword !== signupConfirm) {
      setErrorMessage(t("errors.authPasswordMismatch"));
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: signupName.trim(),
          email: signupEmail.trim(),
          password: signupPassword,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(tApiError(data?.error, "errors.authSignupFailed"));
        return;
      }

      if (data?.needsVerification) {
        const nextEmail = data.email || signupEmail.trim().toLowerCase();
        router.push(`/verify-email?email=${encodeURIComponent(nextEmail)}`);
        return;
      }

      // Fallback in case verification flag was skipped
      window.dispatchEvent(new Event("krishi-auth-changed"));
      router.push("/dashboard");
      router.refresh();
    } catch {
      setErrorMessage(t("errors.authSignupNetwork"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="flex-1 flex items-center justify-center px-gutter-md md:px-page-margin py-gutter-xl relative overflow-hidden">
      {/* Subtle Floating Leaf Shapes */}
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
        {/* Left Visual Panel: Illustrated Farm Scene on Deep Green + Quote */}
        <aside className="lg:col-span-5 bg-forest-green text-on-forest-green p-gutter-lg md:p-gutter-xl flex flex-col justify-between gap-gutter-lg grain-overlay relative overflow-hidden">
          <Leaf
            aria-hidden="true"
            className="w-14 h-14 absolute -top-2 -right-2 text-harvest-gold/15 pointer-events-none"
          />

          <div className="flex flex-col gap-gutter-md relative z-10">
            <span className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full glass-panel font-label text-label-sm text-harvest-gold">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t("auth.kisanBadge")}
            </span>
            <h1 className="font-headline text-display-md-mobile md:text-headline-lg text-on-forest-green text-balance">
              {t("auth.heroTitleStart")}
              <span className="text-harvest-gold">{t("auth.heroTitleHighlight")}</span>
              {t("auth.heroTitleEnd")}
            </h1>
          </div>

          <div className="rounded-2xl overflow-hidden border border-harvest-gold/25 bg-dark-surface-container-low relative z-10">
            <HarvestIllustration variant="basket" className="h-56" />
          </div>

          {/* Farmer Quote */}
          <blockquote className="glass-panel rounded-xl p-gutter-md flex flex-col gap-gutter-sm relative z-10">
            <p className="font-body text-body-md text-on-forest-green text-pretty">
              {t("auth.quoteText")}
            </p>
            <footer className="flex items-center gap-gutter-sm">
              <span className="w-8 h-8 rounded-full bg-harvest-gold text-on-harvest-gold font-label text-label-sm flex items-center justify-center shrink-0">
                RP
              </span>
              <div>
                <p className="font-label text-label-sm text-harvest-gold">{t("auth.quoteAuthor")}</p>
                <p className="font-label text-label-sm text-dark-on-surface-variant">
                  {t("auth.quoteRole")}
                </p>
              </div>
            </footer>
          </blockquote>
        </aside>

        {/* Right Form Panel: Cream Card with Login & Sign up Tabs */}
        <section className="lg:col-span-7 p-gutter-lg md:p-gutter-xl flex flex-col justify-center gap-gutter-md bg-light-surface-container-low">
          {/* Top Row: Mode Switcher Tabs + Corner Language Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div
              className="flex flex-wrap items-center gap-gutter-xs p-1 rounded-full bg-light-surface-container-high self-start"
              role="tablist"
              aria-label={t("auth.tabAria")}
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                onClick={() => switchMode("login")}
                className={`px-gutter-lg py-2 rounded-full font-label text-label-lg transition-colors duration-state-change ${
                  mode === "login"
                    ? "bg-forest-green text-on-forest-green"
                    : "text-light-on-surface-variant hover:text-forest-green"
                }`}
              >
                {t("auth.loginTab")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "signup"}
                onClick={() => switchMode("signup")}
                className={`px-gutter-lg py-2 rounded-full font-label text-label-lg transition-colors duration-state-change ${
                  mode === "signup"
                    ? "bg-forest-green text-on-forest-green"
                    : "text-light-on-surface-variant hover:text-forest-green"
                }`}
              >
                {t("auth.signupTab")}
              </button>
            </div>

            <LanguageSwitcher surface="light" variant="segmented" />
          </div>

          {mode === "login" ? (
            <form onSubmit={handleLoginSubmit} className="flex flex-col gap-gutter-md" noValidate>
              <div>
                <h2 className="font-headline text-headline-md text-forest-green">
                  {t("auth.welcomeBack")}
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                  {t("auth.loginSubtitle")}
                </p>
              </div>

              <InputField
                id="login-email"
                type="email"
                label={t("auth.emailLabel")}
                icon={Mail}
                placeholder={t("auth.loginEmailPlaceholder")}
                autoComplete="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                disabled={isSubmitting}
                required
              />

              <InputField
                id="login-password"
                type="password"
                label={t("auth.passwordLabel")}
                icon={Lock}
                placeholder={t("auth.loginPasswordPlaceholder")}
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                disabled={isSubmitting}
                required
                labelAction={
                  <Link
                    href={
                      loginEmail.trim()
                        ? `/forgot-password?email=${encodeURIComponent(loginEmail.trim())}`
                        : "/forgot-password"
                    }
                    className="font-label text-label-sm text-light-secondary hover:underline"
                  >
                    {t("auth.forgotPassword")}
                  </Link>
                }
              />

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-xl bg-light-error-container text-light-on-error-container px-gutter-md py-3 font-body text-body-md flex items-center gap-gutter-sm"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <Button
                type="submit"
                variant="harvest"
                size="pill"
                className="mt-gutter-xs"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>{t("auth.signingIn")}</span>
                  </>
                ) : (
                  <>
                    <span>{t("auth.loginBtn")}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleSignupSubmit} className="flex flex-col gap-gutter-md" noValidate>
              <div>
                <h2 className="font-headline text-headline-md text-forest-green">
                  {t("auth.createAccountTitle")}
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                  {t("auth.signupSubtitle")}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <InputField
                  id="signup-name"
                  type="text"
                  label={t("auth.fullNameLabel")}
                  placeholder={t("auth.fullNamePlaceholder")}
                  autoComplete="name"
                  value={signupName}
                  onChange={(e) => setSignupName(e.target.value)}
                  disabled={isSubmitting}
                  required
                />

                <InputField
                  id="signup-email"
                  type="email"
                  label={t("auth.emailLabel")}
                  icon={Mail}
                  placeholder={t("auth.signupEmailPlaceholder")}
                  autoComplete="email"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <InputField
                  id="signup-password"
                  type="password"
                  label={t("auth.passwordLabel")}
                  icon={Lock}
                  placeholder={t("auth.signupPasswordPlaceholder")}
                  autoComplete="new-password"
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  disabled={isSubmitting}
                  required
                />

                <InputField
                  id="signup-confirm"
                  type="password"
                  label={t("auth.confirmPasswordLabel")}
                  icon={Lock}
                  placeholder={t("auth.confirmPasswordPlaceholder")}
                  autoComplete="new-password"
                  value={signupConfirm}
                  onChange={(e) => setSignupConfirm(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-xl bg-light-error-container text-light-on-error-container px-gutter-md py-3 font-body text-body-md flex items-center gap-gutter-sm"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <Button
                type="submit"
                variant="harvest"
                size="pill"
                className="mt-gutter-xs"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>{t("auth.creatingAccount")}</span>
                  </>
                ) : (
                  <>
                    <span>{t("auth.createAccountBtn")}</span>
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </Button>
            </form>
          )}

          {oauthErrorMessage && (
            <div
              role="alert"
              className="rounded-xl bg-light-error-container text-light-on-error-container px-gutter-md py-3 font-body text-body-md flex items-center gap-gutter-sm"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{oauthErrorMessage}</span>
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="rounded-xl bg-light-secondary-container text-light-on-secondary-container px-gutter-md py-3 font-body text-body-md"
            >
              {infoMessage}
            </div>
          )}

          {/* Divider + Google OAuth Button */}
          <div className="flex items-center gap-gutter-sm">
            <span className="flex-1 h-px bg-light-outline-variant/60" />
            <span className="font-label text-label-sm text-light-on-surface-variant text-center">
              {t("auth.orContinueWith")}
            </span>
            <span className="flex-1 h-px bg-light-outline-variant/60" />
          </div>

          <a
            href="/api/auth/google"
            onClick={handleGoogleAnchorClick}
            aria-disabled={isSubmitting || isGoogleLoading}
            aria-busy={isGoogleLoading}
            className={`${buttonVariants({ variant: "creamOutline", size: "pill" })} w-full border ${
              isSubmitting || isGoogleLoading ? "pointer-events-none opacity-60" : ""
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
                <span>{t("auth.continueWithGoogle")}</span>
              </>
            )}
          </a>

          <p className="font-label text-label-sm text-light-on-surface-variant text-center pt-gutter-xs">
            {t("auth.legalPrefix")}
            <Link href="/terms" className="text-forest-green underline">
              {t("auth.termsLink")}
            </Link>
            {t("auth.legalAnd")}
            <Link href="/privacy" className="text-forest-green underline">
              {t("auth.privacyLink")}
            </Link>
            {t("auth.legalSuffix")}
          </p>
        </section>
      </SurfaceReveal>
    </section>
  );
}
