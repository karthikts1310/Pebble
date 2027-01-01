"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlarmClock, ArrowRight, CalendarDays, CheckSquare, FileText, Mic, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { noteHref } from "@/lib/routes";
import { useWorkspaceStore, type QuickCaptureType } from "@/store/workspace";
import { buildDateTimeIso, cn } from "@/lib/utils";

function getOffsetDateInput(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function QuickCaptureBar() {
  const router = useRouter();
  const createNote = useWorkspaceStore((s) => s.createNote);
  const createTodo = useWorkspaceStore((s) => s.createTodo);
  const createEvent = useWorkspaceStore((s) => s.createEvent);
  const createAlarm = useWorkspaceStore((s) => s.createAlarm);

  const [text, setText] = useState("");
  const [selectedMode, setSelectedMode] = useState<QuickCaptureType>("todo");
  const [dueDay, setDueDay] = useState<"today" | "tomorrow" | "anytime">("today");
  const [time, setTime] = useState("09:00");
  const [repeat, setRepeat] = useState<"once" | "daily" | "weekdays">("daily");
  const [focused, setFocused] = useState(false);

  const handleCapture = (mode: QuickCaptureType) => {
    const clean = text.trim();
    if (!clean) {
      setSelectedMode(mode);
      if (mode === "note") {
        router.push(noteHref("new"));
      }
      return;
    }

    if (mode === "note") {
      const { note } = createNote({ title: clean });
      setText("");
      toast.success("Note saved", {
        action: { label: "Open note", onClick: () => router.push(noteHref(note.id)) },
      });
    } else if (mode === "todo") {
      if (dueDay === "anytime") {
        createTodo({
          title: clean,
          dueAt: null,
          hasTime: false,
          priority: 0,
        });
        setText("");
        toast.success("Added to To-Do (Anytime)");
      } else {
        const dateStr = getOffsetDateInput(dueDay === "today" ? 0 : 1);
        createTodo({
          title: clean,
          dueAt: buildDateTimeIso(dateStr),
          hasTime: false,
          priority: 0,
        });
        setText("");
        toast.success(`Added to To-Do (${dueDay === "today" ? "Today" : "Tomorrow"})`);
      }
    } else if (mode === "event") {
      const dateStr = getOffsetDateInput(dueDay === "tomorrow" ? 1 : 0);
      createEvent({
        title: clean,
        startAt: buildDateTimeIso(dateStr, time),
        allDay: false,
      });
      setText("");
      toast.success("Event added to Calendar");
    } else {
      const rrule =
        repeat === "daily"
          ? "FREQ=DAILY"
          : repeat === "weekdays"
          ? "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"
          : null;
      createAlarm({
        title: clean,
        timeOfDay: time,
        rrule,
      });
      setText("");
      toast.success("Reminder created");
    }
  };

  return (
    <div
      className={cn(
        "rounded-[18px] border bg-surface p-4 sm:p-5 transition-all duration-150",
        focused
          ? "border-brand ring-4 ring-brand/10 shadow-pebble"
          : "border-hairline shadow-soft hover:border-border-strong"
      )}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleCapture(selectedMode);
        }}
      >
        <div className="flex items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-selected text-brand">
            <Sparkles className="h-4 w-4" />
          </span>
          <input
            type="text"
            value={text}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => setText(e.target.value)}
            placeholder="What would you like to remember?"
            className="w-full bg-transparent text-[15px] sm:text-[15.5px] font-medium text-ink placeholder:text-ink-muted focus:outline-none"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="hidden sm:inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] bg-brand px-4 font-heading text-[13px] font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Save
          </button>
        </div>

        {/* Quick action chips + inline contextual options */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-hairline pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "note" as const, label: "Note", icon: FileText, color: "#580CF1" },
              { id: "todo" as const, label: "To-Do", icon: CheckSquare, color: "#12B76A" },
              { id: "event" as const, label: "Event", icon: CalendarDays, color: "#0EA5E9" },
              { id: "reminder" as const, label: "Reminder", icon: AlarmClock, color: "#F59E0B" },
            ].map((action) => {
              const Icon = action.icon;
              const active = selectedMode === action.id;
              return (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => {
                    if (text.trim()) {
                      setSelectedMode(action.id);
                      handleCapture(action.id);
                    } else {
                      setSelectedMode(action.id);
                    }
                  }}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 font-heading text-[12.5px] font-semibold transition-colors cursor-pointer",
                    active
                      ? "border-brand-tint-mid bg-selected text-brand"
                      : "border-hairline bg-canvas text-ink-secondary hover:bg-subtle hover:text-ink"
                  )}
                >
                  <Plus className="h-3 w-3 opacity-70" />
                  <Icon className="h-3.5 w-3.5" style={{ color: active ? "#580CF1" : action.color }} />
                  <span>{action.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[12px]">
            {(selectedMode === "todo" || selectedMode === "event") && (
              <div className="inline-flex rounded-full border border-hairline bg-canvas p-0.5">
                <button
                  type="button"
                  onClick={() => setDueDay("today")}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-medium transition-colors cursor-pointer",
                    dueDay === "today" ? "bg-surface text-ink shadow-xs" : "text-ink-muted"
                  )}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setDueDay("tomorrow")}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-medium transition-colors cursor-pointer",
                    dueDay === "tomorrow" ? "bg-surface text-ink shadow-xs" : "text-ink-muted"
                  )}
                >
                  Tomorrow
                </button>
                {selectedMode === "todo" && (
                  <button
                    type="button"
                    onClick={() => setDueDay("anytime")}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 font-medium transition-colors cursor-pointer",
                      dueDay === "anytime" ? "bg-surface text-ink shadow-xs" : "text-ink-muted"
                    )}
                  >
                    Anytime
                  </button>
                )}
              </div>
            )}
            {(selectedMode === "event" || selectedMode === "reminder") && (
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                aria-label="Scheduled time"
                className="h-7 rounded-full border border-hairline bg-canvas px-2.5 font-mono text-[11.5px] text-ink focus:border-brand focus:outline-none"
              />
            )}
            {selectedMode === "reminder" && (
              <select
                value={repeat}
                onChange={(e) => setRepeat(e.target.value as "once" | "daily" | "weekdays")}
                aria-label="Recurrence"
                className="h-7 rounded-full border border-hairline bg-canvas px-2 text-[11.5px] text-ink focus:border-brand focus:outline-none"
              >
                <option value="once">Once</option>
                <option value="daily">Daily</option>
                <option value="weekdays">Weekdays</option>
              </select>
            )}
          </div>
        </div>

        {/* Meeting Recorder quick strip */}
        <div
          className="mt-3 flex items-center gap-3 rounded-[14px] border border-[#dcd0fa] p-2.5 shadow-soft"
          style={{ background: "linear-gradient(115deg, #ffffff 45%, #f0e9ff 100%)" }}
        >
          <span
            className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-selected text-brand"
            aria-hidden="true"
          >
            <Mic className="h-[17px] w-[17px]" />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#E11D48]" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-heading text-[13px] font-bold leading-tight text-ink">Meeting Recorder</div>
            <p className="mt-0.5 truncate text-[11.5px] leading-tight text-ink-secondary">Live transcript &amp; AI notes</p>
          </div>
          <button
            type="button"
            onClick={() => router.push("/meetings")}
            aria-label="Record meeting"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-white shadow-soft transition-all hover:brightness-105 active:scale-95 cursor-pointer"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </div>
  );
}
