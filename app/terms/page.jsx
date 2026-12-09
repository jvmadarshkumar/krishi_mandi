import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

export const metadata = {
  title: "Terms of Use | Krishi Mandi",
};

export default function TermsPage() {
  return (
    <section className="max-w-3xl mx-auto px-gutter-md py-gutter-2xl space-y-gutter-lg">
      <Link
        href="/auth"
        className="inline-flex items-center gap-2 font-label text-label-md text-forest-green hover:underline"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Back to Sign In</span>
      </Link>

      <article className="rounded-3xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-gutter-xl space-y-gutter-md shadow-sm">
        <header className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-forest-green/10 text-forest-green flex items-center justify-center">
            <FileText className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-headline-md text-forest-green">
              Terms of Use
            </h1>
            <p className="font-label text-label-sm text-light-on-surface-variant">
              Krishi Mandi Advisory Platform
            </p>
          </div>
        </header>

        <div className="space-y-4 font-body text-body-md text-light-on-surface-variant leading-relaxed">
          <p>
            Krishi Mandi provides agricultural market price trends, crop suitability comparisons,
            and profit planning estimates for informational and educational purposes.
          </p>
          <p>
            Mandi prices and AI-assisted forecasts are based on historical data, public AGMARKNET
            feeds, and rule-based models. Actual market prices may vary by quality, variety, and
            local mandi arrivals—always verify rates with your local APMC before selling.
          </p>
          <p>
            By creating an account, you agree to keep your login credentials secure and refrain
            from automated scraping or abuse of platform APIs.
          </p>
        </div>
      </article>
    </section>
  );
}
