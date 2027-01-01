"use client";

import { create } from "zustand";
import {
  computeNextAlarmTriggerAt,
  DEFAULT_ALARM_REPEAT_INTERVAL_MINS,
  DEFAULT_ALARM_SOUND_PRESET,
  MAX_ALARM_RETRIES,
  normalizeTimeOfDay,
} from "@/lib/alarms";
import {
  deleteWorkspaceLocalRecords,
  enqueueUpsert,
  getLocalDb,
  trackLocalWrite,
} from "@/lib/db/dexie";
import { syncTaskItemsInTiptapJson } from "@/lib/notes";
import { closeAlarmNotification, closeTaskNotification } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";
import { runSyncCycle } from "@/lib/sync/engine";
import { generateId, getBrowserTimezone, NOTE_COLORS } from "@/lib/utils";
import {
  computeTodoNextNotifyAt,
  getDateInputOffset,
  getNextRecurringDueAt,
  TODO_GROUP_COLORS,
} from "@/lib/todos";
import { buildDateTimeIso } from "@/lib/utils";
import type {
  Alarm,
  CalendarEvent,
  Json,
  MeetingRow,
  Note,
  NotePage,
  Profile,
  ReminderType,
  SoundPreset,
  Todo,
  TodoGroup,
  Workspace,
  WorkspaceType,
} from "@/types/database";

export type SyncStatus = "idle" | "syncing" | "synced" | "offline" | "error";
export type QuickCaptureType = "note" | "todo" | "event" | "reminder";
export type CommandPanelMode = "closed" | "rail" | "expanded";

interface CreateNoteInput {
  title: string;
  color?: string;
  icon?: string | null;
  isPinned?: boolean;
  pageTitle?: string;
  bodyText?: string;
  contentJson?: NonNullable<Json>;
  workspaceId?: string;
}

interface CreateTodoInput {
  title: string;
  dueAt?: string | null;
  hasTime?: boolean;
  priority?: number;
  details?: string;
  notePageId?: string | null;
  groupId?: string | null;
  sortOrder?: number;
  rrule?: string | null;
  reminderType?: ReminderType;
  reminderOffsetMins?: number;
  workspaceId?: string;
}

interface CreateEventInput {
  title: string;
  startAt: string;
  endAt?: string | null;
  allDay?: boolean;
  description?: string;
  color?: string;
  reminderType?: ReminderType;
  reminderOffsetMins?: number;
  workspaceId?: string;
}

interface CreateAlarmInput {
  title: string;
  timeOfDay: string;
  rrule?: string | null;
  oneTimeDate?: string | null;
  nextTriggerAt?: string | null;
  soundPreset?: SoundPreset;
  snoozeMinutes?: number;
  repeatIntervalMins?: number;
  isActive?: boolean;
  workspaceId?: string;
}

interface WorkspaceState {
  userId: string | null;
  userEmail: string | null;
  profile: Profile | null;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  workspaceResolved: boolean;
  createWorkspaceOpen: boolean;
  migrationNoticePending: boolean;

  notes: Note[];
  notePages: NotePage[];
  todoGroups: TodoGroup[];
  todos: Todo[];
  alarms: Alarm[];
  calendarEvents: CalendarEvent[];
  meetings: MeetingRow[];

  allAlarms: Alarm[];
  allReminderTodos: Todo[];
  allReminderEvents: CalendarEvent[];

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
  commandPanelMode: CommandPanelMode;

  setSidebarCollapsed: (v: boolean) => void;
  setMobileSidebarOpen: (v: boolean) => void;
  setSearchOpen: (v: boolean) => void;
  openQuickCapture: (type?: QuickCaptureType) => void;
  setQuickCaptureOpen: (v: boolean) => void;
  setHelpOpen: (v: boolean) => void;
  setCommandPanelMode: (mode: CommandPanelMode) => void;
  toggleCommandPanel: () => void;
  setCreateWorkspaceOpen: (v: boolean) => void;
  dismissMigrationNotice: () => void;

  hydrate: (userId: string, email: string | null, fallbackFullName?: string) => Promise<void>;
  syncNow: () => Promise<void>;
  flushSyncNow: () => Promise<void>;
  resetWorkspace: () => void;

  createWorkspace: (name: string, type: WorkspaceType) => Promise<Workspace>;
  updateWorkspace: (
    id: string,
    patch: Partial<Pick<Workspace, "name" | "type">>
  ) => Promise<void>;
  deleteWorkspace: (id: string) => Promise<void>;
  switchWorkspace: (workspaceId: string) => Promise<Workspace | null>;

  updateProfile: (patch: Partial<Omit<Profile, "id" | "created_at">>) => Promise<void>;

  createNote: (input: CreateNoteInput) => { note: Note; page: NotePage };
  updateNote: (id: string, patch: Partial<Omit<Note, "id" | "user_id" | "created_at">>) => void;
  togglePinNote: (id: string) => void;
  deleteNote: (id: string) => void;
  createNotePage: (noteId: string, title?: string) => NotePage | null;
  updateNotePage: (
    pageId: string,
    patch: Partial<Pick<NotePage, "title" | "content_text" | "content_json" | "sort_order">>
  ) => void;
  reorderNotePages: (noteId: string, orderedPageIds: string[]) => void;
  deleteNotePage: (pageId: string) => void;
  duplicateNotePage: (pageId: string) => NotePage | null;

  createTodoGroup: (name: string, color?: string) => TodoGroup | null;
  updateTodoGroup: (
    id: string,
    patch: Partial<Pick<TodoGroup, "name" | "color" | "sort_order">>
  ) => void;
  deleteTodoGroup: (id: string) => void;

  createTodo: (input: CreateTodoInput) => Todo | null;
  updateTodo: (id: string, patch: Partial<Omit<Todo, "id" | "user_id" | "created_at">>) => void;
  toggleTodo: (id: string) => Todo | null;
  deleteTodo: (id: string) => Todo | null;
  restoreTodo: (todo: Todo) => void;
  clearCompletedTodos: () => number;

  createEvent: (input: CreateEventInput) => CalendarEvent | null;
  updateEvent: (
    id: string,
    patch: Partial<Omit<CalendarEvent, "id" | "user_id" | "created_at">>
  ) => void;
  deleteEvent: (id: string) => void;

  createAlarm: (input: CreateAlarmInput) => Alarm | null;
  updateAlarm: (
    id: string,
    patch: Partial<Omit<Alarm, "id" | "user_id" | "created_at">> & {
      oneTimeDate?: string | null;
    }
  ) => void;
  toggleAlarm: (id: string) => void;
  snoozeAlarm: (id: string, minutes?: number, baseAtMs?: number) => void;
  dismissAlarm: (id: string, baseAtMs?: number) => void;
  missAlarm: (id: string) => "retried" | "settled" | null;
  deleteAlarm: (id: string) => Alarm | null;
  restoreAlarm: (alarm: Alarm) => void;

  upsertMeeting: (
    meeting: MeetingRow,
    options?: { syncSoon?: boolean; syncDelayMs?: number }
  ) => Promise<void>;
  deleteMeeting: (id: string) => void;
}

let syncTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSync(get: () => WorkspaceState) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  scheduleFollowUpSync(get, 1500);
}

function scheduleFollowUpSync(get: () => WorkspaceState, delayMs = 800) {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void get().syncNow();
  }, delayMs);
}

const PLACEHOLDER_EPOCH = "1970-01-01T00:00:00.000Z";

function defaultProfile(userId: string, fallbackName = ""): Profile {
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
    created_at: PLACEHOLDER_EPOCH,
    updated_at: PLACEHOLDER_EPOCH,
  };
}

function normalizeAlarmRow(a: Alarm): Alarm {
  return {
    ...a,
    repeat_interval_mins: a.repeat_interval_mins ?? DEFAULT_ALARM_REPEAT_INTERVAL_MINS,
    retry_count: a.retry_count ?? 0,
  };
}

function normalizeEventRow(e: CalendarEvent): CalendarEvent {
  return {
    ...e,
    reminder_type: e.reminder_type ?? "none",
    reminder_offset_mins: e.reminder_offset_mins ?? 0,
    next_notify_at: e.next_notify_at ?? null,
    notified_at: e.notified_at ?? null,
  };
}

