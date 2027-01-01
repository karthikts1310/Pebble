import Dexie, { type Table } from "dexie";
import type {
  Alarm,
  CalendarEvent,
  MeetingRow,
  Note,
  NotePage,
  Profile,
  Todo,
  TodoGroup,
  Workspace,
} from "@/types/database";

export type SyncTableName =
  | "profiles"
  | "workspaces"
  | "notes"
  | "note_pages"
  | "todo_groups"
  | "todos"
  | "alarms"
  | "calendar_events"
  | "meetings";

export interface SyncQueueItem {
  id: string; // `${table}:${record_id}` so repeated edits coalesce cleanly
  user_id: string;
  table: SyncTableName;
  record_id: string;
  payload: Record<string, unknown>;
  updated_at: string;
  attempts: number;
}

export interface MetaRecord {
  key: string; // e.g. `last_synced_at:${userId}`
  value: string;
}

class PebbleDatabase extends Dexie {
  profiles!: Table<Profile, string>;
  workspaces!: Table<Workspace, string>;
  notes!: Table<Note, string>;
  note_pages!: Table<NotePage, string>;
  todo_groups!: Table<TodoGroup, string>;
  todos!: Table<Todo, string>;
  alarms!: Table<Alarm, string>;
  calendar_events!: Table<CalendarEvent, string>;
  meetings!: Table<MeetingRow, string>;
  sync_queue!: Table<SyncQueueItem, string>;
  meta!: Table<MetaRecord, string>;

  constructor() {
    super("pebble-db");
    this.version(1).stores({
      profiles: "id, updated_at",
      notes: "id, user_id, updated_at, is_pinned, deleted_at",
      note_pages: "id, user_id, note_id, updated_at, deleted_at",
      todos: "id, user_id, due_at, is_completed, updated_at, deleted_at",
      alarms: "id, user_id, is_active, next_trigger_at, updated_at, deleted_at",
      calendar_events: "id, user_id, start_at, updated_at, deleted_at",
      sync_queue: "id, user_id, table, updated_at",
      meta: "key",
    });
    this.version(2).stores({
      profiles: "id, updated_at",
      notes: "id, user_id, updated_at, is_pinned, deleted_at",
      note_pages: "id, user_id, note_id, updated_at, deleted_at",
      todo_groups: "id, user_id, sort_order, updated_at, deleted_at",
      todos: "id, user_id, group_id, due_at, is_completed, updated_at, deleted_at",
      alarms: "id, user_id, is_active, next_trigger_at, updated_at, deleted_at",
      calendar_events: "id, user_id, start_at, updated_at, deleted_at",
      sync_queue: "id, user_id, table, updated_at",
      meta: "key",
    });
    this.version(3).stores({
      profiles: "id, updated_at",
      workspaces: "id, user_id, type, updated_at, deleted_at",
      notes: "id, user_id, workspace_id, updated_at, is_pinned, deleted_at",
      note_pages: "id, user_id, workspace_id, note_id, updated_at, deleted_at",
      todo_groups: "id, user_id, workspace_id, sort_order, updated_at, deleted_at",
      todos: "id, user_id, workspace_id, group_id, due_at, is_completed, updated_at, deleted_at",
      alarms: "id, user_id, workspace_id, is_active, next_trigger_at, updated_at, deleted_at",
      calendar_events: "id, user_id, workspace_id, start_at, updated_at, deleted_at",
      sync_queue: "id, user_id, table, updated_at",
      meta: "key",
    });
    this.version(4).stores({
      profiles: "id, updated_at",
      workspaces: "id, user_id, type, updated_at, deleted_at",
      notes: "id, user_id, workspace_id, updated_at, is_pinned, deleted_at",
      note_pages: "id, user_id, workspace_id, note_id, updated_at, deleted_at",
      todo_groups: "id, user_id, workspace_id, sort_order, updated_at, deleted_at",
      todos: "id, user_id, workspace_id, group_id, due_at, is_completed, updated_at, deleted_at",
      alarms: "id, user_id, workspace_id, is_active, next_trigger_at, updated_at, deleted_at",
      calendar_events: "id, user_id, workspace_id, start_at, updated_at, deleted_at",
      meetings: "id, user_id, workspace_id, created_at, updated_at, deleted_at",
      sync_queue: "id, user_id, table, updated_at",
      meta: "key",
    });
  }
}

let dbInstance: PebbleDatabase | null = null;
const pendingLocalWrites = new Set<Promise<unknown>>();

export function trackLocalWrite<T>(promise: Promise<T>): Promise<T> {
  pendingLocalWrites.add(promise);
  void promise.finally(() => {
    pendingLocalWrites.delete(promise);
  });
  return promise;
}

