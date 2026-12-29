"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";
import { PEBBLE_APP_VERSION } from "@/lib/app-release";
import { useWorkspaceStore } from "@/store/workspace";

export function HelpModal() {
  const open = useWorkspaceStore((s) => s.helpOpen);
  const setOpen = useWorkspaceStore((s) => s.setHelpOpen);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14121F]/30 backdrop-blur-[2px] p-4 pt-[max(1rem,var(--pebble-safe-top))]"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Help and about Pebble"
    >
      <div
        className="w-full max-w-[440px] rounded-[20px] border border-hairline bg-surface p-6 shadow-pebble space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <PebbleLogo size={30} />
            <p className="text-[12.5px] text-ink-muted">
              Pebble by TrexaSoft · v{PEBBLE_APP_VERSION}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-[14px] leading-relaxed text-ink-secondary">
          Pebble is a calm, fast personal workspace designed to bring your notes, tasks, calendar events, and reminders together effortlessly.
        </p>

        <div className="rounded-[12px] border border-hairline bg-canvas p-4 space-y-2.5">
          <h3 className="font-heading text-[12px] font-bold uppercase tracking-wider text-ink-muted">
            Keyboard Shortcuts
          </h3>
          {[
            { label: "Open Global Search", keys: "Ctrl / ⌘ + K" },
            { label: "Close modal / dialog", keys: "Esc" },
          ].map((item) => (
            <div key={item.label} className="flex items-center justify-between text-[13.5px]">
              <span className="text-ink-secondary">{item.label}</span>
              <kbd className="rounded-[6px] border border-hairline bg-surface px-2 py-0.5 font-mono text-[11.5px] font-medium text-ink">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-hairline pt-4 text-[13px] text-ink-secondary">
          <div className="flex items-center gap-4">
            <Link href="/privacy" onClick={() => setOpen(false)} className="hover:text-brand">
              Privacy Policy
            </Link>
            <Link href="/terms" onClick={() => setOpen(false)} className="hover:text-brand">
              Terms of Service
            </Link>
          </div>
          <span className="text-ink-muted">Light Theme</span>
        </div>
      </div>
    </div>
  );
}
