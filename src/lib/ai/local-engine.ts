import { DEFAULT_ALARM_SOUND_PRESET, normalizeTimeOfDay } from "@/lib/alarms";
import {
  appendNodesToTiptapDoc,
  insertLinkedTaskItemInTiptapDoc,
  removeTaskItemFromTiptapDoc,
} from "@/lib/notes";
import { noteHref } from "@/lib/routes";
import { getDateInputOffset } from "@/lib/todos";
import {
  buildDateTimeIso,
  formatDateByPref,
  formatTimeByPref,
  formatTimeOfDay,
  generateId,
  getLocalDateKey,
  isOverdueInTz,
  isSameDayInTz,
} from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type {
  Alarm,
  CalendarEvent,
  DateFormatOption,
  Json,
  Note,
  NotePage,
  ReminderType,
  TimeFormatOption,
  Todo,
} from "@/types/database";
import type {
  CommandApiResponse,
  ExecutedActionCard,
  LinkedTodoDraft,
  ParsedAction,
  QueryResultPreview,
  QuickChipOption,
  WorkingSetItem,
} from "@/lib/ai/types";

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "to",
  "for",
  "of",
  "in",
  "on",
  "at",
  "by",
  "my",
  "me",
  "i",
  "it",
  "this",
  "that",
  "is",
  "are",
  "was",
  "be",
  "and",
  "or",
  "with",
  "from",
  "add",
  "create",
  "make",
  "set",
  "put",
  "update",
  "change",
  "edit",
  "move",
  "mark",
  "done",
  "complete",
  "delete",
  "remove",
  "note",
  "notes",
  "todo",
  "task",
  "tasks",
  "alarm",
  "reminder",
  "event",
  "calendar",
  "please",
  "also",
  "today",
  "tomorrow",
  "morning",
  "evening",
  "night",
]);

function extractSearchKeywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    .slice(0, 8);
}

/**
 * Converts plain / markdown-ish lines into valid Tiptap JSON nodes
 * so notes created or appended via Command Chat render cleanly in Pebble's editor.
 */
function linesToTiptapNodes(lines: string[]): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  let bulletBuffer: Record<string, unknown>[] = [];
  let taskBuffer: Record<string, unknown>[] = [];

  const flushBullets = () => {
    if (bulletBuffer.length > 0) {
      nodes.push({ type: "bulletList", content: bulletBuffer });
      bulletBuffer = [];
    }
  };
  const flushTasks = () => {
    if (taskBuffer.length > 0) {
      nodes.push({ type: "taskList", content: taskBuffer });
      taskBuffer = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const taskMatch = line.match(/^(?:-\s*)?\[( |x|X)\]\s+(.+)$/);
    if (taskMatch) {
      flushBullets();
      taskBuffer.push({
        type: "taskItem",
        attrs: { checked: taskMatch[1].toLowerCase() === "x" },
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: taskMatch[2].trim() }],
          },
        ],
      });
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      flushTasks();
      bulletBuffer.push({
        type: "listItem",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: bulletMatch[1].trim() }],
          },
        ],
      });
      continue;
    }

    flushBullets();
    flushTasks();
    nodes.push({
      type: "paragraph",
      content: [{ type: "text", text: line }],
    });
  }

  flushBullets();
  flushTasks();

  return nodes.length > 0 ? nodes : [{ type: "paragraph" }];
}

function buildTiptapDocFromLines(lines: string[]): NonNullable<Json> {
  return {
    type: "doc",
    content: linesToTiptapNodes(lines),
  } as NonNullable<Json>;
}

const LEADING_TODO_FILLER_RE =
  /^(?:i\s+(?:need|have|want|got)\s+to|need\s+to|have\s+to|remember\s+to|don'?t\s+forget\s+to|make\s+sure\s+to|note\s+that|that)\s+/i;

/**
 * Generates a short, readable To-Do title locally for slash/offline captures
 * or when an AI title was omitted.
 */
export function deriveConciseTodoTitle(rawText: string): string {
  let clean = rawText
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^(?:[-*•]\s*|\[(?: |x|X)\]\s*)/, "")
    .trim();

  for (let i = 0; i < 3; i += 1) {
    const stripped = clean.replace(LEADING_TODO_FILLER_RE, "").trim();
    if (stripped === clean) break;
    clean = stripped;
  }

  clean = clean.replace(/[.!?,;:\s]+$/, "").trim();
  if (!clean) return "Follow up on note";

  const words = clean.split(" ");
  let concise = words.slice(0, 7).join(" ");
  if (concise.length > 52) {
    concise = concise.slice(0, 49).trimEnd();
  }
  return concise.charAt(0).toUpperCase() + concise.slice(1);
}

/**
 * Resolves the default "Notebook" -> "Page 1", creating either if missing
 * so unspecified notes always land there without overwriting existing content.
 */
export function ensureDefaultNotebookPage(): {
  note: Note;
  page: NotePage;
  createdNote: boolean;
  createdPage: boolean;
} {
  const store = useWorkspaceStore.getState();
  const existingNote = store.notes.find(
    (n) => n.title.trim().toLowerCase() === "notebook"
  );

  if (existingNote) {
    const existingPage = store.notePages.find(
      (p) =>
        p.note_id === existingNote.id &&
        p.title.trim().toLowerCase() === "page 1"
    );
    if (existingPage) {
      return {
        note: existingNote,
        page: existingPage,
        createdNote: false,
        createdPage: false,
      };
    }

    const createdPage = store.createNotePage(existingNote.id, "Page 1");
    if (createdPage) {
      return {
        note: existingNote,
        page: createdPage,
        createdNote: false,
        createdPage: true,
      };
    }
  }

  const created = store.createNote({
    title: "Notebook",
    pageTitle: "Page 1",
    bodyText: "",
    contentJson: {},
  });
  return {
    note: created.note,
    page: created.page,
    createdNote: true,
    createdPage: true,
  };
}

function buildSuggestedTodoChips(params: {
  note: Note;
  page: NotePage;
  anchorLines: string[];
  suggestedTitle?: string;
  dueDateYmd?: string | null;
  dueTimeHm?: string | null;
  priority?: number;
  todayYmd: string;
}): QuickChipOption[] {
  const details = params.anchorLines.join("\n").trim();
  if (!details) return [];

  const title = (params.suggestedTitle || deriveConciseTodoTitle(details)).trim();
  if (!title) return [];

  const shortTitle = title.length > 34 ? `${title.slice(0, 31).trimEnd()}...` : title;
  const pageTitle = params.page.title.trim() || "Page 1";
  const noteTitle = params.note.title.trim() || "Notebook";

  const baseDraft: LinkedTodoDraft = {
    title,
    details,
    noteId: params.note.id,
    notePageId: params.page.id,
    noteTitle,
    pageTitle,
    anchorLines: params.anchorLines,
    dueDateYmd: params.dueDateYmd ?? null,
    dueTimeHm: params.dueTimeHm ?? null,
    priority: params.priority ?? 0,
  };

  const chips: QuickChipOption[] = [
    {
      label: `+ Add To-Do: "${shortTitle}"`,
      kind: "create_linked_todo",
      todoDraft: baseDraft,
    },
  ];

  if (!params.dueDateYmd) {
    chips.push({
      label: "+ Add To-Do (Today)",
      kind: "create_linked_todo",
      todoDraft: {
        ...baseDraft,
        dueDateYmd: params.todayYmd,
      },
    });
  } else if ((params.priority ?? 0) < 3) {
    chips.push({
      label: "+ Add High-Priority To-Do",
      kind: "create_linked_todo",
      todoDraft: {
        ...baseDraft,
        priority: 3,
      },
    });
  }

  return chips;
}

