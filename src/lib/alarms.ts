import { RRule } from "rrule";
import {
  formatDateByPref,
  formatTimeByPref,
  getWallPartsInZone,
  isSameDayInTz,
} from "@/lib/utils";
import type {
  Alarm,
  DateFormatOption,
  SoundPreset,
  TimeFormatOption,
} from "@/types/database";

export const MAX_ALARM_RETRIES = 3;
export const ALARM_RING_DURATION_MS = 30_000;
export const DEFAULT_ALARM_REPEAT_INTERVAL_MINS = 5;

export type AlarmFilterKey = "all" | "active" | "paused" | "recurring" | "once";

export interface AlarmsPagePrefs {
  filter: AlarmFilterKey;
}

export const DEFAULT_ALARMS_PREFS: AlarmsPagePrefs = {
  filter: "all",
};

export function loadAlarmsPrefs(
  userId: string | null,
  workspaceId?: string | null
): AlarmsPagePrefs {
  if (typeof window === "undefined" || !userId) return DEFAULT_ALARMS_PREFS;
  try {
    const raw =
      (workspaceId
        ? window.localStorage.getItem(`pebble_alarms_prefs:${userId}:${workspaceId}`)
        : null) ?? window.localStorage.getItem(`pebble_alarms_prefs:${userId}`);
    if (!raw) return DEFAULT_ALARMS_PREFS;
    const parsed = JSON.parse(raw) as Partial<AlarmsPagePrefs>;
    return {
      filter: parsed.filter ?? DEFAULT_ALARMS_PREFS.filter,
    };
  } catch {
    return DEFAULT_ALARMS_PREFS;
  }
}

