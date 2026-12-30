"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlarmClock,
  Bell,
  Check,
  Repeat,
  ShieldAlert,
  Square,
  Trash2,
  Vibrate,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AndroidAlarmPermissionBanner } from "@/components/alarms/AndroidAlarmPermissionBanner";
import { RecurrenceControl } from "@/components/todos/RecurrenceControl";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  ALARM_SOUND_PRESETS,
  computeNextAlarmTriggerAt,
  DEFAULT_ALARM_REPEAT_INTERVAL_MINS,
  DEFAULT_ALARM_SOUND_PRESET,
  extractTimeInput,
  REPEAT_INTERVAL_OPTIONS,
  SNOOZE_PRESET_OPTIONS,
} from "@/lib/alarms";
import {
  isNativeAndroid,
  previewAlarmTone,
  setNativeAudioPrefs,
  stopAlarmPreview,
} from "@/lib/native-alarms";
import {
  getNotificationPermissionState,
  requestPushPermissionAndSubscribe,
  type NotificationPermState,
} from "@/lib/push";
import { getDateInputOffset } from "@/lib/todos";
import { cn, formatDateByPref, formatTimeByPref, getLocalDateKey } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type {
  Alarm,
  DateFormatOption,
  SoundPreset,
  TimeFormatOption,
} from "@/types/database";

export interface AlarmEditorModalProps {
  open: boolean;
  onClose: () => void;
  alarm?: Alarm | null;
}

export function AlarmEditorModal({
  open,
  onClose,
  alarm = null,
}: AlarmEditorModalProps) {
  if (!open) return null;
  return (
    <AlarmEditorDialog
      key={alarm?.id ?? "new-alarm"}
      alarm={alarm}
      onClose={onClose}
    />
  );
}

