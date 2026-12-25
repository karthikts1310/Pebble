import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { RRule } from "rrule";
import type { DateFormatOption, TimeFormatOption } from "@/types/database";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const [local, domain] = trimmed.split("@");
  if (!local || !domain) return trimmed;
  if (local.length <= 2) {
    return `${local[0] ?? "*"}***@${domain}`;
  }
  return `${local.slice(0, 2)}${"*".repeat(Math.min(Math.max(local.length - 2, 3), 5))}@${domain}`;
}

export function getFirstName(fullName?: string | null, email?: string | null): string {
  const clean = (fullName || "").trim();
  if (clean) {
    return clean.split(/\s+/)[0];
  }
  if (email) {
    const local = email.split("@")[0] || "";
    const word = local.split(/[._-]/)[0];
    if (word) return word.charAt(0).toUpperCase() + word.slice(1);
  }
  return "there";
}

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function getGreeting(date = new Date(), timeZone?: string): string {
  let hour = date.getHours();
  if (timeZone) {
    try {
      const formatted = new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        hour12: false,
        timeZone,
      }).format(date);
      const parsed = Number.parseInt(formatted, 10);
      if (!Number.isNaN(parsed)) hour = parsed % 24;
    } catch {
      // Fallback to local hour
    }
  }
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

export function formatLongDateWithWeekday(date = new Date(), timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: timeZone || undefined,
    }).format(date);
  } catch {
    return date.toDateString();
  }
}

export function formatDateByPref(
  dateInput: string | Date,
  pref: DateFormatOption = "MMM D, YYYY",
  timeZone?: string
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: timeZone || undefined,
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value ?? "";
    const m = parts.find((p) => p.type === "month")?.value ?? "";
    const d = parts.find((p) => p.type === "day")?.value ?? "";
    if (pref === "DD/MM/YYYY") return `${d}/${m}/${y}`;
    if (pref === "MM/DD/YYYY") return `${m}/${d}/${y}`;
    if (pref === "YYYY-MM-DD") return `${y}-${m}-${d}`;
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: timeZone || undefined,
    }).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

export function formatTimeByPref(
  dateInput: string | Date,
  pref: TimeFormatOption = "12h",
  timeZone?: string
): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-US", {
      hour: pref === "12h" ? "numeric" : "2-digit",
      minute: "2-digit",
      hour12: pref === "12h",
      timeZone: timeZone || undefined,
    }).format(date);
  } catch {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
}

