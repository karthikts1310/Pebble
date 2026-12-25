import type { User } from "@supabase/supabase-js";
import { isCapacitorBuild } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";

export interface PersistedAuthIdentity {
  userId: string;
  userEmail: string | null;
  fallbackFullName: string;
}

const PERSISTED_IDENTITY_KEY = "pebble_persisted_auth_identity";

export function identityFromUser(user: User): PersistedAuthIdentity {
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  return {
    userId: user.id,
    userEmail: user.email ?? null,
    fallbackFullName: typeof meta?.full_name === "string" ? meta.full_name : "",
  };
}

export function savePersistedAuthIdentity(identity: PersistedAuthIdentity): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PERSISTED_IDENTITY_KEY, JSON.stringify(identity));
  } catch {
    // ignore storage errors
  }
}

function readLegacySupabaseIdentity(): PersistedAuthIdentity | null {
  if (typeof window === "undefined") return null;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !/^sb-.*-auth-token$/.test(key)) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as {
        user?: { id?: string; email?: string | null; user_metadata?: Record<string, unknown> };
      };
      if (parsed?.user?.id) {
        return {
          userId: parsed.user.id,
          userEmail: parsed.user.email ?? null,
          fallbackFullName:
            typeof parsed.user.user_metadata?.full_name === "string"
              ? parsed.user.user_metadata.full_name
              : "",
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function loadPersistedAuthIdentity(): PersistedAuthIdentity | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PERSISTED_IDENTITY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedAuthIdentity>;
      if (typeof parsed.userId === "string" && parsed.userId.length > 0) {
        return {
          userId: parsed.userId,
          userEmail: typeof parsed.userEmail === "string" ? parsed.userEmail : null,
          fallbackFullName:
            typeof parsed.fallbackFullName === "string" ? parsed.fallbackFullName : "",
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return readLegacySupabaseIdentity();
}

export function clearPersistedAuthIdentity(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PERSISTED_IDENTITY_KEY);
  } catch {
    // ignore storage errors
  }
}

function isRetryableAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { name?: string; status?: number; message?: string };
  if (err.name === "AuthRetryableFetchError") return true;
  if (err.status === 0 || (typeof err.status === "number" && err.status >= 500)) return true;
  const msg = (err.message ?? "").toLowerCase();
  return msg.includes("fetch") || msg.includes("network") || msg.includes("offline");
}

/**
 * Resolves the signed-in user identity.
 * On the Capacitor APK, keeps the user logged in (including offline) until they manually sign out.
 */
export async function resolveClientAuthIdentity(): Promise<PersistedAuthIdentity | null> {
  const supabase = createClient();
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine;

  try {
    const { data, error } = await supabase.auth.getSession();
    if (data.session?.user) {
      const identity = identityFromUser(data.session.user);
      savePersistedAuthIdentity(identity);
      return identity;
    }

    const persisted = loadPersistedAuthIdentity();
    if (persisted && (isCapacitorBuild || isOffline || isRetryableAuthError(error))) {
      return persisted;
    }
  } catch {
    const persisted = loadPersistedAuthIdentity();
    if (persisted && (isCapacitorBuild || isOffline)) {
      return persisted;
    }
  }

  return null;
}

/**
 * Signs out cleanly even when offline, clearing both Supabase local storage and persisted identity.
 */
export async function signOutSafely(): Promise<void> {
  clearPersistedAuthIdentity();
  const supabase = createClient();
  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    }
  } catch {
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }
}
