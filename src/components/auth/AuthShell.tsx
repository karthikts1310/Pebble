import Link from "next/link";
import { CheckCircle2, Sparkles } from "lucide-react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";

interface AuthShellProps {
  children: React.ReactNode;
  asideTitle?: string;
  asideSubtitle?: string;
}

export function AuthShell({
  children,
  asideTitle = "A calm home for your everyday thoughts and plans.",
  asideSubtitle = "Instant notes, organized tasks, a clear monthly calendar, and dependable reminders — all light, fast, and built for you.",
}: AuthShellProps) {
  return (
    <div className="min-h-dvh bg-canvas md:bg-surface flex flex-col pt-[var(--pebble-safe-top)] pb-[var(--pebble-safe-bottom)]">
      {/* Mobile / compact top brand bar */}
      <header className="flex md:hidden items-center justify-between px-5 pt-4 pb-2">
        <PebbleLogo size={30} href="/" />
      </header>

      <div className="flex flex-1 items-center justify-center px-4 py-6 md:px-0 md:py-0">
        <div className="grid w-full md:min-h-dvh grid-cols-1 lg:grid-cols-12">
          {/* Form Column */}
          <div className="flex flex-col justify-between lg:col-span-7 bg-surface rounded-[20px] md:rounded-none border border-hairline md:border-0 p-6 sm:p-8 lg:px-14 lg:py-10 shadow-soft md:shadow-none">
            <div className="hidden md:flex items-center justify-between">
              <PebbleLogo size={32} href="/" />
              <Link
                href="/"
                className="text-[13px] font-medium text-ink-secondary hover:text-ink transition-colors"
              >
                Back to home
              </Link>
            </div>

            <div className="mx-auto w-full max-w-[420px] py-2 md:py-10">{children}</div>

            <footer className="hidden md:flex items-center justify-between text-[12px] text-ink-muted">
              <span>Pebble by TrexaSoft</span>
              <div className="flex items-center gap-4">
                <Link href="/privacy" className="hover:text-ink-secondary">
                  Privacy
                </Link>
                <Link href="/terms" className="hover:text-ink-secondary">
                  Terms
                </Link>
              </div>
            </footer>
          </div>

          {/* Subtle Desktop Brand Side Panel */}
          <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between border-l border-hairline bg-canvas p-12 relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full blur-3xl opacity-75"
              style={{
                background:
                  "radial-gradient(circle, rgba(155,27,251,0.16), rgba(88,12,241,0.06) 60%, transparent 80%)",
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full blur-3xl opacity-70"
              style={{
                background:
                  "radial-gradient(circle, rgba(221,205,251,0.85), transparent 70%)",
              }}
            />

            <div className="relative">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-tint-mid bg-surface px-3 py-1 font-heading text-[11.5px] font-semibold text-brand">
                <Sparkles className="h-3.5 w-3.5" />
                Tactile Light Workspace
              </span>
              <h2 className="mt-6 font-heading text-[30px] font-bold leading-[1.18] tracking-[-0.025em] text-ink">
                {asideTitle}
              </h2>
              <p className="mt-3.5 text-[15px] leading-relaxed text-ink-secondary">
                {asideSubtitle}
              </p>
            </div>

            {/* Quiet mini workspace card preview */}
            <div className="relative my-8 rounded-[18px] border border-hairline bg-surface p-5 shadow-pebble space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="font-heading text-[13px] font-bold text-ink">
                  Today&apos;s Focus
                </span>
                <span className="rounded-full bg-selected px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand tabular-nums">
                  Always ready
                </span>
              </div>
              {[
                "Capture ideas in under a second",
                "Organize notes into clean pages",
                "Track tasks, events & alarms together",
              ].map((line) => (
                <div key={line} className="flex items-center gap-2.5 text-[13.5px] text-ink-secondary">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#12B76A]" />
                  <span>{line}</span>
                </div>
              ))}
            </div>

            <div className="relative text-[12.5px] text-ink-muted">
              Private, encrypted sessions · Synced across devices
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile footer */}
      <footer className="md:hidden pb-6 pt-2 text-center text-[12px] text-ink-muted">
        Pebble by TrexaSoft ·{" "}
        <Link href="/privacy" className="hover:text-ink-secondary">
          Privacy
        </Link>{" "}
        ·{" "}
        <Link href="/terms" className="hover:text-ink-secondary">
          Terms
        </Link>
      </footer>
    </div>
  );
}
