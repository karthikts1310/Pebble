"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  AlarmClock,
  CalendarDays,
  CheckSquare,
  FileText,
  FolderKanban,
  Vibrate,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { RecurrenceControl } from "@/components/todos/RecurrenceControl";
import { ReminderControl } from "@/components/todos/ReminderControl";
import { Button } from "@/components/ui/Button";
import {
  ALARM_SOUND_PRESETS,
  DEFAULT_ALARM_REPEAT_INTERVAL_MINS,
  DEFAULT_ALARM_SOUND_PRESET,
  SNOOZE_PRESET_OPTIONS,
} from "@/lib/alarms";
import {
  previewAlarmTone,
  setNativeAudioPrefs,
  stopAlarmPreview,
} from "@/lib/native-alarms";
import { getDateInputOffset, TODO_PRIORITY_META } from "@/lib/todos";
import { noteHref } from "@/lib/routes";
import { useWorkspaceStore, type QuickCaptureType } from "@/store/workspace";
import { buildDateTimeIso, cn } from "@/lib/utils";
import type { ReminderType, SoundPreset } from "@/types/database";

const MODES: Array<{
  id: QuickCaptureType;
  label: string;
  placeholder: string;
  icon: typeof FileText;
}> = [
  { id: "note", label: "Note", placeholder: "Note title...", icon: FileText },
  { id: "todo", label: "To-Do", placeholder: "What needs to be done?", icon: CheckSquare },
  { id: "event", label: "Event", placeholder: "Event title...", icon: CalendarDays },
  { id: "reminder", label: "Alarm", placeholder: "Reminder label...", icon: AlarmClock },
];

export function QuickCaptureModal() {
  const open = useWorkspaceStore((s) => s.quickCaptureOpen);
  const defaultType = useWorkspaceStore((s) => s.quickCaptureDefaultType);
  if (!open) return null;
  return <QuickCaptureDialog key={defaultType} defaultType={defaultType} />;
}

