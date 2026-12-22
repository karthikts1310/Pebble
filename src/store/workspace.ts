"use client";

import { create } from "zustand";
import { enqueueUpsert, getLocalDb } from "@/lib/db/dexie";
import { runSyncCycle } from "@/lib/sync/engine";
import { generateId, getBrowserTimezone, NOTE_COLORS } from "@/lib/utils";
import type {
  Alarm,
  CalendarEvent,
  Json,
  Note,
  NotePage,
  Profile,
  ReminderType,
  SoundPreset,
  Todo,
} from "@/types/database";

export type SyncStatus = "idle" | "syncing" | "synced" | "offline" | "error";
export type QuickCaptureType = "note" | "todo" | "event" | "reminder";

interface CreateNoteInput {
  title: string;
  color?: string;
  icon?: string | null;
  isPinned?: boolean;
  pageTitle?: string;
  bodyText?: string;
  contentJson?: NonNullable<Json>;
}

interface CreateTodoInput {
  title: string;
  dueAt?: string | null;
  hasTime?: boolean;
  priority?: number;
  details?: string;
  notePageId?: string | null;
  reminderType?: ReminderType;
  reminderOffsetMins?: number;
}

interface CreateEventInput {
  title: string;
  startAt: string;
  endAt?: string | null;
  allDay?: boolean;
  description?: string;
  color?: string;
}

interface CreateAlarmInput {
  title: string;
  timeOfDay: string;
  rrule?: string | null;
  nextTriggerAt?: string | null;
  soundPreset?: SoundPreset;
  snoozeMinutes?: number;
  isActive?: boolean;
}

interface WorkspaceState {
  userId: string | null;
  userEmail: string | null;
  profile: Profile | null;
  notes: Note[];
  notePages: NotePage[];
  todos: Todo[];
  alarms: Alarm[];
  calendarEvents: CalendarEvent[];

  hydrated: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  pendingCount: number;
  syncError: string | null;

  sidebarCollapsed: boolean;
  mobileSidebarOpen: boolean;
  searchOpen: boolean;
  quickCaptureOpen: boolean;
  quickCaptureDefaultType: QuickCaptureType;
  helpOpen: boolean;

  setSidebarCollapsed: (v: boolean) => void;
  setMobileSidebarOpen: (v: boolean) => void;
  setSearchOpen: (v: boolean) => void;
  openQuickCapture: (type?: QuickCaptureType) => void;
  setQuickCaptureOpen: (v: boolean) => void;
  setHelpOpen: (v: boolean) => void;

  hydrate: (userId: string, email: string | null, fallbackFullName?: string) => Promise<void>;
  syncNow: () => Promise<void>;
  flushSyncNow: () => Promise<void>;
  resetWorkspace: () => void;

  updateProfile: (patch: Partial<Omit<Profile, "id" | "created_at">>) => Promise<void>;

  createNote: (input: CreateNoteInput) => { note: Note; page: NotePage };
  updateNote: (id: string, patch: Partial<Omit<Note, "id" | "user_id" | "created_at">>) => void;
  togglePinNote: (id: string) => void;
  deleteNote: (id: string) => void;
  createNotePage: (noteId: string, title?: string) => NotePage | null;
  updateNotePage: (pageId: string, patch: Partial<Pick<NotePage, "title" | "content_text" | "content_json" | "sort_order">>) => void;
  reorderNotePages: (noteId: string, orderedPageIds: string[]) => void;
  deleteNotePage: (pageId: string) => void;
  duplicateNotePage: (pageId: string) => NotePage | null;

  createTodo: (input: CreateTodoInput) => Todo | null;
  updateTodo: (id: string, patch: Partial<Omit<Todo, "id" | "user_id" | "created_at">>) => void;
  toggleTodo: (id: string) => void;
  deleteTodo: (id: string) => void;

  createEvent: (input: CreateEventInput) => CalendarEvent | null;
  updateEvent: (id: string, patch: Partial<Omit<CalendarEvent, "id" | "user_id" | "created_at">>) => void;
  deleteEvent: (id: string) => void;

  createAlarm: (input: CreateAlarmInput) => Alarm | null;
  updateAlarm: (id: string, patch: Partial<Omit<Alarm, "id" | "user_id" | "created_at">>) => void;
  toggleAlarm: (id: string) => void;
  deleteAlarm: (id: string) => void;
}

let syncTimer: ReturnType<typeof setTimeout> | null = null;

