"use client";

import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { RRule } from "rrule";
import {
  DEFAULT_ALARM_SOUND_PRESET,
  normalizeTimeOfDay,
  playAlarmSoundPulse,
  stopAlarmSound,
  triggerAlarmVibration,
  zonedWallTimeToUtcDate,
} from "@/lib/alarms";
import {
  describeRrule,
  formatTimeOfDay,
  getWallPartsInZone,
} from "@/lib/utils";
import type { Alarm, SoundPreset, TimeFormatOption } from "@/types/database";

export interface NativeAlarmPayload {
  id: string;
  title: string;
  workspaceName?: string;
  clockLabel: string;
  recurrenceLabel: string;
  soundPreset: SoundPreset;
  snoozeMinutes: number;
  repeatIntervalMins: number;
  retryCount: number;
  triggerAtMs: number;
  upcomingTriggerMs: number[];
}

export interface NativePendingAction {
  alarmId: string;
  action: "snooze" | "dismiss";
  atMs: number;
  snoozeMinutes?: number;
}

export interface NativeAlarmPermissions {
  notifications: "granted" | "denied" | "prompt";
  exactAlarm: boolean;
  fullScreenIntent: boolean;
}

interface PebbleAlarmPlugin {
  getPermissionsStatus(): Promise<NativeAlarmPermissions>;
  requestAlarmPermissions(): Promise<NativeAlarmPermissions>;
  openNotificationSettings(): Promise<void>;
  openExactAlarmSettings(): Promise<void>;
  openFullScreenIntentSettings(): Promise<void>;
  getActiveRingingAlarmId(): Promise<{ alarmId: string | null }>;
  openBatteryOptimizationSettings(): Promise<void>;
  setAudioPrefs(options: {
    soundEnabled: boolean;
    vibrationEnabled: boolean;
  }): Promise<void>;
  setInAppAlarmRinging(options: { ringing: boolean }): Promise<void>;
  previewTone(options: {
    soundPreset: SoundPreset;
    vibrate: boolean;
    durationMs?: number;
  }): Promise<{ played: boolean; alarmVolumeZero: boolean }>;
  stopPreviewTone(): Promise<void>;
  vibrateOnce(options: { soundPreset?: SoundPreset }): Promise<void>;
  syncAlarms(options: {
    alarms: NativeAlarmPayload[];
    soundEnabled: boolean;
    vibrationEnabled: boolean;
  }): Promise<{ scheduled: number }>;
  stopActiveRing(): Promise<void>;
  cancelAll(): Promise<void>;
  consumePendingActions(): Promise<{ actions: NativePendingAction[] }>;
  addListener(
    eventName: "pendingActionsChanged" | "hardwareSnooze",
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
}

const PebbleAlarm = registerPlugin<PebbleAlarmPlugin>("PebbleAlarm");

export function isNativeAndroid(): boolean {
  if (typeof window === "undefined") return false;
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

function computeUpcomingOccurrenceTimestamps(
  alarm: Alarm,
  maxOccurrences = 14
): number[] {
  if (!alarm.is_active || alarm.deleted_at) return [];
  const results: number[] = [];
  const nowMs = Date.now();

  if (alarm.next_trigger_at) {
    const firstMs = new Date(alarm.next_trigger_at).getTime();
    if (!Number.isNaN(firstMs) && firstMs > nowMs - 60_000) {
      results.push(firstMs);
    }
  }

  if (!alarm.rrule) {
    return results;
  }

  try {
    const tz = alarm.timezone || undefined;
    const norm = normalizeTimeOfDay(alarm.time_of_day);
    const [hh, mm] = norm.split(":").map((n) => Number.parseInt(n, 10));
    const anchorDate = alarm.next_trigger_at
      ? new Date(alarm.next_trigger_at)
      : new Date(alarm.created_at);
    const anchorValid = Number.isNaN(anchorDate.getTime()) ? new Date() : anchorDate;
    const anchorWall = getWallPartsInZone(anchorValid, tz);
    const dtstart = new Date(
      Date.UTC(anchorWall.year, anchorWall.month - 1, anchorWall.day, hh, mm, 0)
    );

    const startFromMs = results.length > 0 ? results[0] : nowMs;
    const startWall = getWallPartsInZone(new Date(startFromMs), tz);
    let cursor = new Date(
      Date.UTC(
        startWall.year,
        startWall.month - 1,
        startWall.day,
        startWall.hour,
        startWall.minute,
        startWall.second
      )
    );

    const clean = alarm.rrule.replace(/^RRULE:/i, "");
    const parsed = RRule.parseString(clean);
    const rule = new RRule({ ...parsed, dtstart });

    while (results.length < maxOccurrences) {
      const next = rule.after(cursor, false);
      if (!next) break;
      const utcMs = zonedWallTimeToUtcDate(
        next.getUTCFullYear(),
        next.getUTCMonth() + 1,
        next.getUTCDate(),
        next.getUTCHours(),
        next.getUTCMinutes(),
        tz
      ).getTime();
      if (utcMs > nowMs && !results.includes(utcMs)) {
        results.push(utcMs);
      }
      cursor = next;
    }
  } catch {
    // fallback to primary trigger timestamp
  }

  return results;
}

export async function syncNativeAlarms(
  alarms: Alarm[],
  opts: {
    timeFormat: TimeFormatOption;
    soundEnabled: boolean;
    vibrationEnabled: boolean;
    workspaceNames?: Record<string, string>;
  }
): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    const payloads: NativeAlarmPayload[] = [];
    for (const alarm of alarms) {
      if (!alarm.is_active || alarm.deleted_at || !alarm.next_trigger_at) continue;
      const upcoming = computeUpcomingOccurrenceTimestamps(alarm, 14);
      if (upcoming.length === 0) continue;
      payloads.push({
        id: alarm.id,
        title: alarm.title,
        workspaceName: opts.workspaceNames?.[alarm.workspace_id] || undefined,
        clockLabel: formatTimeOfDay(alarm.time_of_day, opts.timeFormat),
        recurrenceLabel: describeRrule(alarm.rrule),
        soundPreset: ((alarm.sound_preset as SoundPreset) || DEFAULT_ALARM_SOUND_PRESET),
        snoozeMinutes: alarm.snooze_minutes || 10,
        repeatIntervalMins: alarm.repeat_interval_mins ?? 5,
        retryCount: alarm.retry_count ?? 0,
        triggerAtMs: upcoming[0],
        upcomingTriggerMs: upcoming,
      });
    }
    await PebbleAlarm.syncAlarms({
      alarms: payloads,
      soundEnabled: opts.soundEnabled,
      vibrationEnabled: opts.vibrationEnabled,
    });
  } catch {
    // Ignore native bridge error in non-Android environments
  }
}

