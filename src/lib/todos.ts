import { RRule } from "rrule";
import {
  buildDateTimeIso,
  formatDateByPref,
  formatTimeOfDay,
  getLocalDateKey,
  isOverdueInTz,
  isSameDayInTz,
} from "@/lib/utils";
import type {
  DateFormatOption,
  Note,
  NotePage,
  ReminderType,
  TimeFormatOption,
  Todo,
} from "@/types/database";

export type TodoFilterKey =
  | "all"
  | "today"
  | "upcoming"
  | "anytime"
  | "overdue"
  | "completed";

export type TodoBucket = "today" | "upcoming" | "anytime" | "overdue" | "completed";
export type TodoDueFilter =
  | "all"
  | "overdue"
  | "today"
  | "tomorrow"
  | "week"
  | "has_time"
  | "no_date";
export type TodoSortField = "due_at" | "priority" | "updated_at" | "created_at";
export type TodoSortDirection = "asc" | "desc";
export type TodoGroupBy = "none" | "custom" | "bucket" | "priority";
export type TodoViewMode = "list" | "grid";

export interface TodosPagePrefs {
  filter: TodoFilterKey;
  dueFilter: TodoDueFilter;
  priorityFilter: number | null;
  sortField: TodoSortField;
  sortDir: TodoSortDirection;
  view: TodoViewMode;
  groupBy: TodoGroupBy;
}

export const DEFAULT_TODOS_PREFS: TodosPagePrefs = {
  filter: "all",
  dueFilter: "all",
  priorityFilter: null,
  sortField: "due_at",
  sortDir: "asc",
  view: "list",
  groupBy: "none",
};

export interface NotesPagePrefs {
  tab: "all" | "pinned";
  colorFilter: string | null;
  sortField: "updated_at" | "created_at";
  sortDir: "desc" | "asc";
  view: "grid" | "list";
}

export const DEFAULT_NOTES_PREFS: NotesPagePrefs = {
  tab: "all",
  colorFilter: null,
  sortField: "updated_at",
  sortDir: "desc",
  view: "grid",
};

export function loadTodosPrefs(
  userId: string | null,
  workspaceId?: string | null
): TodosPagePrefs {
  if (typeof window === "undefined" || !userId) return DEFAULT_TODOS_PREFS;
  try {
    const raw =
      (workspaceId
        ? window.localStorage.getItem(`pebble_todos_prefs:${userId}:${workspaceId}`)
        : null) ?? window.localStorage.getItem(`pebble_todos_prefs:${userId}`);
    if (!raw) return DEFAULT_TODOS_PREFS;
    const parsed = JSON.parse(raw) as Partial<TodosPagePrefs>;
    return {
      filter: parsed.filter ?? DEFAULT_TODOS_PREFS.filter,
      dueFilter: parsed.dueFilter ?? DEFAULT_TODOS_PREFS.dueFilter,
      priorityFilter:
        parsed.priorityFilter === undefined ? null : parsed.priorityFilter,
      sortField: parsed.sortField ?? DEFAULT_TODOS_PREFS.sortField,
      sortDir: parsed.sortDir ?? DEFAULT_TODOS_PREFS.sortDir,
      view: parsed.view ?? DEFAULT_TODOS_PREFS.view,
      groupBy: parsed.groupBy ?? DEFAULT_TODOS_PREFS.groupBy,
    };
  } catch {
    return DEFAULT_TODOS_PREFS;
  }
}