export async function flushLocalWrites(): Promise<void> {
  while (pendingLocalWrites.size > 0) {
    const batch = Array.from(pendingLocalWrites);
    await Promise.allSettled(batch);
  }
}

export function getLocalDb(): PebbleDatabase {
  if (!dbInstance) {
    dbInstance = new PebbleDatabase();
  }
  return dbInstance;
}

export async function enqueueUpsert(
  userId: string,
  table: SyncTableName,
  recordId: string,
  payload: Record<string, unknown>,
  updatedAt: string
) {
  if (typeof window === "undefined") return;
  const db = getLocalDb();
  await trackLocalWrite(
    db.sync_queue.put({
      id: `${table}:${recordId}`,
      user_id: userId,
      table,
      record_id: recordId,
      payload,
      updated_at: updatedAt,
      attempts: 0,
    })
  );
}

export async function deleteWorkspaceLocalRecords(userId: string, workspaceId: string) {
  if (typeof window === "undefined") return;
  const db = getLocalDb();
  await db.transaction(
    "rw",
    [
      db.workspaces,
      db.notes,
      db.note_pages,
      db.todo_groups,
      db.todos,
      db.alarms,
      db.calendar_events,
      db.meetings,
      db.sync_queue,
      db.meta,
    ],
    async () => {
      const [notes, pages, groups, todos, alarms, events, meetings] = await Promise.all([
        db.notes.where("workspace_id").equals(workspaceId).toArray(),
        db.note_pages.where("workspace_id").equals(workspaceId).toArray(),
        db.todo_groups.where("workspace_id").equals(workspaceId).toArray(),
        db.todos.where("workspace_id").equals(workspaceId).toArray(),
        db.alarms.where("workspace_id").equals(workspaceId).toArray(),
        db.calendar_events.where("workspace_id").equals(workspaceId).toArray(),
        db.meetings.where("workspace_id").equals(workspaceId).toArray(),
      ]);

      const queueKeys: string[] = [`workspaces:${workspaceId}`];
      for (const r of notes) queueKeys.push(`notes:${r.id}`);
      for (const r of pages) queueKeys.push(`note_pages:${r.id}`);
      for (const r of groups) queueKeys.push(`todo_groups:${r.id}`);
      for (const r of todos) queueKeys.push(`todos:${r.id}`);
      for (const r of alarms) queueKeys.push(`alarms:${r.id}`);
      for (const r of events) queueKeys.push(`calendar_events:${r.id}`);
      for (const r of meetings) queueKeys.push(`meetings:${r.id}`);

      await Promise.all([
        db.notes.where("workspace_id").equals(workspaceId).delete(),
        db.note_pages.where("workspace_id").equals(workspaceId).delete(),
        db.todo_groups.where("workspace_id").equals(workspaceId).delete(),
        db.todos.where("workspace_id").equals(workspaceId).delete(),
        db.alarms.where("workspace_id").equals(workspaceId).delete(),
        db.calendar_events.where("workspace_id").equals(workspaceId).delete(),
        db.meetings.where("workspace_id").equals(workspaceId).delete(),
        db.sync_queue.bulkDelete(queueKeys),
        db.meta.delete(`default_notebook_seeded:${userId}:${workspaceId}`),
        db.meta.delete(`command_threads_v3:${userId}:${workspaceId}`),
        db.meta.where("key").startsWith(`meeting:${userId}:${workspaceId}:`).delete(),
      ]);
    }
  );
}

export async function clearUserLocalData(userId: string) {
  if (typeof window === "undefined") return;
  const db = getLocalDb();
  await db.transaction(
    "rw",
    [
      db.profiles,
      db.workspaces,
      db.notes,
      db.note_pages,
      db.todo_groups,
      db.todos,
      db.alarms,
      db.calendar_events,
      db.meetings,
      db.sync_queue,
      db.meta,
    ],
    async () => {
      const allMeta = await db.meta.toArray();
      const userMetaKeys = allMeta
        .map((m) => m.key)
        .filter(
          (k) =>
            k.includes(`:${userId}`) ||
            k === `last_synced_at:${userId}`
        );

      await Promise.all([
        db.profiles.delete(userId),
        db.workspaces.where("user_id").equals(userId).delete(),
        db.notes.where("user_id").equals(userId).delete(),
        db.note_pages.where("user_id").equals(userId).delete(),
        db.todo_groups.where("user_id").equals(userId).delete(),
        db.todos.where("user_id").equals(userId).delete(),
        db.alarms.where("user_id").equals(userId).delete(),
        db.calendar_events.where("user_id").equals(userId).delete(),
        db.meetings.where("user_id").equals(userId).delete(),
        db.sync_queue.where("user_id").equals(userId).delete(),
        userMetaKeys.length ? db.meta.bulkDelete(userMetaKeys) : Promise.resolve(),
      ]);
    }
  );
}
