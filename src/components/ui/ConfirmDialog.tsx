"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, Info, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  hintSummary?: string;
  hintDetail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "primary";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  hintSummary,
  hintDetail,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  variant = "danger",
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;
  return (
    <ConfirmDialogContent
      title={title}
      description={description}
      hintSummary={hintSummary}
      hintDetail={hintDetail}
      confirmLabel={confirmLabel}
      cancelLabel={cancelLabel}
      variant={variant}
      loading={loading}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

function ConfirmDialogContent({
  title,
  description,
  hintSummary,
  hintDetail,
  confirmLabel,
  cancelLabel,
  variant,
  loading,
  onConfirm,
  onCancel,
}: Omit<ConfirmDialogProps, "open">) {
  const [detailOpen, setDetailOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loading, onCancel]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#14121F]/35 backdrop-blur-[2px] pt-[var(--pebble-safe-top)] sm:p-4"
      onClick={() => {
        if (!loading) onCancel();
      }}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-desc"
    >
      <div
        className="w-full sm:max-w-[420px] rounded-t-[22px] sm:rounded-[20px] border border-hairline bg-surface p-5 sm:p-6 shadow-pebble space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className={
                variant === "danger"
                  ? "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#FFF1F2] text-[#E11D48]"
                  : "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-selected text-brand"
              }
            >
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h3
                id="confirm-dialog-title"
                className="font-heading text-[17px] font-bold text-ink leading-snug"
              >
                {title}
              </h3>
              <p
                id="confirm-dialog-desc"
                className="mt-1 text-[13.5px] leading-relaxed text-ink-secondary"
              >
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="Close confirmation"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {hintSummary && (
          <div className="rounded-[12px] border border-hairline bg-canvas px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Info className="h-3.5 w-3.5 shrink-0 text-brand" />
                <p className="text-[12px] text-ink-secondary truncate">{hintSummary}</p>
              </div>
              {hintDetail && (
                <button
                  type="button"
                  onClick={() => setDetailOpen((v) => !v)}
                  aria-expanded={detailOpen}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[7px] px-2 py-1 font-heading text-[11px] font-semibold text-brand hover:bg-selected/70 transition-colors cursor-pointer"
                >
                  <Info className="h-3 w-3" />
                  <span>{detailOpen ? "Hide" : "Details"}</span>
                  <ChevronDown
                    className={cn(
                      "h-3 w-3 transition-transform duration-150",
                      detailOpen && "rotate-180"
                    )}
                  />
                </button>
              )}
            </div>
            {detailOpen && hintDetail && (
              <p className="mt-2 border-t border-hairline/70 pt-2 text-[12px] leading-relaxed text-ink-secondary">
                {hintDetail}
              </p>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button
            variant="secondary"
            size="sm"
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={variant === "danger" ? "danger" : "primary"}
            size="sm"
            loading={loading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
