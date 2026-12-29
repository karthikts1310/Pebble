"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BriefcaseBusiness,
  LoaderCircle,
  LogOut,
  UserRound,
  WifiOff,
} from "lucide-react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";
import type { WorkspaceType } from "@/types/database";

export type { WorkspaceType };

export interface WorkspaceFormProps {
  count: number;
  onCreate: (name: string, type: WorkspaceType) => Promise<void>;
  onCancel?: () => void;
  onSignOut?: () => void;
}

const OPTIONS = [
  {
    type: "personal" as const,
    label: "Personal",
    icon: UserRound,
    hint: "For everyday notes, tasks, plans and reminders.",
  },
  {
    type: "work" as const,
    label: "Work",
    icon: BriefcaseBusiness,
    hint: "For professional notes, tasks, meetings and reminders.",
  },
];

export function WorkspaceCreateForm({
  count,
  onCreate,
  onCancel,
  onSignOut,
}: WorkspaceFormProps) {
  const [name, setName] = useState("");
  const [type, setType] = useState<WorkspaceType>("personal");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine
  );

  const remaining = Math.max(0, 3 - count);
  const remainingAfterCreate = Math.max(0, remaining - 1);

  useEffect(() => {
    const sync = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !remaining) return;
    if (!isOnline) {
      setError("Connect to the internet to create a workspace.");
      return;
    }
    const clean = name.trim();
    if (!clean || clean.length > 60) {
      setError("Enter a workspace name of up to 60 characters.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await onCreate(clean, type);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Couldn’t create the workspace. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-canvas px-4 py-8 sm:py-14 flex flex-col items-center justify-center pt-[max(2rem,var(--pebble-safe-top))] pb-[max(2rem,var(--pebble-safe-bottom))]">
      <div className="w-full max-w-[480px] min-w-0">
        <div className="mb-6 flex justify-center">
          <PebbleLogo size={38} />
        </div>

        <div className="rounded-[24px] border border-hairline bg-surface p-5 shadow-soft sm:p-8">
          <div className="mb-6">
            <h1 className="font-heading text-[24px] sm:text-[26px] font-bold tracking-[-0.03em] text-ink">
              {count ? "Create a workspace" : "Create your first workspace"}
            </h1>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-secondary">
              Keep your personal and work spaces separate, and switch between them anytime from Home.
            </p>
          </div>

          {!isOnline && (
            <div
              role="status"
              className="mb-5 flex items-start gap-2.5 rounded-[12px] border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-[13px] text-[#92400E]"
            >
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
              <span>An internet connection is required to create a new workspace.</span>
            </div>
          )}

          {remaining ? (
            <form onSubmit={submit} className="space-y-5">
              <div>
                <label
                  htmlFor="workspace-name"
                  className="mb-2 block font-heading text-[14px] font-semibold text-ink"
                >
                  Workspace name
                </label>
                <input
                  id="workspace-name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError("");
                  }}
                  maxLength={60}
                  placeholder={type === "work" ? "e.g. Work Projects" : "e.g. My Personal Space"}
                  required
                  autoComplete="off"
                  autoFocus
                  className="h-12 w-full rounded-[12px] border border-hairline bg-canvas px-3.5 text-[15px] text-ink placeholder:text-ink-muted outline-none transition-colors focus:border-brand focus:bg-surface focus:ring-4 focus:ring-brand/10"
                />
              </div>

              <fieldset>
                <legend className="mb-2 font-heading text-[14px] font-semibold text-ink">
                  Workspace type
                </legend>
                <div className="grid grid-cols-2 gap-2.5">
                  {OPTIONS.map(({ type: value, label, icon: Icon }) => {
                    const selected = type === value;
                    return (
                      <label
                        key={value}
                        className={`flex min-h-14 cursor-pointer items-center justify-center sm:justify-start gap-2.5 rounded-[12px] border px-3.5 font-heading text-[14px] font-semibold transition-all focus-within:ring-2 focus-within:ring-brand ${
                          selected
                            ? "border-brand bg-selected text-brand shadow-xs"
                            : "border-hairline bg-surface text-ink-secondary hover:bg-subtle hover:text-ink"
                        }`}
                      >
                        <input
                          type="radio"
                          name="workspace-type"
                          value={value}
                          checked={selected}
                          onChange={() => setType(value)}
                          className="sr-only"
                        />
                        <Icon size={20} aria-hidden="true" className="shrink-0" />
                        <span>{label}</span>
                      </label>
                    );
                  })}
                </div>
                <p
                  className="mt-2.5 text-[13px] leading-relaxed text-ink-secondary"
                  aria-live="polite"
                >
                  {OPTIONS.find((option) => option.type === type)?.hint}
                </p>
              </fieldset>

              <div className="rounded-[11px] border border-hairline/70 bg-canvas px-3.5 py-2.5 text-[12.5px] text-ink-secondary">
                {count === 0
                  ? `You can create up to 3 workspaces (${remainingAfterCreate} more available after this).`
                  : `${remaining} of 3 workspace ${remaining === 1 ? "slot" : "slots"} available.`}
              </div>

              {error && (
                <p
                  role="alert"
                  className="flex items-start gap-2 rounded-[11px] border border-[#FECDD3] bg-[#FFF1F2] px-3 py-2.5 text-[13px] text-[#BE123C]"
                >
                  <AlertCircle size={17} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </p>
              )}

              <button
                disabled={busy || !name.trim() || !isOnline}
                type="submit"
                className="flex h-12 w-full items-center justify-center gap-2 rounded-[12px] bg-brand font-heading text-[15px] font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {busy ? <LoaderCircle size={18} className="animate-spin" /> : null}
                <span>{busy ? "Creating workspace..." : "Create workspace"}</span>
                {!busy && <ArrowRight size={18} />}
              </button>
            </form>
          ) : (
            <div className="rounded-[14px] border border-hairline bg-canvas p-4 text-[14px] text-ink-secondary">
              You’ve reached the maximum limit of 3 workspaces for this account.
            </div>
          )}

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="mt-4 w-full rounded-[10px] py-2.5 font-heading text-[14px] font-semibold text-ink-secondary hover:bg-subtle hover:text-ink transition-colors cursor-pointer"
            >
              Back
            </button>
          )}

          {!onCancel && onSignOut && (
            <div className="mt-5 border-t border-hairline pt-4 flex justify-center">
              <button
                type="button"
                onClick={onSignOut}
                disabled={busy}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted hover:text-ink cursor-pointer"
              >
                <LogOut size={14} />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
