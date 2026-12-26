"use client";

import { useState, useSyncExternalStore } from "react";
import { AlarmClock, Bell, BellOff, Check, Clock, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import {
  getNotificationPermissionState,
  requestPushPermissionAndSubscribe,
  type NotificationPermState,
} from "@/lib/push";
import { formatReminderOffsetOption } from "@/lib/todos";
import { buildDateTimeIso, cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type { ReminderType, TimeFormatOption } from "@/types/database";

function getCurrentEpochMs(): number {
  return Date.now();
}

interface ReminderControlProps {
  reminderType: ReminderType;
  offsetMins: number;
  dateStr?: string;
  timeStr: string;
  context?: "todo" | "event";
  onChangeType: (next: ReminderType) => void;
  onChangeOffset: (mins: number) => void;
}

export function ReminderControl({
  reminderType,
  offsetMins,
  dateStr,
  timeStr,
  context = "todo",
  onChangeType,
  onChangeOffset,
}: ReminderControlProps) {
  const timeFormat = (useWorkspaceStore((s) => s.profile?.time_format) ??
    "12h") as TimeFormatOption;

  const [nowRef, setNowRef] = useState(getCurrentEpochMs);
  const [permOverride, setPermOverride] = useState<NotificationPermState | null>(null);
  const detectedPerm = useSyncExternalStore<NotificationPermState>(
    () => () => {},
    () => getNotificationPermissionState(),
    () => "default"
  );
  const perm = permOverride ?? detectedPerm;

  const ensurePermission = async () => {
    const res = await requestPushPermissionAndSubscribe();
    setPermOverride(res.permission);
    if (res.permission === "granted") {
      toast.success("Notifications enabled for Pebble");
    } else if (res.permission === "denied") {
      toast.error(
        "Notifications are blocked by your browser. Allow notifications in site settings to receive push alerts."
      );
    }
  };

  const handleSelectType = (next: ReminderType) => {
    setNowRef(getCurrentEpochMs());
    onChangeType(next);
    if (next !== "none" && perm === "default") {
      void ensurePermission();
    }
  };

  const triggerPassed = (() => {
    if (!dateStr || reminderType === "none") return false;
    const dueMs = new Date(buildDateTimeIso(dateStr, timeStr || undefined)).getTime();
    if (Number.isNaN(dueMs)) return false;
    return dueMs - offsetMins * 60_000 < nowRef - 60_000;
  })();

  return (
    <div className="space-y-2.5 rounded-[12px] border border-hairline bg-canvas p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-heading text-[12px] font-semibold text-ink-secondary">
          Reminder Mode
        </p>
        {reminderType !== "none" && (
          <>
            {perm === "granted" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF3] px-2 py-0.5 text-[10.5px] font-semibold text-[#047857]">
                <Check className="h-2.5 w-2.5 stroke-[3]" />
                Push active
              </span>
            )}
            {perm === "default" && (
              <button
                type="button"
                onClick={() => void ensurePermission()}
                className="inline-flex items-center gap-1 rounded-full bg-selected px-2.5 py-0.5 font-heading text-[10.5px] font-semibold text-brand hover:bg-[#E1D4FD] cursor-pointer"
              >
                <Bell className="h-2.5 w-2.5" />
                Allow notifications
              </button>
            )}
            {perm === "denied" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1F2] px-2 py-0.5 text-[10.5px] font-semibold text-[#E11D48]">
                <ShieldAlert className="h-2.5 w-2.5" />
                Blocked in browser
              </span>
            )}
          </>
        )}
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {[
          { id: "none" as const, label: "Silent", icon: BellOff },
          { id: "push" as const, label: "Push", icon: Bell },
          { id: "alarm" as const, label: "Alarm", icon: AlarmClock },
        ].map((opt) => {
          const Icon = opt.icon;
          const active = reminderType === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectType(opt.id)}
              className={cn(
                "inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] border font-heading text-[12px] font-semibold transition-colors cursor-pointer",
                active
                  ? "border-brand-tint-mid bg-surface text-brand shadow-xs"
                  : "border-transparent text-ink-secondary hover:bg-subtle"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {opt.label}
            </button>
          );
        })}
      </div>

      {reminderType !== "none" && (
        <div className="space-y-1.5">
          <select
            value={offsetMins}
            onChange={(e) => {
              setNowRef(getCurrentEpochMs());
              onChangeOffset(Number(e.target.value));
            }}
            aria-label="Reminder trigger time"
            className="h-9 w-full rounded-[9px] border border-hairline bg-surface px-3 text-[12.5px] text-ink focus:border-brand focus:outline-none"
          >
            {[0, 10, 30, 60].map((mins) => (
              <option key={mins} value={mins}>
                {formatReminderOffsetOption(mins, timeStr, timeFormat, context)}
              </option>
            ))}
          </select>

          {!timeStr && (
            <p className="flex items-start gap-1.5 text-[11px] leading-snug text-ink-muted">
              <Clock className="h-3 w-3 shrink-0 mt-0.5 text-brand" />
              <span>
                {context === "event"
                  ? "All-day event — Pebble triggers reminders at 9:00 AM by default. Turn off All-day above to set an exact clock time."
                  : "No due time chosen — Pebble triggers reminders at 9:00 AM by default. Set a due time above to customize the exact clock time."}
              </span>
            </p>
          )}

          {triggerPassed && (
            <p className="flex items-start gap-1.5 text-[11px] leading-snug font-medium text-[#D97706]">
              <ShieldAlert className="h-3 w-3 shrink-0 mt-0.5" />
              <span>
                This reminder time has already passed. Pick a later time or choose Tomorrow to
                receive an alert.
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
