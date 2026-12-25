import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";

export const metadata = {
  title: "Privacy Policy",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="border-b border-hairline bg-surface pt-[var(--pebble-safe-top)]">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <PebbleLogo size={28} href="/" />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ink-secondary hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 sm:px-6 py-12">
        <div className="rounded-[18px] border border-hairline bg-surface p-6 sm:p-10 space-y-6">
          <div>
            <p className="font-heading text-[12px] font-semibold uppercase tracking-wider text-brand">
              Pebble by TrexaSoft
            </p>
            <h1 className="mt-1 font-heading text-[28px] font-bold tracking-[-0.025em]">
              Privacy Policy
            </h1>
            <p className="mt-1 text-[13px] text-ink-muted">Last updated: December 21, 2026</p>
          </div>

          <section className="space-y-2 text-[14.5px] leading-relaxed text-ink-secondary">
            <h2 className="font-heading text-[17px] font-bold text-ink">1. Information We Collect</h2>
            <p>
              When you create a Pebble account, we collect your name, email address, timezone, and the workspace content you create (notes, pages, tasks, calendar events, and reminders).
            </p>
          </section>

          <section className="space-y-2 text-[14.5px] leading-relaxed text-ink-secondary">
            <h2 className="font-heading text-[17px] font-bold text-ink">2. How Your Data Is Stored</h2>
            <p>
              Pebble uses a local-first architecture: your workspace is cached on your device in IndexedDB for instant performance and synchronized securely with Supabase Postgres under strict Row-Level Security (RLS) so only you can access your records.
            </p>
          </section>

          <section className="space-y-2 text-[14.5px] leading-relaxed text-ink-secondary">
            <h2 className="font-heading text-[17px] font-bold text-ink">3. Email &amp; Notifications</h2>
            <p>
              We use your email address solely for account verification (6-digit OTP), sign-in security, and password recovery. Pebble does not sell your data or send advertising emails.
            </p>
          </section>

          <section className="space-y-2 text-[14.5px] leading-relaxed text-ink-secondary">
            <h2 className="font-heading text-[17px] font-bold text-ink">4. Your Control</h2>
            <p>
              You may update your profile details, sign out (clearing local device cache), or delete your account and associated workspace data from Settings at any time.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
