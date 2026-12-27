import { getLocalDb } from "@/lib/db/dexie";
import { generateId } from "@/lib/utils";
import type {
  CommandThread,
  PersistedCommandThread,
  PersistedCommandThreads,
} from "@/lib/ai/types";

const THREAD_STALE_MS = 3 * 60 * 60 * 1000;
const MAX_THREADS = 20;
const MAX_MESSAGES_PER_THREAD = 60;

function threadsMetaKey(userId: string): string {
  return `command_threads_v2:${userId}`;
}

function legacyMetaKey(userId: string): string {
  return `command_thread:${userId}`;
}

export function createEmptyThread(): CommandThread {
  const now = new Date().toISOString();
  return {
    id: generateId(),
    title: "New thread",
    messages: [],
    lastItems: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function deriveThreadTitle(thread: CommandThread): string {
  if (thread.isCustomTitle && thread.title.trim()) {
    return thread.title.trim();
  }
  const firstUserMsg = thread.messages.find((m) => m.role === "user" && m.text.trim());
  if (!firstUserMsg) return "New thread";
  const singleLine = firstUserMsg.text.replace(/\s+/g, " ").trim();
  if (singleLine.length <= 36) return singleLine;
  return `${singleLine.slice(0, 35).trimEnd()}...`;
}

function normalizeLoadedThread(thread: CommandThread): CommandThread {
  const updatedMs = thread.updatedAt ? new Date(thread.updatedAt).getTime() : 0;
  const isStale = !updatedMs || Number.isNaN(updatedMs) || Date.now() - updatedMs > THREAD_STALE_MS;
  return {
    ...thread,
    title: thread.title || deriveThreadTitle(thread),
    messages: Array.isArray(thread.messages)
      ? thread.messages.slice(-MAX_MESSAGES_PER_THREAD)
      : [],
    lastItems: isStale || !Array.isArray(thread.lastItems) ? [] : thread.lastItems.slice(0, 8),
  };
}

export async function loadCommandThreads(
  userId: string
): Promise<PersistedCommandThreads> {
  try {
    const db = getLocalDb();
    const v2Record = await db.meta.get(threadsMetaKey(userId));
    if (v2Record?.value) {
      const parsed = JSON.parse(v2Record.value) as PersistedCommandThreads;
      if (Array.isArray(parsed.threads) && parsed.threads.length > 0) {
        const threads = parsed.threads
          .filter((t) => Array.isArray(t.messages) && t.messages.length > 0)
          .slice(0, MAX_THREADS)
          .map(normalizeLoadedThread);
        if (threads.length > 0) {
          const activeExists = threads.some((t) => t.id === parsed.activeThreadId);
          return {
            activeThreadId: activeExists ? parsed.activeThreadId : threads[0].id,
            threads,
          };
        }
      }
    }

    // Migrate legacy single-thread record if present
    const legacyRecord = await db.meta.get(legacyMetaKey(userId));
    if (legacyRecord?.value) {
      const legacy = JSON.parse(legacyRecord.value) as PersistedCommandThread;
      if (Array.isArray(legacy.messages) && legacy.messages.length > 0) {
        const now = legacy.lastActiveAt || new Date().toISOString();
        const migrated = normalizeLoadedThread({
          id: generateId(),
          title: "",
          messages: legacy.messages,
          lastItems: legacy.lastItems || [],
          createdAt: now,
          updatedAt: now,
        });
        migrated.title = deriveThreadTitle(migrated);
        return {
          activeThreadId: migrated.id,
          threads: [migrated],
        };
      }
    }
  } catch {
    // Fallback to clean fresh thread
  }

  const fresh = createEmptyThread();
  return { activeThreadId: fresh.id, threads: [fresh] };
}

export async function saveCommandThreads(
  userId: string,
  store: PersistedCommandThreads
): Promise<void> {
  try {
    const db = getLocalDb();
    const nonEmptyThreads = store.threads
      .filter((t) => t.messages.length > 0)
      .slice(0, MAX_THREADS)
      .map((t) => ({
        ...t,
        title: t.isCustomTitle && t.title.trim() ? t.title.trim() : deriveThreadTitle(t),
        messages: t.messages.slice(-MAX_MESSAGES_PER_THREAD),
        lastItems: t.lastItems.slice(0, 8),
      }));
    const trimmed: PersistedCommandThreads = {
      activeThreadId: nonEmptyThreads.some((t) => t.id === store.activeThreadId)
        ? store.activeThreadId
        : nonEmptyThreads[0]?.id ?? "",
      threads: nonEmptyThreads,
    };
    await db.meta.put({
      key: threadsMetaKey(userId),
      value: JSON.stringify(trimmed),
    });
  } catch {
    // Non-fatal persistence error
  }
}