function QuickCaptureDialog({ defaultType }: { defaultType: QuickCaptureType }) {
  const router = useRouter();
  const profile = useWorkspaceStore((s) => s.profile);
  const updateProfile = useWorkspaceStore((s) => s.updateProfile);
  const todoGroups = useWorkspaceStore((s) => s.todoGroups);
  const setOpen = useWorkspaceStore((s) => s.setQuickCaptureOpen);
  const createNote = useWorkspaceStore((s) => s.createNote);
  const createTodo = useWorkspaceStore((s) => s.createTodo);
  const createEvent = useWorkspaceStore((s) => s.createEvent);
  const createAlarm = useWorkspaceStore((s) => s.createAlarm);

  const tz = profile?.timezone || undefined;
  const soundEnabled = profile?.sound_enabled ?? true;
  const vibrationEnabled = profile?.vibration_enabled ?? true;
  const todayStr = getDateInputOffset(0, tz);
  const tomorrowStr = getDateInputOffset(1, tz);
  const nextWeekStr = getDateInputOffset(7, tz);

  const [mode, setMode] = useState<QuickCaptureType>(defaultType);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [date, setDate] = useState<string>(() => todayStr);
  const [time, setTime] = useState(() => (defaultType === "todo" ? "" : "09:00"));
  const [priority, setPriority] = useState(0);
  const [rrule, setRrule] = useState<string | null>(() =>
    defaultType === "reminder" ? "FREQ=DAILY" : null
  );
  const [groupId, setGroupId] = useState<string | null>(null);
  const [reminderType, setReminderType] = useState<ReminderType>("none");
  const [offsetMins, setOffsetMins] = useState(0);
  const [soundPreset, setSoundPreset] = useState<SoundPreset>(DEFAULT_ALARM_SOUND_PRESET);
  const [snoozeMinutes, setSnoozeMinutes] = useState(10);

  const titleRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    // Avoid mobile virtual-keyboard jump while sheet opens
    if (typeof window !== "undefined" && window.innerWidth >= 640) {
      titleRef.current?.focus();
    }
  }, [mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      void stopAlarmPreview();
    };
  }, [setOpen]);

  const handleModeChange = (nextMode: QuickCaptureType) => {
    setMode(nextMode);
    if (nextMode !== "reminder") {
      void stopAlarmPreview();
    }
    if (nextMode === "todo") {
      setTime("");
      setRrule(null);
    } else if (nextMode === "reminder") {
      if (!time) setTime("09:00");
      if (!rrule) setRrule("FREQ=DAILY");
    } else if (!time) {
      setTime("09:00");
    }
  };

  const handleRruleChange = (nextRrule: string | null) => {
    setRrule(nextRrule);
    if (nextRrule && !date) setDate(todayStr);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    void stopAlarmPreview();

    if (mode === "note") {
      const { note } = createNote({ title: clean, bodyText: body.trim() });
      toast.success("Note created", {
        action: { label: "Open", onClick: () => router.push(noteHref(note.id)) },
      });
    } else if (mode === "todo") {
      const effectiveDate = date || (rrule ? todayStr : "");
      const dueAt = effectiveDate ? buildDateTimeIso(effectiveDate, time || undefined) : null;
      createTodo({
        title: clean,
        details: body.trim(),
        dueAt,
        hasTime: Boolean(effectiveDate && time),
        priority,
        groupId,
        rrule,
        reminderType: dueAt ? reminderType : "none",
        reminderOffsetMins: reminderType === "none" ? 0 : offsetMins,
      });
      toast.success("Task added");
    } else if (mode === "event") {
      const startAt = buildDateTimeIso(date || todayStr, time || "09:00");
      createEvent({
        title: clean,
        description: body.trim(),
        startAt,
        allDay: !time,
        reminderType,
        reminderOffsetMins: reminderType === "none" ? 0 : offsetMins,
      });
      toast.success("Event added to calendar");
    } else {
      createAlarm({
        title: clean,
        timeOfDay: time || "09:00",
        rrule,
        soundPreset,
        snoozeMinutes,
        repeatIntervalMins: DEFAULT_ALARM_REPEAT_INTERVAL_MINS,
      });
      toast.success("Alarm created");
    }
    setOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14121F]/35 backdrop-blur-[2px] pt-[var(--pebble-safe-top)] sm:p-4"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Quick capture"
    >
      <div
        className="w-full sm:max-w-[520px] max-h-[88dvh] flex flex-col rounded-t-[22px] sm:rounded-[20px] border border-hairline bg-surface shadow-pebble overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Mode selector */}
        <div className="px-5 pt-5 pb-3 sm:px-6 sm:pt-6 border-b border-hairline/70 shrink-0 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-[18px] font-bold text-ink">Quick Capture</h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1 rounded-[12px] bg-subtle p-1">
            {MODES.map((m) => {
              const Icon = m.icon;
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleModeChange(m.id)}
                  className={cn(
                    "flex min-w-0 items-center justify-center gap-1 sm:gap-1.5 rounded-[9px] px-1.5 py-2 font-heading text-[11.5px] sm:text-[12.5px] font-semibold transition-all cursor-pointer",
                    active
                      ? "bg-surface text-brand shadow-xs"
                      : "text-ink-secondary hover:text-ink"
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 space-y-3.5">
            <input
              ref={titleRef}
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={MODES.find((m) => m.id === mode)?.placeholder}
              className="h-11 w-full rounded-[10px] border border-hairline bg-canvas px-3.5 text-[14.5px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
            />

            {mode !== "reminder" && (
              <textarea
                rows={2}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={
                  mode === "note" ? "Start writing a quick thought..." : "Optional details..."
                }
                className="w-full resize-y min-h-[76px] max-h-[240px] rounded-[10px] border border-hairline bg-canvas px-3.5 py-2.5 text-[14px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
              />
            )}

            {mode === "todo" && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: "Today", value: todayStr },
                    { label: "Tomorrow", value: tomorrowStr },
                    { label: "Next Week", value: nextWeekStr },
                    { label: "No date", value: "" },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setDate(preset.value);
                        if (!preset.value) {
                          setTime("");
                          setReminderType("none");
                          setRrule(null);
                        }
                      }}
                      className={cn(
                        "rounded-full px-3 py-1 font-heading text-[12px] font-semibold transition-colors cursor-pointer",
                        date === preset.value
                          ? "bg-selected text-brand"
                          : "bg-subtle text-ink-secondary hover:text-ink"
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {date && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <label className="block text-[11.5px] font-semibold text-ink-secondary">
                        Due date
                      </label>
                      <input
                        type="date"
                        value={date}
                        onChange={(e) => {
                          setDate(e.target.value);
                          if (!e.target.value) {
                            setTime("");
                            setReminderType("none");
                            setRrule(null);
                          }
                        }}
                        className="h-10 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <label className="block text-[11.5px] font-semibold text-ink-secondary">
                        Due time (optional)
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="time"
                          value={time}
                          onChange={(e) => setTime(e.target.value)}
                          className="h-10 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 pr-8 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                        />
                        {time && (
                          <button
                            type="button"
                            onClick={() => setTime("")}
                            aria-label="Clear time"
                            className="absolute right-2 inline-flex h-6 w-6 items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {mode === "event" && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <label className="block text-[11.5px] font-semibold text-ink-secondary">
                      Date
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="h-10 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label className="block text-[11.5px] font-semibold text-ink-secondary">
                      Time
                    </label>
                    <input
                      type="time"
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      className="h-10 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                    />
                  </div>
                </div>

                <ReminderControl
                  reminderType={reminderType}
                  offsetMins={offsetMins}
                  dateStr={date || todayStr}
                  timeStr={time}
                  context="event"
                  onChangeType={setReminderType}
                  onChangeOffset={setOffsetMins}
                />
              </div>
            )}

            {mode === "todo" && (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] font-medium text-ink-secondary mr-1">
                    Priority:
                  </span>
                  {[0, 1, 2, 3].map((pVal) => {
                    const meta = TODO_PRIORITY_META[pVal];
                    const active = priority === pVal;
                    return (
                      <button
                        key={pVal}
                        type="button"
                        onClick={() => setPriority(pVal)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer",
                          active
                            ? "shadow-xs"
                            : "border-transparent bg-subtle text-ink-secondary hover:text-ink"
                        )}
                        style={
                          active
                            ? {
                                backgroundColor: pVal === 0 ? "#ECE5FE" : meta.bg,
                                color: pVal === 0 ? "#580CF1" : meta.color,
                                borderColor: pVal === 0 ? "#CEBAFC" : meta.border,
                              }
                            : undefined
                        }
                      >
                        {meta.shortLabel}
                      </button>
                    );
                  })}
                </div>

                <RecurrenceControl value={rrule} onChange={handleRruleChange} />

                {date && (
                  <ReminderControl
                    reminderType={reminderType}
                    offsetMins={offsetMins}
                    dateStr={date}
                    timeStr={time}
                    onChangeType={setReminderType}
                    onChangeOffset={setOffsetMins}
                  />
                )}

                {todoGroups.length > 0 && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="qc-todo-group"
                      className="flex items-center gap-1.5 font-heading text-[12px] font-semibold text-ink-secondary"
                    >
                      <FolderKanban className="h-3.5 w-3.5" />
                      Group / Section
                    </label>
                    <select
                      id="qc-todo-group"
                      value={groupId ?? ""}
                      onChange={(e) => setGroupId(e.target.value || null)}
                      className="h-9 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[13px] text-ink focus:border-brand focus:outline-none"
                    >
                      <option value="">General (Ungrouped)</option>
                      {todoGroups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            {mode === "reminder" && (
              <div className="space-y-3">
                <div className="space-y-1 min-w-0">
                  <label className="block text-[11.5px] font-semibold text-ink-secondary">
                    Time
                  </label>
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="h-10 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                  />
                </div>

                <RecurrenceControl
                  value={rrule}
                  onChange={setRrule}
                  ariaLabel="Alarm recurrence"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[11.5px] font-semibold text-ink-secondary">
                        Sound preset
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          void previewAlarmTone(soundPreset, {
                            vibrate: vibrationEnabled,
                            durationMs: 8000,
                          }).then((res) => {
                            if (res.alarmVolumeZero && soundPreset !== "vibrate") {
                              toast.info(
                                "Device Alarm volume is muted — turn up Alarm volume to hear the tone."
                              );
                            }
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-full bg-selected px-2 py-0.5 font-heading text-[10.5px] font-semibold text-brand hover:bg-[#E1D4FD] cursor-pointer"
                      >
                        <Volume2 className="h-3 w-3" />
                        Preview
                      </button>
                    </div>
                    <select
                      value={soundPreset}
                      onChange={(e) => {
                        const next = e.target.value as SoundPreset;
                        setSoundPreset(next);
                        void previewAlarmTone(next, {
                          vibrate: vibrationEnabled,
                          durationMs: 8000,
                        });
                      }}
                      className="h-9 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 text-[13px] text-ink focus:border-brand focus:outline-none"
                    >
                      {ALARM_SOUND_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label className="block text-[11.5px] font-semibold text-ink-secondary">
                      Snooze
                    </label>
                    <select
                      value={snoozeMinutes}
                      onChange={(e) => setSnoozeMinutes(Number(e.target.value))}
                      className="h-9 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 text-[13px] text-ink focus:border-brand focus:outline-none"
                    >
                      {SNOOZE_PRESET_OPTIONS.map((mins) => (
                        <option key={mins} value={mins}>
                          {mins} minutes
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-[10px] border border-hairline bg-canvas px-3 py-2">
                  <span className="inline-flex items-center gap-2 font-heading text-[12px] font-semibold text-ink">
                    <Vibrate className="h-3.5 w-3.5 text-brand" />
                    Vibrate on ring
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={vibrationEnabled}
                    aria-label="Vibrate on ring"
                    onClick={() => {
                      const next = !vibrationEnabled;
                      void updateProfile({ vibration_enabled: next });
                      void setNativeAudioPrefs({ soundEnabled, vibrationEnabled: next });
                      if (next) {
                        void previewAlarmTone("vibrate", { vibrate: true, durationMs: 800 });
                      }
                    }}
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
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 px-5 py-3.5 sm:px-6 border-t border-hairline bg-surface shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!title.trim()}>
              Save {MODES.find((m) => m.id === mode)?.label}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
