import { createClient } from "@/lib/supabase/client";
import { getLocalDb, type SyncTableName } from "@/lib/db/dexie";
import type {
  Alarm,
  CalendarEvent,
  Note,
  NotePage,
  Profile,
  Todo,
  TodoGroup,
} from "@/types/database";

const TABLE_ORDER: SyncTableName[] = [
  "profiles",
  "notes",
  "note_pages",
  "todo_groups",
  "todos",
  "alarms",
  "calendar_events",
];

let activeSync: Promise<SyncResult> | null = null;

export interface SyncResult {
  status: "synced" | "offline" | "error";
  lastSyncedAt: string | null;
  pendingCount: number;
  error?: string;
}

export async function runSyncCycle(userId: string): Promise<SyncResult> {
  if (activeSync) return activeSync;
  activeSync = executeSync(userId).finally(() => {
    activeSync = null;
  });
  return activeSync;
}

async function executeSync(userId: string): Promise<SyncResult> {
  const db = getLocalDb();

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const pendingCount = await db.sync_queue.where("user_id").equals(userId).count();
    const meta = await db.meta.get(`last_synced_at:${userId}`);
    return {
      status: "offline",
      lastSyncedAt: meta?.value ?? null,
      pendingCount,
    };
  }

  const supabase = createClient();

  try {
    // 1. Flush queued outbound upserts in FK-safe order using snapshot comparison.
    //    If the user edits the same record while an upsert is in flight, its queued
    //    `updated_at` advances — we MUST keep that newer entry instead of deleting it.
    const queueItems = await db.sync_queue.where("user_id").equals(userId).toArray();
    queueItems.sort(
      (a, b) => TABLE_ORDER.indexOf(a.table) - TABLE_ORDER.indexOf(b.table)
    );

    for (const item of queueItems) {
      const { error } = await supabase
        .from(item.table)
        .upsert(item.payload as never, { onConflict: "id" });

      if (error) {
        const current = await db.sync_queue.get(item.id);
        if (current && current.updated_at === item.updated_at) {
          await db.sync_queue.update(item.id, { attempts: current.attempts + 1 });
        }
        throw new Error(`Sync failed for ${item.table}: ${error.message}`);
      }

      // Only remove the queue entry if no newer local edit overwrote it mid-flight
      const latestQueued = await db.sync_queue.get(item.id);
      if (latestQueued && latestQueued.updated_at === item.updated_at) {
        await db.sync_queue.delete(item.id);
      }
    }

    // Re-read remaining queued keys so pulled server rows never clobber newer local edits
    const remainingQueue = await db.sync_queue.where("user_id").equals(userId).toArray();
    const pendingKeys = new Set(remainingQueue.map((q) => q.id));

    // 2. Pull incremental deltas from Supabase.
    //    If local workspace tables are empty (e.g. fresh cache or interrupted sign-out),
    //    force a full pull (since = null) so existing cloud data is never skipped.
    const metaKey = `last_synced_at:${userId}`;
    const [
      lastMeta,
      localProfile,
      localNotesCount,
      localPagesCount,
      localGroupsCount,
      localTodosCount,
      localAlarmsCount,
      localEventsCount,
    ] = await Promise.all([
      db.meta.get(metaKey),
      db.profiles.get(userId),
      db.notes.where("user_id").equals(userId).count(),
      db.note_pages.where("user_id").equals(userId).count(),
      db.todo_groups.where("user_id").equals(userId).count(),
      db.todos.where("user_id").equals(userId).count(),
      db.alarms.where("user_id").equals(userId).count(),
      db.calendar_events.where("user_id").equals(userId).count(),
    ]);
    const hasLocalWorkspaceData =
      localNotesCount > 0 ||
      localPagesCount > 0 ||
      localGroupsCount > 0 ||
      localTodosCount > 0 ||
      localAlarmsCount > 0 ||
      localEventsCount > 0;
    const since = hasLocalWorkspaceData ? lastMeta?.value ?? null : null;
    const syncTimestamp = new Date().toISOString();

    const safeMerge = async <T extends { id: string; updated_at: string }>(
      table: SyncTableName,
      rows: T[]
    ) => {
      if (!rows.length) return;
      const tbl = db.table<T, string>(table);
      const toWrite: T[] = [];
      for (const remote of rows) {
        if (pendingKeys.has(`${table}:${remote.id}`)) {
          continue; // Never overwrite a record with unsynced local changes
        }
        const local = await tbl.get(remote.id);
        if (!local || remote.updated_at >= local.updated_at) {
          toWrite.push(remote);
        }
      }
      if (toWrite.length) {
        await tbl.bulkPut(toWrite);
      }
    };

    const pullProfiles = async () => {
      const q = supabase.from("profiles").select("*").eq("id", userId);
      const profileSince = localProfile ? since : null;
      const { data, error } = await (profileSince ? q.gt("updated_at", profileSince) : q);
      if (error) throw error;
      if (data?.length) await safeMerge<Profile>("profiles", data as Profile[]);
    };

    const pullTable = async <T extends { id: string; updated_at: string }>(
      table: Exclude<SyncTableName, "profiles">
    ) => {
      const q = supabase.from(table).select("*").eq("user_id", userId);
      const { data, error } = await (since ? q.gt("updated_at", since) : q);
      if (error) throw error;
      if (data?.length) {
        await safeMerge<T>(table, data as unknown as T[]);
      }
    };

    await Promise.all([
      pullProfiles(),
      pullTable<Note>("notes"),
      pullTable<NotePage>("note_pages"),
      pullTable<TodoGroup>("todo_groups"),
      pullTable<Todo>("todos"),
      pullTable<Alarm>("alarms"),
      pullTable<CalendarEvent>("calendar_events"),
    ]);

    // Only advance `last_synced_at` when no newer edits remain queued
    const pendingCount = remainingQueue.length;
    if (pendingCount === 0) {
      await db.meta.put({ key: metaKey, value: syncTimestamp });
    }

    return {
      status: "synced",
      lastSyncedAt: pendingCount === 0 ? syncTimestamp : lastMeta?.value ?? null,
      pendingCount,
    };
  } catch (err) {
    const pendingCount = await db.sync_queue.where("user_id").equals(userId).count();
    const meta = await db.meta.get(`last_synced_at:${userId}`);
    return {
      status: typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error",
      lastSyncedAt: meta?.value ?? null,
      pendingCount,
      error: err instanceof Error ? err.message : "Sync failed",
    };
  }
}
