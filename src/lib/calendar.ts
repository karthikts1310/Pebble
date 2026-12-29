import {
  formatDateByPref,
  getLocalDateKey,
  getWallPartsInZone,
  isOverdueInTz,
} from "@/lib/utils";
import type {
  Alarm,
  CalendarEvent,
  DateFormatOption,
  Todo,
} from "@/types/database";

export type CalendarFilterType = "all" | "events" | "tasks" | "alarms";

export interface CalendarPagePrefs {
  filter: CalendarFilterType;
  showCompleted: boolean;
}

export const DEFAULT_CALENDAR_PREFS: CalendarPagePrefs = {
  filter: "all",
  showCompleted: false,
};

export function loadCalendarPrefs(
  userId: string | null,
  workspaceId?: string | null
): CalendarPagePrefs {
  if (typeof window === "undefined" || !userId) return DEFAULT_CALENDAR_PREFS;
  try {
    const raw =
      (workspaceId
        ? window.localStorage.getItem(`pebble_calendar_prefs:${userId}:${workspaceId}`)
        : null) ?? window.localStorage.getItem(`pebble_calendar_prefs:${userId}`);
    if (!raw) return DEFAULT_CALENDAR_PREFS;
    const parsed = JSON.parse(raw) as Partial<CalendarPagePrefs>;
    return {
      filter: parsed.filter ?? DEFAULT_CALENDAR_PREFS.filter,
      showCompleted: parsed.showCompleted ?? DEFAULT_CALENDAR_PREFS.showCompleted,
    };
  } catch {
    return DEFAULT_CALENDAR_PREFS;
  }
}

export function saveCalendarPrefs(
  userId: string | null,
  prefs: CalendarPagePrefs,
  workspaceId?: string | null
) {
  if (typeof window === "undefined" || !userId) return;
  try {
    const key = workspaceId
      ? `pebble_calendar_prefs:${userId}:${workspaceId}`
      : `pebble_calendar_prefs:${userId}`;
    window.localStorage.setItem(key, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export interface EventColorMeta {
  hex: string;
  label: string;
  bg: string;
  text: string;
  border: string;
}

export const EVENT_COLOR_OPTIONS: EventColorMeta[] = [
  {
    hex: "#0EA5E9",
    label: "Sky",
    bg: "#F0F9FF",
    text: "#0284C7",
    border: "#BAE6FD",
  },
  {
    hex: "#580CF1",
    label: "Violet",
    bg: "#ECE5FE",
    text: "#580CF1",
    border: "#CEBAFC",
  },
  {
    hex: "#12B76A",
    label: "Emerald",
    bg: "#ECFDF3",
    text: "#047857",
    border: "#A7F3D0",
  },
  {
    hex: "#F59E0B",
    label: "Amber",
    bg: "#FFFBEB",
    text: "#B45309",
    border: "#FDE68A",
  },
  {
    hex: "#E11D48",
    label: "Rose",
    bg: "#FFF1F2",
    text: "#E11D48",
    border: "#FECDD3",
  },
  {
    hex: "#9B1BFB",
    label: "Orchid",
    bg: "#FAF5FF",
    text: "#7E22CE",
    border: "#E9D5FF",
  },
];

export function getEventColorMeta(hex: string | null | undefined): EventColorMeta {
  const normalized = (hex || "#0EA5E9").toUpperCase();
  const matched = EVENT_COLOR_OPTIONS.find((c) => c.hex.toUpperCase() === normalized);
  if (matched) return matched;
  return EVENT_COLOR_OPTIONS[0];
}

export function isValidDateKey(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map((n) => Number.parseInt(n, 10));
  const check = new Date(y, m - 1, d, 12, 0, 0);
  return (
    check.getFullYear() === y &&
    check.getMonth() === m - 1 &&
    check.getDate() === d
  );
}

export function dateKeyToLocalNoon(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map((n) => Number.parseInt(n, 10));
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const d = dateKeyToLocalNoon(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

export function getMonthFromDateKey(dateKey: string): Date {
  const [y, m] = dateKey.split("-").map((n) => Number.parseInt(n, 10));
  return new Date(y, m - 1, 1);
}

export function getWeekdayHeaders(weekStart: number): string[] {
  const sunFirst = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  if (weekStart === 1) {
    return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  }
  return sunFirst;
}

export interface CalendarGridDay {
  dateKey: string;
  date: Date;
  dayNumber: number;
  inMonth: boolean;
  isToday: boolean;
}

export function buildMonthGrid(
  year: number,
  month: number,
  weekStart: number,
  todayKey: string
): CalendarGridDay[] {
  const firstOfMonth = new Date(year, month, 1, 12, 0, 0);
  const firstDay = firstOfMonth.getDay(); // 0=Sun..6=Sat
  const offset = weekStart === 1 ? (firstDay + 6) % 7 : firstDay;

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = offset + daysInMonth > 35 ? 42 : 35;

  const start = new Date(year, month, 1 - offset, 12, 0, 0);
  return Array.from({ length: totalCells }, (_, idx) => {
    const d = new Date(start);
    d.setDate(start.getDate() + idx);
    const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(d.getDate()).padStart(2, "0")}`;
    return {
      dateKey,
      date: d,
      dayNumber: d.getDate(),
      inMonth: d.getMonth() === month,
      isToday: dateKey === todayKey,
    };
  });
}

export function doesEventOccurOnDateKey(
  evt: CalendarEvent,
  dateKey: string,
  timeZone?: string
): boolean {
  const startDate = new Date(evt.start_at);
  if (Number.isNaN(startDate.getTime())) return false;
  const startKey = getLocalDateKey(startDate, timeZone);
  if (!evt.end_at) return startKey === dateKey;
  const endDate = new Date(evt.end_at);
  if (Number.isNaN(endDate.getTime())) return startKey === dateKey;
  const endKey = getLocalDateKey(endDate, timeZone);
  if (endKey < startKey) return startKey === dateKey;
  return dateKey >= startKey && dateKey <= endKey;
}

export function doesTodoOccurOnDateKey(
  todo: Todo,
  dateKey: string,
  timeZone?: string
): boolean {
  if (!todo.due_at) return false;
  const d = new Date(todo.due_at);
  if (Number.isNaN(d.getTime())) return false;
  return getLocalDateKey(d, timeZone) === dateKey;
}

export function isTodoOverdueForCalendar(todo: Todo, timeZone?: string): boolean {
  if (todo.is_completed || !todo.due_at) return false;
  return isOverdueInTz(todo.due_at, timeZone, todo.has_time);
}

export function getWallMinutesInTz(iso: string, timeZone?: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 0;
  const parts = getWallPartsInZone(d, timeZone);
  return parts.hour * 60 + parts.minute;
}

export function getRelativeDateBadge(dateKey: string, todayKey: string): string | null {
  if (dateKey === todayKey) return "Today";
  if (dateKey === shiftDateKey(todayKey, 1)) return "Tomorrow";
  if (dateKey === shiftDateKey(todayKey, -1)) return "Yesterday";
  return null;
}

export function formatDayHeading(
  dateKey: string,
  datePref: DateFormatOption
): { weekday: string; formatted: string } {
  const d = dateKeyToLocalNoon(dateKey);
  const weekday = d.toLocaleDateString("en-US", { weekday: "long" });
  const formatted = formatDateByPref(d, datePref);
  return { weekday, formatted };
}

export function sortAlarmsForDay(alarms: Alarm[]): Alarm[] {
  return [...alarms].sort((a, b) => a.time_of_day.localeCompare(b.time_of_day));
}
