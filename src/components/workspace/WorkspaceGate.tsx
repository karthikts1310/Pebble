"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import {
  clearPersistedAuthIdentity,
  identityFromUser,
  loadPersistedAuthIdentity,
  resolveClientAuthIdentity,
  savePersistedAuthIdentity,
  type PersistedAuthIdentity,
} from "@/lib/auth-persistence";
import { isCapacitorBuild } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";

export function WorkspaceGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [identity, setIdentity] = useState<PersistedAuthIdentity | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let mounted = true;
    const supabase = createClient();

    void resolveClientAuthIdentity().then((resolved) => {
      if (!mounted) return;
      if (resolved) {
        setIdentity(resolved);
      } else {
        setIdentity(null);
        router.replace(`/signin?next=${encodeURIComponent(pathname || "/home")}`);
      }
      setChecked(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const user = session?.user;
      if (user) {
        const nextIdentity = identityFromUser(user);
        savePersistedAuthIdentity(nextIdentity);
        setIdentity(nextIdentity);
        setChecked(true);
        return;
      }

      const persisted = loadPersistedAuthIdentity();
      const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
      if (persisted && (isCapacitorBuild || isOffline || event !== "SIGNED_OUT")) {
        setIdentity(persisted);
        setChecked(true);
        return;
      }

      clearPersistedAuthIdentity();
      setIdentity(null);
      router.replace("/signin");
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [router, pathname]);

  if (!checked || !identity) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-canvas gap-4 pt-[var(--pebble-safe-top)] pb-[var(--pebble-safe-bottom)]">
        <PebbleLogo size={40} showText textClassName="text-[21px]" />
        <div
          role="status"
          aria-label="Opening workspace"
          className="h-7 w-7 animate-spin rounded-full border-[2.5px] border-brand-tint-mid border-t-brand"
        />
      </div>
    );
  }

  return (
    <WorkspaceShell
      userId={identity.userId}
      userEmail={identity.userEmail}
      fallbackFullName={identity.fallbackFullName}
    >
      {children}
    </WorkspaceShell>
  );
}