export function saveTodosPrefs(
  userId: string | null,
  prefs: TodosPagePrefs,
  workspaceId?: string | null
) {
  if (typeof window === "undefined" || !userId) return;
  try {
    const key = workspaceId
      ? `pebble_todos_prefs:${userId}:${workspaceId}`
      : `pebble_todos_prefs:${userId}`;
    window.localStorage.setItem(key, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function loadNotesPrefs(
  userId: string | null,
  workspaceId?: string | null
): NotesPagePrefs {
  if (typeof window === "undefined" || !userId) return DEFAULT_NOTES_PREFS;
  try {
    const raw =
      (workspaceId
        ? window.localStorage.getItem(`pebble_notes_prefs:${userId}:${workspaceId}`)
        : null) ?? window.localStorage.getItem(`pebble_notes_prefs:${userId}`);
    if (!raw) return DEFAULT_NOTES_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotesPagePrefs>;
    return {
      tab: parsed.tab ?? DEFAULT_NOTES_PREFS.tab,
      colorFilter: parsed.colorFilter ?? null,
      sortField: parsed.sortField ?? DEFAULT_NOTES_PREFS.sortField,
      sortDir: parsed.sortDir ?? DEFAULT_NOTES_PREFS.sortDir,
      view: parsed.view ?? DEFAULT_NOTES_PREFS.view,
    };
  } catch {
    return DEFAULT_NOTES_PREFS;
  }
}

export function saveNotesPrefs(
  userId: string | null,
  prefs: NotesPagePrefs,
  workspaceId?: string | null
) {
  if (typeof window === "undefined" || !userId) return;
  try {
    const key = workspaceId
      ? `pebble_notes_prefs:${userId}:${workspaceId}`
      : `pebble_notes_prefs:${userId}`;
    window.localStorage.setItem(key, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export const TODO_BUCKET_META: Record<
  TodoBucket,
  { label: string; bg: string; color: string; border: string }
> = {
  overdue: {
    label: "Overdue",
    bg: "#FFF1F2",
    color: "#E11D48",
    border: "#FECDD3",
  },
  today: {
    label: "Today",
    bg: "#ECE5FE",
    color: "#580CF1",
    border: "#DDCDFB",
  },
  upcoming: {
    label: "Upcoming",
    bg: "#F0F9FF",
    color: "#0284C7",
    border: "#BAE6FD",
  },
  anytime: {
    label: "Anytime",
    bg: "#F1EEFA",
    color: "#5B5675",
    border: "#E4DFF2",
  },
  completed: {
    label: "Completed",
    bg: "#ECFDF3",
    color: "#047857",
    border: "#A7F3D0",
  },
};

export const TODO_PRIORITY_META: Record<
  number,
  { label: string; shortLabel: string; color: string; bg: string; border: string }
> = {
  0: {
    label: "None",
    shortLabel: "None",
    color: "#8E88A8",
    bg: "#F1EEFA",
    border: "#E4DFF2",
  },
  1: {
    label: "Low",
    shortLabel: "Low",
    color: "#0284C7",
    bg: "#F0F9FF",
    border: "#BAE6FD",
  },
  2: {
    label: "Medium",
    shortLabel: "Med",
    color: "#D97706",
    bg: "#FFFBEB",
    border: "#FDE68A",
  },
  3: {
    label: "High",
    shortLabel: "High",
    color: "#E11D48",
    bg: "#FFF1F2",
    border: "#FECDD3",
  },
};

export const DUE_FILTER_LABELS: Record<TodoDueFilter, string> = {
  all: "All dates",
  overdue: "Overdue",
  today: "Due today",
  tomorrow: "Due tomorrow",
  week: "Next 7 days",
  has_time: "Has due time",
  no_date: "No due date",
};

export const TODO_GROUP_COLORS = [
  "#580CF1",
  "#9B1BFB",
  "#0EA5E9",
  "#12B76A",
  "#F59E0B",
  "#E11D48",
];

export function computeTodoNextNotifyAt(
  dueAt: string | null | undefined,
  reminderType: ReminderType | string | undefined,
  reminderOffsetMins: number | undefined,
  isCompleted: boolean | undefined
): string | null {
  if (isCompleted || !dueAt || !reminderType || reminderType === "none") {
    return null;
  }
  const dueMs = new Date(dueAt).getTime();
  if (Number.isNaN(dueMs)) return null;
  const offset = Math.max(0, reminderOffsetMins ?? 0);
  return new Date(dueMs - offset * 60_000).toISOString();
}

export function getTodoBucket(
  todo: Todo,
  now = new Date(),
  timeZone?: string
): TodoBucket {
  if (todo.is_completed) return "completed";
  if (!todo.due_at) return "anytime";
  if (isOverdueInTz(todo.due_at, timeZone, todo.has_time)) return "overdue";
  if (isSameDayInTz(todo.due_at, now, timeZone)) return "today";
  return "upcoming";
}

export function matchesDueFilter(
  todo: Todo,
  dueFilter: TodoDueFilter,
  now = new Date(),
  timeZone?: string
): boolean {
  if (dueFilter === "all") return true;
  if (dueFilter === "no_date") return !todo.due_at;
  if (dueFilter === "has_time") return Boolean(todo.due_at && todo.has_time);
  if (!todo.due_at) return false;
  if (dueFilter === "overdue") {
    return !todo.is_completed && isOverdueInTz(todo.due_at, timeZone, todo.has_time);
  }
  if (dueFilter === "today") {
    return isSameDayInTz(todo.due_at, now, timeZone);
  }
  if (dueFilter === "tomorrow") {
    const tmr = new Date(now);
    tmr.setDate(tmr.getDate() + 1);
    return isSameDayInTz(todo.due_at, tmr, timeZone);
  }
  // "week": today through +7 days
  const dueKey = getLocalDateKey(new Date(todo.due_at), timeZone);
  const startKey = getLocalDateKey(now, timeZone);
  const end = new Date(now);
  end.setDate(end.getDate() + 7);
  const endKey = getLocalDateKey(end, timeZone);
  return dueKey >= startKey && dueKey <= endKey;
}

export function getDateInputOffset(daysFromToday: number, timeZone?: string): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return getLocalDateKey(d, timeZone);
}

export function extractDateAndTimeInputs(
  iso: string | null | undefined,
  hasTime: boolean,
  timeZone?: string
): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };
  const date = getLocalDateKey(d, timeZone);
  if (!hasTime) return { date, time: "" };

  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: timeZone || undefined,
    }).formatToParts(d);
    const hh = parts.find((p) => p.type === "hour")?.value ?? "09";
    const mm = parts.find((p) => p.type === "minute")?.value ?? "00";
    return { date, time: `${hh === "24" ? "00" : hh}:${mm}` };
  } catch {
    return {
      date,
      time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
    };
  }
}

