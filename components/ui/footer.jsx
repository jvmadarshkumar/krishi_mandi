"use client";

import Link from "next/link";
import { Sprout } from "lucide-react";
import { useTranslation } from "@/components/LanguageProvider";

const FOOTER_LINKS = [
  { href: "/overview", key: "navbar.liveMandis" },
  { href: "/dashboard", key: "navbar.dashboard" },
  { href: "/trends", key: "navbar.trends" },
  { href: "/insights", key: "navbar.insights" },
  { href: "/planner", key: "navbar.planner" },
  { href: "/contact", key: "navbar.contact" },
  { href: "/auth", key: "navbar.login" },
];

export function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="no-print bg-forest-green text-on-forest-green border-t border-dark-outline-variant/60 mt-auto">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-center">
        <div className="md:col-span-5 flex flex-col gap-gutter-xs">
          <Link href="/" className="inline-flex items-center gap-gutter-sm w-fit">
            <span className="w-8 h-8 rounded-lg bg-harvest-gold text-on-harvest-gold flex items-center justify-center shrink-0">
              <Sprout className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="font-headline text-title-lg text-on-forest-green">
              {t("common.brandName")}
            </span>
          </Link>
          <p className="font-body text-body-md text-dark-on-surface-variant">
            {t("footer.description")}
          </p>
        </div>

        <nav
          className="md:col-span-4 flex flex-wrap gap-gutter-md lg:gap-gutter-lg font-label text-label-lg text-dark-on-surface-variant"
          aria-label={t("footer.navAria")}
        >
          {FOOTER_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              prefetch={false}
              className="hover:text-harvest-gold transition-colors duration-state-change ease-state-change"
            >
              {t(link.key)}
            </Link>
          ))}
        </nav>

        <div className="md:col-span-3 md:text-right">
          <p className="font-label text-label-sm text-harvest-gold tabular-nums">
            {t("footer.helpline")}
          </p>
          <p className="font-label text-label-sm text-dark-on-surface-variant mt-1">
            {t("footer.copyright")}
          </p>
        </div>
      </div>
    </footer>
  );
}
