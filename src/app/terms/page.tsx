import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";

export const metadata = {
  title: "Terms of Service",
};

export default function TermsPage() {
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
              Terms of Service
            </h1>
            <p className="mt-1 text-[13px] text-ink-muted">Last updated: December 21, 2026</p>
          </div>

          <section className="space-y-2 text-[14.5px] leading-relaxed text-ink-secondary">
            <h2 className="font-heading text-[17px] font-bold text-ink">1. Personal Productivity Use</h2>
            <p>
              Pebble is provided by TrexaSoft as a personal workspace for notes, to-dos, calendar events, and reminders. You are responsible for keeping your account credentials secure.
            </p>
          </section>

          <section className="space-y-2 text-[14.5px] leading-relaxed text-ink-secondary">
            <h2 className="font-heading text-[17px] font-bold text-ink">2. Your Content</h2>
            <p>
              You retain full ownership of everything you write and save in Pebble. You grant us only the limited permission necessary to store and sync your content across your signed-in devices.
            </p>
          </section>

          <section className="space-y-2 text-[14.5px] leading-relaxed text-ink-secondary">
            <h2 className="font-heading text-[17px] font-bold text-ink">3. Availability &amp; Reminders</h2>
            <p>
              Browser-based alarms and push notifications depend on device permissions, browser state, and operating system power policies. For critical obligations, please maintain a backup reminder.
            </p>
          </section>

          <section className="space-y-2 text-[14.5px] leading-relaxed text-ink-secondary">
            <h2 className="font-heading text-[17px] font-bold text-ink">4. Contact</h2>
            <p>
              Questions about these terms can be directed to TrexaSoft support.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
