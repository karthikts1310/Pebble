import { createClient } from "@/lib/supabase/client";
import { flushLocalWrites, getLocalDb, type SyncTableName } from "@/lib/db/dexie";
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

const TABLE_ORDER: SyncTableName[] = [
  "profiles",
  "workspaces",
  "notes",
  "note_pages",
  "todo_groups",
  "todos",
  "alarms",
  "calendar_events",
  "meetings",
];

const WORKSPACE_OWNED_TABLES = new Set<SyncTableName>([
  "notes",
  "note_pages",
  "todo_groups",
  "todos",
  "alarms",
  "calendar_events",
  "meetings",
]);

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

async function resolveDefaultRemoteWorkspaceId(
  userId: string,
  supabase: ReturnType<typeof createClient>
): Promise<string | null> {
  const db = getLocalDb();
  const localWorkspaces = await db.workspaces.where("user_id").equals(userId).toArray();
  const activeLocal = localWorkspaces
    .filter((w) => !w.deleted_at)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  if (activeLocal[0]?.id) return activeLocal[0].id;

  const { data } = await supabase
    .from("workspaces")
    .select("*")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true })
    .limit(1);

  const remoteFirst = (data as Workspace[] | null)?.[0];
  if (remoteFirst) {
    await db.workspaces.put(remoteFirst);
    return remoteFirst.id;
  }
  return null;
}

function isNetworkAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { name?: string; status?: number; message?: string };
  if (err.name === "AuthRetryableFetchError") return true;
  if (err.status === 0 || (typeof err.status === "number" && err.status >= 500)) return true;
  const msg = (err.message ?? "").toLowerCase();
  return (
    msg.includes("fetch") ||
    msg.includes("network") ||
    msg.includes("offline") ||
    msg.includes("timed out")
  );
}

async function ensureSyncSession(
  userId: string,
  supabase: ReturnType<typeof createClient>
): Promise<{ ok: true } | { ok: false; offline?: boolean; error: string }> {
  try {
    const { data, error } = await supabase.auth.getSession();
    let session = data.session;

    const expiresAtMs = session?.expires_at ? session.expires_at * 1000 : 0;
    const needsRefresh =
      !session || (expiresAtMs > 0 && expiresAtMs - Date.now() < 30_000);

    if (needsRefresh) {
      const { data: refreshed, error: refreshErr } =
        await supabase.auth.refreshSession();
      if (refreshed.session) {
        session = refreshed.session;
      } else if (
        (refreshErr && isNetworkAuthError(refreshErr)) ||
        (!session && error && isNetworkAuthError(error))
      ) {
        return {
          ok: false,
          offline: true,
          error: "Unable to reach cloud right now. Changes are saved locally.",
        };
      }
    }

    if (!session || session.user.id !== userId) {
      return {
        ok: false,
        error: "Session expired — sign in again to sync with cloud.",
      };
    }

    return { ok: true };
  } catch (err) {
    if (isNetworkAuthError(err)) {
      return {
        ok: false,
        offline: true,
        error: "Unable to reach cloud right now. Changes are saved locally.",
      };
    }
    return {
      ok: false,
      error: "Session expired — sign in again to sync with cloud.",
    };
  }
}

