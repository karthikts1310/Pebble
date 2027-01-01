"use client";

import { CloudAlert, CloudCheck, CloudOff, CloudUpload } from "lucide-react";
import { toast } from "sonner";
import { useWorkspaceStore } from "@/store/workspace";
import { cn } from "@/lib/utils";

export function SyncStatusBadge({ compact = false }: { compact?: boolean }) {
  const syncStatus = useWorkspaceStore((s) => s.syncStatus);
  const pendingCount = useWorkspaceStore((s) => s.pendingCount);
  const syncError = useWorkspaceStore((s) => s.syncError);
  const flushSyncNow = useWorkspaceStore((s) => s.flushSyncNow);

  const isSyncing = syncStatus === "syncing";
  const hasPending = !isSyncing && pendingCount > 0;
  const isOffline = syncStatus === "offline";
  const isError = syncStatus === "error";

  const label = isOffline
    ? "Offline"
    : isError
    ? "Retry sync"
    : isSyncing
    ? "Syncing…"
    : hasPending
    ? "Pending sync"
    : "Synced";

  const tone = isOffline
    ? "text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]"
    : isError
    ? "text-[#BE123C] bg-[#FFF1F2] border-[#FECDD3]"
    : isSyncing || hasPending
    ? "text-brand bg-selected border-brand-tint-mid"
    : "text-[#047857] bg-[#ECFDF3] border-[#A7F3D0]";

  const iconColor = isOffline
    ? "text-[#D97706]"
    : isError
    ? "text-[#E11D48]"
    : isSyncing || hasPending
    ? "text-brand"
    : "text-[#12B76A]";

  const Icon = isOffline
    ? CloudOff
    : isError
    ? CloudAlert
    : isSyncing || hasPending
    ? CloudUpload
    : CloudCheck;

  const handleSyncClick = async () => {
    await flushSyncNow();
    const next = useWorkspaceStore.getState();
    if (next.syncStatus === "error") {
      toast.error(next.syncError || "Cloud sync failed. Please try again.");
    } else if (next.syncStatus === "offline") {
      toast.info("You're offline — changes are saved locally.");
    }
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={() => void handleSyncClick()}
        title={isError && syncError ? syncError : `${label} — click to sync now`}
        aria-label={`Sync status: ${label}`}
        className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] hover:bg-subtle transition-colors cursor-pointer"
      >
        <Icon className={cn("h-[18px] w-[18px]", iconColor, isSyncing && "animate-pulse")} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleSyncClick()}
      title={isError && syncError ? syncError : "Auto-syncs changes · Click to sync now"}
      aria-label={`Sync status: ${label}`}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-semibold transition-opacity hover:opacity-85 cursor-pointer",
        tone
      )}
    >
      <Icon className={cn("h-3.5 w-3.5 shrink-0", isSyncing && "animate-pulse")} />
      <span>{label}</span>
    </button>
  );
}
