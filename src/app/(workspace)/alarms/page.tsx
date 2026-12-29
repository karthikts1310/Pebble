"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  AlarmClock,
  Bell,
  BellOff,
  Clock,
  Pencil,
  Plus,
  Repeat,
  Search,
  ShieldAlert,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AlarmEditorModal } from "@/components/alarms/AlarmEditorModal";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  ALARM_SOUND_PRESETS,
  DEFAULT_ALARM_SOUND_PRESET,
  formatNextTriggerCountdown,
  loadAlarmsPrefs,
  MAX_ALARM_RETRIES,
  playAlarmSoundPulse,
  saveAlarmsPrefs,
  stopAlarmSound,
  triggerAlarmVibration,
  type AlarmFilterKey,
} from "@/lib/alarms";
import {
  getNativeAlarmPermissions,
  isNativeAndroid,
  openNativeExactAlarmSettings,
  requestNativeAlarmPermissions,
  type NativeAlarmPermissions,
} from "@/lib/native-alarms";
import {
  getNotificationPermissionState,
  requestPushPermissionAndSubscribe,
  type NotificationPermState,
} from "@/lib/push";
import { cn, describeRrule, formatTimeOfDay } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type {
  Alarm,
  DateFormatOption,
  SoundPreset,
  TimeFormatOption,
} from "@/types/database";

const FILTER_TABS: Array<{ id: AlarmFilterKey; label: string }> = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "paused", label: "Paused" },
  { id: "recurring", label: "Recurring" },
  { id: "once", label: "One-time" },
];

function AlarmsPageInner() {
  const searchParams = useSearchParams();
  const userId = useWorkspaceStore((s) => s.userId);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const hydrated = useWorkspaceStore((s) => s.hydrated);
  const urlAlarmId = searchParams.get("alarmId") ?? undefined;

  if (!hydrated) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 animate-pulse">
        <div className="h-9 w-52 rounded-[10px] bg-subtle" />
        <div className="h-11 w-full rounded-[12px] bg-surface border border-hairline" />
        <div className="h-32 rounded-[16px] bg-surface border border-hairline" />
      </div>
    );
  }

  return (
    <AlarmsView
      key={`${userId ?? "anon"}:${activeWorkspaceId ?? "none"}:${urlAlarmId ?? ""}`}
      userId={userId}
      workspaceId={activeWorkspaceId}
      initialAlarmId={urlAlarmId}
    />
  );
}

export default function AlarmsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4 animate-pulse">
          <div className="h-9 w-52 rounded-[10px] bg-subtle" />
          <div className="h-11 w-full rounded-[12px] bg-surface border border-hairline" />
          <div className="h-32 rounded-[16px] bg-surface border border-hairline" />
        </div>
      }
    >
      <AlarmsPageInner />
    </Suspense>
  );
}