function getFirstNotePage(noteId: string, notePages: NotePage[]): NotePage | undefined {
  return notePages
    .filter((p) => p.note_id === noteId)
    .sort((a, b) => a.sort_order - b.sort_order)[0];
}

function getDisplayPrefs(profile: {
  timezone?: string | null;
  time_format?: string | null;
  date_format?: string | null;
} | null) {
  return {
    tz: profile?.timezone || undefined,
    timePref: (profile?.time_format as TimeFormatOption) || "12h",
    datePref: (profile?.date_format as DateFormatOption) || "MMM D, YYYY",
  };
}

/**
 * Hydrates the thread's working set from live Zustand state so manual edits
 * made outside the chat are always visible to the AI on the next turn.
 */
export function hydrateWorkingSet(items: WorkingSetItem[]): WorkingSetItem[] {
  const state = useWorkspaceStore.getState();
  const { tz, timePref, datePref } = getDisplayPrefs(state.profile);

  const hydrated: WorkingSetItem[] = [];
  for (const item of items) {
    if (item.type === "todo") {
      const t = state.todos.find((row) => row.id === item.id);
      if (!t) continue;
      hydrated.push({
        ...item,
        title: t.title,
        isCompleted: t.is_completed,
        priority: t.priority,
        subtitle: t.due_at
          ? `${formatDateByPref(t.due_at, datePref, tz)}${t.has_time ? ` · ${formatTimeByPref(t.due_at, timePref, tz)}` : ""}`
          : "No due date",
      });
    } else if (item.type === "note") {
      const n = state.notes.find((row) => row.id === item.id);
      if (!n) continue;
      const page =
        (item.pageId && state.notePages.find((p) => p.id === item.pageId)) ||
        getFirstNotePage(n.id, state.notePages);
      hydrated.push({
        ...item,
        pageId: page?.id,
        title: n.title || "Untitled",
      });
    } else if (item.type === "alarm") {
      const a = state.alarms.find((row) => row.id === item.id);
      if (!a) continue;
      hydrated.push({
        ...item,
        title: a.title,
        isActive: a.is_active,
        subtitle: formatTimeOfDay(a.time_of_day, timePref),
      });
    } else if (item.type === "event") {
      const e = state.calendarEvents.find((row) => row.id === item.id);
      if (!e) continue;
      hydrated.push({
        ...item,
        title: e.title,
        subtitle: `${formatDateByPref(e.start_at, datePref, tz)}${e.all_day ? " · All day" : ` · ${formatTimeByPref(e.start_at, timePref, tz)}`}`,
      });
    }
  }
  return hydrated;
}

/**
 * Runs a <2ms local pre-match against Pebble's workspace so references to older items
 * ("add milk to my Groceries note", "complete dentist todo") resolve in 1 single API call.
 */
