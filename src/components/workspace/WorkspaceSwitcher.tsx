"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  BriefcaseBusiness,
  Check,
  ChevronsUpDown,
  Plus,
  Settings2,
  UserRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { WorkspaceType } from "@/types/database";

export interface WorkspaceOption {
  id: string;
  name: string;
  type: WorkspaceType;
}

export function WorkspaceSwitcher({
  workspaces,
  activeId,
  onSwitch,
  onCreate,
  variant = "sidebar",
  onNavigate,
}: {
  workspaces: WorkspaceOption[];
  activeId: string | null;
  onSwitch: (id: string) => void;
  onCreate: () => void;
  variant?: "sidebar" | "collapsed" | "compact";
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const active = workspaces.find((w) => w.id === activeId);
  const Icon = active?.type === "work" ? BriefcaseBusiness : UserRound;
  const remaining = Math.max(0, 3 - workspaces.length);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      {variant === "collapsed" ? (
        <button
          ref={trigger}
          type="button"
          aria-expanded={open}
          aria-controls="workspace-options-collapsed"
          title={active ? `${active.name} (${active.type === "work" ? "Work" : "Personal"})` : "Switch workspace"}
          onClick={() => setOpen((v) => !v)}
          className="mx-auto grid h-10 w-10 place-items-center rounded-[11px] border border-hairline bg-selected text-brand transition-colors hover:border-brand-tint-mid focus-visible:ring-2 focus-visible:ring-brand cursor-pointer"
        >
          <Icon size={18} />
        </button>
      ) : variant === "compact" ? (
        <button
          ref={trigger}
          type="button"
          aria-expanded={open}
          aria-controls="workspace-options-compact"
          onClick={() => setOpen((v) => !v)}
          className="flex h-8 max-w-[168px] sm:max-w-[220px] items-center gap-1.5 rounded-full border border-hairline bg-canvas px-2.5 text-left transition-colors hover:border-border-strong hover:bg-subtle focus-visible:ring-2 focus-visible:ring-brand cursor-pointer"
        >
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-selected text-brand">
            <Icon size={12} />
          </span>
          <span className="truncate font-heading text-[12px] font-semibold text-ink">
            {active?.name ?? "Workspace"}
          </span>
          <ChevronsUpDown size={13} className="shrink-0 text-ink-muted" />
        </button>
      ) : (
        <button
          ref={trigger}
          type="button"
          aria-expanded={open}
          aria-controls="workspace-options-sidebar"
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-12 w-full items-center gap-2.5 rounded-[12px] border border-hairline bg-canvas px-2.5 py-2 text-left transition-colors hover:border-border-strong hover:bg-subtle focus-visible:ring-2 focus-visible:ring-brand cursor-pointer"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-selected text-brand">
            <Icon size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <strong className="block truncate font-heading text-[13.5px] font-semibold text-ink leading-tight">
              {active?.name ?? "Select workspace"}
            </strong>
            <span className="block truncate text-[11px] text-ink-secondary">
              {active
                ? active.type === "work"
                  ? "Work workspace"
                  : "Personal workspace"
                : "Workspace"}
            </span>
          </span>
          <ChevronsUpDown size={15} className="shrink-0 text-ink-muted" />
        </button>
      )}

      {open && (
        <div
          id={
            variant === "collapsed"
              ? "workspace-options-collapsed"
              : variant === "compact"
                ? "workspace-options-compact"
                : "workspace-options-sidebar"
          }
          className={cn(
            "z-50 rounded-[15px] border border-hairline bg-surface p-2 shadow-pebble",
            variant === "collapsed"
              ? "absolute left-full top-0 ml-2 w-[240px]"
              : variant === "compact"
                ? "absolute left-0 top-full mt-2 w-[248px] max-w-[calc(100vw-2rem)]"
                : "absolute left-0 top-full mt-2 w-full min-w-[230px]"
          )}
        >
          <p className="px-2.5 py-1.5 font-heading text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Switch workspace
          </p>

          <div className="space-y-0.5">
            {workspaces.map((w) => {
              const TypeIcon = w.type === "work" ? BriefcaseBusiness : UserRound;
              const isCurrent = w.id === activeId;
              return (
                <button
                  type="button"
                  key={w.id}
                  onClick={() => {
                    setOpen(false);
                    if (!isCurrent) onSwitch(w.id);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-brand cursor-pointer",
                    isCurrent ? "bg-selected/75" : "hover:bg-subtle"
                  )}
                >
                  <span
                    className={cn(
                      "grid h-7 w-7 shrink-0 place-items-center rounded-[8px]",
                      isCurrent ? "bg-surface text-brand" : "bg-canvas text-ink-secondary"
                    )}
                  >
                    <TypeIcon size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-heading text-[13.5px] font-semibold text-ink leading-tight">
                      {w.name}
                    </span>
                    <span className="block text-[11px] text-ink-muted">
                      {w.type === "work" ? "Work" : "Personal"}
                    </span>
                  </span>
                  {isCurrent && (
                    <Check size={16} className="shrink-0 text-brand" aria-label="Active workspace" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-1.5 border-t border-hairline pt-1.5 space-y-0.5">
            <button
              type="button"
              disabled={workspaces.length >= 3}
              onClick={() => {
                setOpen(false);
                onCreate();
              }}
              className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left font-heading text-[13px] font-semibold text-brand hover:bg-selected/60 disabled:cursor-not-allowed disabled:text-ink-muted disabled:hover:bg-transparent cursor-pointer"
            >
              <Plus size={16} className="shrink-0" />
              <span>Create workspace</span>
            </button>
            <p className="px-2.5 pb-1 text-[11px] text-ink-muted">
              {remaining > 0
                ? `${remaining} of 3 workspace ${remaining === 1 ? "slot" : "slots"} available`
                : "3 of 3 workspaces used"}
            </p>
            <Link
              href="/settings#workspaces"
              onClick={() => {
                setOpen(false);
                onNavigate?.();
              }}
              className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[12px] font-medium text-ink-secondary hover:bg-subtle hover:text-ink"
            >
              <Settings2 size={14} className="shrink-0" />
              <span>Manage workspaces</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
