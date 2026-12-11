"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, LogOut, Menu, Sprout, User, X } from "lucide-react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useTranslation } from "@/components/LanguageProvider";

const PROTECTED_PREFIXES = ["/dashboard", "/trends", "/insights", "/planner", "/profile", "/admin"];

const NAV_LINKS = [
  { href: "/overview", key: "navbar.liveMandis", prefetch: true },
  { href: "/mandis", key: "navbar.mandiMap", prefetch: true },
  { href: "/dashboard", key: "navbar.dashboard", prefetch: false },
  { href: "/trends", key: "navbar.trends", prefetch: false },
  { href: "/insights", key: "navbar.insights", prefetch: false },
  { href: "/planner", key: "navbar.planner", prefetch: false },
  { href: "/contact", key: "navbar.contact", prefetch: true },
];

/**
 * Compute up to 2 uppercase initials from a user's full name.
 */
function getUserInitials(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return "K";
}

/**
 * Circular user avatar photo with clean initials fallback if no avatar URL or load error.
 */
export function UserAvatar({ name, avatar, sizeClass = "w-6 h-6 text-[11px]" }) {
  const [imgError, setImgError] = useState(false);

  if (avatar && !imgError) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatar}
        alt={name || "User avatar"}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover border border-harvest-gold/50 shrink-0`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} rounded-full bg-harvest-gold text-on-harvest-gold font-label font-bold inline-flex items-center justify-center shrink-0`}
    >
      {getUserInitials(name)}
    </span>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useTranslation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const lastVisitedPathRef = useRef("");

  // Track previous route in sessionStorage so /contact "Attach page URL" knows where the user came from
  useEffect(() => {
    const prev = lastVisitedPathRef.current;
    if (prev && prev !== pathname && prev !== "/contact") {
      try {
        window.sessionStorage.setItem("krishi_prev_path", prev);
      } catch {
        // Ignore storage restrictions
      }
    }
    lastVisitedPathRef.current = pathname;
  }, [pathname]);

  const isAuthPage = pathname === "/auth" || pathname.startsWith("/auth/");
  const isProtectedPage = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  const handleInvalidSession = useCallback(
    (cleared) => {
      setUser(null);
      if (isProtectedPage) {
        router.replace("/auth");
        router.refresh();
      } else if (cleared) {
        // Evict any prefetched /auth -> /dashboard redirect once stale cookie is cleared
        router.refresh();
      }
    },
    [isProtectedPage, router]
  );

  // Fetch the current authenticated user from GET /api/auth/me
  const loadCurrentUser = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/me", { cache: "no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        handleInvalidSession(Boolean(data?.cleared));
        return;
      }
      const data = await response.json();
      setUser(data?.user || null);
    } catch {
      setUser(null);
    }
  }, [handleInvalidSession]);

  // Refresh session state on route change or auth state events
  useEffect(() => {
    let active = true;
    const syncSession = async () => {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (!active) return;
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          if (active) {
            handleInvalidSession(Boolean(data?.cleared));
          }
          return;
        }
        const data = await response.json();
        if (active) setUser(data?.user || null);
      } catch {
        if (active) setUser(null);
      }
    };

    syncSession();
    window.addEventListener("krishi-auth-changed", loadCurrentUser);
    return () => {
      active = false;
      window.removeEventListener("krishi-auth-changed", loadCurrentUser);
    };
  }, [pathname, loadCurrentUser, handleInvalidSession]);

  // Sign out via POST /api/auth/logout
  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setUser(null);
      setMobileOpen(false);
      window.dispatchEvent(new Event("krishi-auth-changed"));
      router.push("/auth");
      router.refresh();
    } finally {
      setIsLoggingOut(false);
    }
  };

  const isAdmin = user?.role === "admin";
  const visibleNavLinks = isAdmin
    ? [
        ...NAV_LINKS.filter((link) => link.href !== "/contact"),
        { href: "/admin", key: "navbar.admin", prefetch: false },
      ]
    : NAV_LINKS;

  return (
    <header className="no-print sticky top-0 z-40 bg-forest-green/95 backdrop-blur-md border-b border-dark-outline-variant/60">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-gutter-md md:px-page-margin py-2.5 md:py-gutter-md flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2 md:gap-gutter-md">
        <Link
          href="/"
          className="flex items-center gap-1.5 sm:gap-gutter-sm group min-w-0 shrink-0"
          onClick={() => setMobileOpen(false)}
        >
          <span className="w-7 h-7 sm:w-9 sm:h-9 md:w-10 md:h-10 rounded-xl bg-harvest-gold text-on-harvest-gold flex items-center justify-center shadow-sm transition-transform duration-state-change ease-state-change group-hover:scale-105 shrink-0">
            <Sprout className="w-3.5 h-3.5 sm:w-5 sm:h-5" aria-hidden="true" />
          </span>
          <span className="flex flex-col min-w-0">
            <span className="font-headline text-[15px] sm:text-title-md md:text-title-lg font-bold text-on-forest-green leading-tight whitespace-nowrap">
              {t("common.brandName")}
            </span>
            <span className="font-label text-label-sm text-dark-on-surface-variant hidden xl:block">
              {t("common.brandTagline")}
            </span>
          </span>
        </Link>

        <nav
          className="hidden lg:flex items-center justify-center gap-2.5 xl:gap-gutter-lg 2xl:gap-gutter-xl"
          aria-label={t("navbar.primaryAria")}
        >
          {visibleNavLinks.map((link) => {
            const isActive = pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                prefetch={link.prefetch}
                className={`font-label text-xs xl:text-label-lg pb-1 whitespace-nowrap transition-colors duration-state-change ease-state-change ${
                  isActive
                    ? "text-harvest-gold border-b-2 border-harvest-gold"
                    : "text-on-forest-green/85 hover:text-harvest-gold"
                }`}
              >
                {t(link.key)}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-1 sm:gap-gutter-sm shrink-0">
          <LanguageSwitcher variant="dropdown" className="sm:hidden" />
          <LanguageSwitcher variant="segmented" className="hidden sm:inline-flex" />

          {user ? (
            <div className="flex items-center gap-gutter-sm">
              <Link
                href="/profile"
                prefetch={false}
                className="hidden sm:inline-flex items-center gap-gutter-xs pl-2 pr-3.5 py-1.5 rounded-full bg-forest-surface-glass text-on-forest-green border border-dark-outline-variant hover:border-harvest-gold transition-colors font-label text-label-lg"
                title={t("navbar.profile")}
              >
                <UserAvatar key={user.avatar || "initials"} name={user.name} avatar={user.avatar} />
                <span className="max-w-28 xl:max-w-36 truncate">{user.name}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="inline-flex items-center justify-center gap-1 sm:gap-gutter-xs px-2 sm:px-gutter-lg py-1 sm:py-2 rounded-full bg-harvest-gold text-on-harvest-gold font-label text-xs sm:text-label-lg whitespace-nowrap shadow-md transition-transform duration-state-change ease-state-change hover:-translate-y-0.5 disabled:opacity-60"
              >
                <LogOut className="w-3 h-3 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                <span>{isLoggingOut ? t("navbar.loggingOut") : t("navbar.logout")}</span>
              </button>
            </div>
          ) : isAuthPage ? (
            <Link
              href="/overview"
              className="inline-flex items-center justify-center gap-1 sm:gap-gutter-xs px-2 sm:px-gutter-lg py-1 sm:py-2 rounded-full bg-forest-surface-glass text-on-forest-green border border-harvest-gold/40 font-label text-[11px] sm:text-label-lg whitespace-nowrap hover:border-harvest-gold transition-colors duration-state-change"
            >
              <ArrowLeft className="hidden sm:inline-block w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t("navbar.backToMandis")}</span>
            </Link>
          ) : (
            <Link
              href="/auth"
              prefetch={false}
              className="inline-flex items-center justify-center gap-1 sm:gap-gutter-xs px-2 sm:px-gutter-lg py-1 sm:py-2 rounded-full bg-harvest-gold text-on-harvest-gold font-label text-xs sm:text-label-lg whitespace-nowrap shadow-md transition-transform duration-state-change ease-state-change hover:-translate-y-0.5"
            >
              <User className="w-3 h-3 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
              <span>{t("navbar.login")}</span>
            </Link>
          )}

          <button
            type="button"
            aria-label={mobileOpen ? t("navbar.closeMenu") : t("navbar.openMenu")}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-forest-surface-glass text-on-forest-green border border-dark-outline-variant transition-colors duration-state-change hover:border-harvest-gold shrink-0"
          >
            {mobileOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {mobileOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="overflow-hidden lg:hidden border-t border-dark-outline-variant/50 bg-forest-green"
          >
            <nav
              className="px-gutter-md pb-gutter-md pt-gutter-sm flex flex-col gap-gutter-sm"
              aria-label={t("navbar.mobileAria")}
            >
              {user && (
                <Link
                  href="/profile"
                  prefetch={false}
                  onClick={() => setMobileOpen(false)}
                  className="px-gutter-md py-2 rounded-lg bg-forest-surface-glass/60 text-harvest-gold font-label text-label-sm flex items-center justify-between gap-gutter-xs"
                >
                  <span className="flex items-center gap-gutter-xs">
                    <UserAvatar
                      key={user.avatar || "initials-mobile"}
                      name={user.name}
                      avatar={user.avatar}
                    />
                    <span>{t("navbar.signedInAs", { name: user.name })}</span>
                  </span>
                  <span className="underline">{t("navbar.profile")}</span>
                </Link>
              )}
              {visibleNavLinks.map((link) => {
                const isActive = pathname === link.href || pathname.startsWith(`${link.href}/`);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    prefetch={link.prefetch}
                    onClick={() => setMobileOpen(false)}
                    className={`px-gutter-md py-2 rounded-lg font-label text-label-lg transition-colors duration-state-change ${
                      isActive
                        ? "bg-forest-surface-glass text-harvest-gold"
                        : "text-on-forest-green hover:bg-forest-surface-glass/70"
                    }`}
                  >
                    {t(link.key)}
                  </Link>
                );
              })}

              <div className="pt-gutter-xs border-t border-dark-outline-variant/40 flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-dark-on-surface-variant px-1">
                  {t("common.languageLabel")}
                </span>
                <LanguageSwitcher variant="segmented" showNativeNames className="w-full" />
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
