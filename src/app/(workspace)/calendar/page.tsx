"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useWorkspaceStore } from "@/store/workspace";
import { cn, doesAlarmOccurOnDate, isSameDayInTz } from "@/lib/utils";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function CalendarPage() {
  const calendarEvents = useWorkspaceStore((s) => s.calendarEvents);
  const todos = useWorkspaceStore((s) => s.todos);
  const alarms = useWorkspaceStore((s) => s.alarms);
  const profile = useWorkspaceStore((s) => s.profile);
  const openQuickCapture = useWorkspaceStore((s) => s.openQuickCapture);

  const tz = profile?.timezone || undefined;
  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const monthLabel = cursor.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const days = useMemo(() => {
    const firstWeekday = new Date(year, month, 1).getDay();
    const start = new Date(year, month, 1 - firstWeekday);
    const total = 42; // 6 crisp Sun-Sat rows
    return Array.from({ length: total }, (_, idx) => {
      const d = new Date(start);
      d.setDate(start.getDate() + idx);
      return {
        date: d,
        inMonth: d.getMonth() === month,
        isToday: isSameDayInTz(d, today, tz),
        events: calendarEvents.filter((e) => isSameDayInTz(e.start_at, d, tz)),
        todos: todos.filter((t) => !t.is_completed && t.due_at && isSameDayInTz(t.due_at, d, tz)),
        alarms: alarms.filter((a) => doesAlarmOccurOnDate(a, d, tz)),
      };
    });
  }, [year, month, today, tz, calendarEvents, todos, alarms]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-heading text-[24px] font-bold tracking-[-0.02em] text-ink">
            {monthLabel}
          </h2>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}
          >
            Today
          </Button>
          <div className="inline-flex items-center rounded-[10px] border border-hairline bg-surface">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setCursor(new Date(year, month - 1, 1))}
              className="inline-flex h-9 w-9 items-center justify-center text-ink-secondary hover:text-ink cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setCursor(new Date(year, month + 1, 1))}
              className="inline-flex h-9 w-9 items-center justify-center text-ink-secondary hover:text-ink cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <Button onClick={() => openQuickCapture("event")}>
          <Plus className="h-4 w-4" />
          New Event
        </Button>
      </div>

      <div className="rounded-[18px] border border-hairline bg-surface overflow-hidden">
        <div className="grid grid-cols-7 border-b border-hairline bg-canvas">
          {WEEKDAYS.map((w) => (
            <div
              key={w}
              className="py-2.5 text-center font-heading text-[11.5px] font-bold uppercase tracking-wider text-ink-secondary"
            >
              {w}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-hairline">
          {days.map((cell, i) => (
            <div
              key={i}
              className={cn(
                "min-h-[68px] sm:min-h-[96px] p-1.5 sm:p-2 transition-colors",
                !cell.inMonth && "bg-canvas/55 text-ink-muted"
              )}
            >
              <span
                className={cn(
                  "inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-[12px] font-semibold tabular-nums",
                  cell.isToday ? "bg-brand text-white" : cell.inMonth ? "text-ink" : "text-ink-muted"
                )}
              >
                {cell.date.getDate()}
              </span>
              <div className="mt-1 space-y-0.5 hidden sm:block">
                {cell.events.slice(0, 2).map((evt) => (
                  <div
                    key={evt.id}
                    className="truncate rounded-[5px] bg-[#F0F9FF] px-1.5 py-0.5 text-[10.5px] font-medium text-[#0284C7]"
                  >
                    {evt.title}
                  </div>
                ))}
                {cell.todos.slice(0, 1).map((todo) => (
                  <div
                    key={todo.id}
                    className="truncate rounded-[5px] bg-selected px-1.5 py-0.5 text-[10.5px] font-medium text-brand"
                  >
                    {todo.title}
                  </div>
                ))}
              </div>
              {/* Mobile dots */}
              <div className="mt-1 flex sm:hidden items-center gap-1 flex-wrap">
                {cell.events.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-[#0EA5E9]" />}
                {cell.todos.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-brand" />}
                {cell.alarms.length > 0 && <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />}
              </div>
            </div>
          ))}
        </div>
      </div>

      <p className="text-[12.5px] text-ink-muted">
        Interactive Date Click Modal and full event editor arrive next in Phase B.
      </p>
    </div>
  );
}
