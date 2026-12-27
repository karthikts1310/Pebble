import Link from "next/link";
import {
  AlarmClock,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  CheckSquare,
  FileText,
  Layers,
  Mic,
  Search,
  Smartphone,
  Sparkles,
  Zap,
} from "lucide-react";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { HeroPreview } from "@/components/landing/HeroPreview";
import { AndroidDownloadButton } from "@/components/landing/AndroidDownloadButton";
import { PebbleLogo } from "@/components/brand/PebbleLogo";
import { LandingAuthGate } from "@/components/landing/LandingAuthGate";

const FEATURES = [
  {
    title: "Notes & Pages",
    description:
      "Write in multi-page notebooks with rich formatting, slash commands, checklists, and one-click task promotion.",
    icon: FileText,
    tint: "#ECE5FE",
    color: "#580CF1",
  },
  {
    title: "Smart To-Dos",
    description:
      "Organize tasks into custom groups with priorities, recurring rules, and silent, push, or alarm alerts.",
    icon: CheckSquare,
    tint: "#ECFDF3",
    color: "#12B76A",
  },
  {
    title: "Monthly Calendar",
    description:
      "View events, due tasks, and scheduled alarms on one clean grid with an interactive day agenda.",
    icon: CalendarDays,
    tint: "#F0F9FF",
    color: "#0EA5E9",
  },
  {
    title: "Persistent Alarms",
    description:
      "Set daily, weekly, or custom recurring alarms with Modern Reminder tones, snooze, and missed-ring retry.",
    icon: AlarmClock,
    tint: "#FFFBEB",
    color: "#F59E0B",
  },
  {
    title: "Pebble Command",
    description:
      "Capture notes, schedule events, or check your day using natural text or voice — with instant undo.",
    icon: Sparkles,
    tint: "#F3E8FF",
    color: "#7C3AED",
  },
  {
    title: "Home & Instant Search",
    description:
      "Start each morning with your live timeline, pinned notes, and fast Ctrl+K search across everything.",
    icon: Search,
    tint: "#FFF1F2",
    color: "#E11D48",
  },
];