export function formatReminderOffsetLabel(offsetMins: number): string {
  if (offsetMins <= 0) return "At due time";
  if (offsetMins === 60) return "1h before";
  return `${offsetMins}m before`;
}

export function formatCompactDueDate(
  dateIso: string,
  pref: DateFormatOption = "MMM D, YYYY",
  timeZone?: string
): string {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return "";
  if (pref === "MMM D, YYYY") {
    const dueYear = getLocalDateKey(d, timeZone).slice(0, 4);
    const currentYear = getLocalDateKey(new Date(), timeZone).slice(0, 4);
    if (dueYear === currentYear) {
      try {
        return new Intl.DateTimeFormat("en-US", {
          month: "short",
          day: "numeric",
          timeZone: timeZone || undefined,
        }).format(d);
      } catch {
        // fallback below
      }
    }
  }
  return formatDateByPref(d, pref, timeZone);
}

export function getTriggerClockLabel(
  timeStr: string,
  offsetMins: number,
  timeFormat: TimeFormatOption = "12h"
): string {
  const effectiveTime = timeStr || "09:00";
  const [hhRaw, mmRaw] = effectiveTime.split(":");
  const hh = Number.parseInt(hhRaw ?? "9", 10);
  const mm = Number.parseInt(mmRaw ?? "0", 10);
  const totalMins = (((Number.isNaN(hh) ? 9 : hh) * 60 + (Number.isNaN(mm) ? 0 : mm)) - offsetMins + 1440) % 1440;
  const outH = Math.floor(totalMins / 60);
  const outM = totalMins % 60;
  return formatTimeOfDay(`${String(outH).padStart(2, "0")}:${String(outM).padStart(2, "0")}`, timeFormat);
}

