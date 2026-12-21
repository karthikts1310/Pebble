"use client";

import { AlarmClock, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useWorkspaceStore } from "@/store/workspace";
import { cn, describeRrule, formatTimeOfDay } from "@/lib/utils";
import type { TimeFormatOption } from "@/types/database";

export default function AlarmsPage() {
  const alarms = useWorkspaceStore((s) => s.alarms);
  const profile = useWorkspaceStore((s) => s.profile);
  const toggleAlarm = useWorkspaceStore((s) => s.toggleAlarm);
  const deleteAlarm = useWorkspaceStore((s) => s.deleteAlarm);
  const openQuickCapture = useWorkspaceStore((s) => s.openQuickCapture);

  const timeFormat = (profile?.time_format ?? "12h") as TimeFormatOption;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-[24px] font-bold tracking-[-0.02em] text-ink">
            Alarms &amp; Reminders
          </h2>
          <p className="mt-0.5 text-[14px] text-ink-secondary">
            Manage daily routines and recurring reminders. Custom recurrence builder &amp; Web Push arrive in Phase B.
          </p>
        </div>
        <Button onClick={() => openQuickCapture("reminder")}>
          <Plus className="h-4 w-4" />
          New Reminder
        </Button>
      </div>

      {alarms.length === 0 ? (
        <div className="rounded-[18px] border border-dashed border-hairline bg-surface px-6 py-14 text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#FFFBEB] text-[#F59E0B]">
            <AlarmClock className="h-6 w-6" />
          </span>
          <p className="mt-3 font-heading text-[16px] font-bold text-ink">
            No reminders yet.
          </p>
          <p className="mt-1 text-[13.5px] text-ink-muted">
            Create one whenever you need a gentle nudge.
          </p>
          <Button className="mt-5" onClick={() => openQuickCapture("reminder")}>
            <Plus className="h-4 w-4" />
            Create Reminder
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {alarms.map((alarm) => (
            <div
              key={alarm.id}
              className="flex items-center justify-between gap-4 rounded-[16px] border border-hairline bg-surface p-4 sm:p-5"
            >
              <div className="min-w-0">
                <p
                  className={cn(
                    "font-mono text-[22px] font-bold tabular-nums leading-tight",
                    alarm.is_active ? "text-ink" : "text-ink-muted"
                  )}
                >
                  {formatTimeOfDay(alarm.time_of_day, timeFormat)}
                </p>
                <p className="mt-0.5 truncate font-heading text-[14.5px] font-semibold text-ink">
                  {alarm.title}
                </p>
                <p className="text-[12.5px] text-ink-muted">{describeRrule(alarm.rrule)}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  role="switch"
                  aria-checked={alarm.is_active}
                  onClick={() => toggleAlarm(alarm.id)}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer",
                    alarm.is_active ? "bg-brand" : "bg-[#D9D4E8]"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform mt-0.5",
                      alarm.is_active ? "translate-x-[22px]" : "translate-x-0.5"
                    )}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => deleteAlarm(alarm.id)}
                  aria-label="Delete reminder"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[9px] text-ink-muted hover:bg-[#FFF1F2] hover:text-[#E11D48] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