export function saveAlarmsPrefs(
  userId: string | null,
  prefs: AlarmsPagePrefs,
  workspaceId?: string | null
) {
  if (typeof window === "undefined" || !userId) return;
  try {
    const key = workspaceId
      ? `pebble_alarms_prefs:${userId}:${workspaceId}`
      : `pebble_alarms_prefs:${userId}`;
    window.localStorage.setItem(key, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export const DEFAULT_ALARM_SOUND_PRESET: SoundPreset = "fresh";
export const MP3_SOUND_SOURCES: Partial<Record<SoundPreset, string>> = {
  fresh: "/sounds/fresh.mp3",
  soft: "/sounds/soft.mp3",
  pulse: "/sounds/modern-reminder.mp3",
};

export const ALARM_SOUND_PRESETS: Array<{
  id: SoundPreset;
  label: string;
  description: string;
}> = [
  { id: "fresh", label: "Fresh", description: "Bright, crisp wake-up tone" },
  { id: "soft", label: "Soft", description: "Gentle, soothing reminder tone" },
  { id: "pulse", label: "Modern Reminder", description: "Clean modern alarm tone" },
  { id: "chime", label: "Calm Chime", description: "Warm ascending harmonic triad" },
  { id: "bell", label: "Morning Bell", description: "Clear resonant bell shimmer" },
  { id: "vibrate", label: "Vibrate Only", description: "Silent audio with tactile vibration" },
];

export const SNOOZE_PRESET_OPTIONS = [5, 10, 15, 30] as const;

export const REPEAT_INTERVAL_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 5, label: "Every 5 mins if unanswered (up to 3x)" },
  { value: 10, label: "Every 10 mins if unanswered (up to 3x)" },
  { value: 0, label: "Ring once (no auto-retry)" },
];

export function normalizeTimeOfDay(timeOfDay: string): string {
  const [hhRaw, mmRaw] = timeOfDay.split(":");
  const hh = Math.max(0, Math.min(23, Number.parseInt(hhRaw ?? "9", 10) || 0));
  const mm = Math.max(0, Math.min(59, Number.parseInt(mmRaw ?? "0", 10) || 0));
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00`;
}

export function extractTimeInput(timeOfDay: string): string {
  const norm = normalizeTimeOfDay(timeOfDay);
  return norm.slice(0, 5);
}

/**
 * Converts a wall-clock date+time in an IANA timezone to a real UTC Date.
 * Uses two correction passes to stay accurate across DST transitions.
 */
export function zonedWallTimeToUtcDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone?: string
): Date {
  const targetUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  if (!timeZone) {
    return new Date(year, month - 1, day, hour, minute, 0, 0);
  }

  let guessMs = targetUtcMs;
  for (let pass = 0; pass < 2; pass++) {
    const actual = getWallPartsInZone(new Date(guessMs), timeZone);
    const actualAsUtcMs = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      0,
      0
    );
    const diffMs = targetUtcMs - actualAsUtcMs;
    if (diffMs === 0) break;
    guessMs += diffMs;
  }
  return new Date(guessMs);
}

/**
 * Computes the next trigger timestamp (UTC ISO) for an alarm in its configured timezone.
 */
export function computeNextAlarmTriggerAt(opts: {
  timeOfDay: string;
  rrule: string | null;
  timezone?: string;
  oneTimeDate?: string | null;
  anchorIso?: string | null;
  fromDate?: Date;
}): string {
  const fromDate = opts.fromDate ?? new Date();
  const tz = opts.timezone || undefined;
  const norm = normalizeTimeOfDay(opts.timeOfDay);
  const [hh, mm] = norm.split(":").map((n) => Number.parseInt(n, 10));

  if (!opts.rrule) {
    if (opts.oneTimeDate && /^\d{4}-\d{2}-\d{2}$/.test(opts.oneTimeDate)) {
      const [y, m, d] = opts.oneTimeDate.split("-").map((n) => Number.parseInt(n, 10));
      return zonedWallTimeToUtcDate(y, m, d, hh, mm, tz).toISOString();
    }

    const nowWall = getWallPartsInZone(fromDate, tz);
    let candidate = zonedWallTimeToUtcDate(
      nowWall.year,
      nowWall.month,
      nowWall.day,
      hh,
      mm,
      tz
    );
    if (candidate.getTime() <= fromDate.getTime()) {
      const tomorrowUtc = new Date(
        Date.UTC(nowWall.year, nowWall.month - 1, nowWall.day + 1)
      );
      candidate = zonedWallTimeToUtcDate(
        tomorrowUtc.getUTCFullYear(),
        tomorrowUtc.getUTCMonth() + 1,
        tomorrowUtc.getUTCDate(),
        hh,
        mm,
        tz
      );
    }
    return candidate.toISOString();
  }

  const nowWall = getWallPartsInZone(fromDate, tz);
  const anchorDate = opts.anchorIso ? new Date(opts.anchorIso) : fromDate;
  const anchorValid = Number.isNaN(anchorDate.getTime()) ? fromDate : anchorDate;
  const anchorWall = getWallPartsInZone(anchorValid, tz);

  const dtstart = new Date(
    Date.UTC(anchorWall.year, anchorWall.month - 1, anchorWall.day, hh, mm, 0)
  );
  const nowFloating = new Date(
    Date.UTC(
      nowWall.year,
      nowWall.month - 1,
      nowWall.day,
      nowWall.hour,
      nowWall.minute,
      nowWall.second
    )
  );

  try {
    const clean = opts.rrule.replace(/^RRULE:/i, "");
    const parsed = RRule.parseString(clean);
    const rule = new RRule({ ...parsed, dtstart });
    const next = rule.after(nowFloating, false);
    if (next) {
      return zonedWallTimeToUtcDate(
        next.getUTCFullYear(),
        next.getUTCMonth() + 1,
        next.getUTCDate(),
        next.getUTCHours(),
        next.getUTCMinutes(),
        tz
      ).toISOString();
    }
  } catch {
    // Fallback to simple next day/today below
  }

  const fallbackCandidate = zonedWallTimeToUtcDate(
    nowWall.year,
    nowWall.month,
    nowWall.day,
    hh,
    mm,
    tz
  );
  if (fallbackCandidate.getTime() > fromDate.getTime()) {
    return fallbackCandidate.toISOString();
  }
  const tmr = new Date(Date.UTC(nowWall.year, nowWall.month - 1, nowWall.day + 1));
  return zonedWallTimeToUtcDate(
    tmr.getUTCFullYear(),
    tmr.getUTCMonth() + 1,
    tmr.getUTCDate(),
    hh,
    mm,
    tz
  ).toISOString();
}

export function formatNextTriggerCountdown(
  alarm: Alarm,
  timeFormat: TimeFormatOption = "12h",
  dateFormat: DateFormatOption = "MMM D, YYYY",
  timeZone?: string,
  nowMs = Date.now()
): string {
  if (!alarm.is_active) return "Paused";
  if (!alarm.next_trigger_at) return "Not scheduled";

  const target = new Date(alarm.next_trigger_at);
  const targetMs = target.getTime();
  if (Number.isNaN(targetMs)) return "Not scheduled";

  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return "Due now";

  const totalMins = Math.ceil(diffMs / 60_000);
  if (totalMins < 60) {
    return totalMins <= 1 ? "In <1m" : `In ${totalMins}m`;
  }

  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours < 24) {
    return mins > 0 ? `In ${hours}h ${mins}m` : `In ${hours}h`;
  }

  const tz = alarm.timezone || timeZone;
  const nowDate = new Date(nowMs);
  const tomorrow = new Date(nowMs + 86_400_000);
  if (isSameDayInTz(target, tomorrow, tz)) {
    return `Tomorrow · ${formatTimeByPref(target, timeFormat, tz)}`;
  }
  if (isSameDayInTz(target, nowDate, tz)) {
    return `Today · ${formatTimeByPref(target, timeFormat, tz)}`;
  }
  return `${formatDateByPref(target, dateFormat, tz)} · ${formatTimeByPref(
    target,
    timeFormat,
    tz
  )}`;
}

// --- Shared Web Audio & Vibration Synthesizer ---

export function triggerAlarmVibration(preset: SoundPreset = DEFAULT_ALARM_SOUND_PRESET) {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  try {
    if (preset === "vibrate") {
      navigator.vibrate([320, 120, 320, 120, 320]);
    } else if (preset === "pulse") {
      navigator.vibrate([180, 90, 180, 90, 180]);
    } else {
      navigator.vibrate([240, 120, 240]);
    }
  } catch {
    // ignore unsupported vibration errors
  }
}

let activeAudioElement: HTMLAudioElement | null = null;
let activePreviewTimer: ReturnType<typeof setTimeout> | null = null;

export function stopAlarmSound() {
  if (activePreviewTimer) {
    clearTimeout(activePreviewTimer);
    activePreviewTimer = null;
  }
  if (activeAudioElement) {
    try {
      activeAudioElement.pause();
      activeAudioElement.currentTime = 0;
      activeAudioElement.src = "";
    } catch {
      // ignore audio cleanup errors
    }
    activeAudioElement = null;
  }
}

function playSynthesizedTone(preset: SoundPreset) {
  if (typeof window === "undefined" || preset === "vibrate") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    const playNote = (
      freq: number,
      startOffset: number,
      dur: number,
      type: OscillatorType = "sine",
      peak = 0.14
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
      gain.gain.setValueAtTime(0.0008, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(peak, ctx.currentTime + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + dur + 0.03);
    };

    if (preset === "fresh" || preset === "soft" || preset === "pulse") {
      // Fallback synthesized wake tone if MP3 playback is unavailable
      playNote(880, 0, 0.16, "triangle", 0.28);
      playNote(880, 0.22, 0.16, "triangle", 0.28);
      playNote(1046.5, 0.44, 0.26, "triangle", 0.3);
    } else if (preset === "bell") {
      // Resonant bell overtone shimmer
      playNote(1046.5, 0, 0.72, "sine", 0.28);
      playNote(1567.98, 0.01, 0.56, "sine", 0.14);
      playNote(1318.51, 0.38, 0.72, "sine", 0.26);
    } else {
      // Calm Chime: E5 -> A5 -> C6
      playNote(659.25, 0, 0.26, "sine", 0.24);
      playNote(880, 0.18, 0.3, "sine", 0.26);
      playNote(1046.5, 0.37, 0.44, "sine", 0.28);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1800);
  } catch {
    // ignore Web Audio autoplay restrictions
  }
}

export function playAlarmSoundPulse(
  preset: SoundPreset = DEFAULT_ALARM_SOUND_PRESET,
  options?: { loop?: boolean; previewMs?: number }
) {
  if (typeof window === "undefined") return;
  stopAlarmSound();
  if (preset === "vibrate") return;

  const mp3Src = MP3_SOUND_SOURCES[preset];
  if (mp3Src && typeof Audio !== "undefined") {
    try {
      const audio = new Audio(mp3Src);
      audio.volume = 1.0;
      audio.loop = Boolean(options?.loop);
      audio.preload = "auto";
      activeAudioElement = audio;
      audio.addEventListener("ended", () => {
        if (activeAudioElement === audio && !audio.loop) {
          stopAlarmSound();
        }
      });
      audio.addEventListener("error", () => {
        if (activeAudioElement === audio) {
          stopAlarmSound();
          playSynthesizedTone(preset);
        }
      });
      if (!options?.loop && options?.previewMs && options.previewMs > 0) {
        activePreviewTimer = setTimeout(() => {
          if (activeAudioElement === audio) {
            stopAlarmSound();
          }
        }, options.previewMs);
      }
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === "function") {
        void playPromise.catch(() => {
          if (activeAudioElement === audio) {
            stopAlarmSound();
          }
          playSynthesizedTone(preset);
        });
      }
      return;
    } catch {
      stopAlarmSound();
    }
  }

  playSynthesizedTone(preset);
}
