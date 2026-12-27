"use client";

import { Bell, CalendarDays, Check, FileText, Mic, Pin, Sparkles } from "lucide-react";

const MINI_DAYS = [
  { d: 14, active: false },
  { d: 15, active: false },
  { d: 16, active: false },
  { d: 17, active: false },
  { d: 18, active: false, dot: "#0EA5E9" },
  { d: 19, active: false },
  { d: 20, active: false },
  { d: 21, active: true, dot: "#580CF1" },
  { d: 22, active: false, dot: "#F59E0B" },
  { d: 23, active: false },
  { d: 24, active: false, dot: "#0EA5E9" },
  { d: 25, active: false },
  { d: 26, active: false },
  { d: 27, active: false },
];

export function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[560px]">
      {/* Subtle lavender ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-4 rounded-[36px] opacity-80 blur-2xl"
        style={{
          background:
            "radial-gradient(circle at 30% 25%, rgba(155,27,251,0.14), transparent 55%), radial-gradient(circle at 75% 80%, rgba(88,12,241,0.12), transparent 55%)",
        }}
      />

      <div className="relative space-y-3.5">
        {/* Main Notes Card */}
        <div className="rounded-[20px] border border-hairline bg-white p-5 sm:p-6 shadow-pebble">
          <div className="flex items-center justify-between gap-3 border-b border-hairline pb-3.5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] bg-selected text-brand">
                <FileText className="h-4 w-4" />
              </span>
              <div>
                <p className="font-heading text-[14px] font-bold text-ink leading-tight">
                  Product Roadmap
                </p>
                <p className="text-[11.5px] text-ink-muted">Edited just now</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-subtle px-2.5 py-1 text-[11px] font-medium text-ink-secondary">
              <Pin className="h-3 w-3 text-brand" />
              Pinned
            </span>
          </div>

          {/* Section pills */}
          <div className="mt-3.5 flex items-center gap-1.5">
            <span className="rounded-full bg-selected px-3 py-1 font-heading text-[11.5px] font-semibold text-brand">
              Overview
            </span>
            <span className="rounded-full bg-subtle px-3 py-1 font-heading text-[11.5px] font-medium text-ink-secondary">
              Ideas
            </span>
            <span className="rounded-full bg-subtle px-3 py-1 font-heading text-[11.5px] font-medium text-ink-secondary">
              Launch
            </span>
          </div>

          {/* Sample note content */}
          <div className="mt-4 space-y-2.5">
            <p className="text-[13.5px] leading-relaxed text-ink-secondary">
              Keep Pebble fast, calm, and distraction-free across Web and Android.
            </p>
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] bg-brand text-white">
                  <Check className="h-3 w-3 stroke-[2.75]" />
                </span>
                <span className="text-[13px] text-ink-muted line-through">
                  Finalize visual tokens &amp; light palette
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border border-border-strong bg-white" />
                  <span className="truncate text-[13px] font-medium text-ink">
                    Draft onboarding welcome notes
                  </span>
                </div>
                <span className="shrink-0 rounded-full bg-selected px-2 py-0.5 font-heading text-[10px] font-semibold text-brand">
                  In To-Do
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border border-border-strong bg-white" />
                <span className="text-[13px] font-medium text-ink">
                  Review weekly goals
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Clean Non-Overlapping Secondary Row: To-Do + Mini Calendar */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-stretch">
          {/* To-Do Card */}
          <div className="sm:col-span-5 rounded-[18px] border border-hairline bg-white p-4 shadow-soft flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="font-heading text-[12.5px] font-bold text-ink">
                  Today&apos;s To-Do
                </span>
                <span className="rounded-full bg-[#ECFDF3] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#12B76A] tabular-nums">
                  1/3
                </span>
              </div>
              <div className="space-y-2.5 text-[12.5px]">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#12B76A] text-white">
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                  <span className="truncate text-ink-muted line-through">Morning walk</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-4 w-4 shrink-0 rounded-full border-[1.5px] border-[#E11D48]" />
                  <span className="truncate font-medium text-ink">Finish project doc</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-4 w-4 shrink-0 rounded-full border-[1.5px] border-[#F59E0B]" />
                  <span className="truncate font-medium text-ink">Plan next week</span>
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-1.5 rounded-[9px] bg-canvas px-2.5 py-1.5 text-[11px] font-medium text-ink-secondary">
              <span className="h-1.5 w-1.5 rounded-full bg-brand" />
              Synced across devices
            </div>
          </div>

          {/* Calendar & Reminder Card */}
          <div className="sm:col-span-7 rounded-[18px] border border-hairline bg-white p-4 shadow-soft flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="inline-flex items-center gap-1.5 font-heading text-[12.5px] font-bold text-ink">
                  <CalendarDays className="h-3.5 w-3.5 text-brand" />
                  December 2026
                </span>
                <span className="text-[11px] text-ink-muted">Today</span>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-ink-muted mb-1">
                {["S", "M", "T", "W", "T", "F", "S"].map((w, i) => (
                  <span key={i}>{w}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {MINI_DAYS.map((day) => (
                  <div
                    key={day.d}
                    className={`relative mx-auto flex h-6 w-6 items-center justify-center rounded-full font-mono text-[10.5px] tabular-nums ${
                      day.active
                        ? "bg-brand font-semibold text-white"
                        : "text-ink-secondary"
                    }`}
                  >
                    {day.d}
                    {day.dot && !day.active && (
                      <span
                        className="absolute bottom-0.5 h-1 w-1 rounded-full"
                        style={{ backgroundColor: day.dot }}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2 rounded-[10px] bg-subtle px-2.5 py-2">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] bg-white text-brand shadow-xs">
                <Bell className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[11.5px] font-semibold text-ink">Weekly Review</p>
                <p className="font-mono text-[10px] text-ink-muted tabular-nums">
                  05:00 PM · Modern Reminder
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Compact Pebble Command Bar */}
        <div className="flex items-center justify-between gap-3 rounded-[15px] border border-hairline bg-white px-4 py-2.5 shadow-soft">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-white">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <p className="truncate text-[12.5px] text-ink-secondary">
              &ldquo;Remind me to stretch daily at 8 AM&rdquo;
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-subtle text-ink-secondary">
              <Mic className="h-3 w-3" />
            </span>
            <span className="rounded-full bg-[#ECFDF3] px-2.5 py-0.5 font-heading text-[10.5px] font-semibold text-[#12B76A]">
              Alarm set
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
