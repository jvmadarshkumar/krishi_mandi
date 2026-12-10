"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  Bug,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  HelpCircle,
  LifeBuoy,
  Lightbulb,
  Link2,
  Loader2,
  Mail,
  MessageSquareHeart,
  MessageSquareText,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InputField } from "@/components/ui/input";
import { SurfaceReveal } from "@/components/ui/motion-primitives";
import { useTranslation } from "@/components/LanguageProvider";

const CONTACT_EMAIL =
  (process.env.NEXT_PUBLIC_CONTACT_EMAIL || "").trim() || "support@krishimandi.in";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MESSAGE_TYPE_OPTIONS = [
  { value: "issue", labelKey: "contact.typeIssue", icon: Bug },
  { value: "help", labelKey: "contact.typeHelp", icon: HelpCircle },
  { value: "feedback", labelKey: "contact.typeFeedback", icon: MessageSquareHeart },
  { value: "suggestion", labelKey: "contact.typeSuggestion", icon: Lightbulb },
];

const FAQ_KEYS = [
  { id: "sample", qKey: "contact.faq1Q", aKey: "contact.faq1A" },
  { id: "otp", qKey: "contact.faq2Q", aKey: "contact.faq2A" },
  { id: "profit", qKey: "contact.faq3Q", aKey: "contact.faq3A" },
  { id: "language", qKey: "contact.faq4Q", aKey: "contact.faq4A" },
  { id: "rates", qKey: "contact.faq5Q", aKey: "contact.faq5A" },
];

function getStatusBadgeVariant(status) {
  if (status === "resolved") return "positive";
  if (status === "in-progress") return "clay";
  return "harvest";
}

function getStatusLabel(status, t) {
  if (status === "resolved") return t("contact.statusResolved");
  if (status === "in-progress") return t("contact.statusInProgress");
  return t("contact.statusNew");
}

function getTypeLabel(type, t) {
  if (type === "issue") return t("contact.typeIssue");
  if (type === "feedback") return t("contact.typeFeedback");
  if (type === "suggestion") return t("contact.typeSuggestion");
  return t("contact.typeHelp");
}

/**
 * Resolve the page URL/path the visitor came from before opening /contact.
 */
function detectSourcePageUrl() {
  if (typeof window === "undefined") return "/contact";

  try {
    const params = new URLSearchParams(window.location.search);
    const fromParam = params.get("from")?.trim();
    if (fromParam && fromParam.startsWith("/") && !fromParam.startsWith("//")) {
      return `${window.location.origin}${fromParam}`;
    }

    const prevPath = window.sessionStorage.getItem("krishi_prev_path")?.trim();
    if (prevPath && prevPath.startsWith("/") && prevPath !== "/contact") {
      return `${window.location.origin}${prevPath}`;
    }

    if (document.referrer) {
      const refUrl = new URL(document.referrer);
      if (refUrl.origin === window.location.origin && refUrl.pathname !== "/contact") {
        return refUrl.href;
      }
    }
  } catch {
    // Ignore storage/URL parsing errors
  }

  return window.location.href;
}