// Regular edits persist locally right away and sync automatically every 1 minute
// (driven by the WorkspaceShell interval). Manual Save / Sync Now calls flushSyncNow().
function scheduleSync(_get: () => WorkspaceState) {
  void _get;
}

function scheduleFollowUpSync(get: () => WorkspaceState, delayMs = 800) {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void get().syncNow();
  }, delayMs);
}

function defaultProfile(userId: string, fallbackName = ""): Profile {
  const now = new Date().toISOString();
  return {
    id: userId,
    full_name: fallbackName,
    timezone: getBrowserTimezone(),
    week_start: 0,
    date_format: "MMM D, YYYY",
    time_format: "12h",
    sound_enabled: true,
    vibration_enabled: true,
    welcome_dismissed: false,
    created_at: now,
    updated_at: now,
  };
}

function filterActive<T extends { deleted_at: string | null }>(rows: T[]): T[] {
  return rows.filter((row) => !row.deleted_at);
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  userId: null,
  userEmail: null,
  profile: null,
  notes: [],
  notePages: [],
  todos: [],
  alarms: [],
  calendarEvents: [],

  hydrated: false,
  syncStatus: "idle",
  lastSyncedAt: null,
  pendingCount: 0,
  syncError: null,

  sidebarCollapsed: false,
  mobileSidebarOpen: false,
  searchOpen: false,
  quickCaptureOpen: false,
  quickCaptureDefaultType: "todo",
  helpOpen: false,

  setSidebarCollapsed: (v) => {
    set({ sidebarCollapsed: v });
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("pebble_sidebar_collapsed", v ? "1" : "0");
      } catch {
        // ignore storage errors
      }
    }
  },
  setMobileSidebarOpen: (v) => set({ mobileSidebarOpen: v }),
  setSearchOpen: (v) => set({ searchOpen: v }),
  openQuickCapture: (type = "todo") =>
    set({ quickCaptureOpen: true, quickCaptureDefaultType: type }),
  setQuickCaptureOpen: (v) => set({ quickCaptureOpen: v }),
  setHelpOpen: (v) => set({ helpOpen: v }),

  hydrate: async (userId, email, fallbackFullName = "") => {
    if (typeof window === "undefined") return;
    const savedCollapsed = (() => {
      try {
        return window.localStorage.getItem("pebble_sidebar_collapsed") === "1";
      } catch {
        return false;
      }
    })();

    const db = getLocalDb();
    const [profileRow, notes, notePages, todos, alarms, calendarEvents, pendingCount, lastMeta] =
      await Promise.all([
        db.profiles.get(userId),
        db.notes.where("user_id").equals(userId).toArray(),
        db.note_pages.where("user_id").equals(userId).toArray(),
        db.todos.where("user_id").equals(userId).toArray(),
        db.alarms.where("user_id").equals(userId).toArray(),
        db.calendar_events.where("user_id").equals(userId).toArray(),
        db.sync_queue.where("user_id").equals(userId).count(),
        db.meta.get(`last_synced_at:${userId}`),
      ]);

    const resolvedProfile = profileRow ?? defaultProfile(userId, fallbackFullName);

    // Immediate zero-lag render from IndexedDB cache
    set({
      userId,
      userEmail: email,
      profile: resolvedProfile,
      notes: filterActive(notes).sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
      notePages: filterActive(notePages).sort((a, b) => a.sort_order - b.sort_order),
      todos: filterActive(todos).sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
      alarms: filterActive(alarms).sort((a, b) => a.time_of_day.localeCompare(b.time_of_day)),
      calendarEvents: filterActive(calendarEvents).sort((a, b) =>
        a.start_at.localeCompare(b.start_at)
      ),
      pendingCount,
      lastSyncedAt: lastMeta?.value ?? null,
      sidebarCollapsed: savedCollapsed,
      hydrated: true,
    });

    // Background delta sync with Supabase
    await get().syncNow();

    // If profile exists with default UTC timezone on a non-UTC browser and never set, update quietly
    const postSyncProfile = get().profile;
    const browserTz = getBrowserTimezone();
    if (
      postSyncProfile &&
      !profileRow &&
      postSyncProfile.timezone === "UTC" &&
      browserTz !== "UTC"
    ) {
      await get().updateProfile({ timezone: browserTz });
    }
    if (postSyncProfile && !postSyncProfile.full_name && fallbackFullName) {
      await get().updateProfile({ full_name: fallbackFullName });
    }
  },

  syncNow: async () => {
    const userId = get().userId;
    if (!userId) return;

    set({ syncStatus: navigator.onLine ? "syncing" : "offline", syncError: null });
    const result = await runSyncCycle(userId);

    const db = getLocalDb();
    const [profileRow, notes, notePages, todos, alarms, calendarEvents, pendingQueue] =
      await Promise.all([
        db.profiles.get(userId),
        db.notes.where("user_id").equals(userId).toArray(),
        db.note_pages.where("user_id").equals(userId).toArray(),
        db.todos.where("user_id").equals(userId).toArray(),
        db.alarms.where("user_id").equals(userId).toArray(),
        db.calendar_events.where("user_id").equals(userId).toArray(),
        db.sync_queue.where("user_id").equals(userId).toArray(),
      ]);

    const pendingKeys = new Set(pendingQueue.map((q) => q.id));

    // Merge remote/Dexie records without clobbering any in-memory row that was edited mid-sync
    const state = get();
    const mergeSlice = <T extends { id: string; updated_at: string; deleted_at: string | null }>(
      table: string,
      localList: T[],
      dbList: T[]
    ): T[] => {
      const dbMap = new Map(dbList.map((r) => [r.id, r]));
      const merged: T[] = [];
      const seen = new Set<string>();
      for (const loc of localList) {
        seen.add(loc.id);
        const fromDb = dbMap.get(loc.id);
        if (!fromDb) {
          merged.push(loc);
        } else if (pendingKeys.has(`${table}:${loc.id}`) || loc.updated_at > fromDb.updated_at) {
          merged.push(loc);
        } else if (!fromDb.deleted_at) {
          merged.push(fromDb);
        }
      }
      for (const row of dbList) {
        if (!seen.has(row.id) && !row.deleted_at) {
          merged.push(row);
        }
      }
      return merged;
    };

    const nextProfile =
      profileRow &&
      !pendingKeys.has(`profiles:${userId}`) &&
      (!state.profile || profileRow.updated_at >= state.profile.updated_at)
        ? profileRow
        : state.profile;

    set({
      profile: nextProfile,
      notes: mergeSlice("notes", state.notes, notes).sort((a, b) =>
        b.updated_at.localeCompare(a.updated_at)
      ),
      notePages: mergeSlice("note_pages", state.notePages, notePages).sort(
        (a, b) => a.sort_order - b.sort_order
      ),
      todos: mergeSlice("todos", state.todos, todos).sort((a, b) =>
        b.updated_at.localeCompare(a.updated_at)
      ),
      alarms: mergeSlice("alarms", state.alarms, alarms).sort((a, b) =>
        a.time_of_day.localeCompare(b.time_of_day)
      ),
      calendarEvents: mergeSlice("calendar_events", state.calendarEvents, calendarEvents).sort(
        (a, b) => a.start_at.localeCompare(b.start_at)
      ),
      syncStatus: result.status,
      lastSyncedAt: result.lastSyncedAt,
      pendingCount: pendingQueue.length,
      syncError: result.error ?? null,
    });

    // If newer edits arrived while this sync was in flight, schedule one quick follow-up push
    if (pendingQueue.length > 0 && result.status === "synced" && navigator.onLine) {
      scheduleFollowUpSync(get, 800);
    }
  },

  flushSyncNow: async () => {
    if (syncTimer) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    await get().syncNow();
  },

  resetWorkspace: () => {
    if (syncTimer) clearTimeout(syncTimer);
    set({
      userId: null,
      userEmail: null,
      profile: null,
      notes: [],
      notePages: [],
      todos: [],
      alarms: [],
      calendarEvents: [],
      hydrated: false,
      syncStatus: "idle",
      lastSyncedAt: null,
      pendingCount: 0,
      syncError: null,
      searchOpen: false,
      quickCaptureOpen: false,
      mobileSidebarOpen: false,
      helpOpen: false,
    });
  },

  updateProfile: async (patch) => {
    const { userId, profile } = get();
    if (!userId) return;
    const now = new Date().toISOString();
    const updated: Profile = {
      ...(profile ?? defaultProfile(userId)),
      ...patch,
      id: userId,
      updated_at: now,
    };
    set((state) => ({ profile: updated, pendingCount: state.pendingCount + 1 }));
    const db = getLocalDb();
    await db.profiles.put(updated);
    await enqueueUpsert(userId, "profiles", userId, updated as unknown as Record<string, unknown>, now);
    scheduleSync(get);
  },

  createNote: ({
    title,
    color,
    icon = null,
    isPinned = false,
    pageTitle = "",
    bodyText = "",
    contentJson = {},
  }) => {
    const userId = get().userId!;
    const now = new Date().toISOString();
    const noteId = generateId();
    const pageId = generateId();
    const note: Note = {
      id: noteId,
      user_id: userId,
      title: title.trim(),
      icon,
      color: color || NOTE_COLORS[get().notes.length % NOTE_COLORS.length],
      is_pinned: isPinned,
      sort_order: 0,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };
    const page: NotePage = {
      id: pageId,
      note_id: noteId,
      user_id: userId,
      title: pageTitle.trim(),
      content_json: contentJson,
      content_text: bodyText,
      sort_order: 0,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };

    set((state) => ({
      notes: [note, ...state.notes],
      notePages: [...state.notePages, page],
      pendingCount: state.pendingCount + 2,
    }));

    const db = getLocalDb();
    void db.notes.put(note);
    void db.note_pages.put(page);
    void enqueueUpsert(userId, "notes", note.id, note as unknown as Record<string, unknown>, now);
    void enqueueUpsert(userId, "note_pages", page.id, page as unknown as Record<string, unknown>, now);
    scheduleSync(get);
    return { note, page };
  },

  updateNote: (id, patch) => {
    const userId = get().userId;
    const existing = get().notes.find((n) => n.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const updated: Note = { ...existing, ...patch, updated_at: now };
    set((state) => ({
      notes: state.notes
        .map((n) => (n.id === id ? updated : n))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.notes.put(updated);
    void enqueueUpsert(userId, "notes", id, updated as unknown as Record<string, unknown>, now);
    scheduleSync(get);
  },

  togglePinNote: (id) => {
    const existing = get().notes.find((n) => n.id === id);
    if (!existing) return;
    get().updateNote(id, { is_pinned: !existing.is_pinned });
  },

  deleteNote: (id) => {
    const userId = get().userId;
    const existing = get().notes.find((n) => n.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const deleted: Note = { ...existing, deleted_at: now, updated_at: now };
    set((state) => ({
      notes: state.notes.filter((n) => n.id !== id),
      notePages: state.notePages.filter((p) => p.note_id !== id),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.notes.put(deleted);
    void enqueueUpsert(userId, "notes", id, deleted as unknown as Record<string, unknown>, now);
    scheduleSync(get);
  },

  createNotePage: (noteId, title = "") => {
    const userId = get().userId;
    if (!userId) return null;
    const now = new Date().toISOString();
    const siblingCount = get().notePages.filter((p) => p.note_id === noteId).length;
    const page: NotePage = {
      id: generateId(),
      note_id: noteId,
      user_id: userId,
      title: title.trim(),
      content_json: {},
      content_text: "",
      sort_order: siblingCount,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };
    set((state) => ({
      notePages: [...state.notePages, page],
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.note_pages.put(page);
    void enqueueUpsert(userId, "note_pages", page.id, page as unknown as Record<string, unknown>, now);
    get().updateNote(noteId, {});
    return page;
  },

  updateNotePage: (pageId, patch) => {
    const userId = get().userId;
    const existing = get().notePages.find((p) => p.id === pageId);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const updated: NotePage = { ...existing, ...patch, updated_at: now };
    set((state) => ({
      notePages: state.notePages.map((p) => (p.id === pageId ? updated : p)),
      notes: state.notes
        .map((n) => (n.id === existing.note_id ? { ...n, updated_at: now } : n))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.note_pages.put(updated);
    void enqueueUpsert(userId, "note_pages", pageId, updated as unknown as Record<string, unknown>, now);
    scheduleSync(get);
  },

  reorderNotePages: (noteId, orderedPageIds) => {
    const userId = get().userId;
    if (!userId) return;
    const now = new Date().toISOString();
    const orderMap = new Map<string, number>();
    orderedPageIds.forEach((id, idx) => orderMap.set(id, idx));

    const changed: NotePage[] = [];
    set((state) => {
      const nextPages = state.notePages.map((p) => {
        if (p.note_id !== noteId) return p;
        const nextOrder = orderMap.get(p.id);
        if (nextOrder === undefined || nextOrder === p.sort_order) return p;
        const updated = { ...p, sort_order: nextOrder, updated_at: now };
        changed.push(updated);
        return updated;
      });
      return {
        notePages: nextPages.sort((a, b) => a.sort_order - b.sort_order),
        pendingCount: state.pendingCount + changed.length,
      };
    });

    if (changed.length === 0) return;
    const db = getLocalDb();
    void db.note_pages.bulkPut(changed);
    for (const page of changed) {
      void enqueueUpsert(userId, "note_pages", page.id, page as unknown as Record<string, unknown>, now);
    }
    scheduleSync(get);
  },

  duplicateNotePage: (pageId) => {
    const userId = get().userId;
    const existing = get().notePages.find((p) => p.id === pageId);
    if (!userId || !existing) return null;
    const now = new Date().toISOString();
    const siblingCount = get().notePages.filter((p) => p.note_id === existing.note_id).length;
    const copy: NotePage = {
      ...existing,
      id: generateId(),
      title: `${existing.title} (Copy)`,
      sort_order: siblingCount,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };
    set((state) => ({
      notePages: [...state.notePages, copy],
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.note_pages.put(copy);
    void enqueueUpsert(userId, "note_pages", copy.id, copy as unknown as Record<string, unknown>, now);
    get().updateNote(existing.note_id, {});
    return copy;
  },

  deleteNotePage: (pageId) => {
    const userId = get().userId;
    const existing = get().notePages.find((p) => p.id === pageId);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const deleted: NotePage = { ...existing, deleted_at: now, updated_at: now };
    set((state) => ({
      notePages: state.notePages.filter((p) => p.id !== pageId),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.note_pages.put(deleted);
    void enqueueUpsert(userId, "note_pages", pageId, deleted as unknown as Record<string, unknown>, now);
    scheduleSync(get);
  },

  createTodo: ({
    title,
    dueAt = null,
    hasTime = false,
    priority = 0,
    details = "",
    notePageId = null,
    reminderType = "none",
    reminderOffsetMins = 0,
  }) => {
    const userId = get().userId;
    if (!userId || !title.trim()) return null;
    const now = new Date().toISOString();
    const nextNotifyAt =
      dueAt && reminderType !== "none"
        ? new Date(new Date(dueAt).getTime() - reminderOffsetMins * 60000).toISOString()
        : null;
    const todo: Todo = {
      id: generateId(),
      user_id: userId,
      note_page_id: notePageId,
      title: title.trim(),
      details: details.trim(),
      is_completed: false,
      completed_at: null,
      due_at: dueAt,
      has_time: hasTime,
      priority,
      reminder_type: reminderType,
      reminder_offset_mins: reminderOffsetMins,
      next_notify_at: nextNotifyAt,
      notified_at: null,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };
    set((state) => ({
      todos: [todo, ...state.todos],
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.todos.put(todo);
    void enqueueUpsert(userId, "todos", todo.id, todo as unknown as Record<string, unknown>, now);
    scheduleSync(get);
    return todo;
  },

  updateTodo: (id, patch) => {
    const userId = get().userId;
    const existing = get().todos.find((t) => t.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const updated: Todo = { ...existing, ...patch, updated_at: now };
    set((state) => ({
      todos: state.todos.map((t) => (t.id === id ? updated : t)),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.todos.put(updated);
    void enqueueUpsert(userId, "todos", id, updated as unknown as Record<string, unknown>, now);
    scheduleSync(get);
  },

  toggleTodo: (id) => {
    const existing = get().todos.find((t) => t.id === id);
    if (!existing) return;
    const nextDone = !existing.is_completed;
    get().updateTodo(id, {
      is_completed: nextDone,
      completed_at: nextDone ? new Date().toISOString() : null,
    });
  },

  deleteTodo: (id) => {
    const userId = get().userId;
    const existing = get().todos.find((t) => t.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const deleted: Todo = { ...existing, deleted_at: now, updated_at: now };
    set((state) => ({
      todos: state.todos.filter((t) => t.id !== id),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.todos.put(deleted);
    void enqueueUpsert(userId, "todos", id, deleted as unknown as Record<string, unknown>, now);
    scheduleSync(get);
  },

  createEvent: ({
    title,
    startAt,
    endAt = null,
    allDay = false,
    description = "",
    color = "#0EA5E9",
  }) => {
    const userId = get().userId;
    if (!userId || !title.trim()) return null;
    const now = new Date().toISOString();
    const event: CalendarEvent = {
      id: generateId(),
      user_id: userId,
      title: title.trim(),
      description: description.trim(),
      start_at: startAt,
      end_at: endAt,
      all_day: allDay,
      color,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };
    set((state) => ({
      calendarEvents: [...state.calendarEvents, event].sort((a, b) =>
        a.start_at.localeCompare(b.start_at)
      ),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.calendar_events.put(event);
    void enqueueUpsert(
      userId,
      "calendar_events",
      event.id,
      event as unknown as Record<string, unknown>,
      now
    );
    scheduleSync(get);
    return event;
  },

  updateEvent: (id, patch) => {
    const userId = get().userId;
    const existing = get().calendarEvents.find((e) => e.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const updated: CalendarEvent = { ...existing, ...patch, updated_at: now };
    set((state) => ({
      calendarEvents: state.calendarEvents
        .map((e) => (e.id === id ? updated : e))
        .sort((a, b) => a.start_at.localeCompare(b.start_at)),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.calendar_events.put(updated);
    void enqueueUpsert(
      userId,
      "calendar_events",
      id,
      updated as unknown as Record<string, unknown>,
      now
    );
    scheduleSync(get);
  },

  deleteEvent: (id) => {
    const userId = get().userId;
    const existing = get().calendarEvents.find((e) => e.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const deleted: CalendarEvent = { ...existing, deleted_at: now, updated_at: now };
    set((state) => ({
      calendarEvents: state.calendarEvents.filter((e) => e.id !== id),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.calendar_events.put(deleted);
    void enqueueUpsert(
      userId,
      "calendar_events",
      id,
      deleted as unknown as Record<string, unknown>,
      now
    );
    scheduleSync(get);
  },

  createAlarm: ({
    title,
    timeOfDay,
    rrule = null,
    nextTriggerAt = null,
    soundPreset = "chime",
    snoozeMinutes = 10,
    isActive = true,
  }) => {
    const userId = get().userId;
    if (!userId || !title.trim()) return null;
    const now = new Date().toISOString();
    const tz = get().profile?.timezone || getBrowserTimezone();
    const normalizedTime = timeOfDay.length === 5 ? `${timeOfDay}:00` : timeOfDay;

    let computedNext = nextTriggerAt;
    if (!computedNext) {
      const [hh, mm] = normalizedTime.split(":").map((v) => Number.parseInt(v, 10));
      const candidate = new Date();
      candidate.setHours(hh || 9, mm || 0, 0, 0);
      if (candidate.getTime() <= Date.now()) {
        candidate.setDate(candidate.getDate() + 1);
      }
      computedNext = candidate.toISOString();
    }

    const alarm: Alarm = {
      id: generateId(),
      user_id: userId,
      title: title.trim(),
      time_of_day: normalizedTime,
      timezone: tz,
      rrule,
      next_trigger_at: computedNext,
      is_active: isActive,
      sound_preset: soundPreset,
      snooze_minutes: snoozeMinutes,
      last_triggered_at: null,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };
    set((state) => ({
      alarms: [...state.alarms, alarm].sort((a, b) => a.time_of_day.localeCompare(b.time_of_day)),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.alarms.put(alarm);
    void enqueueUpsert(userId, "alarms", alarm.id, alarm as unknown as Record<string, unknown>, now);
    scheduleSync(get);
    return alarm;
  },

  updateAlarm: (id, patch) => {
    const userId = get().userId;
    const existing = get().alarms.find((a) => a.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const updated: Alarm = { ...existing, ...patch, updated_at: now };
    set((state) => ({
      alarms: state.alarms
        .map((a) => (a.id === id ? updated : a))
        .sort((a, b) => a.time_of_day.localeCompare(b.time_of_day)),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.alarms.put(updated);
    void enqueueUpsert(userId, "alarms", id, updated as unknown as Record<string, unknown>, now);
    scheduleSync(get);
  },

  toggleAlarm: (id) => {
    const existing = get().alarms.find((a) => a.id === id);
    if (!existing) return;
    get().updateAlarm(id, { is_active: !existing.is_active });
  },

  deleteAlarm: (id) => {
    const userId = get().userId;
    const existing = get().alarms.find((a) => a.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const deleted: Alarm = { ...existing, deleted_at: now, updated_at: now };
    set((state) => ({
      alarms: state.alarms.filter((a) => a.id !== id),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.alarms.put(deleted);
    void enqueueUpsert(userId, "alarms", id, deleted as unknown as Record<string, unknown>, now);
    scheduleSync(get);
  },
}));
