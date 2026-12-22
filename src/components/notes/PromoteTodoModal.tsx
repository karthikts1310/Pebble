"use client";

import { useState } from "react";
import { AlarmClock, Bell, BellOff, CheckSquare, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { useWorkspaceStore } from "@/store/workspace";
import { buildDateTimeIso, cn } from "@/lib/utils";
import type { ReminderType } from "@/types/database";

interface PromoteTodoModalProps {
  initialTitle: string;
  notePageId: string;
  notePageTitle: string;
  onClose: () => void;
}

function getDateInputOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function PromoteTodoModal({
  initialTitle,
  notePageId,
  notePageTitle,
  onClose,
}: PromoteTodoModalProps) {
  const createTodo = useWorkspaceStore((s) => s.createTodo);

  const [title, setTitle] = useState(initialTitle.trim());
  const [details, setDetails] = useState("");
  const [date, setDate] = useState<string>(() => getDateInputOffset(0));
  const [time, setTime] = useState("");
  const [priority, setPriority] = useState(1);
  const [reminderType, setReminderType] = useState<ReminderType>("none");
  const [offsetMins, setOffsetMins] = useState(0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    const dueAt = date ? buildDateTimeIso(date, time || undefined) : null;
    createTodo({
      title: clean,
      details: details.trim(),
      dueAt,
      hasTime: Boolean(date && time),
      priority,
      notePageId,
      reminderType: dueAt ? reminderType : "none",
      reminderOffsetMins: reminderType === "none" ? 0 : offsetMins,
    });
    toast.success(`Added to To-Do · linked to "${notePageTitle}"`);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14121F]/35 backdrop-blur-[2px] sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Promote to To-Do"
    >
      <div
        className="w-full sm:max-w-[480px] rounded-t-[22px] sm:rounded-[20px] border border-hairline bg-surface p-5 sm:p-6 shadow-pebble pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] bg-selected text-brand">
              <CheckSquare className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-heading text-[17px] font-bold text-ink leading-tight">
                Promote to To-Do
              </h2>
              <p className="text-[12px] text-ink-muted">
                Linked to page: <span className="font-medium text-ink-secondary">{notePageTitle}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="promote-title" className="block font-heading text-[12.5px] font-semibold text-ink">
              Task title
            </label>
            <input
              id="promote-title"
              autoFocus
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Send finalized project proposal"
              className="h-10 w-full rounded-[10px] border border-hairline bg-canvas px-3.5 text-[14px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="promote-details" className="block font-heading text-[12.5px] font-semibold text-ink">
              Details (optional)
            </label>
            <textarea
              id="promote-details"
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Extra context..."
              className="w-full resize-none rounded-[10px] border border-hairline bg-canvas px-3.5 py-2 text-[13.5px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
            />
          </div>

          {/* Quick date presets */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: "Today", value: getDateInputOffset(0) },
                { label: "Tomorrow", value: getDateInputOffset(1) },
                { label: "Next Week", value: getDateInputOffset(7) },
                { label: "No date", value: "" },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setDate(preset.value);
                    if (!preset.value) {
                      setTime("");
                      setReminderType("none");
                    }
                  }}
                  className={cn(
                    "rounded-full px-3 py-1 font-heading text-[12px] font-semibold transition-colors cursor-pointer",
                    date === preset.value
                      ? "bg-selected text-brand"
                      : "bg-subtle text-ink-secondary hover:text-ink"
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {date && (
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-10 rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                />
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  placeholder="Optional time"
                  className="h-10 rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Priority */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-heading text-[12px] font-semibold text-ink-secondary mr-1">Priority:</span>
            {[
              { v: 0, label: "None" },
              { v: 1, label: "Low" },
              { v: 2, label: "Med" },
              { v: 3, label: "High" },
            ].map((p) => (
              <button
                key={p.v}
                type="button"
                onClick={() => setPriority(p.v)}
                className={cn(
                  "rounded-full px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer",
                  priority === p.v
                    ? "bg-selected text-brand font-semibold"
                    : "bg-subtle text-ink-secondary hover:text-ink"
                )}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Notification Mode */}
          {date && (
            <div className="space-y-2 rounded-[12px] border border-hairline bg-canvas p-3">
              <p className="font-heading text-[12px] font-semibold text-ink-secondary">
                Reminder Mode
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: "none" as const, label: "Silent", icon: BellOff },
                  { id: "push" as const, label: "Push", icon: Bell },
                  { id: "alarm" as const, label: "Alarm", icon: AlarmClock },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = reminderType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setReminderType(opt.id)}
                      className={cn(
                        "inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] border font-heading text-[12px] font-semibold transition-colors cursor-pointer",
                        active
                          ? "border-brand-tint-mid bg-surface text-brand shadow-xs"
                          : "border-transparent text-ink-secondary hover:bg-subtle"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {reminderType !== "none" && (
                <select
                  value={offsetMins}
                  onChange={(e) => setOffsetMins(Number(e.target.value))}
                  aria-label="Reminder lead offset"
                  className="h-9 w-full rounded-[9px] border border-hairline bg-surface px-3 text-[12.5px] text-ink focus:border-brand focus:outline-none"
                >
                  <option value={0}>At scheduled time</option>
                  <option value={10}>10 minutes before</option>
                  <option value={30}>30 minutes before</option>
                  <option value={60}>1 hour before</option>
                </select>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!title.trim()}>
              Add to To-Do
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
