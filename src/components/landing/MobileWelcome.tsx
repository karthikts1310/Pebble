import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";

export function MobileWelcome() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-between gap-8 bg-canvas px-6 pt-[max(32px,var(--pebble-safe-top))] pb-[max(24px,var(--pebble-safe-bottom))]">
      <div className="w-full max-w-sm">
        <PebbleLogo size={36} textClassName="text-xl" />
      </div>
      <div className="flex w-full max-w-sm flex-1 flex-col items-center justify-center text-center">
        <div aria-hidden="true" className="relative mb-8 flex h-40 w-40 items-center justify-center rounded-full bg-brand-tint/35">
          <div className="flex h-28 w-28 items-center justify-center rounded-full bg-brand-tint/65">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-white shadow-pebble">
              <PebbleLogo size={52} showText={false} />
            </div>
          </div>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-ink">Welcome to Pebble</h1>
        <p className="mt-3 max-w-xs text-base leading-relaxed text-ink-secondary">Your notes, tasks and reminders in one calm workspace.</p>
      </div>
      <div className="flex w-full max-w-sm flex-col gap-3">
        <Link href="/signin" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          Sign in <ArrowRight size={18} aria-hidden="true" />
        </Link>
        <Link href="/signup" className="flex min-h-12 items-center justify-center rounded-xl border border-border-strong bg-surface px-5 py-3 font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          Create account
        </Link>
      </div>
    </main>
  );
}
