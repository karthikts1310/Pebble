"use client";

import { App as CapacitorApp } from "@capacitor/app";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlarmClock, BellOff, BriefcaseBusiness, CalendarDays, Check, Clock, Repeat, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import {
  ALARM_RING_DURATION_MS,
  DEFAULT_ALARM_SOUND_PRESET,
  MAX_ALARM_RETRIES,
  MP3_SOUND_SOURCES,
  playAlarmSoundPulse,
  stopAlarmSound,
  triggerAlarmVibration,
} from "@/lib/alarms";
import {
  addNativeAlarmListener,
  consumeNativePendingActions,
  getActiveNativeRingingAlarmId,
  isNativeAndroid,
  setNativeInAppAlarmRinging,
  stopNativeAlarmRing,
  syncNativeAlarms,
  triggerPreferredVibration,
} from "@/lib/native-alarms";
import {
  getNotificationPermissionState,
  requestPushPermissionAndSubscribe,
  showLocalNotification,
} from "@/lib/push";
import { describeRrule, formatTimeByPref, formatTimeOfDay, getLocalDateKey } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type { SoundPreset, TimeFormatOption } from "@/types/database";

const STALE_ALARM_GRACE_MS = 15 * 60_000;

function computeSnoozeIso(mins: number): string {
  return new Date(Date.now() + mins * 60_000).toISOString();
}

