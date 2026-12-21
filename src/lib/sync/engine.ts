import { createClient } from "@/lib/supabase/client";
import { getLocalDb, type SyncTableName } from "@/lib/db/dexie";
import type {
  Alarm,
  CalendarEvent,
  Note,
  NotePage,
  Profile,
  Todo,
} from "@/types/database";

const TABLE_ORDER: SyncTableName[] = [
  "profiles",
  "notes",
  "note_pages",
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
    // 1. Flush queued outbound upserts in FK-safe order
    const queueItems = await db.sync_queue.where("user_id").equals(userId).toArray();
    queueItems.sort(
      (a, b) => TABLE_ORDER.indexOf(a.table) - TABLE_ORDER.indexOf(b.table)
    );

    for (const item of queueItems) {
      const { error } = await supabase
        .from(item.table)
        .upsert(item.payload as never, { onConflict: "id" });

      if (error) {
        await db.sync_queue.update(item.id, { attempts: item.attempts + 1 });
        throw new Error(`Sync failed for ${item.table}: ${error.message}`);
      }
      await db.sync_queue.delete(item.id);
    }

    // 2. Pull incremental deltas from Supabase
    const metaKey = `last_synced_at:${userId}`;
    const lastMeta = await db.meta.get(metaKey);
    const since = lastMeta?.value ?? null;
    const syncTimestamp = new Date().toISOString();

    const pullProfiles = async () => {
      const q = supabase.from("profiles").select("*").eq("id", userId);
      const { data, error } = await (since ? q.gt("updated_at", since) : q);
      if (error) throw error;
      if (data?.length) await db.profiles.bulkPut(data as Profile[]);
    };

    const pullTable = async <T extends { id: string }>(table: Exclude<SyncTableName, "profiles">) => {
      const q = supabase.from(table).select("*").eq("user_id", userId);
      const { data, error } = await (since ? q.gt("updated_at", since) : q);
      if (error) throw error;
      if (data?.length) {
        await db.table<T, string>(table).bulkPut(data as unknown as T[]);
      }
    };

    await Promise.all([
      pullProfiles(),
      pullTable<Note>("notes"),
      pullTable<NotePage>("note_pages"),
      pullTable<Todo>("todos"),
      pullTable<Alarm>("alarms"),
      pullTable<CalendarEvent>("calendar_events"),
    ]);

    await db.meta.put({ key: metaKey, value: syncTimestamp });
    const pendingCount = await db.sync_queue.where("user_id").equals(userId).count();

    return {
      status: "synced",
      lastSyncedAt: syncTimestamp,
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
