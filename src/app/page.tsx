import Link from "next/link";
import {
  AlarmClock,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  FileText,
  Layers,
  Sparkles,
  Zap,
} from "lucide-react";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { HeroPreview } from "@/components/landing/HeroPreview";
import { PebbleLogo } from "@/components/brand/PebbleLogo";
import { LandingAuthGate } from "@/components/landing/LandingAuthGate";

const FEATURES = [
  {
    title: "Notes",
    description:
      "Capture thoughts, organize notes into pages and write without interruptions.",
    icon: FileText,
    tint: "#ECE5FE",
    color: "#580CF1",
  },
  {
    title: "To-Do",
    description: "Manage everyday tasks, priorities and deadlines.",
    icon: CheckSquare,
    tint: "#ECFDF3",
    color: "#12B76A",
  },
  {
    title: "Calendar",
    description: "Keep track of events, tasks and important dates.",
    icon: CalendarDays,
    tint: "#F0F9FF",
    color: "#0EA5E9",
  },
  {
    title: "Alarms & Reminders",
    description:
      "Set reminders and recurring alarms for important activities.",
    icon: AlarmClock,
    tint: "#FFFBEB",
    color: "#F59E0B",
  },
];

const DIFFERENTIATORS = [
  {
    title: "Instant note-taking",
    description: "Opens instantaneously and keeps every thought safe as you write.",
    icon: Zap,
  },
  {
    title: "Simple organization",
    description: "Structured pages, clean priorities, and zero clutter to slow you down.",
    icon: Layers,
  },
  {
    title: "Everything in one workspace",
    description: "Notes, tasks, calendar events, and alarms live peacefully side by side.",
    icon: CheckCircle2,
  },
  {
    title: "Personal productivity without unnecessary complexity",
    description: "Crafted for calm daily focus on both desktop and Android PWA.",
    icon: Sparkles,
  },
];

export default function LandingPage() {
  return (
    <LandingAuthGate>
      <div className="min-h-dvh bg-canvas text-ink">
        <LandingHeader />

      <main>
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-12 pb-16 sm:pt-16 sm:pb-24 lg:pt-20 lg:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-12 lg:gap-10">
            <div className="lg:col-span-6">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand-tint-mid bg-selected px-3 py-1 font-heading text-[12px] font-semibold text-brand">
                Pebble by TrexaSoft
              </span>
              <h1 className="mt-5 font-heading text-[36px] sm:text-[46px] lg:text-[50px] font-extrabold leading-[1.08] tracking-[-0.03em] text-ink">
                Your thoughts. Your plans. One peaceful space.
              </h1>
              <p className="mt-5 max-w-[520px] text-[16px] sm:text-[17px] leading-[1.65] text-ink-secondary">
                Capture ideas instantly, organize your notes, manage everyday
                tasks and stay on top of your schedule — all in one simple
                workspace.
              </p>

              <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <Link
                  href="/signup"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-[11px] bg-brand-gradient px-6 font-heading text-[15px] font-semibold text-white shadow-pebble transition-opacity hover:opacity-[0.94]"
                >
                  Get Started
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/signin"
                  className="inline-flex h-12 items-center justify-center rounded-[11px] border border-hairline bg-surface px-6 font-heading text-[15px] font-semibold text-ink transition-colors hover:border-border-strong hover:bg-subtle"
                >
                  Sign In
                </Link>
              </div>
              <p className="mt-4 text-[13px] text-ink-muted">
                Instant &amp; peaceful workspace · Light &amp; distraction-free · Web &amp; Android PWA
              </p>
            </div>

            <div className="lg:col-span-6 lg:pl-6">
              <HeroPreview />
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section
          id="features"
          className="border-t border-hairline bg-surface/65 py-16 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-xl">
              <h2 className="font-heading text-[26px] sm:text-[32px] font-bold tracking-[-0.025em] text-ink">
                Everything you need, neatly together
              </h2>
              <p className="mt-2.5 text-[15px] leading-relaxed text-ink-secondary">
                Four focused tools designed to work calmly together every day.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div
                    key={feature.title}
                    className="flex flex-col rounded-[16px] border border-hairline bg-surface p-5 transition-colors hover:border-border-strong"
                  >
                    <span
                      className="inline-flex h-11 w-11 items-center justify-center rounded-[12px]"
                      style={{ backgroundColor: feature.tint, color: feature.color }}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-4 font-heading text-[16px] font-bold text-ink">
                      {feature.title}
                    </h3>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-ink-secondary">
                      {feature.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Why Pebble? Section */}
        <section id="why-pebble" className="py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="rounded-[22px] border border-hairline bg-surface p-7 sm:p-10 shadow-soft">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
                <div className="lg:col-span-5">
                  <span className="font-heading text-[12px] font-semibold uppercase tracking-wider text-brand">
                    Why Pebble?
                  </span>
                  <h2 className="mt-2 font-heading text-[26px] sm:text-[30px] font-bold tracking-[-0.025em] text-ink">
                    Built for clarity, speed, and everyday calm.
                  </h2>
                  <p className="mt-3 text-[14.5px] leading-relaxed text-ink-secondary">
                    No noisy feeds or bloated enterprise dashboards. Just your personal space to capture, plan, and follow through.
                  </p>
                  <div className="mt-6">
                    <Link
                      href="/signup"
                      className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-brand px-5 font-heading text-[14px] font-semibold text-white transition-colors hover:bg-brand-hover"
                    >
                      Start your workspace
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>

                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {DIFFERENTIATORS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="rounded-[14px] border border-hairline bg-canvas p-4"
                      >
                        <Icon className="h-4 w-4 text-brand" />
                        <h3 className="mt-2.5 font-heading text-[14.5px] font-bold text-ink">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-[13.5px] leading-relaxed text-ink-secondary">
                          {item.description}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-hairline bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-4 px-4 sm:px-6 py-7">
          <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
            <PebbleLogo size={26} href="/" textClassName="text-[16px]" />
            <span className="text-[13px] text-ink-muted">
              Pebble by TrexaSoft
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 text-[13px] text-ink-secondary">
            <Link href="/privacy" className="hover:text-ink transition-colors">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-ink transition-colors">
              Terms of Service
            </Link>
            <span className="text-ink-muted">
              © 2026 TrexaSoft. All rights reserved.
            </span>
          </div>
        </div>
      </footer>
    </div>
    </LandingAuthGate>
  );
}
