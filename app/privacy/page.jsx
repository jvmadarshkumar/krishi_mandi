import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata = {
  title: "Privacy Policy | Krishi Mandi",
};

export default function PrivacyPage() {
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
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-headline-md text-forest-green">
              Privacy Policy
            </h1>
            <p className="font-label text-label-sm text-light-on-surface-variant">
              How Krishi Mandi handles your account data
            </p>
          </div>
        </header>

        <div className="space-y-4 font-body text-body-md text-light-on-surface-variant leading-relaxed">
          <p>
            We store your name, email address, hashed password (if using email sign-in), and your
            saved farm searches and profit plans so you can revisit them across sessions.
          </p>
          <p>
            Session authentication uses secure HTTP-only cookies. One-time verification codes are
            stored as salted hashes and expire automatically after 10 minutes.
          </p>
          <p>
            We do not sell personal data to third parties. If you sign in with Google, only your
            verified email, display name, and profile avatar are used to maintain your account.
          </p>
        </div>
      </article>
    </section>
  );
}