function AlarmsView({
  userId,
  workspaceId,
  initialAlarmId,
}: {
  userId: string | null;
  workspaceId: string | null;
  initialAlarmId?: string;
}) {
  const alarms = useWorkspaceStore((s) => s.alarms);
  const profile = useWorkspaceStore((s) => s.profile);
  const toggleAlarm = useWorkspaceStore((s) => s.toggleAlarm);
  const deleteAlarm = useWorkspaceStore((s) => s.deleteAlarm);
  const restoreAlarm = useWorkspaceStore((s) => s.restoreAlarm);

  const initialMatchedAlarm = useMemo(
    () =>
      initialAlarmId
        ? alarms.find((a) => a.id === initialAlarmId) ?? null
        : null,
    [alarms, initialAlarmId]
  );

  const [prefs, setPrefs] = useState(() => {
    const loaded = loadAlarmsPrefs(userId, workspaceId);
    return initialMatchedAlarm ? { ...loaded, filter: "all" as AlarmFilterKey } : loaded;
  });
  const [query, setQuery] = useState("");
  const [editorOpen, setEditorOpen] = useState(() => Boolean(initialMatchedAlarm));
  const [editingAlarm, setEditingAlarm] = useState<Alarm | null>(
    () => initialMatchedAlarm
  );
  const [alarmToDelete, setAlarmToDelete] = useState<Alarm | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [permOverride, setPermOverride] = useState<NotificationPermState | null>(null);
  const [nativePerms, setNativePerms] = useState<NativeAlarmPermissions | null>(null);
  const nativeAndroid = isNativeAndroid();

  useEffect(() => {
    if (!nativeAndroid) return;
    void getNativeAlarmPermissions().then((res) => {
      if (res) setNativePerms(res);
    });
  }, [nativeAndroid]);

  const detectedPerm = useSyncExternalStore<NotificationPermState>(
    () => () => { },
    () => getNotificationPermissionState(),
    () => "default"
  );
  const permState = permOverride ?? detectedPerm;

  const timeFormat = (profile?.time_format ?? "12h") as TimeFormatOption;
  const dateFormat = (profile?.date_format ?? "MMM D, YYYY") as DateFormatOption;
  const timeZone = profile?.timezone || undefined;
  const soundEnabled = profile?.sound_enabled ?? true;

  // Refresh relative countdown labels cleanly every 30s
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      clearInterval(timer);
      stopAlarmSound();
    };
  }, []);

  const updateFilter = (filter: AlarmFilterKey) => {
    const next = { ...prefs, filter };
    setPrefs(next);
    saveAlarmsPrefs(userId, next, workspaceId);
  };

  const counts = useMemo<Record<AlarmFilterKey, number>>(() => {
    let active = 0;
    let paused = 0;
    let recurring = 0;
    let once = 0;
    for (const a of alarms) {
      if (a.is_active) active++;
      else paused++;
      if (a.rrule) recurring++;
      else once++;
    }
    return {
      all: alarms.length,
      active,
      paused,
      recurring,
      once,
    };
  }, [alarms]);

  const nextUpcomingAlarm = useMemo(() => {
    const active = alarms
      .filter((a) => a.is_active && a.next_trigger_at)
      .sort((a, b) => a.next_trigger_at!.localeCompare(b.next_trigger_at!));
    return active[0] ?? null;
  }, [alarms]);

  const filteredAlarms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return alarms.filter((alarm) => {
      if (prefs.filter === "active" && !alarm.is_active) return false;
      if (prefs.filter === "paused" && alarm.is_active) return false;
      if (prefs.filter === "recurring" && !alarm.rrule) return false;
      if (prefs.filter === "once" && alarm.rrule) return false;
      if (!q) return true;
      return (
        alarm.title.toLowerCase().includes(q) ||
        describeRrule(alarm.rrule).toLowerCase().includes(q)
      );
    });
  }, [alarms, prefs.filter, query]);

  const handleEnableNotifications = async () => {
    const res = await requestPushPermissionAndSubscribe();
    setPermOverride(res.permission);
    if (res.permission === "granted") {
      toast.success("Push notifications enabled for Pebble");
    } else if (res.permission === "denied") {
      toast.error("Notifications are blocked in your browser settings.");
    }
  };

  const handleOpenCreate = () => {
    setEditingAlarm(null);
    setEditorOpen(true);
  };

  const handleOpenEdit = (alarm: Alarm) => {
    setEditingAlarm(alarm);
    setEditorOpen(true);
  };

  const handleConfirmDelete = () => {
    if (!alarmToDelete) return;
    const removed = deleteAlarm(alarmToDelete.id);
    setAlarmToDelete(null);
    if (removed) {
      toast.success(`Deleted "${removed.title}"`, {
        action: {
          label: "Undo",
          onClick: () => restoreAlarm(removed),
        },
      });
    }
  };

  const getSoundLabel = (preset: string) =>
    ALARM_SOUND_PRESETS.find((p) => p.id === preset)?.label ?? "Fresh";

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-[24px] font-bold tracking-[-0.02em] text-ink">
            Alarms &amp; Reminders
          </h2>
          <p className="mt-0.5 text-[14px] text-ink-secondary">
            {/* Manage daily routines, recurring schedules, and persistent ring nudges. */}
          </p>
        </div>
        <Button onClick={handleOpenCreate}>
          <Plus className="h-4 w-4" />
          New Alarm
        </Button>
      </div>

      {/* Android Native / Browser Push & Sound Status Notice */}
      {nativeAndroid && nativePerms && (nativePerms.notifications !== "granted" || !nativePerms.exactAlarm) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[16px] border border-brand-tint-mid bg-surface px-4 py-3.5 shadow-xs">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-selected text-brand">
              <Bell className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <p className="font-heading text-[13.5px] font-bold text-ink">
                Allow Android alarm permissions
              </p>
              <p className="text-[12.5px] text-ink-secondary">
                Enable notifications and exact alarms so Pebble rings reliably for 30s even when closed.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {nativePerms.notifications !== "granted" && (
              <Button
                size="sm"
                variant="soft"
                onClick={async () => {
                  const res = await requestNativeAlarmPermissions();
                  if (res) setNativePerms(res);
                }}
              >
                Allow Notifications
              </Button>
            )}
            {!nativePerms.exactAlarm && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void openNativeExactAlarmSettings()}
              >
                Allow Exact Alarms
              </Button>
            )}
          </div>
        </div>
      )}

      {!nativeAndroid && permState === "default" && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[16px] border border-brand-tint-mid bg-surface px-4 py-3.5 shadow-xs">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-selected text-brand">
              <Bell className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <p className="font-heading text-[13.5px] font-bold text-ink">
                Enable background notifications
              </p>
              <p className="text-[12.5px] text-ink-secondary">
                Receive alarm alerts and 5-minute repeat nudges even when Pebble is minimized or closed.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="soft"
            onClick={() => void handleEnableNotifications()}
            className="shrink-0 self-start sm:self-auto"
          >
            Enable Push
          </Button>
        </div>
      )}

      {!nativeAndroid && permState === "denied" && (
        <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldAlert className="h-4.5 w-4.5 shrink-0 text-[#E11D48]" />
            <p className="text-[12.5px] text-[#9F1239]">
              Browser notifications are blocked. In-app alarm rings still work while Pebble is open; allow notifications in site settings for background alerts.
            </p>
          </div>
        </div>
      )}

      {!soundEnabled && (
        <div className="flex items-center justify-between gap-3 rounded-[14px] border border-hairline bg-surface px-4 py-2.5">
          <p className="text-[12.5px] text-ink-secondary">
            Alarm chimes are currently muted in your preferences.
          </p>
          <Link
            href="/settings"
            className="shrink-0 font-heading text-[12.5px] font-semibold text-brand hover:underline"
          >
            Settings
          </Link>
        </div>
      )}

      {/* Next Upcoming Alarm Summary Strip */}
      {nextUpcomingAlarm && (
        <button
          type="button"
          onClick={() => handleOpenEdit(nextUpcomingAlarm)}
          className="flex w-full items-center justify-between gap-3 rounded-[16px] border border-brand-tint-mid bg-selected/55 px-4 py-3.5 text-left transition-colors hover:bg-selected/80 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-brand text-white shadow-xs">
              <AlarmClock className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="font-heading text-[11.5px] font-bold uppercase tracking-wider text-brand">
                Next Alarm ·{" "}
                {formatNextTriggerCountdown(
                  nextUpcomingAlarm,
                  timeFormat,
                  dateFormat,
                  timeZone,
                  nowMs
                )}
              </p>
              <p className="truncate font-heading text-[15px] font-bold text-ink">
                {formatTimeOfDay(nextUpcomingAlarm.time_of_day, timeFormat)} —{" "}
                {nextUpcomingAlarm.title}
              </p>
            </div>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-[11.5px] font-semibold text-ink-secondary border border-hairline shrink-0">
            <Repeat className="h-3 w-3 text-brand" />
            {describeRrule(nextUpcomingAlarm.rrule)}
          </span>
        </button>
      )}

      {/* Filter Tabs + Search */}
      {alarms.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-[12px] border border-hairline bg-surface p-1">
            {FILTER_TABS.map((tab) => {
              const active = prefs.filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => updateFilter(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 font-heading text-[12.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer",
                    active
                      ? "bg-selected text-brand"
                      : "text-ink-secondary hover:bg-subtle hover:text-ink"
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.2 font-mono text-[10.5px] tabular-nums",
                      active ? "bg-surface text-brand" : "bg-canvas text-ink-muted"
                    )}
                  >
                    {counts[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search alarms..."
              aria-label="Search alarms"
              className="h-9 w-full rounded-[10px] border border-hairline bg-surface pl-8 pr-8 text-[13px] text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Empty States or Alarms List */}
      {alarms.length === 0 ? (
        <div className="rounded-[18px] border border-dashed border-hairline bg-surface px-6 py-14 text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#FFFBEB] text-[#F59E0B]">
            <AlarmClock className="h-6 w-6" />
          </span>
          <p className="mt-3 font-heading text-[16px] font-bold text-ink">
            No alarms or reminders yet.
          </p>
          <p className="mt-1 text-[13.5px] text-ink-muted max-w-sm mx-auto">
            Set daily routines, weekday alarms, or custom recurring reminders with snooze and sound presets.
          </p>
          <Button className="mt-5" onClick={handleOpenCreate}>
            <Plus className="h-4 w-4" />
            Create Alarm
          </Button>
        </div>
      ) : filteredAlarms.length === 0 ? (
        <div className="rounded-[18px] border border-dashed border-hairline bg-surface px-6 py-10 text-center space-y-2.5">
          <p className="font-heading text-[15px] font-bold text-ink">
            No matching alarms
          </p>
          <p className="text-[13px] text-ink-muted">
            Try clearing your search or switching the active filter tab.
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setQuery("");
              updateFilter("all");
            }}
          >
            Reset filters
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredAlarms.map((alarm) => {
            const countdown = formatNextTriggerCountdown(
              alarm,
              timeFormat,
              dateFormat,
              timeZone,
              nowMs
            );
            const isRetrying = alarm.is_active && (alarm.retry_count ?? 0) > 0;
            const soundPreset = (alarm.sound_preset as SoundPreset) || DEFAULT_ALARM_SOUND_PRESET;

            return (
              <div
                key={alarm.id}
                onClick={() => handleOpenEdit(alarm)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleOpenEdit(alarm);
                  }
                }}
                className={cn(
                  "group flex items-start sm:items-center justify-between gap-4 rounded-[16px] border bg-surface p-4 sm:p-5 transition-all cursor-pointer",
                  alarm.is_active
                    ? "border-hairline hover:border-border-strong hover:shadow-soft"
                    : "border-hairline/75 bg-surface/75 opacity-85 hover:opacity-100 hover:border-border-strong"
                )}
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <p
                      className={cn(
                        "font-mono text-[24px] font-bold tabular-nums leading-none",
                        alarm.is_active ? "text-ink" : "text-ink-muted"
                      )}
                    >
                      {formatTimeOfDay(alarm.time_of_day, timeFormat)}
                    </p>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-heading text-[11px] font-semibold",
                        isRetrying
                          ? "bg-[#FFFBEB] text-[#D97706] border border-[#FDE68A]"
                          : alarm.is_active
                            ? "bg-selected text-brand"
                            : "bg-subtle text-ink-muted"
                      )}
                    >
                      <Clock className="h-3 w-3" />
                      {isRetrying
                        ? `Retry ${alarm.retry_count}/${MAX_ALARM_RETRIES} · ${countdown}`
                        : countdown}
                    </span>
                  </div>

                  <p
                    className={cn(
                      "truncate font-heading text-[15px] font-semibold",
                      alarm.is_active ? "text-ink" : "text-ink-secondary"
                    )}
                  >
                    {alarm.title}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-ink-secondary">
                    <span className="inline-flex items-center gap-1 rounded-[7px] bg-canvas border border-hairline px-2 py-0.5">
                      <Repeat className="h-3 w-3 text-brand" />
                      {describeRrule(alarm.rrule)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-[7px] bg-canvas border border-hairline px-2 py-0.5">
                      <Volume2 className="h-3 w-3 text-ink-muted" />
                      {getSoundLabel(soundPreset)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-[7px] bg-canvas border border-hairline px-2 py-0.5 font-mono tabular-nums">
                      {alarm.snooze_minutes}m snooze
                    </span>
                    {(alarm.repeat_interval_mins ?? 0) > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-[7px] bg-canvas border border-hairline px-2 py-0.5">
                        +{alarm.repeat_interval_mins}m retry
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-[7px] bg-canvas border border-hairline px-2 py-0.5 text-ink-muted">
                        <BellOff className="h-3 w-3" />
                        Ring once
                      </span>
                    )}
                  </div>
                </div>

                {/* Card controls */}
                <div
                  className="flex items-center gap-1.5 sm:gap-2 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      playAlarmSoundPulse(soundPreset, { previewMs: 8000 });
                      triggerAlarmVibration(soundPreset);
                    }}
                    title="Preview alarm tone"
                    aria-label={`Preview tone for ${alarm.title}`}
                    className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-subtle hover:text-brand cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(alarm)}
                    title="Edit alarm"
                    aria-label={`Edit ${alarm.title}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={alarm.is_active}
                    aria-label={`Toggle ${alarm.title}`}
                    onClick={() => toggleAlarm(alarm.id)}
                    className={cn(
                      "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer mx-0.5",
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
                    onClick={() => setAlarmToDelete(alarm)}
                    aria-label={`Delete ${alarm.title}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-[#FFF1F2] hover:text-[#E11D48] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AlarmEditorModal
        open={editorOpen}
        alarm={editingAlarm}
        onClose={() => {
          setEditorOpen(false);
          setEditingAlarm(null);
          if (initialAlarmId && typeof window !== "undefined") {
            window.history.replaceState(null, "", "/alarms");
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(alarmToDelete)}
        title="Delete this alarm?"
        description={
          alarmToDelete
            ? `"${alarmToDelete.title}" will be removed from your schedule.`
            : "This alarm will be removed."
        }
        confirmLabel="Delete Alarm"
        onConfirm={handleConfirmDelete}
        onCancel={() => setAlarmToDelete(null)}
      />
    </div>
  );
}