function filterActive<T extends { deleted_at: string | null }>(rows: T[]): T[] {
  return rows.filter((row) => !row.deleted_at);
}

function saveActiveWorkspacePref(userId: string, workspaceId: string) {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(`pebble_active_workspace:${userId}`, workspaceId);
    } catch {
      // ignore storage errors
    }
  }
  const db = getLocalDb();
  void db.meta.put({ key: `active_workspace:${userId}`, value: workspaceId });
}

async function readActiveWorkspacePref(userId: string): Promise<string | null> {
  if (typeof window !== "undefined") {
    try {
      const local = window.localStorage.getItem(`pebble_active_workspace:${userId}`);
      if (local) return local;
    } catch {
      // ignore storage errors
    }
  }
  const db = getLocalDb();
  const meta = await db.meta.get(`active_workspace:${userId}`);
  return meta?.value ?? null;
}

async function loadCrossWorkspaceReminders(userId: string, activeWorkspaceIds: Set<string>) {
  const db = getLocalDb();
  const [rawAlarms, rawTodos, rawEvents] = await Promise.all([
    db.alarms.where("user_id").equals(userId).toArray(),
    db.todos.where("user_id").equals(userId).toArray(),
    db.calendar_events.where("user_id").equals(userId).toArray(),
  ]);

  const validWs = (wsId: string) => activeWorkspaceIds.size === 0 || activeWorkspaceIds.has(wsId);

  const allAlarms = filterActive(rawAlarms)
    .filter((a) => validWs(a.workspace_id))
    .map(normalizeAlarmRow)
    .sort((a, b) => a.time_of_day.localeCompare(b.time_of_day));

  const allReminderTodos = filterActive(rawTodos).filter(
    (t) => validWs(t.workspace_id) && !t.is_completed && t.reminder_type !== "none"
  );

  const allReminderEvents = filterActive(rawEvents)
    .filter((e) => validWs(e.workspace_id) && e.reminder_type !== "none")
    .map(normalizeEventRow);

  return { allAlarms, allReminderTodos, allReminderEvents };
}

async function loadWorkspaceSlices(userId: string, workspaceId: string) {
  const db = getLocalDb();
  const [notes, notePages, todoGroups, todos, alarms, calendarEvents, meetings] = await Promise.all([
    db.notes.where("workspace_id").equals(workspaceId).toArray(),
    db.note_pages.where("workspace_id").equals(workspaceId).toArray(),
    db.todo_groups.where("workspace_id").equals(workspaceId).toArray(),
    db.todos.where("workspace_id").equals(workspaceId).toArray(),
    db.alarms.where("workspace_id").equals(workspaceId).toArray(),
    db.calendar_events.where("workspace_id").equals(workspaceId).toArray(),
    db.meetings.where("workspace_id").equals(workspaceId).toArray(),
  ]);

  return {
    notes: filterActive(notes)
      .filter((r) => r.user_id === userId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    notePages: filterActive(notePages)
      .filter((r) => r.user_id === userId)
      .sort((a, b) => a.sort_order - b.sort_order),
    todoGroups: filterActive(todoGroups)
      .filter((r) => r.user_id === userId)
      .sort((a, b) => a.sort_order - b.sort_order),
    todos: filterActive(todos)
      .filter((r) => r.user_id === userId)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    alarms: filterActive(alarms)
      .filter((r) => r.user_id === userId)
      .map(normalizeAlarmRow)
      .sort((a, b) => a.time_of_day.localeCompare(b.time_of_day)),
    calendarEvents: filterActive(calendarEvents)
      .filter((r) => r.user_id === userId)
      .map(normalizeEventRow)
      .sort((a, b) => a.start_at.localeCompare(b.start_at)),
    meetings: filterActive(meetings)
      .filter((r) => r.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
  };
}

async function migrateLegacyMetaMeetings(userId: string) {
  if (typeof window === "undefined") return;
  const db = getLocalDb();
  const prefix = `meeting:${userId}:`;
  const rows = await db.meta.where("key").startsWith(prefix).toArray();
  if (!rows.length) return;

  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.value) as {
        id?: string;
        userId?: string;
        workspaceId?: string;
        title?: string;
        createdAt?: string;
        updatedAt?: string;
        status?: string;
        durationMs?: number;
        segments?: unknown[];
        chat?: unknown[];
      };
      if (!parsed?.id || !parsed.workspaceId) continue;
      const existing = await db.meetings.get(parsed.id);
      if (!existing) {
        const createdAt = parsed.createdAt || new Date().toISOString();
        const updatedAt = parsed.updatedAt || createdAt;
        const status = parsed.status === "completed" ? "completed" : "paused";
        const meetingRow: MeetingRow = {
          id: parsed.id,
          user_id: userId,
          workspace_id: parsed.workspaceId,
          title: (parsed.title || "Untitled meeting").trim() || "Untitled meeting",
          status,
          duration_ms: Math.max(0, Math.round(parsed.durationMs || 0)),
          segments: (Array.isArray(parsed.segments) ? parsed.segments : []) as NonNullable<Json>,
          chat: (Array.isArray(parsed.chat) ? parsed.chat : []) as NonNullable<Json>,
          deleted_at: null,
          created_at: createdAt,
          updated_at: updatedAt,
        };
        await db.meetings.put(meetingRow);
        await enqueueUpsert(
          userId,
          "meetings",
          meetingRow.id,
          meetingRow as unknown as Record<string, unknown>,
          updatedAt
        );
      }
      await db.meta.delete(row.key);
    } catch {
      // ignore malformed legacy entry
    }
  }
}

