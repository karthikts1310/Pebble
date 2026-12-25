"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import { createClient } from "@/lib/supabase/client";

interface SessionIdentity {
  userId: string;
  userEmail: string | null;
  fallbackFullName: string;
}

export function WorkspaceGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [identity, setIdentity] = useState<SessionIdentity | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let mounted = true;
    const supabase = createClient();

    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const user = data.session?.user;
      if (user) {
        const meta = user.user_metadata as Record<string, unknown> | undefined;
        setIdentity({
          userId: user.id,
          userEmail: user.email ?? null,
          fallbackFullName: typeof meta?.full_name === "string" ? meta.full_name : "",
        });
      } else {
        setIdentity(null);
        router.replace(`/signin?next=${encodeURIComponent(pathname || "/home")}`);
      }
      setChecked(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      const user = session?.user;
      if (user) {
        const meta = user.user_metadata as Record<string, unknown> | undefined;
        setIdentity({
          userId: user.id,
          userEmail: user.email ?? null,
          fallbackFullName: typeof meta?.full_name === "string" ? meta.full_name : "",
        });
      } else {
        setIdentity(null);
        router.replace("/signin");
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [router, pathname]);

  if (!checked || !identity) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-canvas gap-3">
        <PebbleLogo size={38} showText textClassName="text-[20px]" />
        <p className="text-[13px] text-ink-muted">Opening your workspace...</p>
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