export function formatReminderOffsetOption(
  offsetMins: number,
  timeStr: string,
  timeFormat: TimeFormatOption = "12h",
  context: "todo" | "event" = "todo"
): string {
  const clock = getTriggerClockLabel(timeStr, offsetMins, timeFormat);
  const isDefault = !timeStr;
  if (offsetMins <= 0) {
    if (context === "event") {
      return isDefault
        ? `At event morning (${clock} default)`
        : `At event time (${clock})`;
    }
    return isDefault
      ? `At due date morning (${clock} default)`
      : `At due time (${clock})`;
  }
  const lead = offsetMins === 60 ? "1 hour before" : `${offsetMins} minutes before`;
  return isDefault ? `${lead} (${clock})` : `${lead} (${clock})`;
}

export function resolveLinkedNoteInfo(
  notePageId: string | null | undefined,
  notePages: NotePage[],
  notes: Note[]
): { noteId: string; noteTitle: string; pageTitle: string; color: string } | null {
  if (!notePageId) return null;
  const page = notePages.find((p) => p.id === notePageId);
  if (!page) return null;
  const note = notes.find((n) => n.id === page.note_id);
  if (!note) return null;
  return {
    noteId: note.id,
    noteTitle: note.title.trim() || "Untitled",
    pageTitle: page.title.trim() || "Untitled Page",
    color: note.color || "#580CF1",
  };
}

export function getTodoAccentColor(todo: Todo, bucket: TodoBucket): string {
  if (bucket === "completed") return "#12B76A";
  if (bucket === "overdue" || todo.priority === 3) return "#E11D48";
  if (todo.priority === 2) return "#F59E0B";
  if (bucket === "today") return "#580CF1";
  if (bucket === "upcoming" || todo.priority === 1) return "#0EA5E9";
  return "#8E88A8";
}

export function sortTodos(
  list: Todo[],
  sortField: TodoSortField,
  sortDir: TodoSortDirection
): Todo[] {
  const dir = sortDir === "asc" ? 1 : -1;
  return [...list].sort((a, b) => {
    if (a.is_completed !== b.is_completed) {
      return a.is_completed ? 1 : -1;
    }

    if (sortField === "priority") {
      if (a.priority !== b.priority) {
        return (a.priority - b.priority) * dir;
      }
      if (a.due_at && b.due_at) return a.due_at.localeCompare(b.due_at);
      if (a.due_at) return -1;
      if (b.due_at) return 1;
      return (a.sort_order ?? 0) - (b.sort_order ?? 0) || b.updated_at.localeCompare(a.updated_at);
    }

    if (sortField === "updated_at" || sortField === "created_at") {
      const av = a[sortField];
      const bv = b[sortField];
      const cmp = av.localeCompare(bv);
      if (cmp !== 0) return cmp * dir;
      return b.priority - a.priority;
    }

    // "due_at": dated tasks stay before undated tasks regardless of asc/desc
    if (a.due_at && b.due_at) {
      const cmp = a.due_at.localeCompare(b.due_at);
      if (cmp !== 0) return cmp * dir;
    } else if (a.due_at) {
      return -1;
    } else if (b.due_at) {
      return 1;
    }
    if (b.priority !== a.priority) return b.priority - a.priority;
    return (a.sort_order ?? 0) - (b.sort_order ?? 0) || b.created_at.localeCompare(a.created_at);
  });
}

// --- Recurrence Helpers ---
export const RRULE_WEEKDAYS = [
  { code: "SU", label: "Su", full: "Sun" },
  { code: "MO", label: "Mo", full: "Mon" },
  { code: "TU", label: "Tu", full: "Tue" },
  { code: "WE", label: "We", full: "Wed" },
  { code: "TH", label: "Th", full: "Thu" },
  { code: "FR", label: "Fr", full: "Fri" },
  { code: "SA", label: "Sa", full: "Sat" },
] as const;

export type RecurrenceFreq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";