async function ensureDefaultNotebookForWorkspace(
  get: () => WorkspaceState,
  userId: string,
  workspaceId: string
) {
  const db = getLocalDb();
  const seededKey = `default_notebook_seeded:${userId}:${workspaceId}`;
  const legacySeededKey = `default_notebook_seeded:${userId}`;
  const [seededRecord, legacySeededRecord, wsNotesCount] = await Promise.all([
    db.meta.get(seededKey),
    db.meta.get(legacySeededKey),
    db.notes.where("workspace_id").equals(workspaceId).count(),
  ]);

  const activeWsNotes = get().activeWorkspaceId === workspaceId ? get().notes : [];
  const hasActiveNotebook = activeWsNotes.some(
    (n) => n.title.trim().toLowerCase() === "notebook"
  );

  if (hasActiveNotebook || wsNotesCount > 0 || legacySeededRecord) {
    if (!seededRecord && (hasActiveNotebook || wsNotesCount > 0)) {
      await db.meta.put({ key: seededKey, value: "1" });
    }
    return;
  }

  if (!seededRecord) {
    get().createNote({
      title: "Notebook",
      pageTitle: "Page 1",
      bodyText: "",
      contentJson: {},
      workspaceId,
    });
    await db.meta.put({ key: seededKey, value: "1" });
  }
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  userId: null,
  userEmail: null,
  profile: null,
  workspaces: [],
  activeWorkspaceId: null,
  workspaceResolved: false,
  createWorkspaceOpen: false,
  migrationNoticePending: false,

  notes: [],
  notePages: [],
  todoGroups: [],
  todos: [],
  alarms: [],
  calendarEvents: [],
  meetings: [],

  allAlarms: [],
  allReminderTodos: [],
  allReminderEvents: [],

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
  commandPanelMode: "closed",

  setSidebarCollapsed: (v) => {
    set({ sidebarCollapsed: v });
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("pebble_sidebar_collapsed", v ? "1" : "0");
        const uid = get().userId;
        if (uid) {
          window.localStorage.setItem(`pebble_sidebar_collapsed:${uid}`, v ? "1" : "0");
        }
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
  setCommandPanelMode: (mode) => set({ commandPanelMode: mode }),
  toggleCommandPanel: () =>
    set((state) => ({
      commandPanelMode: state.commandPanelMode === "closed" ? "rail" : "closed",
    })),
  setCreateWorkspaceOpen: (v) => set({ createWorkspaceOpen: v }),
  dismissMigrationNotice: () => {
    const uid = get().userId;
    set({ migrationNoticePending: false });
    if (uid && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`pebble_workspace_notice_dismissed:${uid}`, "1");
      } catch {
        // ignore
      }
    }
  },

  hydrate: async (userId, email, fallbackFullName = "") => {
    if (typeof window === "undefined") return;
    const savedCollapsed = (() => {
      try {
        const userPref = window.localStorage.getItem(`pebble_sidebar_collapsed:${userId}`);
        if (userPref !== null) return userPref === "1";
        return window.localStorage.getItem("pebble_sidebar_collapsed") === "1";
      } catch {
        return false;
      }
    })();

    const db = getLocalDb();
    await migrateLegacyMetaMeetings(userId);
    const [profileRow, rawWorkspaces, savedWsId, pendingCount, lastMeta] = await Promise.all([
      db.profiles.get(userId),
      db.workspaces.where("user_id").equals(userId).toArray(),
      readActiveWorkspacePref(userId),
      db.sync_queue.where("user_id").equals(userId).count(),
      db.meta.get(`last_synced_at:${userId}`),
    ]);

    const resolvedProfile = profileRow ?? defaultProfile(userId, fallbackFullName);
    const activeWorkspaces = filterActive(rawWorkspaces).sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    );
    const activeWsSet = new Set(activeWorkspaces.map((w) => w.id));
    const resolvedActiveId =
      savedWsId && activeWsSet.has(savedWsId)
        ? savedWsId
        : activeWorkspaces[0]?.id ?? null;

    if (resolvedActiveId) {
      saveActiveWorkspacePref(userId, resolvedActiveId);
      const [slices, crossReminders] = await Promise.all([
        loadWorkspaceSlices(userId, resolvedActiveId),
        loadCrossWorkspaceReminders(userId, activeWsSet),
      ]);

      set({
        userId,
        userEmail: email,
        profile: resolvedProfile,
        workspaces: activeWorkspaces,
        activeWorkspaceId: resolvedActiveId,
        workspaceResolved: true,
        ...slices,
        ...crossReminders,
        pendingCount,
        lastSyncedAt: lastMeta?.value ?? null,
        sidebarCollapsed: savedCollapsed,
        hydrated: true,
      });
    } else {
      set({
        userId,
        userEmail: email,
        profile: resolvedProfile,
        workspaces: [],
        activeWorkspaceId: null,
        workspaceResolved: false,
        notes: [],
        notePages: [],
        todoGroups: [],
        todos: [],
        alarms: [],
        calendarEvents: [],
        meetings: [],
        allAlarms: [],
        allReminderTodos: [],
        allReminderEvents: [],
        pendingCount,
        lastSyncedAt: lastMeta?.value ?? null,
        sidebarCollapsed: savedCollapsed,
        hydrated: true,
      });
    }

    // Background delta sync with Supabase
    await get().syncNow();
    set({ workspaceResolved: true });

    const finalWsId = get().activeWorkspaceId;
    if (finalWsId) {
      await ensureDefaultNotebookForWorkspace(get, userId, finalWsId);

      // Show one-time migration notice for existing accounts migrated to 'Personal Workspace'
      const currentWorkspaces = get().workspaces;
      const noticeDismissed = (() => {
        try {
          return (
            window.localStorage.getItem(`pebble_workspace_notice_dismissed:${userId}`) === "1"
          );
        } catch {
          return false;
        }
      })();
      if (
        !noticeDismissed &&
        currentWorkspaces.length === 1 &&
        currentWorkspaces[0].name === "Personal Workspace" &&
        (get().profile?.welcome_dismissed ||
          get().notes.length > 0 ||
          get().todos.length > 0 ||
          get().alarms.length > 0 ||
          get().calendarEvents.length > 0)
      ) {
        set({ migrationNoticePending: true });
      }
    }

    // If profile still hasn't been persisted remotely/locally with default UTC timezone, update quietly
    const postSyncDbProfile = await db.profiles.get(userId);
    const postSyncProfile = get().profile;
    const browserTz = getBrowserTimezone();
    if (
      postSyncProfile &&
      !postSyncDbProfile &&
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
    const [profileRow, rawWorkspaces, savedWsId, pendingQueue] = await Promise.all([
      db.profiles.get(userId),
      db.workspaces.where("user_id").equals(userId).toArray(),
      readActiveWorkspacePref(userId),
      db.sync_queue.where("user_id").equals(userId).toArray(),
    ]);

    const pendingKeys = new Set(pendingQueue.map((q) => q.id));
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

    const mergedWorkspaces = mergeSlice("workspaces", state.workspaces, rawWorkspaces).sort(
      (a, b) => a.created_at.localeCompare(b.created_at)
    );
    const activeWsSet = new Set(mergedWorkspaces.map((w) => w.id));

    let nextActiveWorkspaceId = state.activeWorkspaceId;
    if (!nextActiveWorkspaceId || !activeWsSet.has(nextActiveWorkspaceId)) {
      nextActiveWorkspaceId =
        savedWsId && activeWsSet.has(savedWsId)
          ? savedWsId
          : mergedWorkspaces[0]?.id ?? null;
    }

    const activeChanged = nextActiveWorkspaceId !== state.activeWorkspaceId;
    if (nextActiveWorkspaceId) {
      saveActiveWorkspacePref(userId, nextActiveWorkspaceId);
    }

    const nextProfile =
      profileRow &&
      !pendingKeys.has(`profiles:${userId}`) &&
      (!state.profile || profileRow.updated_at >= state.profile.updated_at)
        ? profileRow
        : state.profile;

    const crossReminders = await loadCrossWorkspaceReminders(userId, activeWsSet);

    if (!nextActiveWorkspaceId) {
      set({
        profile: nextProfile,
        workspaces: mergedWorkspaces,
        activeWorkspaceId: null,
        notes: [],
        notePages: [],
        todoGroups: [],
        todos: [],
        alarms: [],
        calendarEvents: [],
        meetings: [],
        ...crossReminders,
        syncStatus: result.status,
        lastSyncedAt: result.lastSyncedAt,
        pendingCount: pendingQueue.length,
        syncError: result.error ?? null,
      });
    } else {
      const [notes, notePages, todoGroups, todos, alarms, calendarEvents, meetings] = await Promise.all([
        db.notes.where("workspace_id").equals(nextActiveWorkspaceId).toArray(),
        db.note_pages.where("workspace_id").equals(nextActiveWorkspaceId).toArray(),
        db.todo_groups.where("workspace_id").equals(nextActiveWorkspaceId).toArray(),
        db.todos.where("workspace_id").equals(nextActiveWorkspaceId).toArray(),
        db.alarms.where("workspace_id").equals(nextActiveWorkspaceId).toArray(),
        db.calendar_events.where("workspace_id").equals(nextActiveWorkspaceId).toArray(),
        db.meetings.where("workspace_id").equals(nextActiveWorkspaceId).toArray(),
      ]);

      const baseNotes = activeChanged ? [] : state.notes;
      const basePages = activeChanged ? [] : state.notePages;
      const baseGroups = activeChanged ? [] : state.todoGroups;
      const baseTodos = activeChanged ? [] : state.todos;
      const baseAlarms = activeChanged ? [] : state.alarms;
      const baseEvents = activeChanged ? [] : state.calendarEvents;
      const baseMeetings = activeChanged ? [] : state.meetings;

      set({
        profile: nextProfile,
        workspaces: mergedWorkspaces,
        activeWorkspaceId: nextActiveWorkspaceId,
        notes: mergeSlice("notes", baseNotes, notes)
          .filter((r) => r.user_id === userId && r.workspace_id === nextActiveWorkspaceId)
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
        notePages: mergeSlice("note_pages", basePages, notePages)
          .filter((r) => r.user_id === userId && r.workspace_id === nextActiveWorkspaceId)
          .sort((a, b) => a.sort_order - b.sort_order),
        todoGroups: mergeSlice("todo_groups", baseGroups, todoGroups)
          .filter((r) => r.user_id === userId && r.workspace_id === nextActiveWorkspaceId)
          .sort((a, b) => a.sort_order - b.sort_order),
        todos: mergeSlice("todos", baseTodos, todos)
          .filter((r) => r.user_id === userId && r.workspace_id === nextActiveWorkspaceId)
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
        alarms: mergeSlice("alarms", baseAlarms, alarms)
          .filter((r) => r.user_id === userId && r.workspace_id === nextActiveWorkspaceId)
          .map(normalizeAlarmRow)
          .sort((a, b) => a.time_of_day.localeCompare(b.time_of_day)),
        calendarEvents: mergeSlice("calendar_events", baseEvents, calendarEvents)
          .filter((r) => r.user_id === userId && r.workspace_id === nextActiveWorkspaceId)
          .map(normalizeEventRow)
          .sort((a, b) => a.start_at.localeCompare(b.start_at)),
        meetings: mergeSlice("meetings", baseMeetings, meetings)
          .filter((r) => r.user_id === userId && r.workspace_id === nextActiveWorkspaceId)
          .sort((a, b) => b.created_at.localeCompare(a.created_at)),
        ...crossReminders,
        syncStatus: result.status,
        lastSyncedAt: result.lastSyncedAt,
        pendingCount: pendingQueue.length,
        syncError: result.error ?? null,
      });
    }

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
      workspaces: [],
      activeWorkspaceId: null,
      workspaceResolved: false,
      createWorkspaceOpen: false,
      migrationNoticePending: false,
      notes: [],
      notePages: [],
      todoGroups: [],
      todos: [],
      alarms: [],
      calendarEvents: [],
      meetings: [],
      allAlarms: [],
      allReminderTodos: [],
      allReminderEvents: [],
      hydrated: false,
      syncStatus: "idle",
      lastSyncedAt: null,
      pendingCount: 0,
      syncError: null,
      searchOpen: false,
      quickCaptureOpen: false,
      mobileSidebarOpen: false,
      helpOpen: false,
      commandPanelMode: "closed",
    });
  },

  createWorkspace: async (name, type) => {
    const userId = get().userId;
    if (!userId) throw new Error("You must be signed in to create a workspace.");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new Error("Connect to the internet to create a workspace.");
    }

    const cleanName = name.trim();
    if (!cleanName || cleanName.length > 60) {
      throw new Error("Enter a workspace name of up to 60 characters.");
    }

    if (get().workspaces.length >= 3) {
      throw new Error("You have reached the maximum of 3 workspaces.");
    }

    const supabase = createClient();
    const { data, error } = await supabase
      .from("workspaces")
      .insert({
        id: generateId(),
        user_id: userId,
        name: cleanName,
        type,
      })
      .select()
      .single();

    if (error || !data) {
      if (error?.message?.toLowerCase().includes("maximum of 3")) {
        throw new Error("You have reached the maximum of 3 workspaces.");
      }
      throw new Error(error?.message || "Couldn't create the workspace. Please try again.");
    }

    const created = data as Workspace;
    const db = getLocalDb();
    await db.workspaces.put(created);

    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`pebble_workspace_notice_dismissed:${userId}`, "1");
      } catch {
        // ignore
      }
    }

    saveActiveWorkspacePref(userId, created.id);
    const nextWorkspaces = [...get().workspaces, created].sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    );

    set({
      workspaces: nextWorkspaces,
      activeWorkspaceId: created.id,
      workspaceResolved: true,
      createWorkspaceOpen: false,
      migrationNoticePending: false,
      notes: [],
      notePages: [],
      todoGroups: [],
      todos: [],
      alarms: [],
      calendarEvents: [],
      meetings: [],
      searchOpen: false,
      quickCaptureOpen: false,
      helpOpen: false,
      mobileSidebarOpen: false,
      commandPanelMode: "closed",
    });

    await ensureDefaultNotebookForWorkspace(get, userId, created.id);
    return created;
  },

  updateWorkspace: async (id, patch) => {
    const userId = get().userId;
    const existing = get().workspaces.find((w) => w.id === id);
    if (!userId || !existing) return;

    const cleanName = patch.name !== undefined ? patch.name.trim() : existing.name;
    if (!cleanName || cleanName.length > 60) return;

    const now = new Date().toISOString();
    const updated: Workspace = {
      ...existing,
      ...patch,
      name: cleanName,
      updated_at: now,
    };

    set((state) => ({
      workspaces: state.workspaces.map((w) => (w.id === id ? updated : w)),
      pendingCount: state.pendingCount + 1,
    }));

    const db = getLocalDb();
    await db.workspaces.put(updated);
    await enqueueUpsert(
      userId,
      "workspaces",
      id,
      updated as unknown as Record<string, unknown>,
      now
    );
    scheduleFollowUpSync(get, 600);
  },

  deleteWorkspace: async (id) => {
    const userId = get().userId;
    const currentWorkspaces = get().workspaces;
    const target = currentWorkspaces.find((w) => w.id === id);
    if (!userId || !target) return;
    if (currentWorkspaces.length <= 1) {
      throw new Error("You cannot delete your only workspace.");
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      throw new Error("Connect to the internet to delete a workspace.");
    }

    const now = new Date().toISOString();
    const supabase = createClient();

    // Soft-delete workspace on server first (guard trigger verifies >=1 active workspace remains)
    const { error: wsErr } = await supabase
      .from("workspaces")
      .update({ deleted_at: now, updated_at: now })
      .eq("id", id)
      .eq("user_id", userId);

    if (wsErr) {
      throw new Error(wsErr.message || "Could not delete workspace.");
    }

    // Soft-delete workspace-owned records on server so cron push/sync never revive deleted workspace items
    await Promise.all([
      supabase
        .from("alarms")
        .update({ deleted_at: now, next_trigger_at: null, is_active: false, updated_at: now })
        .eq("workspace_id", id)
        .eq("user_id", userId)
        .is("deleted_at", null),
      supabase
        .from("todos")
        .update({ deleted_at: now, next_notify_at: null, updated_at: now })
        .eq("workspace_id", id)
        .eq("user_id", userId)
        .is("deleted_at", null),
      supabase
        .from("calendar_events")
        .update({ deleted_at: now, next_notify_at: null, updated_at: now })
        .eq("workspace_id", id)
        .eq("user_id", userId)
        .is("deleted_at", null),
      supabase
        .from("notes")
        .update({ deleted_at: now, updated_at: now })
        .eq("workspace_id", id)
        .eq("user_id", userId)
        .is("deleted_at", null),
      supabase
        .from("note_pages")
        .update({ deleted_at: now, updated_at: now })
        .eq("workspace_id", id)
        .eq("user_id", userId)
        .is("deleted_at", null),
      supabase
        .from("todo_groups")
        .update({ deleted_at: now, updated_at: now })
        .eq("workspace_id", id)
        .eq("user_id", userId)
        .is("deleted_at", null),
      supabase
        .from("meetings")
        .update({ deleted_at: now, updated_at: now })
        .eq("workspace_id", id)
        .eq("user_id", userId)
        .is("deleted_at", null),
    ]);

    const db = getLocalDb();
    await db.workspaces.put({ ...target, deleted_at: now, updated_at: now });
    await deleteWorkspaceLocalRecords(userId, id);

    const remaining = currentWorkspaces.filter((w) => w.id !== id);
    const activeWsSet = new Set(remaining.map((w) => w.id));
    const crossReminders = await loadCrossWorkspaceReminders(userId, activeWsSet);

    if (get().activeWorkspaceId === id) {
      const nextActive = remaining[0];
      saveActiveWorkspacePref(userId, nextActive.id);
      const slices = await loadWorkspaceSlices(userId, nextActive.id);
      set({
        workspaces: remaining,
        activeWorkspaceId: nextActive.id,
        ...slices,
        ...crossReminders,
        searchOpen: false,
        quickCaptureOpen: false,
        helpOpen: false,
        mobileSidebarOpen: false,
        commandPanelMode: "closed",
      });
      await ensureDefaultNotebookForWorkspace(get, userId, nextActive.id);
    } else {
      set({
        workspaces: remaining,
        ...crossReminders,
      });
    }
  },

  switchWorkspace: async (workspaceId) => {
    const userId = get().userId;
    const target = get().workspaces.find((w) => w.id === workspaceId);
    if (!userId || !target) return null;
    if (get().activeWorkspaceId === workspaceId) return target;

    saveActiveWorkspacePref(userId, workspaceId);
    const slices = await loadWorkspaceSlices(userId, workspaceId);

    set({
      activeWorkspaceId: workspaceId,
      ...slices,
      searchOpen: false,
      quickCaptureOpen: false,
      helpOpen: false,
      mobileSidebarOpen: false,
      commandPanelMode: "closed",
    });

    await ensureDefaultNotebookForWorkspace(get, userId, workspaceId);
    return target;
  },

  updateProfile: async (patch) => {
    const { userId, profile } = get();
    if (!userId) return;
    const now = new Date().toISOString();
    const base = profile ?? defaultProfile(userId);
    const updated: Profile = {
      ...base,
      ...patch,
      id: userId,
      created_at: base.created_at === PLACEHOLDER_EPOCH ? now : base.created_at,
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
    workspaceId,
  }) => {
    const userId = get().userId!;
    const targetWorkspaceId = workspaceId || get().activeWorkspaceId!;
    const isActive = targetWorkspaceId === get().activeWorkspaceId;
    const now = new Date().toISOString();
    const noteId = generateId();
    const pageId = generateId();
    const note: Note = {
      id: noteId,
      user_id: userId,
      workspace_id: targetWorkspaceId,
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
      workspace_id: targetWorkspaceId,
      title: pageTitle.trim(),
      content_json: contentJson,
      content_text: bodyText,
      sort_order: 0,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };

    if (isActive) {
      set((state) => ({
        notes: [note, ...state.notes],
        notePages: [...state.notePages, page],
        pendingCount: state.pendingCount + 2,
      }));
    } else {
      set((state) => ({ pendingCount: state.pendingCount + 2 }));
    }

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
    const note = get().notes.find((n) => n.id === noteId);
    const workspaceId = note?.workspace_id || get().activeWorkspaceId;
    if (!userId || !workspaceId) return null;
    const now = new Date().toISOString();
    const siblingCount = get().notePages.filter((p) => p.note_id === noteId).length;
    const page: NotePage = {
      id: generateId(),
      note_id: noteId,
      user_id: userId,
      workspace_id: workspaceId,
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
    if (!userId) return;
    if (!existing) {
      // Fallback for unmount flushes triggered right after a workspace switch
      const db = getLocalDb();
      void trackLocalWrite(
        db.note_pages.get(pageId).then((dbPage) => {
          if (!dbPage || dbPage.user_id !== userId) return;
          const now = new Date().toISOString();
          const updated: NotePage = { ...dbPage, ...patch, updated_at: now };
          void db.note_pages.put(updated);
          void enqueueUpsert(
            userId,
            "note_pages",
            pageId,
            updated as unknown as Record<string, unknown>,
            now
          );
          scheduleSync(get);
        })
      );
      return;
    }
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

  createTodoGroup: (name, color) => {
    const userId = get().userId;
    const workspaceId = get().activeWorkspaceId;
    const clean = name.trim();
    if (!userId || !workspaceId || !clean) return null;
    const now = new Date().toISOString();
    const existingGroups = get().todoGroups;
    const group: TodoGroup = {
      id: generateId(),
      user_id: userId,
      workspace_id: workspaceId,
      name: clean,
      color: color || TODO_GROUP_COLORS[existingGroups.length % TODO_GROUP_COLORS.length],
      sort_order: existingGroups.length,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };
    set((state) => ({
      todoGroups: [...state.todoGroups, group],
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.todo_groups.put(group);
    void enqueueUpsert(
      userId,
      "todo_groups",
      group.id,
      group as unknown as Record<string, unknown>,
      now
    );
    scheduleSync(get);
    return group;
  },

  updateTodoGroup: (id, patch) => {
    const userId = get().userId;
    const existing = get().todoGroups.find((g) => g.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const updated: TodoGroup = { ...existing, ...patch, updated_at: now };
    set((state) => ({
      todoGroups: state.todoGroups
        .map((g) => (g.id === id ? updated : g))
        .sort((a, b) => a.sort_order - b.sort_order),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.todo_groups.put(updated);
    void enqueueUpsert(
      userId,
      "todo_groups",
      id,
      updated as unknown as Record<string, unknown>,
      now
    );
    scheduleSync(get);
  },

  deleteTodoGroup: (id) => {
    const userId = get().userId;
    const existing = get().todoGroups.find((g) => g.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const deleted: TodoGroup = { ...existing, deleted_at: now, updated_at: now };

    const affectedTodos = get().todos.filter((t) => t.group_id === id);
    const updatedTodos = affectedTodos.map((t) => ({
      ...t,
      group_id: null,
      updated_at: now,
    }));

    set((state) => ({
      todoGroups: state.todoGroups.filter((g) => g.id !== id),
      todos: state.todos.map((t) =>
        t.group_id === id ? { ...t, group_id: null, updated_at: now } : t
      ),
      pendingCount: state.pendingCount + 1 + updatedTodos.length,
    }));
    const db = getLocalDb();
    void db.todo_groups.put(deleted);
    void enqueueUpsert(
      userId,
      "todo_groups",
      id,
      deleted as unknown as Record<string, unknown>,
      now
    );
    if (updatedTodos.length > 0) {
      void db.todos.bulkPut(updatedTodos);
      for (const t of updatedTodos) {
        void enqueueUpsert(
          userId,
          "todos",
          t.id,
          t as unknown as Record<string, unknown>,
          now
        );
      }
    }
    scheduleSync(get);
  },

  createTodo: ({
    title,
    dueAt = null,
    hasTime = false,
    priority = 0,
    details = "",
    notePageId = null,
    groupId = null,
    sortOrder = 0,
    rrule = null,
    reminderType = "none",
    reminderOffsetMins = 0,
    workspaceId,
  }) => {
    const userId = get().userId;
    const targetWorkspaceId = workspaceId || get().activeWorkspaceId;
    if (!userId || !targetWorkspaceId || !title.trim()) return null;
    const isActiveWs = targetWorkspaceId === get().activeWorkspaceId;
    const now = new Date().toISOString();
    const tz = get().profile?.timezone || undefined;
    const effectiveDueAt =
      !dueAt && rrule ? buildDateTimeIso(getDateInputOffset(0, tz)) : dueAt;
    const resolvedReminderType = effectiveDueAt ? reminderType : "none";
    const resolvedOffset = resolvedReminderType === "none" ? 0 : reminderOffsetMins;
    const nextNotifyAt = computeTodoNextNotifyAt(
      effectiveDueAt,
      resolvedReminderType,
      resolvedOffset,
      false
    );
    const isAlreadyPast = nextNotifyAt
      ? new Date(nextNotifyAt).getTime() < Date.now() - 60_000
      : false;
    const todo: Todo = {
      id: generateId(),
      user_id: userId,
      workspace_id: targetWorkspaceId,
      note_page_id: notePageId,
      group_id: groupId,
      sort_order: sortOrder,
      rrule: rrule || null,
      title: title.trim(),
      details: details.trim(),
      is_completed: false,
      completed_at: null,
      due_at: effectiveDueAt,
      has_time: Boolean(effectiveDueAt && hasTime),
      priority,
      reminder_type: resolvedReminderType,
      reminder_offset_mins: resolvedOffset,
      next_notify_at: nextNotifyAt,
      notified_at: isAlreadyPast ? now : null,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };

    set((state) => ({
      todos: isActiveWs ? [todo, ...state.todos] : state.todos,
      allReminderTodos:
        todo.reminder_type !== "none"
          ? [todo, ...state.allReminderTodos]
          : state.allReminderTodos,
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.todos.put(todo);
    void enqueueUpsert(userId, "todos", todo.id, todo as unknown as Record<string, unknown>, now);
    if (nextNotifyAt && !isAlreadyPast && typeof navigator !== "undefined" && navigator.onLine) {
      scheduleFollowUpSync(get, 800);
    } else {
      scheduleSync(get);
    }
    return todo;
  },

  updateTodo: (id, patch) => {
    const userId = get().userId;
    const existing =
      get().todos.find((t) => t.id === id) ??
      get().allReminderTodos.find((t) => t.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const merged: Todo = { ...existing, ...patch, updated_at: now };

    const scheduleChanged =
      patch.due_at !== undefined ||
      patch.has_time !== undefined ||
      patch.reminder_type !== undefined ||
      patch.reminder_offset_mins !== undefined ||
      patch.is_completed !== undefined;

    if (!merged.due_at) {
      merged.has_time = false;
      merged.reminder_type = "none";
      merged.reminder_offset_mins = 0;
    } else if (merged.reminder_type === "none") {
      merged.reminder_offset_mins = 0;
    }

    if (scheduleChanged) {
      merged.next_notify_at = computeTodoNextNotifyAt(
        merged.due_at,
        merged.reminder_type,
        merged.reminder_offset_mins,
        merged.is_completed
      );

      if (merged.is_completed) {
        void closeTaskNotification(id);
      } else if (
        patch.notified_at === undefined &&
        (patch.due_at !== undefined ||
          patch.reminder_type !== undefined ||
          patch.reminder_offset_mins !== undefined ||
          (patch.is_completed === false && existing.is_completed))
      ) {
        const isPast = merged.next_notify_at
          ? new Date(merged.next_notify_at).getTime() < Date.now() - 60_000
          : false;
        merged.notified_at = isPast ? existing.notified_at ?? now : null;
      }
    }

    let updatedLinkedPage: NotePage | null = null;
    if (
      patch.is_completed !== undefined &&
      patch.is_completed !== existing.is_completed &&
      merged.note_page_id &&
      merged.workspace_id === get().activeWorkspaceId
    ) {
      const linkedPage = get().notePages.find((p) => p.id === merged.note_page_id);
      if (linkedPage) {
        const synced = syncTaskItemsInTiptapJson(
          linkedPage.content_json,
          merged.title,
          merged.is_completed
        );
        if (synced?.changed) {
          updatedLinkedPage = {
            ...linkedPage,
            content_json: synced.nextJson,
            updated_at: now,
          };
        }
      }
    }

    const isActiveWs = merged.workspace_id === get().activeWorkspaceId;
    const keepsReminder = !merged.deleted_at && !merged.is_completed && merged.reminder_type !== "none";

    set((state) => ({
      todos: isActiveWs
        ? state.todos.map((t) => (t.id === id ? merged : t))
        : state.todos,
      allReminderTodos: keepsReminder
        ? state.allReminderTodos.some((t) => t.id === id)
          ? state.allReminderTodos.map((t) => (t.id === id ? merged : t))
          : [merged, ...state.allReminderTodos]
        : state.allReminderTodos.filter((t) => t.id !== id),
      notePages: updatedLinkedPage
        ? state.notePages.map((p) => (p.id === updatedLinkedPage!.id ? updatedLinkedPage! : p))
        : state.notePages,
      notes: updatedLinkedPage
        ? state.notes
            .map((n) => (n.id === updatedLinkedPage!.note_id ? { ...n, updated_at: now } : n))
            .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        : state.notes,
      pendingCount: state.pendingCount + (updatedLinkedPage ? 2 : 1),
    }));
    const db = getLocalDb();
    void db.todos.put(merged);
    void enqueueUpsert(userId, "todos", id, merged as unknown as Record<string, unknown>, now);
    if (updatedLinkedPage) {
      void db.note_pages.put(updatedLinkedPage);
      void enqueueUpsert(
        userId,
        "note_pages",
        updatedLinkedPage.id,
        updatedLinkedPage as unknown as Record<string, unknown>,
        now
      );
    }
    if (
      (existing.next_notify_at || merged.next_notify_at) &&
      typeof navigator !== "undefined" &&
      navigator.onLine
    ) {
      scheduleFollowUpSync(get, 800);
    } else {
      scheduleSync(get);
    }
  },

  toggleTodo: (id) => {
    const existing =
      get().todos.find((t) => t.id === id) ??
      get().allReminderTodos.find((t) => t.id === id);
    if (!existing) return null;
    const nextDone = !existing.is_completed;
    get().updateTodo(id, {
      is_completed: nextDone,
      completed_at: nextDone ? new Date().toISOString() : null,
    });

    if (nextDone && existing.rrule) {
      const tz = get().profile?.timezone || undefined;
      const nextDueAt = getNextRecurringDueAt(
        existing.due_at,
        existing.rrule,
        existing.has_time,
        tz
      );
      const nextTask = get().createTodo({
        title: existing.title,
        details: existing.details,
        dueAt: nextDueAt,
        hasTime: existing.has_time,
        priority: existing.priority,
        notePageId: existing.note_page_id,
        groupId: existing.group_id,
        sortOrder: existing.sort_order,
        rrule: existing.rrule,
        reminderType: existing.reminder_type as ReminderType,
        reminderOffsetMins: existing.reminder_offset_mins,
        workspaceId: existing.workspace_id,
      });
      return nextTask;
    }
    return null;
  },

  deleteTodo: (id) => {
    const userId = get().userId;
    const existing = get().todos.find((t) => t.id === id);
    if (!userId || !existing) return null;
    const now = new Date().toISOString();
    const deleted: Todo = {
      ...existing,
      next_notify_at: null,
      deleted_at: now,
      updated_at: now,
    };
    set((state) => ({
      todos: state.todos.filter((t) => t.id !== id),
      allReminderTodos: state.allReminderTodos.filter((t) => t.id !== id),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.todos.put(deleted);
    void enqueueUpsert(userId, "todos", id, deleted as unknown as Record<string, unknown>, now);
    void closeTaskNotification(id);
    if (existing.next_notify_at && typeof navigator !== "undefined" && navigator.onLine) {
      scheduleFollowUpSync(get, 800);
    } else {
      scheduleSync(get);
    }
    return existing;
  },

  restoreTodo: (todo) => {
    const userId = get().userId;
    if (!userId) return;
    const now = new Date().toISOString();
    const restored: Todo = {
      ...todo,
      deleted_at: null,
      updated_at: now,
    };
    const isActiveWs = restored.workspace_id === get().activeWorkspaceId;
    const keepsReminder = !restored.is_completed && restored.reminder_type !== "none";
    set((state) => ({
      todos: isActiveWs
        ? state.todos.some((t) => t.id === restored.id)
          ? state.todos.map((t) => (t.id === restored.id ? restored : t))
          : [restored, ...state.todos]
        : state.todos,
      allReminderTodos: keepsReminder
        ? state.allReminderTodos.some((t) => t.id === restored.id)
          ? state.allReminderTodos.map((t) => (t.id === restored.id ? restored : t))
          : [restored, ...state.allReminderTodos]
        : state.allReminderTodos,
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.todos.put(restored);
    void enqueueUpsert(
      userId,
      "todos",
      restored.id,
      restored as unknown as Record<string, unknown>,
      now
    );
    scheduleSync(get);
  },

  clearCompletedTodos: () => {
    const userId = get().userId;
    if (!userId) return 0;
    const completed = get().todos.filter((t) => t.is_completed);
    if (completed.length === 0) return 0;
    const now = new Date().toISOString();
    const completedIds = new Set(completed.map((t) => t.id));
    const tombstones = completed.map((t) => ({
      ...t,
      next_notify_at: null,
      deleted_at: now,
      updated_at: now,
    }));
    set((state) => ({
      todos: state.todos.filter((t) => !completedIds.has(t.id)),
      allReminderTodos: state.allReminderTodos.filter((t) => !completedIds.has(t.id)),
      pendingCount: state.pendingCount + tombstones.length,
    }));
    const db = getLocalDb();
    void db.todos.bulkPut(tombstones);
    for (const item of tombstones) {
      void closeTaskNotification(item.id);
      void enqueueUpsert(
        userId,
        "todos",
        item.id,
        item as unknown as Record<string, unknown>,
        now
      );
    }
    scheduleSync(get);
    return tombstones.length;
  },

  createEvent: ({
    title,
    startAt,
    endAt = null,
    allDay = false,
    description = "",
    color = "#0EA5E9",
    reminderType = "none",
    reminderOffsetMins = 0,
    workspaceId,
  }) => {
    const userId = get().userId;
    const targetWorkspaceId = workspaceId || get().activeWorkspaceId;
    if (!userId || !targetWorkspaceId || !title.trim()) return null;
    const isActiveWs = targetWorkspaceId === get().activeWorkspaceId;
    const now = new Date().toISOString();
    const resolvedOffset = reminderType === "none" ? 0 : Math.max(0, reminderOffsetMins);
    const nextNotifyAt = computeTodoNextNotifyAt(
      startAt,
      reminderType,
      resolvedOffset,
      false
    );
    const event: CalendarEvent = {
      id: generateId(),
      user_id: userId,
      workspace_id: targetWorkspaceId,
      title: title.trim(),
      description: description.trim(),
      start_at: startAt,
      end_at: endAt,
      all_day: allDay,
      color,
      reminder_type: reminderType,
      reminder_offset_mins: resolvedOffset,
      next_notify_at: nextNotifyAt,
      notified_at: null,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };
    set((state) => ({
      calendarEvents: isActiveWs
        ? [...state.calendarEvents, event].sort((a, b) =>
            a.start_at.localeCompare(b.start_at)
          )
        : state.calendarEvents,
      allReminderEvents:
        event.reminder_type !== "none"
          ? [...state.allReminderEvents, event]
          : state.allReminderEvents,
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
    if (nextNotifyAt && typeof navigator !== "undefined" && navigator.onLine) {
      scheduleFollowUpSync(get, 800);
    } else {
      scheduleSync(get);
    }
    return event;
  },

  updateEvent: (id, patch) => {
    const userId = get().userId;
    const existing =
      get().calendarEvents.find((e) => e.id === id) ??
      get().allReminderEvents.find((e) => e.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const merged: CalendarEvent = { ...existing, ...patch, updated_at: now };

    if (
      patch.start_at !== undefined ||
      patch.reminder_type !== undefined ||
      patch.reminder_offset_mins !== undefined
    ) {
      if (merged.reminder_type === "none") {
        merged.reminder_offset_mins = 0;
      }
      if (patch.next_notify_at === undefined) {
        merged.next_notify_at = computeTodoNextNotifyAt(
          merged.start_at,
          merged.reminder_type,
          merged.reminder_offset_mins,
          false
        );
      }
      if (patch.notified_at === undefined) {
        const isPast = merged.next_notify_at
          ? new Date(merged.next_notify_at).getTime() < Date.now() - 60_000
          : false;
        merged.notified_at = isPast ? existing.notified_at : null;
      }
    }

    const isActiveWs = merged.workspace_id === get().activeWorkspaceId;
    const keepsReminder = !merged.deleted_at && merged.reminder_type !== "none";

    set((state) => ({
      calendarEvents: isActiveWs
        ? state.calendarEvents
            .map((e) => (e.id === id ? merged : e))
            .sort((a, b) => a.start_at.localeCompare(b.start_at))
        : state.calendarEvents,
      allReminderEvents: keepsReminder
        ? state.allReminderEvents.some((e) => e.id === id)
          ? state.allReminderEvents.map((e) => (e.id === id ? merged : e))
          : [...state.allReminderEvents, merged]
        : state.allReminderEvents.filter((e) => e.id !== id),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.calendar_events.put(merged);
    void enqueueUpsert(
      userId,
      "calendar_events",
      id,
      merged as unknown as Record<string, unknown>,
      now
    );
    if (
      (existing.next_notify_at || merged.next_notify_at) &&
      typeof navigator !== "undefined" &&
      navigator.onLine
    ) {
      scheduleFollowUpSync(get, 800);
    } else {
      scheduleSync(get);
    }
  },

  deleteEvent: (id) => {
    const userId = get().userId;
    const existing = get().calendarEvents.find((e) => e.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const deleted: CalendarEvent = {
      ...existing,
      next_notify_at: null,
      deleted_at: now,
      updated_at: now,
    };
    set((state) => ({
      calendarEvents: state.calendarEvents.filter((e) => e.id !== id),
      allReminderEvents: state.allReminderEvents.filter((e) => e.id !== id),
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
    if (existing.next_notify_at && typeof navigator !== "undefined" && navigator.onLine) {
      scheduleFollowUpSync(get, 800);
    } else {
      scheduleSync(get);
    }
  },

  createAlarm: ({
    title,
    timeOfDay,
    rrule = null,
    oneTimeDate = null,
    nextTriggerAt = null,
    soundPreset = DEFAULT_ALARM_SOUND_PRESET,
    snoozeMinutes = 10,
    repeatIntervalMins = DEFAULT_ALARM_REPEAT_INTERVAL_MINS,
    isActive = true,
    workspaceId,
  }) => {
    const userId = get().userId;
    const targetWorkspaceId = workspaceId || get().activeWorkspaceId;
    if (!userId || !targetWorkspaceId || !title.trim()) return null;
    const isActiveWs = targetWorkspaceId === get().activeWorkspaceId;
    const now = new Date().toISOString();
    const tz = get().profile?.timezone || getBrowserTimezone();
    const normalizedTime = normalizeTimeOfDay(timeOfDay);
    const cleanRule = rrule || null;

    const computedNext = !isActive
      ? null
      : nextTriggerAt ||
        computeNextAlarmTriggerAt({
          timeOfDay: normalizedTime,
          rrule: cleanRule,
          timezone: tz,
          oneTimeDate: cleanRule ? null : oneTimeDate,
        });

    const alarm: Alarm = {
      id: generateId(),
      user_id: userId,
      workspace_id: targetWorkspaceId,
      title: title.trim(),
      time_of_day: normalizedTime,
      timezone: tz,
      rrule: cleanRule,
      next_trigger_at: computedNext,
      is_active: isActive,
      sound_preset: soundPreset,
      snooze_minutes: Math.max(1, Math.min(120, snoozeMinutes)),
      repeat_interval_mins: Math.max(0, Math.min(60, repeatIntervalMins)),
      retry_count: 0,
      last_triggered_at: null,
      deleted_at: null,
      created_at: now,
      updated_at: now,
    };
    set((state) => ({
      alarms: isActiveWs
        ? [...state.alarms, alarm].sort((a, b) =>
            a.time_of_day.localeCompare(b.time_of_day)
          )
        : state.alarms,
      allAlarms: [...state.allAlarms, alarm].sort((a, b) =>
        a.time_of_day.localeCompare(b.time_of_day)
      ),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.alarms.put(alarm);
    void enqueueUpsert(
      userId,
      "alarms",
      alarm.id,
      alarm as unknown as Record<string, unknown>,
      now
    );
    if (isActive && typeof navigator !== "undefined" && navigator.onLine) {
      scheduleFollowUpSync(get, 800);
    } else {
      scheduleSync(get);
    }
    return alarm;
  },

  updateAlarm: (id, patch) => {
    const userId = get().userId;
    const existing =
      get().alarms.find((a) => a.id === id) ??
      get().allAlarms.find((a) => a.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const { oneTimeDate, ...alarmPatch } = patch;
    const merged: Alarm = { ...existing, ...alarmPatch, updated_at: now };

    if (alarmPatch.time_of_day !== undefined) {
      merged.time_of_day = normalizeTimeOfDay(alarmPatch.time_of_day);
    }
    if (alarmPatch.rrule !== undefined) {
      merged.rrule = alarmPatch.rrule || null;
    }

    const scheduleChanged =
      alarmPatch.time_of_day !== undefined ||
      alarmPatch.rrule !== undefined ||
      alarmPatch.timezone !== undefined ||
      oneTimeDate !== undefined ||
      (alarmPatch.is_active === true && !existing.is_active);

    if (!merged.is_active) {
      merged.retry_count = 0;
      merged.next_trigger_at = null;
      void closeAlarmNotification(id);
    } else if (scheduleChanged && alarmPatch.next_trigger_at === undefined) {
      if (alarmPatch.retry_count === undefined) merged.retry_count = 0;
      merged.next_trigger_at = computeNextAlarmTriggerAt({
        timeOfDay: merged.time_of_day,
        rrule: merged.rrule,
        timezone: merged.timezone,
        oneTimeDate: merged.rrule ? null : oneTimeDate,
      });
    }

    const isActiveWs = merged.workspace_id === get().activeWorkspaceId;

    set((state) => ({
      alarms: isActiveWs
        ? state.alarms
            .map((a) => (a.id === id ? merged : a))
            .sort((a, b) => a.time_of_day.localeCompare(b.time_of_day))
        : state.alarms,
      allAlarms: state.allAlarms
        .map((a) => (a.id === id ? merged : a))
        .sort((a, b) => a.time_of_day.localeCompare(b.time_of_day)),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.alarms.put(merged);
    void enqueueUpsert(
      userId,
      "alarms",
      id,
      merged as unknown as Record<string, unknown>,
      now
    );
    if (typeof navigator !== "undefined" && navigator.onLine) {
      scheduleFollowUpSync(get, 800);
    } else {
      scheduleSync(get);
    }
  },

  toggleAlarm: (id) => {
    const existing =
      get().alarms.find((a) => a.id === id) ??
      get().allAlarms.find((a) => a.id === id);
    if (!existing) return;
    const nextActive = !existing.is_active;
    const tz = get().profile?.timezone || existing.timezone;
    get().updateAlarm(id, {
      is_active: nextActive,
      timezone: tz,
      retry_count: 0,
      next_trigger_at: nextActive
        ? computeNextAlarmTriggerAt({
            timeOfDay: existing.time_of_day,
            rrule: existing.rrule,
            timezone: tz,
          })
        : null,
    });
  },

  snoozeAlarm: (id, minutes, baseAtMs) => {
    const existing =
      get().alarms.find((a) => a.id === id) ??
      get().allAlarms.find((a) => a.id === id);
    if (!existing || !existing.is_active) return;
    const snoozeMins = Math.max(1, Math.min(120, minutes ?? existing.snooze_minutes ?? 10));
    const anchorMs = baseAtMs ?? Date.now();
    const now = new Date(anchorMs).toISOString();
    const snoozeIso = new Date(anchorMs + snoozeMins * 60_000).toISOString();
    void closeAlarmNotification(id);
    get().updateAlarm(id, {
      is_active: true,
      retry_count: 0,
      last_triggered_at: now,
      next_trigger_at: snoozeIso,
    });
  },

  dismissAlarm: (id, baseAtMs) => {
    const existing =
      get().alarms.find((a) => a.id === id) ??
      get().allAlarms.find((a) => a.id === id);
    if (!existing) return;
    const nowDate = baseAtMs ? new Date(baseAtMs) : new Date();
    const now = nowDate.toISOString();
    void closeAlarmNotification(id);

    if (!existing.is_active) {
      get().updateAlarm(id, {
        is_active: false,
        retry_count: 0,
        next_trigger_at: null,
      });
      return;
    }

    if (existing.rrule) {
      const nextIso = computeNextAlarmTriggerAt({
        timeOfDay: existing.time_of_day,
        rrule: existing.rrule,
        timezone: existing.timezone,
        anchorIso: existing.next_trigger_at || existing.created_at,
        fromDate: nowDate,
      });
      get().updateAlarm(id, {
        is_active: true,
        retry_count: 0,
        last_triggered_at: now,
        next_trigger_at: nextIso,
      });
    } else {
      get().updateAlarm(id, {
        is_active: false,
        retry_count: 0,
        last_triggered_at: now,
        next_trigger_at: null,
      });
    }
  },

  missAlarm: (id) => {
    const existing =
      get().alarms.find((a) => a.id === id) ??
      get().allAlarms.find((a) => a.id === id);
    if (!existing || !existing.is_active) return null;
    const repeatMins = existing.repeat_interval_mins ?? 0;
    const currentRetries = existing.retry_count ?? 0;

    if (repeatMins > 0 && currentRetries < MAX_ALARM_RETRIES) {
      const now = new Date().toISOString();
      const nextIso = new Date(Date.now() + repeatMins * 60_000).toISOString();
      get().updateAlarm(id, {
        last_triggered_at: now,
        retry_count: currentRetries + 1,
        next_trigger_at: nextIso,
      });
      return "retried";
    }

    get().dismissAlarm(id);
    return "settled";
  },

  deleteAlarm: (id) => {
    const userId = get().userId;
    const existing = get().alarms.find((a) => a.id === id);
    if (!userId || !existing) return null;
    const now = new Date().toISOString();
    const deleted: Alarm = {
      ...existing,
      next_trigger_at: null,
      deleted_at: now,
      updated_at: now,
    };
    set((state) => ({
      alarms: state.alarms.filter((a) => a.id !== id),
      allAlarms: state.allAlarms.filter((a) => a.id !== id),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.alarms.put(deleted);
    void enqueueUpsert(
      userId,
      "alarms",
      id,
      deleted as unknown as Record<string, unknown>,
      now
    );
    void closeAlarmNotification(id);
    if (typeof navigator !== "undefined" && navigator.onLine) {
      scheduleFollowUpSync(get, 800);
    } else {
      scheduleSync(get);
    }
    return existing;
  },

  restoreAlarm: (alarm) => {
    const userId = get().userId;
    if (!userId) return;
    const now = new Date().toISOString();
    let restoredNext = alarm.next_trigger_at;
    let restoredActive = alarm.is_active;

    if (!restoredActive) {
      restoredNext = null;
    } else if (
      !restoredNext ||
      new Date(restoredNext).getTime() <= Date.now()
    ) {
      if (alarm.rrule) {
        restoredNext = computeNextAlarmTriggerAt({
          timeOfDay: alarm.time_of_day,
          rrule: alarm.rrule,
          timezone: alarm.timezone,
        });
      } else {
        restoredActive = false;
        restoredNext = null;
      }
    }

    const restored: Alarm = {
      ...alarm,
      is_active: restoredActive,
      next_trigger_at: restoredNext,
      retry_count: 0,
      deleted_at: null,
      updated_at: now,
    };
    const isActiveWs = restored.workspace_id === get().activeWorkspaceId;
    set((state) => ({
      alarms: isActiveWs
        ? (state.alarms.some((a) => a.id === restored.id)
            ? state.alarms.map((a) => (a.id === restored.id ? restored : a))
            : [...state.alarms, restored]
          ).sort((a, b) => a.time_of_day.localeCompare(b.time_of_day))
        : state.alarms,
      allAlarms: (state.allAlarms.some((a) => a.id === restored.id)
        ? state.allAlarms.map((a) => (a.id === restored.id ? restored : a))
        : [...state.allAlarms, restored]
      ).sort((a, b) => a.time_of_day.localeCompare(b.time_of_day)),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.alarms.put(restored);
    void enqueueUpsert(
      userId,
      "alarms",
      restored.id,
      restored as unknown as Record<string, unknown>,
      now
    );
    scheduleSync(get);
  },

  upsertMeeting: async (meeting, options) => {
    const userId = get().userId;
    if (!userId || meeting.user_id !== userId) return;
    const isActiveWs = meeting.workspace_id === get().activeWorkspaceId;

    set((state) => {
      const nextMeetings = isActiveWs
        ? [meeting, ...state.meetings.filter((m) => m.id !== meeting.id)].sort((a, b) =>
            b.created_at.localeCompare(a.created_at)
          )
        : state.meetings;
      return {
        meetings: nextMeetings,
        pendingCount: Math.max(1, state.pendingCount),
      };
    });

    const db = getLocalDb();
    await db.meetings.put(meeting);
    await enqueueUpsert(
      userId,
      "meetings",
      meeting.id,
      meeting as unknown as Record<string, unknown>,
      meeting.updated_at
    );
    const pendingCount = await db.sync_queue.where("user_id").equals(userId).count();
    set({ pendingCount });

    if (
      options?.syncSoon &&
      typeof navigator !== "undefined" &&
      navigator.onLine
    ) {
      scheduleFollowUpSync(get, options.syncDelayMs ?? 1200);
    }
  },

  deleteMeeting: (id) => {
    const userId = get().userId;
    const existing = get().meetings.find((m) => m.id === id);
    if (!userId || !existing) return;
    const now = new Date().toISOString();
    const deleted: MeetingRow = {
      ...existing,
      deleted_at: now,
      updated_at: now,
    };
    set((state) => ({
      meetings: state.meetings.filter((m) => m.id !== id),
      pendingCount: state.pendingCount + 1,
    }));
    const db = getLocalDb();
    void db.meetings.put(deleted);
    void enqueueUpsert(
      userId,
      "meetings",
      id,
      deleted as unknown as Record<string, unknown>,
      now
    );
    if (typeof navigator !== "undefined" && navigator.onLine) {
      scheduleFollowUpSync(get, 800);
    }
  },
}));
