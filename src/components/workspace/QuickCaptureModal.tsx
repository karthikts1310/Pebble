"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlarmClock, CalendarDays, CheckSquare, FileText, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { useWorkspaceStore, type QuickCaptureType } from "@/store/workspace";
import { buildDateTimeIso, cn } from "@/lib/utils";

const MODES: Array<{
  id: QuickCaptureType;
  label: string;
  placeholder: string;
  icon: typeof FileText;
}> = [
  { id: "note", label: "Note", placeholder: "Note title...", icon: FileText },
  { id: "todo", label: "To-Do", placeholder: "What needs to be done?", icon: CheckSquare },
  { id: "event", label: "Event", placeholder: "Event title...", icon: CalendarDays },
  { id: "reminder", label: "Reminder", placeholder: "Reminder label...", icon: AlarmClock },
];

function getTodayDateString(): string {
  const todayIso = new Date();
  return `${todayIso.getFullYear()}-${String(todayIso.getMonth() + 1).padStart(2, "0")}-${String(todayIso.getDate()).padStart(2, "0")}`;
}

export function QuickCaptureModal() {
  const open = useWorkspaceStore((s) => s.quickCaptureOpen);
  const defaultType = useWorkspaceStore((s) => s.quickCaptureDefaultType);
  if (!open) return null;
  return <QuickCaptureDialog key={defaultType} defaultType={defaultType} />;
}

function QuickCaptureDialog({ defaultType }: { defaultType: QuickCaptureType }) {
  const router = useRouter();
  const setOpen = useWorkspaceStore((s) => s.setQuickCaptureOpen);
  const createNote = useWorkspaceStore((s) => s.createNote);
  const createTodo = useWorkspaceStore((s) => s.createTodo);
  const createEvent = useWorkspaceStore((s) => s.createEvent);
  const createAlarm = useWorkspaceStore((s) => s.createAlarm);

  const [mode, setMode] = useState<QuickCaptureType>(defaultType);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [date, setDate] = useState<string>(() => getTodayDateString());
  const [time, setTime] = useState("09:00");
  const [priority, setPriority] = useState(0);
  const [repeat, setRepeat] = useState<"once" | "daily" | "weekdays">("daily");

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;

    if (mode === "note") {
      const { note } = createNote({ title: clean, bodyText: body.trim() });
      toast.success("Note created", {
        action: { label: "Open", onClick: () => router.push(`/notes/${note.id}`) },
      });
    } else if (mode === "todo") {
      const dueAt = date ? buildDateTimeIso(date, time || undefined) : null;
      createTodo({
        title: clean,
        details: body.trim(),
        dueAt,
        hasTime: Boolean(date && time),
        priority,
      });
      toast.success("Task added");
    } else if (mode === "event") {
      const startAt = buildDateTimeIso(date, time || "09:00");
      createEvent({
        title: clean,
        description: body.trim(),
        startAt,
        allDay: !time,
      });
      toast.success("Event added to calendar");
    } else {
      const rrule =
        repeat === "daily"
          ? "FREQ=DAILY"
          : repeat === "weekdays"
          ? "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"
          : null;
      createAlarm({
        title: clean,
        timeOfDay: time || "09:00",
        rrule,
      });
      toast.success("Reminder created");
    }
    setOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14121F]/35 backdrop-blur-[2px] sm:p-4"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Quick capture"
    >
      <div
        className="w-full sm:max-w-[500px] rounded-t-[22px] sm:rounded-[20px] border border-hairline bg-surface p-5 sm:p-6 shadow-pebble pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-heading text-[18px] font-bold text-ink">Quick Capture</h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode selector */}
        <div className="grid grid-cols-4 gap-1.5 rounded-[12px] bg-subtle p-1 mb-4">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-[9px] py-2 font-heading text-[12.5px] font-semibold transition-all cursor-pointer",
                  active
                    ? "bg-surface text-brand shadow-xs"
                    : "text-ink-secondary hover:text-ink"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSave} className="space-y-3.5">
          <input
            autoFocus
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={MODES.find((m) => m.id === mode)?.placeholder}
            className="h-11 w-full rounded-[10px] border border-hairline bg-canvas px-3.5 text-[14.5px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
          />

          {mode !== "reminder" && (
            <textarea
              rows={2}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={mode === "note" ? "Start writing a quick thought..." : "Optional details..."}
              className="w-full resize-none rounded-[10px] border border-hairline bg-canvas px-3.5 py-2.5 text-[14px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
            />
          )}

          {(mode === "todo" || mode === "event") && (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11.5px] font-semibold text-ink-secondary">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11.5px] font-semibold text-ink-secondary">Time</label>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>
          )}

          {mode === "todo" && (
            <div className="flex items-center gap-1.5">
              <span className="text-[12px] font-medium text-ink-secondary mr-1">Priority:</span>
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
                      ? "bg-selected text-brand"
                      : "bg-subtle text-ink-secondary hover:text-ink"
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {mode === "reminder" && (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11.5px] font-semibold text-ink-secondary">Time</label>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11.5px] font-semibold text-ink-secondary">Repeat</label>
                <select
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value as "once" | "daily" | "weekdays")}
                  className="h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                >
                  <option value="once">One-time</option>
                  <option value="daily">Daily</option>
                  <option value="weekdays">Weekdays (Mon–Fri)</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!title.trim()}>
              Save {MODES.find((m) => m.id === mode)?.label}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
