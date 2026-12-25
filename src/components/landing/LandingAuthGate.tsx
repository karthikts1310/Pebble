"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";
import { resolveClientAuthIdentity } from "@/lib/auth-persistence";

export function LandingAuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [showLanding, setShowLanding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void resolveClientAuthIdentity().then((identity) => {
      if (cancelled) return;
      if (identity) {
        router.replace("/home");
      } else {
        setShowLanding(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (!showLanding) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-canvas px-4 pt-[var(--pebble-safe-top)] pb-[var(--pebble-safe-bottom)]">
        <div className="flex flex-col items-center gap-4">
          <PebbleLogo size={42} showText textClassName="text-[22px]" />
          <div
            role="status"
            aria-label="Loading Pebble"
            className="h-7 w-7 animate-spin rounded-full border-[2.5px] border-brand-tint-mid border-t-brand"
          />
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