export async function stopNativeAlarmRing(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await PebbleAlarm.stopActiveRing();
  } catch {
    // ignore
  }
}

export async function cancelAllNativeAlarms(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await PebbleAlarm.cancelAll();
  } catch {
    // ignore
  }
}

export async function consumeNativePendingActions(): Promise<NativePendingAction[]> {
  if (!isNativeAndroid()) return [];
  try {
    const res = await PebbleAlarm.consumePendingActions();
    return Array.isArray(res?.actions) ? res.actions : [];
  } catch {
    return [];
  }
}

export async function getNativeAlarmPermissions(): Promise<NativeAlarmPermissions | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await PebbleAlarm.getPermissionsStatus();
  } catch {
    return null;
  }
}

export async function requestNativeAlarmPermissions(): Promise<NativeAlarmPermissions | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await PebbleAlarm.requestAlarmPermissions();
  } catch {
    return null;
  }
}

export async function openNativeNotificationSettings(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await PebbleAlarm.openNotificationSettings();
  } catch {
    // ignore
  }
}

export async function openNativeExactAlarmSettings(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await PebbleAlarm.openExactAlarmSettings();
  } catch {
    // ignore
  }
}

export async function openNativeFullScreenIntentSettings(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await PebbleAlarm.openFullScreenIntentSettings();
  } catch {
    // ignore
  }
}

export async function getActiveNativeRingingAlarmId(): Promise<string | null> {
  if (!isNativeAndroid()) return null;
  try {
    const res = await PebbleAlarm.getActiveRingingAlarmId();
    return res?.alarmId || null;
  } catch {
    return null;
  }
}

export async function openNativeBatterySettings(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await PebbleAlarm.openBatteryOptimizationSettings();
  } catch {
    // ignore
  }
}

export async function setNativeAudioPrefs(opts: {
  soundEnabled: boolean;
  vibrationEnabled: boolean;
}): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await PebbleAlarm.setAudioPrefs(opts);
  } catch {
    // ignore
  }
}

export async function setNativeInAppAlarmRinging(ringing: boolean): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await PebbleAlarm.setInAppAlarmRinging({ ringing });
  } catch {
    // ignore
  }
}

export async function addNativeAlarmListener(
  eventName: "pendingActionsChanged" | "hardwareSnooze",
  cb: () => void
): Promise<PluginListenerHandle | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await PebbleAlarm.addListener(eventName, cb);
  } catch {
    return null;
  }
}

export async function triggerPreferredVibration(
  preset: SoundPreset = DEFAULT_ALARM_SOUND_PRESET,
  vibrationEnabled = true
): Promise<void> {
  if (!vibrationEnabled) return;
  if (isNativeAndroid()) {
    try {
      await PebbleAlarm.vibrateOnce({ soundPreset: preset });
      return;
    } catch {
      // fall back to navigator.vibrate below
    }
  }
  triggerAlarmVibration(preset);
}

export async function previewAlarmTone(
  preset: SoundPreset = DEFAULT_ALARM_SOUND_PRESET,
  opts?: { vibrate?: boolean; durationMs?: number }
): Promise<{ played: boolean; alarmVolumeZero: boolean }> {
  const vibrate = opts?.vibrate ?? true;
  const durationMs = opts?.durationMs ?? 8000;

  if (isNativeAndroid()) {
    stopAlarmSound();
    try {
      return await PebbleAlarm.previewTone({
        soundPreset: preset,
        vibrate,
        durationMs,
      });
    } catch {
      // Fall through to web audio fallback if native preview fails
    }
  }

  if (preset === "vibrate") {
    stopAlarmSound();
  } else {
    playAlarmSoundPulse(preset, { previewMs: durationMs });
  }
  if (vibrate) {
    triggerAlarmVibration(preset);
  }
  return { played: preset !== "vibrate", alarmVolumeZero: false };
}

export async function stopAlarmPreview(): Promise<void> {
  stopAlarmSound();
  if (isNativeAndroid()) {
    try {
      await PebbleAlarm.stopPreviewTone();
    } catch {
      // ignore
    }
  }
}
