"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { resolveClientAuthIdentity } from "@/lib/auth-persistence";

export function PublicAuthRedirect() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    void resolveClientAuthIdentity().then((identity) => {
      if (!cancelled && identity) {
        router.replace("/home");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return null;
}