export function findCandidateItems(
  message: string,
  excludeIds: Set<string>
): WorkingSetItem[] {
  const keywords = extractSearchKeywords(message);
  const msgLower = message.toLowerCase();

  const state = useWorkspaceStore.getState();
  const { tz, timePref, datePref } = getDisplayPrefs(state.profile);

  const scored: Array<{ score: number; item: WorkingSetItem }> = [];

  const scoreText = (text: string): number => {
    if (keywords.length === 0) return 0;
    const lower = text.toLowerCase();
    let score = 0;
    for (const kw of keywords) {
      if (lower.includes(kw)) score += 2;
    }
    return score;
  };

  for (const n of state.notes) {
    if (excludeIds.has(n.id)) continue;
    const page = getFirstNotePage(n.id, state.notePages);
    const titleLower = n.title.trim().toLowerCase();
    const titleMentioned = titleLower.length >= 2 && msgLower.includes(titleLower);
    const textScore = scoreText(`${n.title} ${page?.title || ""} ${page?.content_text || ""}`);
    const s = textScore + (titleMentioned ? 20 : 0);
    if (s > 0) {
      scored.push({
        score: s + (keywords[0] && titleLower.includes(keywords[0]) ? 1 : 0),
        item: {
          ref: "",
          type: "note",
          id: n.id,
          pageId: page?.id,
          title: n.title || "Untitled",
        },
      });
    }
  }

  if (keywords.length === 0 && scored.length === 0) return [];

  for (const t of state.todos) {
    if (excludeIds.has(t.id)) continue;
    const s = scoreText(`${t.title} ${t.details}`);
    if (s > 0) {
      scored.push({
        score: s + (t.is_completed ? 0 : 0.5),
        item: {
          ref: "",
          type: "todo",
          id: t.id,
          title: t.title,
          isCompleted: t.is_completed,
          priority: t.priority,
          subtitle: t.due_at ? formatDateByPref(t.due_at, datePref, tz) : "Anytime",
        },
      });
    }
  }

  for (const a of state.alarms) {
    if (excludeIds.has(a.id)) continue;
    const s = scoreText(a.title);
    if (s > 0) {
      scored.push({
        score: s,
        item: {
          ref: "",
          type: "alarm",
          id: a.id,
          title: a.title,
          isActive: a.is_active,
          subtitle: formatTimeOfDay(a.time_of_day, timePref),
        },
      });
    }
  }

  for (const e of state.calendarEvents) {
    if (excludeIds.has(e.id)) continue;
    const s = scoreText(`${e.title} ${e.description}`);
    if (s > 0) {
      scored.push({
        score: s,
        item: {
          ref: "",
          type: "event",
          id: e.id,
          title: e.title,
          subtitle: formatDateByPref(e.start_at, datePref, tz),
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 5).map((entry, index) => ({
    ...entry.item,
    ref: `m${index + 1}`,
  }));
}

export type LocalReferentialIntent =
  | { kind: "open"; item: WorkingSetItem }
  | { kind: "edit"; item: WorkingSetItem }
  | { kind: "delete"; item: WorkingSetItem };

function pickTargetFromWorkingSet(
  rawLower: string,
  lastItems: WorkingSetItem[]
): WorkingSetItem | null {
  if (lastItems.length === 0) return null;
  if (/\bnote\b/.test(rawLower)) {
    return lastItems.find((i) => i.type === "note") || null;
  }
  if (/\b(todo|task)\b/.test(rawLower)) {
    return lastItems.find((i) => i.type === "todo") || null;
  }
  if (/\balarm\b/.test(rawLower)) {
    return lastItems.find((i) => i.type === "alarm") || null;
  }
  if (/\bevent\b/.test(rawLower)) {
    return lastItems.find((i) => i.type === "event") || null;
  }
  return lastItems[0];
}

/**
 * Resolves simple referential UI commands ("view note", "open it", "edit", "delete it")
 * locally in 0ms without calling Gemini.
 */
export function tryLocalReferentialIntent(
  rawMessage: string,
  lastItems: WorkingSetItem[]
): LocalReferentialIntent | null {
  const clean = rawMessage.trim().toLowerCase();
  if (!clean || lastItems.length === 0) return null;

  const target = pickTargetFromWorkingSet(clean, lastItems);
  if (!target) return null;

  if (/^(view|open|show)(\s+(the|this|that|my))?(\s+(it|note|todo|task|alarm|event))?$/i.test(clean)) {
    return { kind: "open", item: target };
  }
  if (/^(edit|modify)(\s+(the|this|that|my))?(\s+(it|note|todo|task|alarm|event))?$/i.test(clean)) {
    return { kind: "edit", item: target };
  }
  if (/^(delete|remove|trash)(\s+(the|this|that|my))?(\s+(it|note|todo|task|alarm|event))?$/i.test(clean)) {
    return { kind: "delete", item: target };
  }
  return null;
}

/**
 * 0ms deterministic local fast-path for slash commands (/todo, /note, /alarm, /event)
 * and basic offline commands when the device has no network connection.
 */
export function tryLocalFastParse(
  rawMessage: string,
  isOnline: boolean
): CommandApiResponse | null {
  const trimmed = rawMessage.trim();
  if (!trimmed) return null;

  const state = useWorkspaceStore.getState();
  const tz = state.profile?.timezone || undefined;
  const todayYmd = getDateInputOffset(0, tz);
  const tomorrowYmd = getDateInputOffset(1, tz);

  // Explicit slash commands always run locally in 0ms
  const slashMatch = trimmed.match(/^\/(todo|task|note|alarm|event)\s+(.+)$/i);
  if (slashMatch) {
    const cmd = slashMatch[1].toLowerCase();
    const content = slashMatch[2].trim();
    if (cmd === "note") {
      return {
        reply: "Added note to Notebook (Page 1).",
        confidence: "high",
        actions: [
          {
            action: "add_default_note",
            lines: [content],
            suggestedTodoTitle: deriveConciseTodoTitle(content),
          },
        ],
        followUpChips: [],
      };
    }
    if (cmd === "todo" || cmd === "task") {
      return {
        reply: "Added to To-Do.",
        confidence: "high",
        actions: [{ action: "create_todo", title: content, dueDateYmd: todayYmd }],
        followUpChips: [],
      };
    }
    if (cmd === "event") {
      return {
        reply: "Event added to Calendar for today.",
        confidence: "high",
        actions: [
          { action: "create_event", title: content, startDateYmd: todayYmd, allDay: true },
        ],
        followUpChips: [],
      };
    }
    if (cmd === "alarm") {
      const timeMatch = content.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
      let hh = 9;
      let mm = 0;
      if (timeMatch) {
        hh = Number.parseInt(timeMatch[1], 10);
        mm = Number.parseInt(timeMatch[2] || "0", 10);
        const ampm = timeMatch[3]?.toLowerCase();
        if (ampm === "pm" && hh < 12) hh += 12;
        if (ampm === "am" && hh === 12) hh = 0;
      }
      const hm = `${String(Math.min(23, hh)).padStart(2, "0")}:${String(Math.min(59, mm)).padStart(2, "0")}`;
      return {
        reply: `Alarm set for ${hm}.`,
        confidence: "high",
        actions: [
          {
            action: "create_alarm",
            title: content.replace(/\b(\d{1,2})(?::\d{2})?\s*(am|pm)?\b/i, "").trim() || "Reminder",
            timeOfDayHm: hm,
            oneTimeDateYmd: todayYmd,
          },
        ],
        followUpChips: [],
      };
    }
  }

  // Offline fallback for straightforward commands when there is no internet
  if (!isOnline) {
    const lower = trimmed.toLowerCase();
    if (lower.includes("what") && (lower.includes("today") || lower.includes("tomorrow"))) {
      return {
        reply: lower.includes("tomorrow")
          ? "Here is what is scheduled for tomorrow:"
          : "Here is what is on your list today:",
        confidence: "high",
        actions: [
          {
            action: "query_local",
            scope: "all",
            dateFilter: lower.includes("tomorrow") ? "tomorrow" : "today",
            searchTerms: [],
          },
        ],
        followUpChips: [],
      };
    }
    if (/^(make a note|note|jot down)\b/i.test(trimmed)) {
      const clean = trimmed.replace(/^(make a note|note|jot down)[:\s-]*/i, "").trim() || trimmed;
      return {
        reply: "Added to Notebook (Page 1) offline.",
        confidence: "high",
        actions: [
          {
            action: "add_default_note",
            lines: [clean],
            suggestedTodoTitle: deriveConciseTodoTitle(clean),
          },
        ],
        followUpChips: [],
      };
    }
    if (/^(alarm|wake me)\b/i.test(trimmed)) {
      const timeMatch = trimmed.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
      if (timeMatch) {
        let hh = Number.parseInt(timeMatch[1], 10);
        const mm = Number.parseInt(timeMatch[2] || "0", 10);
        const ampm = timeMatch[3]?.toLowerCase();
        if (ampm === "pm" && hh < 12) hh += 12;
        if (ampm === "am" && hh === 12) hh = 0;
        const hm = `${String(Math.min(23, hh)).padStart(2, "0")}:${String(Math.min(59, mm)).padStart(2, "0")}`;
        return {
          reply: "Alarm created locally (offline mode).",
          confidence: "high",
          actions: [
            {
              action: "create_alarm",
              title: trimmed,
              timeOfDayHm: hm,
              oneTimeDateYmd: lower.includes("tomorrow") ? tomorrowYmd : todayYmd,
            },
          ],
          followUpChips: [],
        };
      }
    }
    const cleanTodo = trimmed.replace(/^(add todo|todo|remind me to|task)[:\s-]*/i, "").trim() || trimmed;
    return {
      reply: "Captured locally in To-Do (offline mode).",
      confidence: "high",
      actions: [
        {
          action: "create_todo",
          title: cleanTodo,
          dueDateYmd: lower.includes("tomorrow") ? tomorrowYmd : todayYmd,
        },
      ],
      followUpChips: [],
    };
  }

  return null;
}

function nextShortRef(
  prefix: "n" | "t" | "e" | "a",
  existing: WorkingSetItem[]
): string {
  let idx = 1;
  while (existing.some((item) => item.ref === `${prefix}${idx}`)) {
    idx += 1;
  }
  return `${prefix}${idx}`;
}

function upsertWorkingSet(
  list: WorkingSetItem[],
  next: WorkingSetItem
): WorkingSetItem[] {
  const filtered = list.filter((item) => item.id !== next.id);
  return [next, ...filtered].slice(0, 6);
}

function executeLocalQuery(action: Extract<ParsedAction, { action: "query_local" }>): QueryResultPreview[] {
  const state = useWorkspaceStore.getState();
  const { tz, timePref, datePref } = getDisplayPrefs(state.profile);

  const todayDate = new Date();
  const tomorrowDate = new Date(Date.now() + 86_400_000);
  const weekEndMs = Date.now() + 7 * 86_400_000;
  const terms = action.searchTerms.map((t) => t.toLowerCase()).filter(Boolean);

  const matchesSearch = (text: string) =>
    terms.length === 0 || terms.some((t) => text.toLowerCase().includes(t));

  const results: QueryResultPreview[] = [];

  if (action.scope === "all" || action.scope === "todos") {
    for (const todo of state.todos) {
      if (todo.is_completed && action.dateFilter !== "all") continue;
      if (!matchesSearch(`${todo.title} ${todo.details}`)) continue;
      if (action.dateFilter === "today") {
        if (!todo.due_at || !isSameDayInTz(todo.due_at, todayDate, tz)) continue;
      } else if (action.dateFilter === "tomorrow") {
        if (!todo.due_at || !isSameDayInTz(todo.due_at, tomorrowDate, tz)) continue;
      } else if (action.dateFilter === "overdue") {
        if (!todo.due_at || !isOverdueInTz(todo.due_at, tz, todo.has_time)) continue;
      } else if (action.dateFilter === "week") {
        if (!todo.due_at || new Date(todo.due_at).getTime() > weekEndMs) continue;
      }
      results.push({
        entityType: "todo",
        entityId: todo.id,
        title: todo.title,
        subtitle: todo.due_at
          ? `${formatDateByPref(todo.due_at, datePref, tz)}${todo.has_time ? ` · ${formatTimeByPref(todo.due_at, timePref, tz)}` : ""}`
          : "Anytime",
        href: "/todos",
        isCompleted: todo.is_completed,
      });
    }
  }

  if (action.scope === "all" || action.scope === "events") {
    for (const ev of state.calendarEvents) {
      if (!matchesSearch(`${ev.title} ${ev.description}`)) continue;
      if (action.dateFilter === "today" && !isSameDayInTz(ev.start_at, todayDate, tz)) continue;
      if (action.dateFilter === "tomorrow" && !isSameDayInTz(ev.start_at, tomorrowDate, tz)) continue;
      if (
        action.dateFilter === "week" &&
        (new Date(ev.start_at).getTime() < Date.now() - 86_400_000 ||
          new Date(ev.start_at).getTime() > weekEndMs)
      ) {
        continue;
      }
      results.push({
        entityType: "event",
        entityId: ev.id,
        title: ev.title,
        subtitle: `${formatDateByPref(ev.start_at, datePref, tz)}${ev.all_day ? " · All day" : ` · ${formatTimeByPref(ev.start_at, timePref, tz)}`}`,
        href: `/calendar?date=${getLocalDateKey(new Date(ev.start_at), tz)}`,
      });
    }
  }

  if (action.scope === "all" || action.scope === "alarms") {
    for (const alarm of state.alarms) {
      if (!matchesSearch(alarm.title)) continue;
      if (action.dateFilter === "today" && !alarm.is_active) continue;
      results.push({
        entityType: "alarm",
        entityId: alarm.id,
        title: alarm.title,
        subtitle: `${formatTimeOfDay(alarm.time_of_day, timePref)}${alarm.is_active ? "" : " · Paused"}`,
        href: "/alarms",
      });
    }
  }

  if (action.scope === "all" || action.scope === "notes") {
    if (action.dateFilter === "all" || terms.length > 0) {
      for (const note of state.notes) {
        const page = state.notePages.find((p) => p.note_id === note.id);
        if (!matchesSearch(`${note.title} ${page?.content_text || ""}`)) continue;
        results.push({
          entityType: "note",
          entityId: note.id,
          pageId: page?.id,
          title: note.title || "Untitled",
          subtitle: page?.content_text
            ? page.content_text.slice(0, 72) + (page.content_text.length > 72 ? "…" : "")
            : "Note",
          href: noteHref(note.id),
        });
      }
    }
  }

  return results.slice(0, 12);
}

export function executeCommandActions(params: {
  actions: ParsedAction[];
  lastItems: WorkingSetItem[];
  candidates: WorkingSetItem[];
}): {
  cards: ExecutedActionCard[];
  queryResults: QueryResultPreview[];
  nextWorkingSet: WorkingSetItem[];
  quickChips: QuickChipOption[];
  executionSummary: string;
} {
  const store = useWorkspaceStore.getState();
  const { tz, timePref, datePref } = getDisplayPrefs(store.profile);

  const refLookup = new Map<string, WorkingSetItem>();
  for (const item of params.lastItems) refLookup.set(item.ref, item);
  for (const item of params.candidates) refLookup.set(item.ref, item);

  let workingSet = [...params.lastItems];
  const cards: ExecutedActionCard[] = [];
  const queryResults: QueryResultPreview[] = [];
  const quickChips: QuickChipOption[] = [];
  const summaryParts: string[] = [];

  for (const act of params.actions) {
    if (act.action === "query_local") {
      const found = executeLocalQuery(act);
      queryResults.push(...found);
      summaryParts.push(`queried ${act.scope} (${found.length} items)`);
      continue;
    }

    if (act.action === "add_default_note") {
      const cleanLines = act.lines.map((l) => l.trim()).filter(Boolean);
      if (cleanLines.length === 0) continue;

      const { note, page, createdNote } = ensureDefaultNotebookPage();
      const prevText = page.content_text;
      const prevJson = page.content_json;
      const appendedNodes = linesToTiptapNodes(cleanLines);
      const { nextJson, nextText } = appendNodesToTiptapDoc(
        prevJson,
        prevText,
        appendedNodes
      );

      store.updateNotePage(page.id, {
        content_json: nextJson,
        content_text: nextText,
      });

      const ref = nextShortRef("n", workingSet);
      workingSet = upsertWorkingSet(workingSet, {
        ref,
        type: "note",
        id: note.id,
        pageId: page.id,
        title: note.title || "Notebook",
      });

      const pageLabel = page.title.trim() || "Page 1";
      const preview = cleanLines.join(" ").slice(0, 72);
      cards.push({
        uid: generateId(),
        actionType: act.action,
        entityType: "note",
        entityId: note.id,
        pageId: page.id,
        title: note.title || "Notebook",
        subtitle: `${pageLabel} · Added: ${preview}${cleanLines.join(" ").length > 72 ? "…" : ""}`,
        href: noteHref(note.id),
        status: "executed",
        undoData: createdNote
          ? { kind: "delete_created", entityType: "note", entityId: note.id }
          : {
              kind: "restore_note_page",
              pageId: page.id,
              contentText: prevText,
              contentJson: prevJson,
            },
      });

      const todoChips = buildSuggestedTodoChips({
        note,
        page,
        anchorLines: cleanLines,
        suggestedTitle: act.suggestedTodoTitle,
        dueDateYmd: act.suggestedTodoDueDateYmd,
        dueTimeHm: act.suggestedTodoDueTimeHm,
        priority: act.suggestedTodoPriority,
        todayYmd: getDateInputOffset(0, tz),
      });
      quickChips.push(...todoChips);
      summaryParts.push(`appended to ${note.title || "Notebook"} (${pageLabel})`);
      continue;
    }

    if (act.action === "create_note") {
      const existingMatchingNote = store.notes.find(
        (n) => n.title.trim().toLowerCase() === act.title.trim().toLowerCase()
      );
      if (existingMatchingNote) {
        const firstPage =
          getFirstNotePage(existingMatchingNote.id, store.notePages) ||
          store.createNotePage(existingMatchingNote.id, "Page 1");
        if (firstPage) {
          const lines = act.bodyLines.map((l) => l.trim()).filter(Boolean);
          const prevText = firstPage.content_text;
          const prevJson = firstPage.content_json;
          if (lines.length > 0) {
            const appendedNodes = linesToTiptapNodes(lines);
            const { nextJson, nextText } = appendNodesToTiptapDoc(
              prevJson,
              prevText,
              appendedNodes
            );
            store.updateNotePage(firstPage.id, {
              content_json: nextJson,
              content_text: nextText,
            });
          }
          const ref = nextShortRef("n", workingSet);
          workingSet = upsertWorkingSet(workingSet, {
            ref,
            type: "note",
            id: existingMatchingNote.id,
            pageId: firstPage.id,
            title: existingMatchingNote.title,
          });
          cards.push({
            uid: generateId(),
            actionType: "append_note_page",
            entityType: "note",
            entityId: existingMatchingNote.id,
            pageId: firstPage.id,
            title: existingMatchingNote.title,
            subtitle:
              lines.length > 0
                ? `${firstPage.title || "Page 1"} · Added: ${lines.join(" · ").slice(0, 72)}`
                : "Opened existing note",
            href: noteHref(existingMatchingNote.id),
            status: "executed",
            undoData: {
              kind: "restore_note_page",
              pageId: firstPage.id,
              contentText: prevText,
              contentJson: prevJson,
            },
          });
          if (act.suggestedTodoTitle && lines.length > 0) {
            quickChips.push(
              ...buildSuggestedTodoChips({
                note: existingMatchingNote,
                page: firstPage,
                anchorLines: lines,
                suggestedTitle: act.suggestedTodoTitle,
                dueDateYmd: act.suggestedTodoDueDateYmd,
                priority: act.suggestedTodoPriority,
                todayYmd: getDateInputOffset(0, tz),
              })
            );
          }
          summaryParts.push(`appended to note ${ref} "${existingMatchingNote.title}"`);
          continue;
        }
      }

      const bodyText = act.bodyLines.join("\n").trim();
      const contentJson = buildTiptapDocFromLines(act.bodyLines);
      const { note, page } = store.createNote({
        title: act.title,
        pageTitle: act.pageTitle || "Page 1",
        bodyText,
        contentJson,
        isPinned: act.isPinned ?? false,
      });
      const ref = nextShortRef("n", workingSet);
      workingSet = upsertWorkingSet(workingSet, {
        ref,
        type: "note",
        id: note.id,
        pageId: page.id,
        title: note.title,
      });
      cards.push({
        uid: generateId(),
        actionType: act.action,
        entityType: "note",
        entityId: note.id,
        pageId: page.id,
        title: note.title,
        subtitle: bodyText ? bodyText.slice(0, 80) : "Empty note created",
        href: noteHref(note.id),
        status: "executed",
        undoData: { kind: "delete_created", entityType: "note", entityId: note.id },
      });
      if (act.suggestedTodoTitle && act.bodyLines.length > 0) {
        quickChips.push(
          ...buildSuggestedTodoChips({
            note,
            page,
            anchorLines: act.bodyLines,
            suggestedTitle: act.suggestedTodoTitle,
            dueDateYmd: act.suggestedTodoDueDateYmd,
            priority: act.suggestedTodoPriority,
            todayYmd: getDateInputOffset(0, tz),
          })
        );
      }
      summaryParts.push(`created note ${ref} "${note.title}"`);
      continue;
    }

    if (act.action === "append_note_page") {
      const target = refLookup.get(act.targetRef);
      if (!target || target.type !== "note") continue;
      const note = store.notes.find((n) => n.id === target.id);
      const page: NotePage | undefined =
        getFirstNotePage(target.id, store.notePages) ||
        (target.pageId ? store.notePages.find((p) => p.id === target.pageId) : undefined);
      if (!page) continue;

      const prevText = page.content_text;
      const prevJson = page.content_json;
      const appendedNodes = linesToTiptapNodes(act.lines);
      const { nextJson, nextText } = appendNodesToTiptapDoc(
        prevJson,
        prevText,
        appendedNodes
      );

      store.updateNotePage(page.id, {
        content_json: nextJson,
        content_text: nextText,
      });
      workingSet = upsertWorkingSet(workingSet, {
        ...target,
        pageId: page.id,
      });
      cards.push({
        uid: generateId(),
        actionType: act.action,
        entityType: "note",
        entityId: target.id,
        pageId: page.id,
        title: target.title,
        subtitle: `Added: ${act.lines.join(" · ").slice(0, 72)}`,
        href: noteHref(target.id),
        status: "executed",
        undoData: {
          kind: "restore_note_page",
          pageId: page.id,
          contentText: prevText,
          contentJson: prevJson,
        },
      });
      if (note && act.suggestedTodoTitle) {
        quickChips.push(
          ...buildSuggestedTodoChips({
            note,
            page,
            anchorLines: act.lines,
            suggestedTitle: act.suggestedTodoTitle,
            dueDateYmd: act.suggestedTodoDueDateYmd,
            priority: act.suggestedTodoPriority,
            todayYmd: getDateInputOffset(0, tz),
          })
        );
      }
      summaryParts.push(`appended to note ${target.ref} "${target.title}"`);
      continue;
    }

    if (act.action === "create_todo") {
      const rawTitle = act.title.trim();
      const isLongTodo = rawTitle.length > 50;
      const resolvedTitle = isLongTodo
        ? deriveConciseTodoTitle(rawTitle).slice(0, 50).trimEnd()
        : rawTitle;
      const existingDetails = (act.details ?? "").trim();
      const resolvedDetails = isLongTodo
        ? existingDetails
          ? `${rawTitle}\n${existingDetails}`
          : rawTitle
        : existingDetails;

      const hasTime = Boolean(act.dueTimeHm);
      const dueAt = act.dueDateYmd
        ? buildDateTimeIso(act.dueDateYmd, act.dueTimeHm || undefined)
        : null;
      const created = store.createTodo({
        title: resolvedTitle,
        dueAt,
        hasTime,
        priority: act.priority ?? 0,
        details: resolvedDetails,
        rrule: act.rrule ?? null,
        reminderType: act.reminderType ?? "none",
        reminderOffsetMins: act.reminderOffsetMins ?? 0,
        groupId: act.groupId ?? null,
      });
      if (!created) continue;
      const ref = nextShortRef("t", workingSet);
      const subtitle = created.due_at
        ? `${formatDateByPref(created.due_at, datePref, tz)}${created.has_time ? ` · ${formatTimeByPref(created.due_at, timePref, tz)}` : ""}`
        : "Anytime";
      workingSet = upsertWorkingSet(workingSet, {
        ref,
        type: "todo",
        id: created.id,
        title: created.title,
        subtitle,
        isCompleted: false,
        priority: created.priority,
      });
      cards.push({
        uid: generateId(),
        actionType: act.action,
        entityType: "todo",
        entityId: created.id,
        title: created.title,
        subtitle,
        href: "/todos",
        status: "executed",
        undoData: { kind: "delete_created", entityType: "todo", entityId: created.id },
      });
      if (created.priority < 3) {
        quickChips.push({
          label: "High priority",
          kind: "local_patch",
          targetType: "todo",
          targetId: created.id,
          patch: { priority: 3 },
        });
      }
      if (!created.has_time && created.due_at) {
        quickChips.push({
          label: "Set 9:00 AM",
          kind: "local_patch",
          targetType: "todo",
          targetId: created.id,
          patch: {
            due_at: buildDateTimeIso(getLocalDateKey(new Date(created.due_at), tz), "09:00"),
            has_time: true,
          },
        });
      }
      summaryParts.push(`created todo ${ref} "${created.title}"`);
      continue;
    }

    if (act.action === "update_todo" || act.action === "toggle_todo") {
      const target = refLookup.get(act.targetRef);
      if (!target || target.type !== "todo") continue;
      const existing = store.todos.find((t) => t.id === target.id);
      if (!existing) continue;

      if (act.action === "toggle_todo") {
        const nextCompleted = act.isCompleted ?? !existing.is_completed;
        if (nextCompleted !== existing.is_completed) {
          store.toggleTodo(existing.id);
        }
        workingSet = upsertWorkingSet(workingSet, {
          ...target,
          isCompleted: nextCompleted,
        });
        cards.push({
          uid: generateId(),
          actionType: act.action,
          entityType: "todo",
          entityId: existing.id,
          title: existing.title,
          subtitle: nextCompleted ? "Marked completed" : "Reopened",
          href: "/todos",
          status: "executed",
          undoData: { kind: "restore_todo", snapshot: existing as unknown as Record<string, unknown> },
        });
        summaryParts.push(`${nextCompleted ? "completed" : "reopened"} todo ${target.ref}`);
        continue;
      }

      const patch: Partial<Todo> = {};
      if (act.title !== undefined) patch.title = act.title;
      if (act.priority !== undefined) patch.priority = act.priority;
      if (act.details !== undefined) patch.details = act.details;
      if (act.rrule !== undefined) patch.rrule = act.rrule;
      if (act.reminderType !== undefined) patch.reminder_type = act.reminderType;
      if (act.isCompleted !== undefined) {
        patch.is_completed = act.isCompleted;
        patch.completed_at = act.isCompleted ? new Date().toISOString() : null;
      }

      if (act.dueDateYmd !== undefined || act.dueTimeHm !== undefined) {
        if (act.dueDateYmd === null) {
          patch.due_at = null;
          patch.has_time = false;
        } else {
          const baseYmd =
            act.dueDateYmd ||
            (existing.due_at ? getLocalDateKey(new Date(existing.due_at), tz) : getDateInputOffset(0, tz));
          const nextTime =
            act.dueTimeHm !== undefined
              ? act.dueTimeHm
              : existing.has_time && existing.due_at
              ? (() => {
                  const d = new Date(existing.due_at);
                  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
                })()
              : null;
          patch.due_at = buildDateTimeIso(baseYmd, nextTime || undefined);
          patch.has_time = Boolean(nextTime);
        }
      }

      store.updateTodo(existing.id, patch);
      const updated = useWorkspaceStore.getState().todos.find((t) => t.id === existing.id) || existing;
      const subtitle = updated.due_at
        ? `${formatDateByPref(updated.due_at, datePref, tz)}${updated.has_time ? ` · ${formatTimeByPref(updated.due_at, timePref, tz)}` : ""}`
        : "Updated";

      workingSet = upsertWorkingSet(workingSet, {
        ...target,
        title: updated.title,
        priority: updated.priority,
        isCompleted: updated.is_completed,
        subtitle,
      });
      cards.push({
        uid: generateId(),
        actionType: act.action,
        entityType: "todo",
        entityId: existing.id,
        title: updated.title,
        subtitle: `Updated · ${subtitle}`,
        href: "/todos",
        status: "executed",
        undoData: { kind: "restore_todo", snapshot: existing as unknown as Record<string, unknown> },
      });
      summaryParts.push(`updated todo ${target.ref} "${updated.title}"`);
      continue;
    }

    if (act.action === "create_event") {
      const allDay = act.startTimeHm ? false : (act.allDay ?? true);
      const startAt = buildDateTimeIso(
        act.startDateYmd,
        allDay ? undefined : act.startTimeHm || "09:00"
      );
      const endAt =
        !allDay && act.endTimeHm
          ? buildDateTimeIso(act.startDateYmd, act.endTimeHm)
          : null;
      const created = store.createEvent({
        title: act.title,
        startAt,
        endAt,
        allDay,
        description: act.description ?? "",
        reminderType: act.reminderType ?? "none",
        reminderOffsetMins: act.reminderOffsetMins ?? 0,
      });
      if (!created) continue;
      const ref = nextShortRef("e", workingSet);
      const timeRangeText = created.all_day
        ? " · All day"
        : created.end_at
        ? ` · ${formatTimeByPref(created.start_at, timePref, tz)} - ${formatTimeByPref(created.end_at, timePref, tz)}`
        : ` · ${formatTimeByPref(created.start_at, timePref, tz)}`;
      const subtitle = `${formatDateByPref(created.start_at, datePref, tz)}${timeRangeText}`;
      workingSet = upsertWorkingSet(workingSet, {
        ref,
        type: "event",
        id: created.id,
        title: created.title,
        subtitle,
      });
      cards.push({
        uid: generateId(),
        actionType: act.action,
        entityType: "event",
        entityId: created.id,
        title: created.title,
        subtitle,
        href: `/calendar?date=${act.startDateYmd}`,
        status: "executed",
        undoData: { kind: "delete_created", entityType: "event", entityId: created.id },
      });
      if (created.all_day) {
        quickChips.push({
          label: "Set 10:00 AM",
          kind: "local_patch",
          targetType: "event",
          targetId: created.id,
          patch: {
            start_at: buildDateTimeIso(act.startDateYmd, "10:00"),
            all_day: false,
          },
        });
      }
      summaryParts.push(`created event ${ref} "${created.title}"`);
      continue;
    }

    if (act.action === "update_event") {
      const target = refLookup.get(act.targetRef);
      if (!target || target.type !== "event") continue;
      const existing = store.calendarEvents.find((e) => e.id === target.id);
      if (!existing) continue;

      const patch: Partial<CalendarEvent> = {};
      if (act.title !== undefined) patch.title = act.title;
      if (act.description !== undefined) patch.description = act.description;
      if (act.reminderType !== undefined) patch.reminder_type = act.reminderType;
      if (act.reminderOffsetMins !== undefined) {
        patch.reminder_offset_mins = act.reminderOffsetMins;
        if (act.reminderType === undefined && existing.reminder_type === "none") {
          patch.reminder_type = "push";
        }
      }

      if (
        act.startDateYmd !== undefined ||
        act.startTimeHm !== undefined ||
        act.endTimeHm !== undefined ||
        act.allDay !== undefined
      ) {
        const ymd = act.startDateYmd || getLocalDateKey(new Date(existing.start_at), tz);
        const allDay = act.startTimeHm
          ? false
          : (act.allDay ?? existing.all_day);
        patch.all_day = allDay;
        patch.start_at = buildDateTimeIso(
          ymd,
          allDay ? undefined : act.startTimeHm || "09:00"
        );
        if (act.endTimeHm) {
          patch.end_at = buildDateTimeIso(ymd, act.endTimeHm);
        } else if (allDay) {
          patch.end_at = null;
        }
      }

      store.updateEvent(existing.id, patch);
      const updated =
        useWorkspaceStore.getState().calendarEvents.find((e) => e.id === existing.id) ||
        existing;
      const timeRangeText = updated.all_day
        ? " · All day"
        : updated.end_at
        ? ` · ${formatTimeByPref(updated.start_at, timePref, tz)} - ${formatTimeByPref(updated.end_at, timePref, tz)}`
        : ` · ${formatTimeByPref(updated.start_at, timePref, tz)}`;
      const reminderText =
        updated.reminder_type !== "none"
          ? updated.reminder_offset_mins > 0
            ? ` · ${updated.reminder_offset_mins}m before`
            : " · At time"
          : "";
      const subtitle = `${formatDateByPref(updated.start_at, datePref, tz)}${timeRangeText}${reminderText}`;
      workingSet = upsertWorkingSet(workingSet, {
        ...target,
        title: updated.title,
        subtitle,
      });
      cards.push({
        uid: generateId(),
        actionType: act.action,
        entityType: "event",
        entityId: existing.id,
        title: updated.title,
        subtitle: `Updated · ${subtitle}`,
        href: `/calendar?date=${getLocalDateKey(new Date(updated.start_at), tz)}`,
        status: "executed",
        undoData: { kind: "restore_event", snapshot: existing as unknown as Record<string, unknown> },
      });
      summaryParts.push(`updated event ${target.ref} "${updated.title}"`);
      continue;
    }

    if (act.action === "create_alarm") {
      const created = store.createAlarm({
        title: act.title,
        timeOfDay: act.timeOfDayHm,
        oneTimeDate: act.rrule ? null : act.oneTimeDateYmd ?? null,
        rrule: act.rrule ?? null,
        soundPreset: act.soundPreset ?? DEFAULT_ALARM_SOUND_PRESET,
      });
      if (!created) continue;
      const ref = nextShortRef("a", workingSet);
      const subtitle = `${formatTimeOfDay(created.time_of_day, timePref)}${created.rrule ? " · Recurring" : ""}`;
      workingSet = upsertWorkingSet(workingSet, {
        ref,
        type: "alarm",
        id: created.id,
        title: created.title,
        subtitle,
        isActive: created.is_active,
      });
      cards.push({
        uid: generateId(),
        actionType: act.action,
        entityType: "alarm",
        entityId: created.id,
        title: created.title,
        subtitle,
        href: "/alarms",
        status: "executed",
        undoData: { kind: "delete_created", entityType: "alarm", entityId: created.id },
      });
      if (!created.rrule) {
        quickChips.push({
          label: "Repeat daily",
          kind: "local_patch",
          targetType: "alarm",
          targetId: created.id,
          patch: { rrule: "FREQ=DAILY" },
        });
      }
      summaryParts.push(`created alarm ${ref} "${created.title}" at ${subtitle}`);
      continue;
    }

    if (act.action === "update_alarm" || act.action === "toggle_alarm") {
      const target = refLookup.get(act.targetRef);
      if (!target || target.type !== "alarm") continue;
      const existing = store.alarms.find((a) => a.id === target.id);
      if (!existing) continue;

      if (act.action === "toggle_alarm") {
        const nextActive = act.isActive ?? !existing.is_active;
        if (nextActive !== existing.is_active) {
          store.toggleAlarm(existing.id);
        }
        workingSet = upsertWorkingSet(workingSet, {
          ...target,
          isActive: nextActive,
        });
        cards.push({
          uid: generateId(),
          actionType: act.action,
          entityType: "alarm",
          entityId: existing.id,
          title: existing.title,
          subtitle: nextActive ? "Alarm enabled" : "Alarm paused",
          href: "/alarms",
          status: "executed",
          undoData: { kind: "restore_alarm", snapshot: existing as unknown as Record<string, unknown> },
        });
        summaryParts.push(`${nextActive ? "enabled" : "paused"} alarm ${target.ref}`);
        continue;
      }

      const patch: Partial<Alarm> & { oneTimeDate?: string | null } = {};
      if (act.title !== undefined) patch.title = act.title;
      if (act.timeOfDayHm !== undefined) patch.time_of_day = normalizeTimeOfDay(act.timeOfDayHm);
      if (act.rrule !== undefined) patch.rrule = act.rrule;
      if (act.oneTimeDateYmd !== undefined) patch.oneTimeDate = act.oneTimeDateYmd;
      if (act.isActive !== undefined) patch.is_active = act.isActive;

      store.updateAlarm(existing.id, patch);
      const updated = useWorkspaceStore.getState().alarms.find((a) => a.id === existing.id) || existing;
      const subtitle = formatTimeOfDay(updated.time_of_day, timePref);
      workingSet = upsertWorkingSet(workingSet, {
        ...target,
        title: updated.title,
        isActive: updated.is_active,
        subtitle,
      });
      cards.push({
        uid: generateId(),
        actionType: act.action,
        entityType: "alarm",
        entityId: existing.id,
        title: updated.title,
        subtitle: `Updated · ${subtitle}`,
        href: "/alarms",
        status: "executed",
        undoData: { kind: "restore_alarm", snapshot: existing as unknown as Record<string, unknown> },
      });
      summaryParts.push(`updated alarm ${target.ref}`);
      continue;
    }

    if (act.action === "delete_item") {
      const target = refLookup.get(act.targetRef);
      if (!target) continue;
      cards.push({
        uid: generateId(),
        actionType: act.action,
        entityType: target.type,
        entityId: target.id,
        pageId: target.pageId,
        title: target.title,
        subtitle: act.reason || `Delete this ${target.type}?`,
        href: target.type === "note" ? noteHref(target.id) : `/${target.type}s`,
        status: "pending_confirm",
        pendingDeleteAction: act,
      });
      summaryParts.push(`requested confirmation to delete ${target.ref} "${target.title}"`);
    }
  }

  return {
    cards,
    queryResults,
    nextWorkingSet: workingSet,
    quickChips: quickChips.slice(0, 3),
    executionSummary: summaryParts.join("; "),
  };
}

export function confirmDeleteCard(card: ExecutedActionCard): ExecutedActionCard {
  const store = useWorkspaceStore.getState();
  if (card.entityType === "todo") {
    const snap = store.deleteTodo(card.entityId);
    if (snap) {
      return {
        ...card,
        status: "confirmed",
        subtitle: "Deleted To-Do",
        undoData: {
          kind: "recreate_deleted",
          entityType: "todo",
          snapshot: snap as unknown as Record<string, unknown>,
        },
      };
    }
  } else if (card.entityType === "alarm") {
    const snap = store.deleteAlarm(card.entityId);
    if (snap) {
      return {
        ...card,
        status: "confirmed",
        subtitle: "Deleted Alarm",
        undoData: {
          kind: "recreate_deleted",
          entityType: "alarm",
          snapshot: snap as unknown as Record<string, unknown>,
        },
      };
    }
  } else if (card.entityType === "event") {
    const snap = store.calendarEvents.find((e) => e.id === card.entityId);
    store.deleteEvent(card.entityId);
    if (snap) {
      return {
        ...card,
        status: "confirmed",
        subtitle: "Deleted Event",
        undoData: {
          kind: "recreate_deleted",
          entityType: "event",
          snapshot: snap as unknown as Record<string, unknown>,
        },
      };
    }
  } else if (card.entityType === "note") {
    const note = store.notes.find((n) => n.id === card.entityId);
    const page = store.notePages.find((p) => p.note_id === card.entityId);
    store.deleteNote(card.entityId);
    if (note) {
      return {
        ...card,
        status: "confirmed",
        subtitle: "Deleted Note",
        undoData: {
          kind: "recreate_deleted",
          entityType: "note",
          snapshot: { note, page } as unknown as Record<string, unknown>,
        },
      };
    }
  }
  return { ...card, status: "cancelled", subtitle: "Item no longer exists" };
}

export function undoCommandCard(card: ExecutedActionCard): ExecutedActionCard | null {
  if (!card.undoData) return null;
  const store = useWorkspaceStore.getState();
  const undo = card.undoData;

  if (undo.kind === "delete_created") {
    if (undo.entityType === "todo") store.deleteTodo(undo.entityId);
    else if (undo.entityType === "alarm") store.deleteAlarm(undo.entityId);
    else if (undo.entityType === "event") store.deleteEvent(undo.entityId);
    else if (undo.entityType === "note") store.deleteNote(undo.entityId);
    return { ...card, status: "undone", subtitle: "Undone" };
  }

  if (undo.kind === "delete_linked_todo") {
    store.deleteTodo(undo.todoId);
    const page = store.notePages.find((p) => p.id === undo.pageId);
    if (page) {
      const removed = removeTaskItemFromTiptapDoc(
        page.content_json,
        page.content_text,
        undo.todoTitle
      );
      if (removed.changed) {
        store.updateNotePage(page.id, {
          content_json: removed.nextJson,
          content_text: removed.nextText,
        });
      }
    }
    return { ...card, status: "undone", subtitle: "Undone" };
  }

  if (undo.kind === "restore_todo") {
    const snap = undo.snapshot as unknown as Todo;
    store.updateTodo(snap.id, {
      title: snap.title,
      details: snap.details,
      due_at: snap.due_at,
      has_time: snap.has_time,
      priority: snap.priority,
      rrule: snap.rrule,
      reminder_type: snap.reminder_type,
      is_completed: snap.is_completed,
      completed_at: snap.completed_at,
    });
    return { ...card, status: "undone", subtitle: "Reverted" };
  }

  if (undo.kind === "restore_alarm") {
    const snap = undo.snapshot as unknown as Alarm;
    store.updateAlarm(snap.id, {
      title: snap.title,
      time_of_day: snap.time_of_day,
      rrule: snap.rrule,
      is_active: snap.is_active,
    });
    return { ...card, status: "undone", subtitle: "Reverted" };
  }

  if (undo.kind === "restore_event") {
    const snap = undo.snapshot as unknown as CalendarEvent;
    store.updateEvent(snap.id, {
      title: snap.title,
      description: snap.description,
      start_at: snap.start_at,
      end_at: snap.end_at,
      all_day: snap.all_day,
      reminder_type: snap.reminder_type,
    });
    return { ...card, status: "undone", subtitle: "Reverted" };
  }

  if (undo.kind === "restore_note_page") {
    store.updateNotePage(undo.pageId, {
      content_text: undo.contentText,
      content_json: undo.contentJson as NonNullable<Json>,
    });
    return { ...card, status: "undone", subtitle: "Reverted note edit" };
  }

  if (undo.kind === "recreate_deleted") {
    if (undo.entityType === "todo") {
      store.restoreTodo(undo.snapshot as unknown as Todo);
    } else if (undo.entityType === "alarm") {
      store.restoreAlarm(undo.snapshot as unknown as Alarm);
    } else if (undo.entityType === "event") {
      const ev = undo.snapshot as unknown as CalendarEvent;
      store.createEvent({
        title: ev.title,
        startAt: ev.start_at,
        endAt: ev.end_at,
        allDay: ev.all_day,
        description: ev.description,
        color: ev.color,
        reminderType: ev.reminder_type as ReminderType,
        reminderOffsetMins: ev.reminder_offset_mins,
      });
    } else if (undo.entityType === "note") {
      const payload = undo.snapshot as unknown as {
        note: { title: string; color: string; icon: string | null; is_pinned: boolean };
        page?: { title: string; content_text: string; content_json: NonNullable<Json> };
      };
      store.createNote({
        title: payload.note.title,
        color: payload.note.color,
        icon: payload.note.icon,
        isPinned: payload.note.is_pinned,
        pageTitle: payload.page?.title || "Overview",
        bodyText: payload.page?.content_text || "",
        contentJson: payload.page?.content_json,
      });
    }
    return { ...card, status: "undone", subtitle: "Restored" };
  }

  return null;
}

export function applyQuickChipPatch(chip: QuickChipOption): string | null {
  if (chip.kind !== "local_patch" || !chip.targetId || !chip.patch) return null;
  const store = useWorkspaceStore.getState();

  if (chip.targetType === "todo") {
    store.updateTodo(chip.targetId, chip.patch as Partial<Todo>);
    return `Updated To-Do (${chip.label})`;
  }
  if (chip.targetType === "event") {
    store.updateEvent(chip.targetId, chip.patch as Partial<CalendarEvent>);
    return `Updated Event (${chip.label})`;
  }
  if (chip.targetType === "alarm") {
    store.updateAlarm(chip.targetId, chip.patch as Partial<Alarm>);
    return `Updated Alarm (${chip.label})`;
  }
  return null;
}

/**
 * 0ms local execution when the user clicks a suggested "Add to To-Do" chip
 * after adding a note: creates the To-Do with concise title + full note details,
 * links it to the note page via note_page_id, and inserts a synced checklist
 * item right below the original note content.
 */
export function executeLinkedTodoChip(
  chip: QuickChipOption,
  workingSet: WorkingSetItem[]
): {
  card: ExecutedActionCard;
  nextWorkingSet: WorkingSetItem[];
  replyText: string;
  followUpChips: QuickChipOption[];
} | null {
  if (chip.kind !== "create_linked_todo" || !chip.todoDraft) return null;
  const draft = chip.todoDraft;
  const store = useWorkspaceStore.getState();
  const { tz, timePref, datePref } = getDisplayPrefs(store.profile);

  let targetPage = store.notePages.find((p) => p.id === draft.notePageId);
  let targetNote = store.notes.find((n) => n.id === draft.noteId);
  if (!targetPage || !targetNote) {
    const ensured = ensureDefaultNotebookPage();
    targetNote = ensured.note;
    targetPage = ensured.page;
  }

  const hasTime = Boolean(draft.dueDateYmd && draft.dueTimeHm);
  const dueAt = draft.dueDateYmd
    ? buildDateTimeIso(draft.dueDateYmd, draft.dueTimeHm || undefined)
    : null;

  const created = store.createTodo({
    title: draft.title,
    details: draft.details,
    notePageId: targetPage.id,
    dueAt,
    hasTime,
    priority: draft.priority ?? 0,
  });
  if (!created) return null;

  const { nextJson, nextText } = insertLinkedTaskItemInTiptapDoc(
    targetPage.content_json,
    targetPage.content_text,
    created.title,
    draft.anchorLines
  );
  store.updateNotePage(targetPage.id, {
    content_json: nextJson,
    content_text: nextText,
  });

  const noteLabel = targetNote.title.trim() || "Notebook";
  const pageLabel = targetPage.title.trim() || "Page 1";
  const schedulePart = created.due_at
    ? `${formatDateByPref(created.due_at, datePref, tz)}${created.has_time ? ` · ${formatTimeByPref(created.due_at, timePref, tz)}` : ""}`
    : "Anytime";
  const subtitle = `${schedulePart} · Linked to ${noteLabel} / ${pageLabel}`;

  const ref = nextShortRef("t", workingSet);
  const nextWorkingSet = upsertWorkingSet(workingSet, {
    ref,
    type: "todo",
    id: created.id,
    title: created.title,
    subtitle,
    isCompleted: false,
    priority: created.priority,
  });

  const card: ExecutedActionCard = {
    uid: generateId(),
    actionType: "create_todo",
    entityType: "todo",
    entityId: created.id,
    pageId: targetPage.id,
    title: created.title,
    subtitle,
    href: "/todos",
    status: "executed",
    undoData: {
      kind: "delete_linked_todo",
      todoId: created.id,
      todoTitle: created.title,
      pageId: targetPage.id,
    },
  };

  const followUpChips: QuickChipOption[] = [];
  if (created.priority < 3) {
    followUpChips.push({
      label: "High priority",
      kind: "local_patch",
      targetType: "todo",
      targetId: created.id,
      patch: { priority: 3 },
    });
  }
  if (!created.due_at) {
    const todayYmd = getDateInputOffset(0, tz);
    followUpChips.push({
      label: "Due today",
      kind: "local_patch",
      targetType: "todo",
      targetId: created.id,
      patch: {
        due_at: buildDateTimeIso(todayYmd),
        has_time: false,
      },
    });
  }

  return {
    card,
    nextWorkingSet,
    replyText: `Added To-Do "${created.title}" and linked a checklist in ${noteLabel} (${pageLabel}).`,
    followUpChips,
  };
}
