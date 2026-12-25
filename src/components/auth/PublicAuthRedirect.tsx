"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { isCapacitorBuild } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";

export function PublicAuthRedirect() {
  const router = useRouter();

  useEffect(() => {
    // Web uses server proxy.ts; APK builds use client session redirect for returning users
    if (!isCapacitorBuild) return;
    let cancelled = false;
    const supabase = createClient();
    void supabase.auth.getSession().then(({ data }) => {
      if (!cancelled && data.session?.user) {
        router.replace("/home");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return null;
}
