import Dexie, { type Table } from "dexie";
import type {
  Alarm,
  CalendarEvent,
  Note,
  NotePage,
  Profile,
  Todo,
  TodoGroup,
} from "@/types/database";

export type SyncTableName =
  | "profiles"
  | "notes"
  | "note_pages"
  | "todo_groups"
  | "todos"
  | "alarms"
  | "calendar_events";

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
  notes!: Table<Note, string>;
  note_pages!: Table<NotePage, string>;
  todo_groups!: Table<TodoGroup, string>;
  todos!: Table<Todo, string>;
  alarms!: Table<Alarm, string>;
  calendar_events!: Table<CalendarEvent, string>;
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
  }
}

let dbInstance: PebbleDatabase | null = null;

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
  await db.sync_queue.put({
    id: `${table}:${recordId}`,
    user_id: userId,
    table,
    record_id: recordId,
    payload,
    updated_at: updatedAt,
    attempts: 0,
  });
}

export async function clearUserLocalData(userId: string) {
  if (typeof window === "undefined") return;
  const db = getLocalDb();
  await db.transaction(
    "rw",
    [
      db.profiles,
      db.notes,
      db.note_pages,
      db.todo_groups,
      db.todos,
      db.alarms,
      db.calendar_events,
      db.sync_queue,
      db.meta,
    ],
    async () => {
      await db.profiles.delete(userId);
      await db.notes.where("user_id").equals(userId).delete();
      await db.note_pages.where("user_id").equals(userId).delete();
      await db.todo_groups.where("user_id").equals(userId).delete();
      await db.todos.where("user_id").equals(userId).delete();
      await db.alarms.where("user_id").equals(userId).delete();
      await db.calendar_events.where("user_id").equals(userId).delete();
      await db.sync_queue.where("user_id").equals(userId).delete();
      await db.meta.delete(`last_synced_at:${userId}`);
    }
  );
}