function AlarmEditorDialog({
  alarm,
  onClose,
}: {
  alarm: Alarm | null;
  onClose: () => void;
}) {
  const profile = useWorkspaceStore((s) => s.profile);
  const updateProfile = useWorkspaceStore((s) => s.updateProfile);
  const createAlarm = useWorkspaceStore((s) => s.createAlarm);
  const updateAlarm = useWorkspaceStore((s) => s.updateAlarm);
  const deleteAlarm = useWorkspaceStore((s) => s.deleteAlarm);
  const restoreAlarm = useWorkspaceStore((s) => s.restoreAlarm);

  const tz = alarm?.timezone || profile?.timezone || undefined;
  const timeFormat = (profile?.time_format ?? "12h") as TimeFormatOption;
  const dateFormat = (profile?.date_format ?? "MMM D, YYYY") as DateFormatOption;
  const soundEnabled = profile?.sound_enabled ?? true;
  const vibrationEnabled = profile?.vibration_enabled ?? true;
  const nativeAndroid = isNativeAndroid();
  const isEdit = Boolean(alarm);

  const initialOneTimeDate = useMemo(() => {
    if (alarm && !alarm.rrule && alarm.next_trigger_at) {
      const d = new Date(alarm.next_trigger_at);
      if (!Number.isNaN(d.getTime())) {
        return getLocalDateKey(d, tz);
      }
    }
    return "";
  }, [alarm, tz]);

  const [title, setTitle] = useState(alarm ? alarm.title : "");
  const [timeOfDay, setTimeOfDay] = useState(
    alarm ? extractTimeInput(alarm.time_of_day) : "07:00"
  );
  const [rrule, setRrule] = useState<string | null>(alarm ? alarm.rrule : "FREQ=DAILY");
  const [oneTimeDate, setOneTimeDate] = useState<string>(initialOneTimeDate);
  const [soundPreset, setSoundPreset] = useState<SoundPreset>(
    alarm ? ((alarm.sound_preset as SoundPreset) || DEFAULT_ALARM_SOUND_PRESET) : DEFAULT_ALARM_SOUND_PRESET
  );
  const [snoozeMinutes, setSnoozeMinutes] = useState(
    alarm ? alarm.snooze_minutes : 10
  );
  const [repeatIntervalMins, setRepeatIntervalMins] = useState(
    alarm
      ? alarm.repeat_interval_mins ?? DEFAULT_ALARM_REPEAT_INTERVAL_MINS
      : DEFAULT_ALARM_REPEAT_INTERVAL_MINS
  );
  const [isActive, setIsActive] = useState(alarm ? alarm.is_active : true);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);

  const [permState, setPermState] = useState<NotificationPermState>(() =>
    getNotificationPermissionState()
  );

  const titleRef = useRef<HTMLInputElement | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewSeqRef = useRef(0);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 640) {
      titleRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirmDeleteOpen) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, confirmDeleteOpen]);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
      void stopAlarmPreview();
    };
  }, []);

  const nextPreviewIso = useMemo(() => {
    if (!isActive) return null;
    return computeNextAlarmTriggerAt({
      timeOfDay,
      rrule,
      timezone: tz,
      oneTimeDate: rrule ? null : oneTimeDate || null,
    });
  }, [isActive, timeOfDay, rrule, tz, oneTimeDate]);

  const nextPreviewLabel = useMemo(() => {
    if (!isActive) return "Alarm will be saved as paused";
    if (!nextPreviewIso) return "";
    const d = new Date(nextPreviewIso);
    return `Next ring: ${formatDateByPref(d, dateFormat, tz)} at ${formatTimeByPref(
      d,
      timeFormat,
      tz
    )}`;
  }, [isActive, nextPreviewIso, dateFormat, timeFormat, tz]);

  const handleEnableNotifications = async () => {
    const res = await requestPushPermissionAndSubscribe();
    setPermState(res.permission);
    if (res.permission === "granted") {
      toast.success("Notifications enabled for Pebble");
    } else if (res.permission === "denied") {
      toast.error("Notifications are blocked in browser settings");
    }
  };

  const handleStopPreview = () => {
    previewSeqRef.current += 1;
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    setIsPreviewing(false);
    void stopAlarmPreview();
  };

  const handlePreviewSound = async (preset: SoundPreset, vibrateOverride?: boolean) => {
    const shouldVibrate = vibrateOverride ?? vibrationEnabled;
    const seq = ++previewSeqRef.current;
    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    setIsPreviewing(preset !== "vibrate");
    const res = await previewAlarmTone(preset, {
      vibrate: shouldVibrate,
      durationMs: 8000,
    });
    if (seq !== previewSeqRef.current) return;

    if (res.alarmVolumeZero && preset !== "vibrate") {
      toast.info("Device Alarm volume is muted — turn up Alarm volume to hear the tone.");
    }
    if (preset !== "vibrate") {
      previewTimerRef.current = setTimeout(() => {
        if (seq === previewSeqRef.current) {
          setIsPreviewing(false);
        }
      }, 8000);
    } else {
      setIsPreviewing(false);
    }
  };

  const handleToggleVibrationPref = () => {
    const next = !vibrationEnabled;
    void updateProfile({ vibration_enabled: next });
    void setNativeAudioPrefs({ soundEnabled, vibrationEnabled: next });
    if (next) {
      void previewAlarmTone("vibrate", { vibrate: true, durationMs: 800 });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    handleStopPreview();

    if (isEdit && alarm) {
      updateAlarm(alarm.id, {
        title: clean,
        time_of_day: timeOfDay,
        timezone: profile?.timezone || alarm.timezone,
        rrule,
        oneTimeDate: rrule ? null : oneTimeDate || null,
        sound_preset: soundPreset,
        snooze_minutes: snoozeMinutes,
        repeat_interval_mins: repeatIntervalMins,
        is_active: isActive,
      });
      toast.success("Alarm updated");
      onClose();
      return;
    }

    createAlarm({
      title: clean,
      timeOfDay,
      rrule,
      oneTimeDate: rrule ? null : oneTimeDate || null,
      soundPreset,
      snoozeMinutes,
      repeatIntervalMins,
      isActive,
    });
    toast.success("Alarm created");
    onClose();
  };

  const handleConfirmDelete = () => {
    if (!alarm) return;
    const removed = deleteAlarm(alarm.id);
    setConfirmDeleteOpen(false);
    onClose();
    if (removed) {
      toast.success(`Deleted "${removed.title}"`, {
        action: {
          label: "Undo",
          onClick: () => restoreAlarm(removed),
        },
      });
    }
  };

  const todayStr = getDateInputOffset(0, tz);
  const tomorrowStr = getDateInputOffset(1, tz);

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14121F]/35 backdrop-blur-[2px] pt-[var(--pebble-safe-top)] sm:p-4"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Edit Alarm" : "New Alarm"}
      >
        <div
          className="w-full sm:max-w-[540px] max-h-[90dvh] flex flex-col rounded-t-[22px] sm:rounded-[20px] border border-hairline bg-surface shadow-pebble overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6 border-b border-hairline/70 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#FFFBEB] text-[#F59E0B]">
                <AlarmClock className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-heading text-[17px] font-bold text-ink leading-tight">
                  {isEdit ? "Edit Alarm" : "New Alarm"}
                </h2>
                <p className="truncate text-[12px] text-ink-muted">
                  {nextPreviewLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 space-y-4">
              {/* Label + Active toggle */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="alarm-editor-title"
                    className="block font-heading text-[12.5px] font-semibold text-ink"
                  >
                    Alarm label
                  </label>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isActive}
                    onClick={() => setIsActive((v) => !v)}
                    className="inline-flex items-center gap-2 text-[12px] font-medium text-ink-secondary cursor-pointer"
                  >
                    <span>{isActive ? "Active" : "Paused"}</span>
                    <span
                      className={cn(
                        "relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors",
                        isActive ? "bg-brand" : "bg-[#D9D4E8]"
                      )}
                    >
                      <span
                        className={cn(
                          "inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform mt-0.5",
                          isActive ? "translate-x-[18px]" : "translate-x-0.5"
                        )}
                      />
                    </span>
                  </button>
                </div>
                <input
                  ref={titleRef}
                  id="alarm-editor-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Morning workout, Take vitamins..."
                  className="h-11 w-full rounded-[10px] border border-hairline bg-canvas px-3.5 text-[14.5px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
              </div>

              {/* Time picker */}
              <div className="space-y-1.5">
                <label
                  htmlFor="alarm-editor-time"
                  className="block font-heading text-[12.5px] font-semibold text-ink"
                >
                  Time
                </label>
                <input
                  id="alarm-editor-time"
                  type="time"
                  value={timeOfDay}
                  onChange={(e) => setTimeOfDay(e.target.value || "09:00")}
                  className="h-12 w-full rounded-[12px] border border-hairline bg-canvas px-4 font-mono text-[20px] font-bold text-ink tabular-nums focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
              </div>

              {/* Recurrence control */}
              <RecurrenceControl
                value={rrule}
                onChange={(nextRule) => {
                  setRrule(nextRule);
                  if (!nextRule && !oneTimeDate) {
                    setOneTimeDate("");
                  }
                }}
                ariaLabel="Alarm recurrence"
              />

              {/* Optional specific date when one-time */}
              {!rrule && (
                <div className="space-y-2 rounded-[12px] border border-hairline bg-canvas p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-heading text-[12px] font-semibold text-ink-secondary">
                      One-time date
                    </span>
                    <div className="flex items-center gap-1.5">
                      {[
                        { label: "Auto (Next)", value: "" },
                        { label: "Today", value: todayStr },
                        { label: "Tomorrow", value: tomorrowStr },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setOneTimeDate(preset.value)}
                          className={cn(
                            "rounded-full px-2.5 py-0.5 font-heading text-[11px] font-semibold transition-colors cursor-pointer",
                            oneTimeDate === preset.value
                              ? "bg-selected text-brand"
                              : "bg-surface text-ink-secondary hover:text-ink"
                          )}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="date"
                    value={oneTimeDate}
                    min={todayStr}
                    onChange={(e) => setOneTimeDate(e.target.value)}
                    aria-label="One-time alarm date"
                    className="h-9 w-full rounded-[9px] border border-hairline bg-surface px-3 text-[13px] text-ink focus:border-brand focus:outline-none"
                  />
                </div>
              )}

              {/* Sound Preset & Vibrate Preference */}
              <div className="space-y-2.5 rounded-[12px] border border-hairline bg-canvas p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-heading text-[12px] font-semibold text-ink-secondary">
                    <Volume2 className="h-3.5 w-3.5 text-brand" />
                    Sound &amp; Tone
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (isPreviewing) {
                        handleStopPreview();
                      } else {
                        void handlePreviewSound(soundPreset);
                      }
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-heading text-[11px] font-semibold cursor-pointer transition-colors",
                      isPreviewing
                        ? "bg-brand text-white hover:bg-brand-hover"
                        : "bg-selected text-brand hover:bg-[#E1D4FD]"
                    )}
                  >
                    {isPreviewing ? (
                      <>
                        <Square className="h-2.5 w-2.5 fill-current" />
                        Stop
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3 w-3" />
                        Preview
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ALARM_SOUND_PRESETS.map((preset) => {
                    const active = soundPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setSoundPreset(preset.id);
                          void handlePreviewSound(preset.id);
                        }}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-left transition-colors cursor-pointer",
                          active
                            ? "border-brand-tint-mid bg-surface text-brand shadow-xs"
                            : "border-transparent bg-surface/60 text-ink-secondary hover:bg-surface hover:text-ink"
                        )}
                      >
                        <div className="min-w-0">
                          <p className="font-heading text-[12.5px] font-semibold truncate">
                            {preset.label}
                          </p>
                          <p className="text-[11px] text-ink-muted truncate">
                            {preset.description}
                          </p>
                        </div>
                        {preset.id === "vibrate" ? (
                          <Vibrate className="h-3.5 w-3.5 shrink-0 opacity-75" />
                        ) : active ? (
                          <Check className="h-3.5 w-3.5 shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {/* User Vibrate Preference */}
                <div className="flex items-center justify-between gap-3 rounded-[10px] border border-hairline bg-surface px-3 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Vibrate className="h-4 w-4 shrink-0 text-brand" />
                    <div className="min-w-0">
                      <p className="font-heading text-[12.5px] font-semibold text-ink">
                        Vibrate on ring
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        Saved in your Pebble preferences
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={vibrationEnabled}
                    aria-label="Vibrate on ring"
                    onClick={handleToggleVibrationPref}
                    className={cn(
                      "relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer",
                      vibrationEnabled ? "bg-brand" : "bg-[#D9D4E8]"
                    )}
                  >
                    <span
                      className={cn(
                        "inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform mt-0.5",
                        vibrationEnabled ? "translate-x-[18px]" : "translate-x-0.5"
                      )}
                    />
                  </button>
                </div>

                {soundPreset === "vibrate" && !vibrationEnabled && (
                  <p className="text-[11.5px] font-medium text-[#D97706]">
                    Vibration is currently off. Turn on &ldquo;Vibrate on ring&rdquo; above to feel alerts.
                  </p>
                )}
              </div>

              {/* Snooze & Auto-Retry Behavior */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5 rounded-[12px] border border-hairline bg-canvas p-3">
                  <span className="block font-heading text-[12px] font-semibold text-ink-secondary">
                    Snooze duration
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {SNOOZE_PRESET_OPTIONS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setSnoozeMinutes(mins)}
                        className={cn(
                          "rounded-[8px] border px-2.5 py-1 font-mono text-[12px] font-semibold tabular-nums transition-colors cursor-pointer",
                          snoozeMinutes === mins
                            ? "border-brand-tint-mid bg-selected text-brand"
                            : "border-hairline bg-surface text-ink-secondary hover:text-ink"
                        )}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 rounded-[12px] border border-hairline bg-canvas p-3">
                  <label
                    htmlFor="alarm-repeat-interval"
                    className="flex items-center gap-1.5 font-heading text-[12px] font-semibold text-ink-secondary"
                  >
                    <Repeat className="h-3.5 w-3.5 text-brand" />
                    If unanswered
                  </label>
                  <select
                    id="alarm-repeat-interval"
                    value={repeatIntervalMins}
                    onChange={(e) => setRepeatIntervalMins(Number(e.target.value))}
                    className="h-9 w-full rounded-[9px] border border-hairline bg-surface px-2.5 text-[12.5px] text-ink focus:border-brand focus:outline-none"
                  >
                    {REPEAT_INTERVAL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Android APK / Browser Push Notification Permission Prompt */}
              {nativeAndroid ? (
                <AndroidAlarmPermissionBanner compact />
              ) : (
                permState !== "granted" &&
                permState !== "unsupported" && (
                  <div className="flex items-center justify-between gap-3 rounded-[12px] border border-hairline bg-canvas px-3.5 py-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      {permState === "denied" ? (
                        <ShieldAlert className="h-4 w-4 shrink-0 text-[#E11D48]" />
                      ) : (
                        <Bell className="h-4 w-4 shrink-0 text-brand" />
                      )}
                      <p className="text-[12px] text-ink-secondary">
                        {permState === "denied"
                          ? "Browser notifications are blocked in site settings."
                          : "Enable notifications to receive background alerts."}
                      </p>
                    </div>
                    {permState === "default" && (
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() => void handleEnableNotifications()}
                      >
                        Enable
                      </Button>
                    )}
                  </div>
                )
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-2 px-5 py-3.5 sm:px-6 border-t border-hairline bg-surface shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
              {isEdit ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="text-[#E11D48] hover:bg-[#FFF1F2] hover:text-[#BE123C]"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </Button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!title.trim()}>
                  {isEdit ? "Save Changes" : "Create Alarm"}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete this alarm?"
        description={
          alarm
            ? `"${alarm.title}" will be removed from your schedule.`
            : "This alarm will be removed."
        }
        confirmLabel="Delete Alarm"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