async function executeSync(userId: string): Promise<SyncResult> {
  const db = getLocalDb();
  await flushLocalWrites();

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
  const sessionCheck = await ensureSyncSession(userId, supabase);
  if (!sessionCheck.ok) {
    const pendingCount = await db.sync_queue.where("user_id").equals(userId).count();
    const meta = await db.meta.get(`last_synced_at:${userId}`);
    const isOffline =
      Boolean(sessionCheck.offline) &&
      typeof navigator !== "undefined" &&
      !navigator.onLine;
    return {
      status: isOffline ? "offline" : "error",
      lastSyncedAt: meta?.value ?? null,
      pendingCount,
      error: sessionCheck.error,
    };
  }

  try {
    // 1. Flush queued outbound upserts in FK-safe order using snapshot comparison.
    //    If the user edits the same record while an upsert is in flight, its queued
    //    `updated_at` advances — we MUST keep that newer entry instead of deleting it.
    const queueItems = await db.sync_queue.where("user_id").equals(userId).toArray();
    queueItems.sort(
      (a, b) => TABLE_ORDER.indexOf(a.table) - TABLE_ORDER.indexOf(b.table)
    );

    const hasLegacyQueuedItems = queueItems.some(
      (item) => WORKSPACE_OWNED_TABLES.has(item.table) && !item.payload.workspace_id
    );
    let fallbackWorkspaceId: string | null = null;
    if (hasLegacyQueuedItems) {
      fallbackWorkspaceId = await resolveDefaultRemoteWorkspaceId(userId, supabase);
    }

    for (const item of queueItems) {
      const payloadToSend =
        WORKSPACE_OWNED_TABLES.has(item.table) && !item.payload.workspace_id && fallbackWorkspaceId
          ? { ...item.payload, workspace_id: fallbackWorkspaceId }
          : item.payload;

      if (payloadToSend !== item.payload) {
        const tbl = db.table<Record<string, unknown>, string>(item.table);
        await tbl.update(item.record_id, { workspace_id: fallbackWorkspaceId });
        await db.sync_queue.update(item.id, { payload: payloadToSend });
      }

      const { error } = await supabase
        .from(item.table)
        .upsert(payloadToSend as never, { onConflict: "id" });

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
    //    If local workspace tables are empty OR any local records lack `workspace_id`,
    //    force a full pull (since = null) so existing cloud data & workspace associations are never skipped.
    const metaKey = `last_synced_at:${userId}`;
    const [
      lastMeta,
      localProfile,
      localWorkspacesCount,
      localNotes,
      localPages,
      localGroups,
      localTodos,
      localAlarms,
      localEvents,
      localMeetings,
    ] = await Promise.all([
      db.meta.get(metaKey),
      db.profiles.get(userId),
      db.workspaces.where("user_id").equals(userId).count(),
      db.notes.where("user_id").equals(userId).toArray(),
      db.note_pages.where("user_id").equals(userId).toArray(),
      db.todo_groups.where("user_id").equals(userId).toArray(),
      db.todos.where("user_id").equals(userId).toArray(),
      db.alarms.where("user_id").equals(userId).toArray(),
      db.calendar_events.where("user_id").equals(userId).toArray(),
      db.meetings.where("user_id").equals(userId).toArray(),
    ]);

    const hasMissingWorkspaceId =
      localNotes.some((r) => !r.workspace_id) ||
      localPages.some((r) => !r.workspace_id) ||
      localGroups.some((r) => !r.workspace_id) ||
      localTodos.some((r) => !r.workspace_id) ||
      localAlarms.some((r) => !r.workspace_id) ||
      localEvents.some((r) => !r.workspace_id) ||
      localMeetings.some((r) => !r.workspace_id);

    const hasLocalWorkspaceData =
      localWorkspacesCount > 0 &&
      !hasMissingWorkspaceId &&
      (localNotes.length > 0 ||
        localPages.length > 0 ||
        localGroups.length > 0 ||
        localTodos.length > 0 ||
        localAlarms.length > 0 ||
        localEvents.length > 0 ||
        localMeetings.length > 0);
    const since = hasLocalWorkspaceData ? lastMeta?.value ?? null : null;
    const workspacesSince = localWorkspacesCount > 0 ? lastMeta?.value ?? null : null;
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
        if (
          !local ||
          remote.updated_at >= local.updated_at ||
          (WORKSPACE_OWNED_TABLES.has(table) &&
            !(local as unknown as { workspace_id?: string }).workspace_id)
        ) {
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

    const pullWorkspaces = async () => {
      const q = supabase.from("workspaces").select("*").eq("user_id", userId);
      const { data, error } = await (workspacesSince ? q.gt("updated_at", workspacesSince) : q);
      if (error) throw error;
      if (data?.length) {
        await safeMerge<Workspace>("workspaces", data as Workspace[]);
      }
    };

    const pullTable = async <T extends { id: string; updated_at: string }>(
      table: Exclude<SyncTableName, "profiles" | "workspaces">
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
      pullWorkspaces(),
      pullTable<Note>("notes"),
      pullTable<NotePage>("note_pages"),
      pullTable<TodoGroup>("todo_groups"),
      pullTable<Todo>("todos"),
      pullTable<Alarm>("alarms"),
      pullTable<CalendarEvent>("calendar_events"),
      pullTable<MeetingRow>("meetings"),
    ]);

    // Clean up any locally soft-deleted workspace records
    const allWorkspaces = await db.workspaces.where("user_id").equals(userId).toArray();
    const deletedWorkspaceIds = allWorkspaces.filter((w) => w.deleted_at).map((w) => w.id);
    if (deletedWorkspaceIds.length > 0) {
      for (const wid of deletedWorkspaceIds) {
        await Promise.all([
          db.notes.where("workspace_id").equals(wid).delete(),
          db.note_pages.where("workspace_id").equals(wid).delete(),
          db.todo_groups.where("workspace_id").equals(wid).delete(),
          db.todos.where("workspace_id").equals(wid).delete(),
          db.alarms.where("workspace_id").equals(wid).delete(),
          db.calendar_events.where("workspace_id").equals(wid).delete(),
          db.meetings.where("workspace_id").equals(wid).delete(),
        ]);
      }
    }

    // Backfill any un-migrated local records that existed offline prior to workspace rollout
    const activeFirstWorkspace = allWorkspaces
      .filter((w) => !w.deleted_at)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    if (activeFirstWorkspace && hasMissingWorkspaceId) {
      const wid = activeFirstWorkspace.id;
      const fixMissing = async <T extends { id: string; workspace_id?: string }>(
        table: Exclude<SyncTableName, "profiles" | "workspaces">
      ) => {
        const tbl = db.table<T, string>(table);
        const rows = await tbl.where("user_id").equals(userId).toArray();
        const missing = rows.filter((r) => !r.workspace_id);
        if (missing.length) {
          await tbl.bulkPut(missing.map((r) => ({ ...r, workspace_id: wid })));
        }
      };
      await Promise.all([
        fixMissing<Note>("notes"),
        fixMissing<NotePage>("note_pages"),
        fixMissing<TodoGroup>("todo_groups"),
        fixMissing<Todo>("todos"),
        fixMissing<Alarm>("alarms"),
        fixMissing<CalendarEvent>("calendar_events"),
        fixMissing<MeetingRow>("meetings"),
      ]);
    }

    // Only advance `last_synced_at` when no newer edits remain queued
    await flushLocalWrites();
    const latestRemaining = await db.sync_queue.where("user_id").equals(userId).toArray();
    const pendingCount = latestRemaining.length;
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