const DIFFERENTIATORS = [
  {
    title: "Zero-lag local-first speed",
    description:
      "Every keystroke and toggle saves locally first, so switching pages or checking tasks never waits on a server.",
    icon: Zap,
  },
  {
    title: "Offline ready, always in sync",
    description:
      "Capture notes and manage tasks without internet; changes sync cleanly across Web and Android once online.",
    icon: Layers,
  },
  {
    title: "Calm, strictly light workspace",
    description:
      "A focused Tactile Violet & Paper design with zero noisy feeds, popups, or bloated enterprise clutter.",
    icon: CheckCircle2,
  },
  {
    title: "One connected personal space",
    description:
      "Notes, tasks, calendar events, alarms, and voice commands stay privately isolated to your account.",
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
                  Write multi-page notes, track smart to-dos, plan your calendar,
                  and set reliable alarms — all connected with built-in voice &amp;
                  text command.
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

                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-ink-muted">
                  <span>Light-only · Offline-first · Web &amp; Android</span>
                  <span aria-hidden="true" className="text-border-strong">
                    ·
                  </span>
                  <AndroidDownloadButton
                    variant="inline"
                    label="Download Android APK"
                  />
                </div>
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
                  Six focused tools designed to work calmly together every day.
                </p>
              </div>

              <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {FEATURES.map((feature) => {
                  const Icon = feature.icon;
                  return (
                    <div
                      key={feature.title}
                      className="flex flex-col rounded-[16px] border border-hairline bg-surface p-5 transition-colors hover:border-border-strong"
                    >
                      <span
                        className="inline-flex h-11 w-11 items-center justify-center rounded-[12px]"
                        style={{
                          backgroundColor: feature.tint,
                          color: feature.color,
                        }}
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

          {/* Connected Workflow Spotlight */}
          <section className="py-16 sm:py-20">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="max-w-xl">
                <span className="font-heading text-[12px] font-semibold uppercase tracking-wider text-brand">
                  Connected Flow
                </span>
                <h2 className="mt-2 font-heading text-[26px] sm:text-[32px] font-bold tracking-[-0.025em] text-ink">
                  Capture once, follow through everywhere
                </h2>
                <p className="mt-2.5 text-[15px] leading-relaxed text-ink-secondary">
                  Your notes, tasks, and voice commands stay linked so nothing
                  slips between tools.
                </p>
              </div>

              <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Spotlight 1: Inline Checklist to To-Do */}
                <div className="rounded-[20px] border border-hairline bg-surface p-6 sm:p-7 shadow-soft flex flex-col justify-between gap-6">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-selected px-2.5 py-1 font-heading text-[11.5px] font-semibold text-brand">
                      <CheckSquare className="h-3.5 w-3.5" />
                      Notes to To-Do
                    </span>
                    <h3 className="mt-3 font-heading text-[19px] font-bold text-ink">
                      Turn any note checklist into a scheduled task
                    </h3>
                    <p className="mt-2 text-[14px] leading-relaxed text-ink-secondary">
                      Promote any line inside a note page to your To-Do list with
                      a due date, priority, and push or alarm reminder — both stay
                      synced automatically.
                    </p>
                  </div>

                  <div className="rounded-[14px] border border-hairline bg-canvas p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 rounded-[10px] border border-hairline bg-surface px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border border-border-strong bg-white" />
                        <span className="truncate text-[13px] font-medium text-ink">
                          Send project deck to client
                        </span>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#FFFBEB] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#D97706] tabular-nums">
                        Today · 4:00 PM
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-1 text-[11.5px] text-ink-muted">
                      <span>Linked to Product Roadmap · Overview</span>
                      <span className="font-heading font-semibold text-brand">
                        Alarm active
                      </span>
                    </div>
                  </div>
                </div>

                {/* Spotlight 2: Pebble Command */}
                <div className="rounded-[20px] border border-hairline bg-surface p-6 sm:p-7 shadow-soft flex flex-col justify-between gap-6">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F3E8FF] px-2.5 py-1 font-heading text-[11.5px] font-semibold text-[#7C3AED]">
                      <Mic className="h-3.5 w-3.5" />
                      Pebble Command
                    </span>
                    <h3 className="mt-3 font-heading text-[19px] font-bold text-ink">
                      Speak or type to organize your day
                    </h3>
                    <p className="mt-2 text-[14px] leading-relaxed text-ink-secondary">
                      Use plain language or voice from any screen to jot down
                      notes, create recurring alarms, reschedule tasks, or ask what
                      is on your calendar.
                    </p>
                  </div>

                  <div className="rounded-[14px] border border-hairline bg-canvas p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-3 rounded-[10px] border border-hairline bg-surface px-3.5 py-2.5">
                      <span className="truncate text-[13px] text-ink">
                        &ldquo;Team sync Friday at 10 AM with reminder&rdquo;
                      </span>
                      <span className="shrink-0 rounded-full bg-[#F0F9FF] px-2.5 py-0.5 font-heading text-[10.5px] font-semibold text-[#0284C7]">
                        Event added
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-[10px] border border-hairline bg-surface px-3.5 py-2.5">
                      <span className="truncate text-[13px] text-ink">
                        &ldquo;Note: pack charger and passport&rdquo;
                      </span>
                      <span className="shrink-0 rounded-full bg-[#ECFDF3] px-2.5 py-0.5 font-heading text-[10.5px] font-semibold text-[#12B76A]">
                        Saved to Notebook
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Mobile App Download Section */}
          <section
            id="mobile-app"
            className="border-t border-hairline bg-surface/65 py-16 sm:py-20"
          >
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="rounded-[22px] border border-hairline bg-surface p-7 sm:p-10 shadow-soft">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                  <div className="lg:col-span-7">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-tint-mid bg-selected px-3 py-1 font-heading text-[12px] font-semibold text-brand">
                      <Smartphone className="h-3.5 w-3.5" />
                      Pebble for Android
                    </span>
                    <h2 className="mt-3 font-heading text-[26px] sm:text-[32px] font-bold tracking-[-0.025em] text-ink">
                      Take Pebble with you on Android.
                    </h2>
                    <p className="mt-3 max-w-[540px] text-[15px] leading-relaxed text-ink-secondary">
                      Install the native Android app for offline-first speed and
                      reliable exact alarms that ring even when your phone is
                      locked or the app is closed.
                    </p>

                    <ul className="mt-5 space-y-2.5 text-[14px] text-ink-secondary">
                      <li className="flex items-center gap-2.5">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#ECFDF3] text-[#12B76A]">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                        <span>
                          Native 30-second exact alarms with lockscreen Snooze &amp;
                          Dismiss
                        </span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#ECFDF3] text-[#12B76A]">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                        <span>
                          Instant offline capture with seamless Web &amp; mobile
                          account sync
                        </span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#ECFDF3] text-[#12B76A]">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                        <span>
                          Full Notes, To-Dos, Calendar, Alarms, and Voice Command
                        </span>
                      </li>
                    </ul>

                    <div className="mt-7 flex flex-col sm:flex-row sm:items-center gap-3">
                      <AndroidDownloadButton
                        variant="primary"
                        label="Download Android APK"
                      />
                      <span className="text-[12.5px] text-ink-muted">
                        Direct APK download via GitHub Releases · Free
                      </span>
                    </div>
                  </div>

                  {/* Compact Mobile Preview Card */}
                  <div className="lg:col-span-5">
                    <div className="mx-auto max-w-[320px] rounded-[24px] border border-hairline bg-canvas p-4 shadow-pebble space-y-3">
                      <div className="flex items-center justify-between px-1">
                        <span className="font-mono text-[11px] font-semibold text-ink-muted tabular-nums">
                          08:00 AM
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface border border-hairline px-2 py-0.5 text-[10.5px] font-medium text-ink-secondary">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#12B76A]" />
                          Synced
                        </span>
                      </div>

                      <div className="rounded-[18px] border border-brand-tint-mid bg-surface p-4 text-center space-y-3">
                        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-gradient text-white shadow-fab">
                          <Bell className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="font-heading text-[10.5px] font-bold uppercase tracking-wider text-brand">
                            Alarm Ringing
                          </p>
                          <p className="mt-0.5 font-heading text-[16px] font-bold text-ink">
                            Morning Focus Routine
                          </p>
                          <p className="mt-0.5 text-[11.5px] text-ink-muted">
                            Daily · Modern Reminder
                          </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <span className="rounded-[9px] border border-hairline bg-canvas py-1.5 font-heading text-[11.5px] font-semibold text-ink-secondary">
                            Snooze 10m
                          </span>
                          <span className="rounded-[9px] bg-brand py-1.5 font-heading text-[11.5px] font-semibold text-white">
                            Dismiss
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between rounded-[12px] border border-hairline bg-surface px-3 py-2 text-[11.5px]">
                        <span className="font-medium text-ink">
                          3 tasks due today
                        </span>
                        <span className="font-heading font-semibold text-brand">
                          Open
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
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
                      No noisy feeds or bloated enterprise dashboards. Just your
                      personal space to capture, plan, and follow through.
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
              <Link
                href="/privacy"
                className="hover:text-ink transition-colors"
              >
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