export default function ContactPage() {
  const prefersReducedMotion = useReducedMotion();
  const { t, tApiError, formatDate } = useTranslation();

  // Auth & recent requests state (public page: guests stay on page cleanly)
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState(null);
  const [recentMessages, setRecentMessages] = useState([]);
  const [isLoadingTickets, setIsLoadingTickets] = useState(true);
  const [ticketsError, setTicketsError] = useState(false);

  // Contact form fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [type, setType] = useState("help");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [attachPageUrl, setAttachPageUrl] = useState(false);
  const [detectedPageUrl, setDetectedPageUrl] = useState("");
  const [website, setWebsite] = useState(""); // Hidden honeypot field

  // Submission & validation UI states
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedTicketId, setSubmittedTicketId] = useState("");
  const [copiedTicket, setCopiedTicket] = useState(false);

  // FAQ accordion open item
  const [openFaqId, setOpenFaqId] = useState("sample");

  const fetchMyRequests = useCallback(async () => {
    setIsLoadingTickets(true);
    setTicketsError(false);

    try {
      const res = await fetch("/api/contact/mine", { cache: "no-store" });
      if (res.status === 401) {
        setRecentMessages([]);
        return;
      }
      if (!res.ok) {
        setTicketsError(true);
        return;
      }
      const json = await res.json();
      setRecentMessages(Array.isArray(json?.messages) ? json.messages : []);
    } catch {
      setTicketsError(true);
    } finally {
      setIsLoadingTickets(false);
    }
  }, []);

  // Detect referrer/source URL and check optional login state on mount
  useEffect(() => {
    let active = true;

    async function loadSessionAndTickets() {
      const detectedUrl = detectSourcePageUrl();
      if (active) {
        setDetectedPageUrl(detectedUrl);
      }

      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!active) return;

        if (!res.ok) {
          setUser(null);
          setIsLoadingTickets(false);
          setAuthChecked(true);
          return;
        }

        const data = await res.json();
        if (!active) return;

        const currentUser = data?.user || null;
        setUser(currentUser);
        if (currentUser) {
          setName((prev) => prev || currentUser.name || "");
          setEmail(currentUser.email || "");
          setAuthChecked(true);
          await fetchMyRequests();
        } else {
          setIsLoadingTickets(false);
          setAuthChecked(true);
        }
      } catch {
        if (active) {
          setUser(null);
          setIsLoadingTickets(false);
          setAuthChecked(true);
        }
      }
    }

    loadSessionAndTickets();
    const handleAuthChanged = () => {
      if (!active) return;
      setName("");
      setEmail("");
      setRecentMessages([]);
      loadSessionAndTickets();
    };
    window.addEventListener("krishi-auth-changed", handleAuthChanged);
    return () => {
      active = false;
      window.removeEventListener("krishi-auth-changed", handleAuthChanged);
    };
  }, [fetchMyRequests]);

  const validateClientForm = () => {
    const errors = {};
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();

    if (cleanName.length < 2 || cleanName.length > 80) {
      errors.name = t("contact.errName");
    }
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      errors.email = t("contact.errEmail");
    }
    if (!MESSAGE_TYPE_OPTIONS.some((opt) => opt.value === type)) {
      errors.type = t("contact.errType");
    }
    if (cleanSubject.length < 3 || cleanSubject.length > 120) {
      errors.subject = t("contact.errSubject");
    }
    if (cleanMessage.length < 10 || cleanMessage.length > 2000) {
      errors.message = t("contact.errMessage");
    }

    return errors;
  };

  const clearFieldError = (field) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    if (serverError) setServerError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    setServerError("");
    const clientErrors = validateClientForm();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          type,
          subject: subject.trim(),
          message: message.trim(),
          pageUrl: attachPageUrl ? detectedPageUrl : "",
          website, // Hidden honeypot
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (data?.errors && typeof data.errors === "object") {
          const localizedErrors = {};
          if (data.errors.name) localizedErrors.name = t("contact.errName");
          if (data.errors.email) localizedErrors.email = t("contact.errEmail");
          if (data.errors.type) localizedErrors.type = t("contact.errType");
          if (data.errors.subject) localizedErrors.subject = t("contact.errSubject");
          if (data.errors.message) localizedErrors.message = t("contact.errMessage");
          setFieldErrors(localizedErrors);
        }
        setServerError(tApiError(data?.error, "contact.submitError"));
        return;
      }

      setSubmittedTicketId(data?.ticketId || "");
      setCopiedTicket(false);
      if (user) {
        fetchMyRequests();
      }
    } catch {
      setServerError(t("contact.networkError"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyTicket = async () => {
    if (!submittedTicketId) return;
    try {
      await navigator.clipboard.writeText(submittedTicketId);
      setCopiedTicket(true);
      setTimeout(() => setCopiedTicket(false), 2500);
    } catch {
      // Fallback ignored if clipboard permissions are blocked
    }
  };

  const handleSendAnother = () => {
    setSubmittedTicketId("");
    setCopiedTicket(false);
    setSubject("");
    setMessage("");
    setAttachPageUrl(false);
    setFieldErrors({});
    setServerError("");
    if (user) {
      setName(user.name || "");
      setEmail(user.email || "");
    }
  };

  const messageLength = message.length;

  return (
    <div className="flex flex-col">
      {/* Forest Green Header Strip matching DESIGN.md */}
      <section className="bg-forest-green text-on-forest-green border-b border-dark-outline-variant/60 grain-overlay relative overflow-hidden">
        <div className="gold-glow absolute -top-24 right-0 w-96 h-96 pointer-events-none" />

        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md relative z-10">
          <SurfaceReveal className="flex flex-col gap-gutter-sm min-w-0">
            <div className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full glass-panel">
              <LifeBuoy className="w-4 h-4 text-harvest-gold shrink-0" aria-hidden="true" />
              <span className="font-label text-label-sm text-harvest-gold">
                {t("contact.eyebrow")}
              </span>
            </div>

            <h1 className="font-headline text-display-md-mobile md:text-display-md text-on-forest-green text-balance">
              {t("contact.heroTitle")}
            </h1>

            <p className="font-body text-body-lg text-dark-on-surface-variant max-w-2xl text-pretty">
              {t("contact.heroSubtitle")}
            </p>
          </SurfaceReveal>

          <div className="glass-panel rounded-2xl px-gutter-md py-gutter-sm flex items-center gap-gutter-sm self-start lg:self-auto shrink-0 max-w-full">
            <Clock className="w-5 h-5 text-harvest-gold shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-label text-label-sm text-harvest-gold">
                {t("contact.responseTimeLabel")}
              </p>
              <p className="font-body text-body-md text-on-forest-green">
                {t("contact.responseTimeValue")}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Main Split Bento Layout */}
      <section className="max-w-7xl mx-auto w-full px-gutter-md md:px-page-margin py-gutter-xl grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Left Column: Friendly Info Cards & FAQ Accordion */}
        <aside className="lg:col-span-5 flex flex-col gap-gutter-lg min-w-0">
          <SurfaceReveal>
            <Card variant="featured" className="gap-gutter-md">
              <div className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full glass-panel">
                <Sparkles className="w-3.5 h-3.5 text-harvest-gold shrink-0" aria-hidden="true" />
                <span className="font-label text-label-sm text-harvest-gold">
                  {t("contact.supportBadge")}
                </span>
              </div>

              <h2 className="font-headline text-headline-lg text-on-forest-green">
                {t("contact.leftHeading")}
              </h2>

              <p className="font-body text-body-md text-dark-on-surface-variant text-pretty">
                {t("contact.leftBody")}
              </p>
            </Card>
          </SurfaceReveal>

          {/* Info Bento Cards: Response Time & Team Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-gutter-md">
            <Card variant="elevated" className="gap-gutter-xs">
              <div className="flex items-center gap-gutter-sm">
                <span className="w-10 h-10 rounded-xl bg-light-primary-container text-light-on-primary-container flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="font-label text-label-sm text-light-on-surface-variant">
                    {t("contact.responseTimeLabel")}
                  </p>
                  <p className="font-title text-title-md text-forest-green break-words">
                    {t("contact.responseTimeValue")}
                  </p>
                </div>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                {t("contact.responseTimeNote")}
              </p>
            </Card>

            <Card variant="elevated" className="gap-gutter-xs">
              <div className="flex items-center gap-gutter-sm min-w-0">
                <span className="w-10 h-10 rounded-xl bg-light-tertiary-container text-light-on-tertiary-container flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-label text-label-sm text-light-on-surface-variant">
                    {t("contact.teamEmailLabel")}
                  </p>
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-mono text-label-lg text-forest-green hover:text-light-secondary underline-offset-4 hover:underline break-all"
                  >
                    {CONTACT_EMAIL}
                  </a>
                </div>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                {t("contact.teamEmailNote")}
              </p>
            </Card>
          </div>

          {/* FAQ Accordion Card */}
          <Card variant="elevated" className="gap-gutter-md">
            <div>
              <span className="font-label text-label-sm text-light-secondary uppercase">
                {t("contact.faqEyebrow")}
              </span>
              <h2 className="font-headline text-headline-md text-forest-green mt-0.5">
                {t("contact.faqHeading")}
              </h2>
            </div>

            <div className="flex flex-col divide-y divide-light-outline-variant/45 border-t border-light-outline-variant/45">
              {FAQ_KEYS.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id} className="py-2.5 first:pt-3 last:pb-1">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`faq-panel-${item.id}`}
                      onClick={() => setOpenFaqId(isOpen ? "" : item.id)}
                      className="w-full flex items-center justify-between gap-gutter-sm text-left py-1 font-title text-title-md text-forest-green hover:text-light-secondary transition-colors duration-state-change"
                    >
                      <span className="min-w-0 break-words">{t(item.qKey)}</span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-light-on-surface-variant transition-transform duration-card-hover ${
                          isOpen ? "rotate-180 text-forest-green" : ""
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          id={`faq-panel-${item.id}`}
                          initial={prefersReducedMotion ? false : { height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={prefersReducedMotion ? undefined : { height: 0, opacity: 0 }}
                          transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                          className="overflow-hidden"
                        >
                          <p className="font-body text-body-md text-light-on-surface-variant pt-1.5 pb-1 text-pretty">
                            {t(item.aKey)}
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </Card>
        </aside>

        {/* Right Column: Contact Form & Logged-In User's Recent Requests */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-lg min-w-0">
          <Card variant="elevated" className="gap-gutter-md">
            <AnimatePresence mode="wait">
              {submittedTicketId ? (
                <motion.div
                  key="contact-success"
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}
                  className="py-gutter-lg flex flex-col items-center text-center gap-gutter-md"
                >
                  <motion.span
                    initial={prefersReducedMotion ? false : { scale: 0.7, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.3, ease: [0.2, 0, 0, 1], delay: 0.05 }}
                    className="w-16 h-16 rounded-full bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shadow-sm"
                  >
                    <CheckCircle2 className="w-9 h-9" aria-hidden="true" />
                  </motion.span>

                  <div className="flex flex-col gap-1 max-w-md">
                    <h2 className="font-headline text-headline-lg text-forest-green">
                      {t("contact.successTitle")}
                    </h2>
                    <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                      {t("contact.successSubtitle")}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-forest-green text-on-forest-green border border-harvest-gold/40 px-gutter-lg py-gutter-md flex flex-col items-center gap-1.5 shadow-sm">
                    <span className="font-label text-label-sm text-dark-on-surface-variant uppercase">
                      {t("contact.ticketIdLabel")}
                    </span>
                    <span className="font-mono text-mono-lg text-harvest-gold tabular-nums break-all">
                      {submittedTicketId}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-gutter-sm pt-1">
                    <Button
                      type="button"
                      variant="creamOutline"
                      size="pill"
                      onClick={handleCopyTicket}
                    >
                      {copiedTicket ? (
                        <>
                          <Check className="w-4 h-4 text-leaf-green" aria-hidden="true" />
                          <span>{t("contact.copiedIdBtn")}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" aria-hidden="true" />
                          <span>{t("contact.copyIdBtn")}</span>
                        </>
                      )}
                    </Button>

                    <Button
                      type="button"
                      variant="harvest"
                      size="pill"
                      onClick={handleSendAnother}
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>{t("contact.sendAnotherBtn")}</span>
                    </Button>
                  </div>
                </motion.div>
              ) : (
                <motion.form
                  key="contact-form"
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
                  onSubmit={handleSubmit}
                  className="flex flex-col gap-gutter-md relative"
                  noValidate
                >
                  <div className="flex flex-wrap items-start justify-between gap-gutter-sm border-b border-light-outline-variant/40 pb-gutter-sm">
                    <div>
                      <h2 className="font-headline text-headline-md text-forest-green">
                        {t("contact.formHeading")}
                      </h2>
                      <p className="font-body text-body-md text-light-on-surface-variant mt-0.5">
                        {t("contact.formSubheading")}
                      </p>
                    </div>
                    {user && (
                      <Badge variant="primaryContainer" className="shrink-0">
                        {t("contact.loggedInBadge")}
                      </Badge>
                    )}
                  </div>

                  {/* Hidden anti-spam honeypot field */}
                  <div
                    aria-hidden="true"
                    className="absolute -left-[9999px] w-px h-px opacity-0 pointer-events-none overflow-hidden"
                  >
                    <label htmlFor="contact-website">Website</label>
                    <input
                      id="contact-website"
                      name="website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                    />
                  </div>

                  {/* Name & Email */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <div className="flex flex-col gap-1 min-w-0">
                      <InputField
                        id="contact-name"
                        name="name"
                        type="text"
                        label={t("contact.nameLabel")}
                        placeholder={t("contact.namePlaceholder")}
                        maxLength={80}
                        value={name}
                        aria-invalid={Boolean(fieldErrors.name)}
                        onChange={(e) => {
                          setName(e.target.value);
                          clearFieldError("name");
                        }}
                        disabled={isSubmitting}
                        required
                      />
                      {fieldErrors.name && (
                        <p role="alert" className="font-label text-label-sm text-light-error">
                          {fieldErrors.name}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-1 min-w-0">
                      <InputField
                        id="contact-email"
                        name="email"
                        type="email"
                        label={t("contact.emailLabel")}
                        labelAction={
                          user ? (
                            <span className="font-label text-label-sm text-light-secondary">
                              {t("contact.emailLockedNote")}
                            </span>
                          ) : null
                        }
                        placeholder={t("contact.emailPlaceholder")}
                        maxLength={120}
                        value={email}
                        readOnly={Boolean(user)}
                        aria-invalid={Boolean(fieldErrors.email)}
                        inputClassName={
                          user ? "bg-light-surface-container-low cursor-not-allowed opacity-90" : ""
                        }
                        onChange={(e) => {
                          if (user) return;
                          setEmail(e.target.value);
                          clearFieldError("email");
                        }}
                        disabled={isSubmitting}
                        required
                      />
                      {fieldErrors.email && (
                        <p role="alert" className="font-label text-label-sm text-light-error">
                          {fieldErrors.email}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Type Segmented Chips with Icons */}
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-lg text-forest-green">
                      {t("contact.typeLabel")}
                    </span>
                    <div
                      role="radiogroup"
                      aria-label={t("contact.typeLabel")}
                      className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-xs"
                    >
                      {MESSAGE_TYPE_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = type === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={isSubmitting}
                            onClick={() => {
                              setType(opt.value);
                              clearFieldError("type");
                            }}
                            className={`flex flex-col items-center justify-center gap-1 px-2.5 py-2.5 rounded-xl border font-label text-label-sm text-center leading-snug transition-all duration-state-change min-w-0 whitespace-normal ${
                              active
                                ? "bg-forest-green text-on-forest-green border-forest-green shadow-xs"
                                : "bg-light-surface-container-low text-forest-green border-light-outline-variant hover:bg-light-surface-container"
                            }`}
                          >
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                active ? "text-harvest-gold" : "text-light-secondary"
                              }`}
                              aria-hidden="true"
                            />
                            <span className="break-words">{t(opt.labelKey)}</span>
                          </button>
                        );
                      })}
                    </div>
                    {fieldErrors.type && (
                      <p role="alert" className="font-label text-label-sm text-light-error">
                        {fieldErrors.type}
                      </p>
                    )}
                  </div>

                  {/* Subject */}
                  <div className="flex flex-col gap-1">
                    <InputField
                      id="contact-subject"
                      name="subject"
                      type="text"
                      label={t("contact.subjectLabel")}
                      placeholder={t("contact.subjectPlaceholder")}
                      maxLength={120}
                      value={subject}
                      aria-invalid={Boolean(fieldErrors.subject)}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        clearFieldError("subject");
                      }}
                      disabled={isSubmitting}
                      required
                    />
                    {fieldErrors.subject && (
                      <p role="alert" className="font-label text-label-sm text-light-error">
                        {fieldErrors.subject}
                      </p>
                    )}
                  </div>

                  {/* Message Textarea + Live Character Counter */}
                  <div className="flex flex-col gap-gutter-xs">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <label
                        htmlFor="contact-message"
                        className="font-label text-label-lg text-forest-green"
                      >
                        {t("contact.messageLabel")}
                      </label>
                      <span
                        className={`font-mono text-label-sm tabular-nums ${
                          messageLength > 1900 || (messageLength > 0 && messageLength < 10)
                            ? "text-on-soft-clay"
                            : "text-light-on-surface-variant"
                        }`}
                      >
                        {messageLength} / 2000
                      </span>
                    </div>

                    <textarea
                      id="contact-message"
                      name="message"
                      rows={5}
                      maxLength={2000}
                      value={message}
                      aria-invalid={Boolean(fieldErrors.message)}
                      placeholder={t("contact.messagePlaceholder")}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        clearFieldError("message");
                      }}
                      disabled={isSubmitting}
                      required
                      className="w-full min-w-0 rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-2.5 font-body text-body-md text-on-warm-cream placeholder:text-light-outline transition-colors duration-state-change outline-none focus-visible:border-forest-green focus-visible:ring-2 focus-visible:ring-harvest-gold/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-light-error aria-invalid:ring-2 aria-invalid:ring-light-error/20 resize-y"
                    />
                    {fieldErrors.message && (
                      <p role="alert" className="font-label text-label-sm text-light-error">
                        {fieldErrors.message}
                      </p>
                    )}
                  </div>

                  {/* Optional Attach Page URL Checkbox */}
                  <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/50 px-gutter-md py-2.5 flex flex-col gap-1">
                    <label
                      htmlFor="contact-attach-url"
                      className="flex items-start sm:items-center gap-gutter-sm cursor-pointer select-none"
                    >
                      <input
                        id="contact-attach-url"
                        type="checkbox"
                        checked={attachPageUrl}
                        disabled={isSubmitting}
                        onChange={(e) => setAttachPageUrl(e.target.checked)}
                        className="mt-0.5 sm:mt-0 w-4 h-4 rounded border-light-outline text-forest-green accent-forest-green shrink-0"
                      />
                      <span className="font-label text-label-sm sm:text-label-lg text-forest-green flex items-center gap-1.5 min-w-0">
                        <Link2 className="w-4 h-4 text-light-secondary shrink-0" aria-hidden="true" />
                        <span className="break-words">{t("contact.attachUrlLabel")}</span>
                      </span>
                    </label>
                    {attachPageUrl && detectedPageUrl && (
                      <p className="font-mono text-label-sm text-light-on-surface-variant pl-6 break-all">
                        {detectedPageUrl}
                      </p>
                    )}
                  </div>

                  {serverError && (
                    <div
                      role="alert"
                      className="rounded-xl bg-light-error-container text-light-on-error-container px-gutter-md py-3 font-body text-body-md flex items-start gap-gutter-sm"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{serverError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-1">
                    <p className="font-label text-label-sm text-light-on-surface-variant">
                      {t("contact.privacyHint")}
                    </p>
                    <Button
                      type="submit"
                      variant="harvest"
                      size="pill"
                      disabled={isSubmitting}
                      className="w-full sm:w-auto"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>{t("contact.sendingBtn")}</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" aria-hidden="true" />
                          <span>{t("contact.submitBtn")}</span>
                        </>
                      )}
                    </Button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </Card>

          {/* Logged-in User's Recent Requests List */}
          {!authChecked || (user && isLoadingTickets) ? (
            <Card variant="elevated" className="gap-gutter-md">
              <div className="h-6 w-48 rounded-lg bg-light-surface-container animate-pulse" />
              <div className="h-20 rounded-xl bg-light-surface-container animate-pulse" />
              <div className="h-20 rounded-xl bg-light-surface-container animate-pulse" />
            </Card>
          ) : user ? (
            <Card variant="elevated" className="gap-gutter-md">
              <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-headline text-headline-md text-forest-green">
                    {t("contact.recentTitle")}
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t("contact.recentSubtitle")}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="creamOutline"
                  size="sm"
                  onClick={fetchMyRequests}
                  disabled={isLoadingTickets}
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t("contact.refreshTicketsBtn")}</span>
                </Button>
              </header>

              {ticketsError ? (
                <div className="rounded-xl bg-light-error-container/60 text-light-on-error-container p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm">
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="font-body text-body-md">{t("contact.ticketsLoadError")}</span>
                  </div>
                  <Button type="button" variant="harvest" size="sm" onClick={fetchMyRequests}>
                    {t("contact.retryBtn")}
                  </Button>
                </div>
              ) : recentMessages.length === 0 ? (
                <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/40 p-gutter-lg text-center">
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {t("contact.noRecentTickets")}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-sm">
                  {recentMessages.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/50 p-gutter-md flex flex-col gap-gutter-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="font-mono text-label-sm text-forest-green font-bold tabular-nums">
                            {item.ticketId}
                          </span>
                          <Badge variant="outline">{getTypeLabel(item.type, t)}</Badge>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <Badge variant={getStatusBadgeVariant(item.status)}>
                            {getStatusLabel(item.status, t)}
                          </Badge>
                        </div>
                      </div>

                      <p className="font-title text-title-md text-forest-green break-words">
                        {item.subject}
                      </p>

                      <p className="font-label text-label-sm text-light-on-surface-variant">
                        {t("contact.submittedOn", {
                          date: formatDate(item.createdAt, {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          }),
                        })}
                      </p>

                      {item.adminNote && (
                        <div className="mt-1 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 px-3 py-2.5 flex flex-col gap-1">
                          <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-secondary">
                            <MessageSquareText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{t("contact.adminReplyLabel")}</span>
                          </span>
                          <p className="font-body text-body-md text-on-warm-cream whitespace-pre-wrap break-words">
                            {item.adminNote}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ) : (
            <Card variant="subdued" className="flex-row flex-wrap items-center justify-between gap-gutter-sm">
              <p className="font-body text-body-md text-light-on-surface-variant min-w-0">
                {t("contact.guestTrackHint")}
              </p>
              <Link
                href="/auth"
                prefetch={false}
                className={buttonVariants({ variant: "creamOutline", size: "sm" })}
              >
                {t("navbar.login")}
              </Link>
            </Card>
          )}
        </div>
      </section>
    </div>
  );
}