export function buildCustomRrule(opts: {
  freq: RecurrenceFreq;
  interval: number;
  weekdays?: string[];
}): string {
  const interval = Math.max(1, Math.min(365, Math.floor(opts.interval || 1)));
  const parts = [`FREQ=${opts.freq}`];
  if (interval > 1) parts.push(`INTERVAL=${interval}`);
  if (opts.freq === "WEEKLY" && opts.weekdays && opts.weekdays.length > 0) {
    parts.push(`BYDAY=${opts.weekdays.join(",")}`);
  }
  return parts.join(";");
}

export function parseRruleParts(rruleStr: string | null | undefined): {
  freq: RecurrenceFreq;
  interval: number;
  weekdays: string[];
} {
  if (!rruleStr) return { freq: "DAILY", interval: 1, weekdays: [] };
  const upper = rruleStr.toUpperCase().replace(/^RRULE:/, "");
  const freqMatch = upper.match(/FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)/);
  const intervalMatch = upper.match(/INTERVAL=(\d+)/);
  const byDayMatch = upper.match(/BYDAY=([A-Z,]+)/);
  return {
    freq: (freqMatch?.[1] as RecurrenceFreq) || "DAILY",
    interval: intervalMatch ? Math.max(1, Number.parseInt(intervalMatch[1], 10)) : 1,
    weekdays: byDayMatch ? byDayMatch[1].split(",").filter(Boolean) : [],
  };
}

function getWallParts(date: Date, timeZone?: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: timeZone || undefined,
    }).formatToParts(date);
    const get = (t: string, fb: number) =>
      Number.parseInt(parts.find((p) => p.type === t)?.value ?? String(fb), 10);
    const hour = get("hour", date.getHours()) % 24;
    return {
      year: get("year", date.getFullYear()),
      month: get("month", date.getMonth() + 1),
      day: get("day", date.getDate()),
      hour,
      minute: get("minute", date.getMinutes()),
    };
  } catch {
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
    };
  }
}

export function getNextRecurringDueAt(
  currentDueIso: string | null | undefined,
  rruleStr: string,
  hasTime: boolean,
  timeZone?: string
): string {
  const now = new Date();
  const baseDate = currentDueIso ? new Date(currentDueIso) : now;
  const baseValid = Number.isNaN(baseDate.getTime()) ? now : baseDate;

  const baseWall = getWallParts(baseValid, timeZone);
  const nowWall = getWallParts(now, timeZone);

  const hh = hasTime ? baseWall.hour : 9;
  const mm = hasTime ? baseWall.minute : 0;

  const dtstart = new Date(
    Date.UTC(baseWall.year, baseWall.month - 1, baseWall.day, hh, mm, 0)
  );
  const nowFloating = new Date(
    Date.UTC(nowWall.year, nowWall.month - 1, nowWall.day, nowWall.hour, nowWall.minute, 0)
  );

  try {
    const clean = rruleStr.replace(/^RRULE:/i, "");
    const parsed = RRule.parseString(clean);
    const rule = new RRule({ ...parsed, dtstart });
    const anchor = dtstart > nowFloating ? dtstart : nowFloating;
    const next = rule.after(anchor, false);
    if (next) {
      const dateStr = `${next.getUTCFullYear()}-${String(
        next.getUTCMonth() + 1
      ).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
      const timeStr = hasTime
        ? `${String(next.getUTCHours()).padStart(2, "0")}:${String(
            next.getUTCMinutes()
          ).padStart(2, "0")}`
        : undefined;
      return buildDateTimeIso(dateStr, timeStr);
    }
  } catch {
    // fallback below
  }

  const fallback = new Date(baseValid);
  fallback.setDate(fallback.getDate() + 1);
  return fallback.toISOString();
}

let audioCtx: AudioContext | null = null;

export function triggerTodoCompletionFeedback(
  soundEnabled: boolean,
  vibrationEnabled: boolean
) {
  if (typeof window === "undefined") return;
  if (vibrationEnabled && typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(14);
    } catch {
      // ignore unsupported vibrate errors
    }
  }
  if (!soundEnabled) return;
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === "suspended") {
      void audioCtx.resume();
    }
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, now); // D5
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.08); // A5
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  } catch {
    // ignore Web Audio restrictions
  }
}
