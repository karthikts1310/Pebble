"use client";

import { Check, CloudOff, Loader2, RefreshCw } from "lucide-react";
import { useWorkspaceStore } from "@/store/workspace";
import { cn } from "@/lib/utils";

export function SyncStatusBadge({ compact = false }: { compact?: boolean }) {
  const syncStatus = useWorkspaceStore((s) => s.syncStatus);
  const pendingCount = useWorkspaceStore((s) => s.pendingCount);
  const syncNow = useWorkspaceStore((s) => s.syncNow);

  const label =
    syncStatus === "syncing"
      ? "Syncing…"
      : syncStatus === "offline"
      ? "Offline"
      : syncStatus === "error"
      ? "Retry sync"
      : pendingCount > 0
      ? "Saving…"
      : "Synced";

  const tone =
    syncStatus === "offline"
      ? "text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]"
      : syncStatus === "error"
      ? "text-[#BE123C] bg-[#FFF1F2] border-[#FECDD3]"
      : syncStatus === "syncing" || pendingCount > 0
      ? "text-brand bg-selected border-brand-tint-mid"
      : "text-[#047857] bg-[#ECFDF3] border-[#A7F3D0]";

  const dotColor =
    syncStatus === "offline"
      ? "bg-[#F59E0B]"
      : syncStatus === "error"
      ? "bg-[#E11D48]"
      : syncStatus === "syncing" || pendingCount > 0
      ? "bg-brand animate-pulse"
      : "bg-[#12B76A]";

  if (compact) {
    return (
      <button
        type="button"
        onClick={() => void syncNow()}
        title={`${label}${pendingCount > 0 ? ` (${pendingCount} pending)` : ""}`}
        aria-label={`Sync status: ${label}`}
        className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] hover:bg-subtle transition-colors cursor-pointer"
      >
        <span className={cn("h-2.5 w-2.5 rounded-full", dotColor)} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      title="Click to sync now"
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-opacity hover:opacity-85 cursor-pointer",
        tone
      )}
    >
      {syncStatus === "syncing" || pendingCount > 0 ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : syncStatus === "offline" ? (
        <CloudOff className="h-3.5 w-3.5" />
      ) : syncStatus === "error" ? (
        <RefreshCw className="h-3.5 w-3.5" />
      ) : (
        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
      )}
      <span>{label}</span>
    </button>
  );
}