export function ReminderEngine() {
  const hydrated = useWorkspaceStore((s) => s.hydrated);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const todos = useWorkspaceStore((s) => s.allReminderTodos);
  const alarms = useWorkspaceStore((s) => s.allAlarms);
  const calendarEvents = useWorkspaceStore((s) => s.allReminderEvents);
  const profile = useWorkspaceStore((s) => s.profile);

  const updateTodo = useWorkspaceStore((s) => s.updateTodo);
  const toggleTodo = useWorkspaceStore((s) => s.toggleTodo);
  const updateEvent = useWorkspaceStore((s) => s.updateEvent);
  const snoozeAlarm = useWorkspaceStore((s) => s.snoozeAlarm);
  const dismissAlarm = useWorkspaceStore((s) => s.dismissAlarm);
  const missAlarm = useWorkspaceStore((s) => s.missAlarm);

  const [ringingTodoId, setRingingTodoId] = useState<string | null>(null);
  const [ringingEventId, setRingingEventId] = useState<string | null>(null);
  const [ringingAlarmId, setRingingAlarmId] = useState<string | null>(null);
  const [remainingSecs, setRemainingSecs] = useState(
    Math.round(ALARM_RING_DURATION_MS / 1000)
  );

  const firedTodoKeysRef = useRef<Set<string>>(new Set());
  const firedEventKeysRef = useRef<Set<string>>(new Set());
  const firedAlarmKeysRef = useRef<Set<string>>(new Set());
  const pushSyncedRef = useRef(false);
  const ringingAlarmIdRef = useRef<string | null>(null);
  const ringingTodoRef = useRef(ringingTodoId);
  const ringingEventRef = useRef(ringingEventId);
  const nativeReconcilingRef = useRef(false);
  const activeNativeRingingIdRef = useRef<string | null>(null);

  useEffect(() => {
    ringingAlarmIdRef.current = ringingAlarmId;
  }, [ringingAlarmId]);

  useEffect(() => {
    ringingTodoRef.current = ringingTodoId;
  }, [ringingTodoId]);

  useEffect(() => {
    ringingEventRef.current = ringingEventId;
  }, [ringingEventId]);

  const ringingAlarm = ringingAlarmId
    ? alarms.find(
        (a) => a.id === ringingAlarmId && a.is_active && !a.deleted_at
      ) ?? null
    : null;

  const ringingTodo =
    !ringingAlarm && ringingTodoId
      ? todos.find(
          (t) =>
            t.id === ringingTodoId &&
            !t.is_completed &&
            !t.deleted_at &&
            t.reminder_type === "alarm"
        ) ?? null
      : null;

  const ringingEvent =
    !ringingAlarm && !ringingTodo && ringingEventId
      ? calendarEvents.find(
          (e) =>
            e.id === ringingEventId &&
            !e.deleted_at &&
            e.reminder_type === "alarm"
        ) ?? null
      : null;

  const soundEnabled = profile?.sound_enabled ?? true;
  const vibrationEnabled = profile?.vibration_enabled ?? true;
  const timeFormat = (profile?.time_format ?? "12h") as TimeFormatOption;
  const tz = profile?.timezone || undefined;
  const nativeAndroid = isNativeAndroid();

  // Reconcile Snooze/Dismiss actions triggered from Android lockscreen notifications or hardware keys
  const reconcileNativeActions = useCallback(async () => {
    if (!hydrated || !nativeAndroid) return;
    nativeReconcilingRef.current = true;
    try {
      const [pending, activeRingingId] = await Promise.all([
        consumeNativePendingActions(),
        getActiveNativeRingingAlarmId(),
      ]);
      activeNativeRingingIdRef.current = activeRingingId;
      const currentAlarms = useWorkspaceStore.getState().allAlarms;
      for (const act of pending) {
        const target = currentAlarms.find((a) => a.id === act.alarmId);
        if (!target || !target.is_active) continue;
        if (act.action === "snooze") {
          const mins = act.snoozeMinutes ?? target.snooze_minutes ?? 10;
          snoozeAlarm(act.alarmId, act.snoozeMinutes, act.atMs);
          if (ringingAlarmIdRef.current === act.alarmId) {
            stopAlarmSound();
            setRingingAlarmId(null);
            toast.success(`Snoozed for ${mins} minutes`);
          }
        } else if (act.action === "dismiss") {
          dismissAlarm(act.alarmId, act.atMs);
          if (ringingAlarmIdRef.current === act.alarmId) {
            stopAlarmSound();
            setRingingAlarmId(null);
            toast.success("Alarm dismissed");
          }
        }
      }
    } finally {
      nativeReconcilingRef.current = false;
    }
  }, [hydrated, nativeAndroid, snoozeAlarm, dismissAlarm]);

  useEffect(() => {
    if (!hydrated || !nativeAndroid) return;
    void reconcileNativeActions();
    let appHandle: { remove: () => Promise<void> } | null = null;
    let actionHandle: { remove: () => Promise<void> } | null = null;
    let hardwareSnoozeHandle: { remove: () => Promise<void> } | null = null;

    void CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) {
        void reconcileNativeActions();
      }
    }).then((handle) => {
      appHandle = handle;
    });

    void addNativeAlarmListener("pendingActionsChanged", () => {
      void reconcileNativeActions();
    }).then((handle) => {
      actionHandle = handle;
    });

    void addNativeAlarmListener("hardwareSnooze", () => {
      if (ringingTodoRef.current) {
        const tid = ringingTodoRef.current;
        stopAlarmSound();
        updateTodo(tid, {
          next_notify_at: computeSnoozeIso(10),
          notified_at: null,
        });
        setRingingTodoId(null);
        toast.success("Snoozed for 10 minutes");
        return;
      }
      if (ringingEventRef.current) {
        const eid = ringingEventRef.current;
        stopAlarmSound();
        updateEvent(eid, {
          next_notify_at: computeSnoozeIso(10),
          notified_at: null,
        });
        setRingingEventId(null);
        toast.success("Snoozed for 10 minutes");
      }
    }).then((handle) => {
      hardwareSnoozeHandle = handle;
    });

    return () => {
      if (appHandle) void appHandle.remove();
      if (actionHandle) void actionHandle.remove();
      if (hardwareSnoozeHandle) void hardwareSnoozeHandle.remove();
    };
  }, [hydrated, nativeAndroid, reconcileNativeActions, updateTodo, updateEvent]);

  // Keep Android native AlarmManager synced whenever alarms or audio preferences change
  useEffect(() => {
    if (!hydrated || !nativeAndroid) return;
    const workspaceNames: Record<string, string> = {};
    for (const ws of workspaces) {
      workspaceNames[ws.id] = ws.name;
    }
    void syncNativeAlarms(alarms, {
      timeFormat,
      soundEnabled,
      vibrationEnabled,
      workspaceNames,
    });
  }, [hydrated, nativeAndroid, alarms, workspaces, timeFormat, soundEnabled, vibrationEnabled]);

  // Silently ensure Web Push subscription stays registered when already permitted (Web only)
  useEffect(() => {
    if (!hydrated || nativeAndroid || pushSyncedRef.current) return;
    pushSyncedRef.current = true;
    if (getNotificationPermissionState() === "granted") {
      void requestPushPermissionAndSubscribe();
    }
  }, [hydrated, nativeAndroid]);

  const checkDueItems = useCallback(() => {
    if (!hydrated || nativeReconcilingRef.current) return;
    const nowMs = Date.now();

    // 1. Check standalone alarms
    for (const alarm of alarms) {
      if (!alarm.is_active || alarm.deleted_at || !alarm.next_trigger_at) continue;
      const fireKey = `${alarm.id}:${alarm.next_trigger_at}`;
      if (firedAlarmKeysRef.current.has(fireKey)) continue;

      const triggerMs = new Date(alarm.next_trigger_at).getTime();
      if (Number.isNaN(triggerMs) || triggerMs > nowMs) continue;

      firedAlarmKeysRef.current.add(fireKey);

      if (
        nowMs - triggerMs > STALE_ALARM_GRACE_MS &&
        activeNativeRingingIdRef.current !== alarm.id
      ) {
        dismissAlarm(alarm.id);
        toast.info(`Missed alarm: ${alarm.title}`, {
          description: `Scheduled for ${formatTimeOfDay(alarm.time_of_day, timeFormat)}`,
        });
        continue;
      }

      const preset = (alarm.sound_preset as SoundPreset) || DEFAULT_ALARM_SOUND_PRESET;
      const clockLabel = formatTimeOfDay(alarm.time_of_day, timeFormat);
      const wsName = workspaces.find((w) => w.id === alarm.workspace_id)?.name;

      // Native Android plays its own native audio & posts its own notification via AlarmManager
      if (!nativeAndroid) {
        void showLocalNotification({
          title: `Alarm: ${alarm.title}`,
          body: `${wsName ? `${wsName} · ` : ""}${clockLabel} · ${describeRrule(alarm.rrule)}`,
          url: `/alarms?workspaceId=${encodeURIComponent(alarm.workspace_id)}&alarmId=${encodeURIComponent(alarm.id)}`,
          requireInteraction: true,
          tag: `pebble-alarm-${alarm.id}`,
        });
        if (vibrationEnabled) triggerAlarmVibration(preset);
      }

      setRemainingSecs(Math.round(ALARM_RING_DURATION_MS / 1000));
      setRingingAlarmId(alarm.id);
      break;
    }

    // 2. Check due To-Do reminders & task alarms
    for (const todo of todos) {
      if (
        todo.is_completed ||
        todo.reminder_type === "none" ||
        !todo.next_notify_at ||
        todo.notified_at ||
        firedTodoKeysRef.current.has(`${todo.id}:${todo.next_notify_at}`)
      ) {
        continue;
      }

      const notifyMs = new Date(todo.next_notify_at).getTime();
      if (Number.isNaN(notifyMs) || notifyMs > nowMs) continue;

      firedTodoKeysRef.current.add(`${todo.id}:${todo.next_notify_at}`);
      const nowIso = new Date().toISOString();
      updateTodo(todo.id, { notified_at: nowIso });

      const dueClock =
        todo.due_at && todo.has_time
          ? `Due at ${formatTimeByPref(todo.due_at, timeFormat, tz)}`
          : "Scheduled reminder";
      const wsName = workspaces.find((w) => w.id === todo.workspace_id)?.name;

      if (!nativeAndroid) {
        void showLocalNotification({
          title: todo.reminder_type === "alarm" ? `Alarm: ${todo.title}` : todo.title,
          body: `${wsName ? `${wsName} · ` : ""}${todo.details ? `${dueClock} · ${todo.details}` : dueClock}`,
          url: `/todos?workspaceId=${encodeURIComponent(todo.workspace_id)}&todoId=${encodeURIComponent(todo.id)}`,
          requireInteraction: todo.reminder_type === "alarm",
          tag: `pebble-todo-${todo.id}`,
        });
      }

      if (vibrationEnabled) {
        void triggerPreferredVibration(todo.reminder_type === "alarm" ? "pulse" : "chime", true);
      }

      if (todo.reminder_type === "alarm") {
        setRingingTodoId(todo.id);
      } else {
        if (soundEnabled) playAlarmSoundPulse("chime");
        toast.info(`Reminder: ${todo.title}`, {
          description: `${wsName ? `${wsName} · ` : ""}${dueClock}`,
          action: {
            label: "Complete",
            onClick: () => {
              toggleTodo(todo.id);
              toast.success("Task marked complete");
            },
          },
        });
      }
    }

    // 3. Check due Calendar Event reminders
    for (const evt of calendarEvents) {
      if (
        evt.deleted_at ||
        evt.reminder_type === "none" ||
        !evt.next_notify_at ||
        evt.notified_at ||
        firedEventKeysRef.current.has(`${evt.id}:${evt.next_notify_at}`)
      ) {
        continue;
      }

      const notifyMs = new Date(evt.next_notify_at).getTime();
      if (Number.isNaN(notifyMs) || notifyMs > nowMs) continue;

      firedEventKeysRef.current.add(`${evt.id}:${evt.next_notify_at}`);
      const nowIso = new Date().toISOString();
      updateEvent(evt.id, { notified_at: nowIso });

      const evtClock = evt.all_day
        ? "All-day event"
        : `Starts at ${formatTimeByPref(evt.start_at, timeFormat, tz)}`;
      const evtDateKey = getLocalDateKey(new Date(evt.start_at), tz);
      const evtUrl = `/calendar?workspaceId=${encodeURIComponent(evt.workspace_id)}&date=${evtDateKey}&eventId=${encodeURIComponent(evt.id)}`;
      const wsName = workspaces.find((w) => w.id === evt.workspace_id)?.name;

      if (!nativeAndroid) {
        void showLocalNotification({
          title: evt.reminder_type === "alarm" ? `Event Alarm: ${evt.title}` : evt.title,
          body: `${wsName ? `${wsName} · ` : ""}${evt.description ? `${evtClock} · ${evt.description}` : evtClock}`,
          url: evtUrl,
          requireInteraction: evt.reminder_type === "alarm",
          tag: `pebble-event-${evt.id}`,
        });
      }

      if (vibrationEnabled) {
        void triggerPreferredVibration(evt.reminder_type === "alarm" ? "pulse" : "chime", true);
      }

      if (evt.reminder_type === "alarm") {
        setRingingEventId(evt.id);
      } else {
        if (soundEnabled) playAlarmSoundPulse("chime");
        toast.info(`Event Reminder: ${evt.title}`, {
          description: `${wsName ? `${wsName} · ` : ""}${evtClock}`,
        });
      }
    }
  }, [
    hydrated,
    nativeAndroid,
    workspaces,
    alarms,
    todos,
    calendarEvents,
    dismissAlarm,
    updateTodo,
    toggleTodo,
    updateEvent,
    soundEnabled,
    vibrationEnabled,
    timeFormat,
    tz,
  ]);

  useEffect(() => {
    if (!hydrated) return;
    const initial = setTimeout(() => {
      if (nativeAndroid) {
        void reconcileNativeActions().then(() => checkDueItems());
      } else {
        checkDueItems();
      }
    }, 1000);
    const interval = setInterval(checkDueItems, 5_000);
    const onFocus = () => {
      if (nativeAndroid) {
        void reconcileNativeActions().then(() => checkDueItems());
      } else {
        checkDueItems();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [hydrated, nativeAndroid, reconcileNativeActions, checkDueItems]);

  // 30-second foreground ring loop for active standalone alarm
  useEffect(() => {
    if (!ringingAlarm) return;
    const activeAlarm = ringingAlarm;
    const preset = (activeAlarm.sound_preset as SoundPreset) || DEFAULT_ALARM_SOUND_PRESET;
    const isMp3 = Boolean(MP3_SOUND_SOURCES[preset]);

    if (!nativeAndroid && soundEnabled) {
      playAlarmSoundPulse(preset, { loop: isMp3 });
    }

    const pulseInterval = nativeAndroid
      ? null
      : setInterval(() => {
          if (soundEnabled && !isMp3) playAlarmSoundPulse(preset);
          if (vibrationEnabled) triggerAlarmVibration(preset);
        }, 2800);

    const countdownInterval = setInterval(() => {
      setRemainingSecs((prev) => Math.max(0, prev - 1));
    }, 1000);

    const stopTimer = setTimeout(() => {
      stopAlarmSound();
      const outcome = missAlarm(activeAlarm.id);
      setRingingAlarmId(null);
      if (outcome === "retried") {
        const mins = activeAlarm.repeat_interval_mins || 5;
        toast.info(`Missed "${activeAlarm.title}" — ringing again in ${mins}m`);
      } else {
        toast.info(`Missed alarm: ${activeAlarm.title}`);
      }
    }, ALARM_RING_DURATION_MS);

    return () => {
      stopAlarmSound();
      if (pulseInterval) clearInterval(pulseInterval);
      clearInterval(countdownInterval);
      clearTimeout(stopTimer);
    };
  }, [ringingAlarm, nativeAndroid, soundEnabled, vibrationEnabled, missAlarm]);

  // Repeat Modern Reminder tone while Task or Event Alarm modal is open
  useEffect(() => {
    const active = Boolean(ringingTodo || ringingEvent);
    if (nativeAndroid) {
      void setNativeInAppAlarmRinging(active);
    }
    if (!active) return;
    if (soundEnabled) {
      playAlarmSoundPulse(DEFAULT_ALARM_SOUND_PRESET, { loop: true });
    }
    const vibTimer = vibrationEnabled
      ? setInterval(() => {
          void triggerPreferredVibration("pulse", true);
        }, 2800)
      : null;
    return () => {
      stopAlarmSound();
      if (vibTimer) clearInterval(vibTimer);
      if (nativeAndroid) {
        void setNativeInAppAlarmRinging(false);
      }
    };
  }, [ringingTodo, ringingEvent, nativeAndroid, soundEnabled, vibrationEnabled]);

  // Standalone Alarm Ringing Modal
  if (ringingAlarm) {
    const alarmWorkspace = workspaces.find((w) => w.id === ringingAlarm.workspace_id);
    const snoozeMins = ringingAlarm.snooze_minutes || 10;
    const retryBadge =
      (ringingAlarm.retry_count ?? 0) > 0
        ? `Retry ${ringingAlarm.retry_count}/${MAX_ALARM_RETRIES} · `
        : "";
    const progressPct = Math.round(
      (remainingSecs / Math.max(1, ALARM_RING_DURATION_MS / 1000)) * 100
    );

    return (
      <div
        className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#14121F]/45 backdrop-blur-[3px] pt-[var(--pebble-safe-top)] sm:p-4"
        role="alertdialog"
        aria-modal="true"
        aria-label="Alarm Ringing"
      >
        <div className="w-full sm:max-w-[420px] rounded-t-[24px] sm:rounded-[22px] border border-brand-tint-mid bg-surface p-6 shadow-pebble text-center space-y-5 pb-[max(1.5rem,var(--pebble-safe-bottom))]">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand-gradient text-white shadow-fab animate-pulse">
            <AlarmClock className="h-8 w-8" />
          </div>

          <div className="space-y-1.5">
            {alarmWorkspace && (
              <span className="inline-flex items-center gap-1 rounded-full bg-selected px-2.5 py-0.5 font-heading text-[11px] font-semibold text-brand">
                {alarmWorkspace.type === "work" ? (
                  <BriefcaseBusiness className="h-3 w-3" />
                ) : (
                  <UserRound className="h-3 w-3" />
                )}
                {alarmWorkspace.name}
              </span>
            )}
            <p className="font-heading text-[11.5px] font-bold uppercase tracking-wider text-brand">
              {retryBadge}Alarm Ringing · {remainingSecs}s
            </p>
            <p className="font-mono text-[30px] font-bold text-ink tabular-nums leading-none">
              {formatTimeOfDay(ringingAlarm.time_of_day, timeFormat)}
            </p>
            <h3 className="font-heading text-[19px] font-bold text-ink leading-snug">
              {ringingAlarm.title}
            </h3>
            <p className="inline-flex items-center gap-1 rounded-full bg-subtle px-3 py-1 text-[12px] font-medium text-ink-secondary">
              <Repeat className="h-3 w-3 text-brand" />
              {describeRrule(ringingAlarm.rrule)}
            </p>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
            <div
              className="h-full bg-brand-gradient transition-[width] duration-1000 ease-linear"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="secondary"
              onClick={() => {
                stopAlarmSound();
                void stopNativeAlarmRing();
                snoozeAlarm(ringingAlarm.id, snoozeMins);
                toast.success(`Snoozed for ${snoozeMins} minutes`);
                setRingingAlarmId(null);
              }}
            >
              Snooze {snoozeMins}m
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                stopAlarmSound();
                void stopNativeAlarmRing();
                dismissAlarm(ringingAlarm.id);
                toast.success("Alarm dismissed");
                setRingingAlarmId(null);
              }}
            >
              <Check className="h-4 w-4" />
              Dismiss
            </Button>
          </div>

          {snoozeMins !== 5 && (
            <button
              type="button"
              onClick={() => {
                stopAlarmSound();
                void stopNativeAlarmRing();
                snoozeAlarm(ringingAlarm.id, 5);
                toast.success("Snoozed for 5 minutes");
                setRingingAlarmId(null);
              }}
              className="inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium text-ink-muted hover:text-brand cursor-pointer"
            >
              <Clock className="h-3.5 w-3.5" />
              Quick snooze 5m
            </button>
          )}
        </div>
      </div>
    );
  }

  // Event Alarm Ringing Modal
  if (!ringingTodo && ringingEvent) {
    const eventWorkspace = workspaces.find((w) => w.id === ringingEvent.workspace_id);
    const handleEventSnooze = (mins: number) => {
      updateEvent(ringingEvent.id, {
        next_notify_at: computeSnoozeIso(mins),
        notified_at: null,
      });
      toast.success(`Snoozed for ${mins} minutes`);
      setRingingEventId(null);
    };

    return (
      <div
        className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#14121F]/45 backdrop-blur-[3px] pt-[var(--pebble-safe-top)] sm:p-4"
        role="alertdialog"
        aria-modal="true"
        aria-label="Event Alarm"
      >
        <div className="w-full sm:max-w-[420px] rounded-t-[24px] sm:rounded-[22px] border border-brand-tint-mid bg-surface p-6 shadow-pebble text-center space-y-5 pb-[max(1.5rem,var(--pebble-safe-bottom))]">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand-gradient text-white shadow-fab animate-pulse">
            <CalendarDays className="h-8 w-8" />
          </div>

          <div className="space-y-1.5">
            {eventWorkspace && (
              <span className="inline-flex items-center gap-1 rounded-full bg-selected px-2.5 py-0.5 font-heading text-[11px] font-semibold text-brand">
                {eventWorkspace.type === "work" ? (
                  <BriefcaseBusiness className="h-3 w-3" />
                ) : (
                  <UserRound className="h-3 w-3" />
                )}
                {eventWorkspace.name}
              </span>
            )}
            <p className="font-heading text-[11.5px] font-bold uppercase tracking-wider text-brand">
              Event Reminder
            </p>
            <h3 className="font-heading text-[20px] font-bold text-ink leading-snug">
              {ringingEvent.title}
            </h3>
            {ringingEvent.description && (
              <p className="text-[13.5px] text-ink-secondary line-clamp-3">
                {ringingEvent.description}
              </p>
            )}
            <p className="inline-flex items-center gap-1 rounded-full bg-subtle px-3 py-1 font-mono text-[12px] font-medium text-ink-secondary tabular-nums">
              <Clock className="h-3.5 w-3.5 text-brand" />
              {ringingEvent.all_day
                ? "All-day event"
                : formatTimeByPref(ringingEvent.start_at, timeFormat, tz)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <Button variant="secondary" onClick={() => handleEventSnooze(10)}>
              Snooze 10m
            </Button>
            <Button variant="primary" onClick={() => setRingingEventId(null)}>
              <Check className="h-4 w-4" />
              Dismiss
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Task Alarm Ringing Modal
  if (!ringingTodo) return null;

  const todoWorkspace = workspaces.find((w) => w.id === ringingTodo.workspace_id);

  const handleTodoSnooze = (mins: number) => {
    const snoozeIso = computeSnoozeIso(mins);
    updateTodo(ringingTodo.id, {
      next_notify_at: snoozeIso,
      notified_at: null,
    });
    toast.success(`Snoozed for ${mins} minutes`);
    setRingingTodoId(null);
  };

  const handleTodoComplete = () => {
    const next = toggleTodo(ringingTodo.id);
    if (next) {
      toast.success("Task marked complete · Next occurrence scheduled");
    } else {
      toast.success("Task marked complete");
    }
    setRingingTodoId(null);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#14121F]/45 backdrop-blur-[3px] pt-[var(--pebble-safe-top)] sm:p-4"
      role="alertdialog"
      aria-modal="true"
      aria-label="Task Alarm"
    >
      <div className="w-full sm:max-w-[420px] rounded-t-[24px] sm:rounded-[22px] border border-brand-tint-mid bg-surface p-6 shadow-pebble text-center space-y-5 pb-[max(1.5rem,var(--pebble-safe-bottom))]">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand-gradient text-white shadow-fab animate-pulse">
          <AlarmClock className="h-8 w-8" />
        </div>

        <div className="space-y-1.5">
          {todoWorkspace && (
            <span className="inline-flex items-center gap-1 rounded-full bg-selected px-2.5 py-0.5 font-heading text-[11px] font-semibold text-brand">
              {todoWorkspace.type === "work" ? (
                <BriefcaseBusiness className="h-3 w-3" />
              ) : (
                <UserRound className="h-3 w-3" />
              )}
              {todoWorkspace.name}
            </span>
          )}
          <p className="font-heading text-[11.5px] font-bold uppercase tracking-wider text-brand">
            Task Alarm
          </p>
          <h3 className="font-heading text-[20px] font-bold text-ink leading-snug">
            {ringingTodo.title}
          </h3>
          {ringingTodo.details && (
            <p className="text-[13.5px] text-ink-secondary line-clamp-3">
              {ringingTodo.details}
            </p>
          )}
          {ringingTodo.due_at && (
            <p className="inline-flex items-center gap-1 rounded-full bg-subtle px-3 py-1 font-mono text-[12px] font-medium text-ink-secondary tabular-nums">
              <Clock className="h-3.5 w-3.5 text-brand" />
              {ringingTodo.has_time
                ? formatTimeByPref(ringingTodo.due_at, timeFormat, tz)
                : "Due today"}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <Button variant="secondary" onClick={() => handleTodoSnooze(10)}>
            Snooze 10m
          </Button>
          <Button variant="primary" onClick={handleTodoComplete}>
            <Check className="h-4 w-4" />
            Complete
          </Button>
        </div>

        <button
          type="button"
          onClick={() => setRingingTodoId(null)}
          className="inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium text-ink-muted hover:text-ink cursor-pointer"
        >
          <BellOff className="h-3.5 w-3.5" />
          Dismiss
        </button>
      </div>
    </div>
  );
}