export function formatTimeOfDay(
  timeOfDay: string,
  pref: TimeFormatOption = "12h"
): string {
  const [hhRaw, mmRaw] = timeOfDay.split(":");
  const hh = Number.parseInt(hhRaw ?? "0", 10);
  const mm = Number.parseInt(mmRaw ?? "0", 10);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return timeOfDay;
  if (pref === "24h") {
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }
  const suffix = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${String(h12).padStart(2, "0")}:${String(mm).padStart(2, "0")} ${suffix}`;
}

export function formatRelativeTime(isoString: string): string {
  const date = new Date(isoString);
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function getLocalDateKey(date: Date, timeZone?: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: timeZone || undefined,
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value ?? "";
    const m = parts.find((p) => p.type === "month")?.value ?? "";
    const d = parts.find((p) => p.type === "day")?.value ?? "";
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function isSameDayInTz(a: string | Date, b: string | Date, timeZone?: string): boolean {
  const da = typeof a === "string" ? new Date(a) : a;
  const db = typeof b === "string" ? new Date(b) : b;
  if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) return false;
  return getLocalDateKey(da, timeZone) === getLocalDateKey(db, timeZone);
}

export function isOverdueInTz(
  dueIso: string,
  timeZone?: string,
  hasTime = false
): boolean {
  const dueDate = new Date(dueIso);
  if (Number.isNaN(dueDate.getTime())) return false;
  if (hasTime) {
    return dueDate.getTime() < Date.now();
  }
  const dueKey = getLocalDateKey(dueDate, timeZone);
  const todayKey = getLocalDateKey(new Date(), timeZone);
  return dueKey < todayKey;
}

export function buildDateTimeIso(dateStr: string, timeStr?: string): string {
  if (!timeStr) {
    const [y, m, d] = dateStr.split("-").map((n) => Number.parseInt(n, 10));
    return new Date(y, m - 1, d, 9, 0, 0, 0).toISOString();
  }
  const [y, m, d] = dateStr.split("-").map((n) => Number.parseInt(n, 10));
  const [hh, mm] = timeStr.split(":").map((n) => Number.parseInt(n, 10));
  return new Date(y, m - 1, d, hh, mm, 0, 0).toISOString();
}

export function getTimeMinutes(timeOfDay: string): number {
  const [h, m] = timeOfDay.split(":").map((n) => Number.parseInt(n, 10));
  return (Number.isNaN(h) ? 0 : h) * 60 + (Number.isNaN(m) ? 0 : m);
}

export function describeRrule(rruleStr: string | null | undefined): string {
  if (!rruleStr) return "One-time";
  try {
    const clean = rruleStr.replace(/^RRULE:/i, "");
    const rule = RRule.fromString(clean);
    const text = rule.toText();
    return text.charAt(0).toUpperCase() + text.slice(1);
  } catch {
    if (rruleStr.includes("FREQ=DAILY")) return "Daily";
    if (rruleStr.includes("FREQ=WEEKLY")) return "Weekly";
    if (rruleStr.includes("FREQ=MONTHLY")) return "Monthly";
    if (rruleStr.includes("FREQ=YEARLY")) return "Yearly";
    return "Recurring";
  }
}

export function getWallPartsInZone(date: Date, timeZone?: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: timeZone || undefined,
    }).formatToParts(date);
    const get = (type: string, fb: number) =>
      Number.parseInt(parts.find((p) => p.type === type)?.value ?? String(fb), 10);
    return {
      year: get("year", date.getUTCFullYear()),
      month: get("month", date.getUTCMonth() + 1),
      day: get("day", date.getUTCDate()),
      hour: get("hour", date.getUTCHours()) % 24,
      minute: get("minute", date.getUTCMinutes()),
      second: get("second", date.getUTCSeconds()),
    };
  } catch {
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds(),
    };
  }
}

export function doesAlarmOccurOnDate(
  alarm: {
    rrule: string | null;
    next_trigger_at: string | null;
    is_active: boolean;
    time_of_day?: string;
    created_at?: string;
  },
  targetDate: Date,
  timeZone?: string
): boolean {
  if (!alarm.is_active) return false;
  if (alarm.next_trigger_at && isSameDayInTz(alarm.next_trigger_at, targetDate, timeZone)) {
    return true;
  }
  if (!alarm.rrule) {
    return false;
  }

  const targetKey = getLocalDateKey(targetDate, timeZone);
  const [ty, tm, td] = targetKey.split("-").map((n) => Number.parseInt(n, 10));
  if (!ty || !tm || !td) return false;

  const [hh, mm] = (alarm.time_of_day || "09:00:00")
    .split(":")
    .map((n) => Number.parseInt(n, 10) || 0);

  const anchorSource = alarm.created_at || alarm.next_trigger_at;
  const anchorWall = anchorSource
    ? getWallPartsInZone(new Date(anchorSource), timeZone)
    : { year: ty, month: tm, day: td };

  const dtstart = new Date(
    Date.UTC(anchorWall.year, anchorWall.month - 1, anchorWall.day, hh, mm, 0)
  );
  const dayStart = new Date(Date.UTC(ty, tm - 1, td, 0, 0, 0));
  const dayEnd = new Date(Date.UTC(ty, tm - 1, td, 23, 59, 59));

  try {
    const clean = alarm.rrule.replace(/^RRULE:/i, "");
    const parsed = RRule.parseString(clean);
    const rule = new RRule({ ...parsed, dtstart });
    return rule.between(dayStart, dayEnd, true).length > 0;
  } catch {
    const upper = alarm.rrule.toUpperCase();
    if (upper.includes("FREQ=DAILY") && !upper.includes("INTERVAL=")) return true;
    if (upper.includes("FREQ=WEEKLY")) {
      const dayMap = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
      const targetDay = dayMap[targetDate.getDay()];
      const byDayMatch = upper.match(/BYDAY=([A-Z,]+)/);
      if (byDayMatch) return byDayMatch[1].split(",").includes(targetDay);
    }
    return false;
  }
}

export function sanitizeNextPath(nextParam: string | null | undefined, fallback = "/home"): string {
  if (!nextParam) return fallback;
  if (!nextParam.startsWith("/") || nextParam.startsWith("//") || nextParam.includes("://")) {
    return fallback;
  }
  return nextParam;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export interface PasswordCheckResult {
  minLength: boolean;
  uppercase: boolean;
  lowercase: boolean;
  number: boolean;
  valid: boolean;
}

export function checkPasswordRequirements(password: string): PasswordCheckResult {
  const minLength = password.length >= 8;
  const uppercase = /[A-Z]/.test(password);
  const lowercase = /[a-z]/.test(password);
  const number = /[0-9]/.test(password);
  return {
    minLength,
    uppercase,
    lowercase,
    number,
    valid: minLength && uppercase && lowercase && number,
  };
}

export function getInitials(name?: string | null, email?: string | null): string {
  const clean = (name || "").trim();
  if (clean) {
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }
  if (email) return email.slice(0, 2).toUpperCase();
  return "PB";
}

export const COMMON_TIMEZONES: string[] = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Amsterdam",
  "Europe/Madrid",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Shanghai",
  "Asia/Bangkok",
  "Australia/Sydney",
  "Pacific/Auckland",
];

export const NOTE_COLORS = [
  "#580CF1",
  "#9B1BFB",
  "#0EA5E9",
  "#12B76A",
  "#F59E0B",
  "#E11D48",
];
