"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  AlarmClock,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Plus,
  Repeat,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  formatDayHeading,
  getEventColorMeta,
  getRelativeDateBadge,
  getWallMinutesInTz,
  isTodoOverdueForCalendar,
  sortAlarmsForDay,
} from "@/lib/calendar";
import { noteHref } from "@/lib/routes";
import {
  formatReminderOffsetLabel,
  resolveLinkedNoteInfo,
  TODO_PRIORITY_META,
  triggerTodoCompletionFeedback,
} from "@/lib/todos";
import {
  cn,
  describeRrule,
  formatTimeByPref,
  formatTimeOfDay,
  getLocalDateKey,
} from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type {
  Alarm,
  CalendarEvent,
  DateFormatOption,
  TimeFormatOption,
  Todo,
} from "@/types/database";

export interface DayAgendaPanelProps {
  dateKey: string;
  todayKey: string;
  events: CalendarEvent[];
  todos: Todo[];
  alarms: Alarm[];
  showAlarms: boolean;
  onStepDay: (deltaDays: number) => void;
  onAddEvent: () => void;
  onAddTask: () => void;
  onSelectEvent: (evt: CalendarEvent) => void;
  onClose?: () => void;
  variant?: "panel" | "sheet";
}

export function DayAgendaPanel({
  dateKey,
  todayKey,
  events,
  todos,
  alarms,
  showAlarms,
  onStepDay,
  onAddEvent,
  onAddTask,
  onSelectEvent,
  onClose,
  variant = "panel",
}: DayAgendaPanelProps) {
  const router = useRouter();
  const profile = useWorkspaceStore((s) => s.profile);
  const notes = useWorkspaceStore((s) => s.notes);
  const notePages = useWorkspaceStore((s) => s.notePages);
  const toggleTodo = useWorkspaceStore((s) => s.toggleTodo);

  const [completedOpen, setCompletedOpen] = useState(false);

  const tz = profile?.timezone || undefined;
  const datePref = (profile?.date_format ?? "MMM D, YYYY") as DateFormatOption;
  const timePref = (profile?.time_format ?? "12h") as TimeFormatOption;
  const soundEnabled = profile?.sound_enabled ?? true;
  const vibrationEnabled = profile?.vibration_enabled ?? true;

  const { weekday, formatted } = useMemo(
    () => formatDayHeading(dateKey, datePref),
    [dateKey, datePref]
  );
  const relativeBadge = getRelativeDateBadge(dateKey, todayKey);

  const sortedEvents = useMemo(() => {
    return [...events].sort((a, b) => {
      if (a.all_day !== b.all_day) return a.all_day ? -1 : 1;
      return a.start_at.localeCompare(b.start_at);
    });
  }, [events]);

  const { pendingTodos, completedTodos } = useMemo(() => {
    const pending: Todo[] = [];
    const completed: Todo[] = [];
    for (const t of todos) {
      if (t.is_completed) completed.push(t);
      else pending.push(t);
    }
    pending.sort((a, b) => {
      if (a.has_time !== b.has_time) return a.has_time ? -1 : 1;
      if (a.has_time && b.has_time && a.due_at && b.due_at) {
        const diff = getWallMinutesInTz(a.due_at, tz) - getWallMinutesInTz(b.due_at, tz);
        if (diff !== 0) return diff;
      }
      if (b.priority !== a.priority) return b.priority - a.priority;
      return a.created_at.localeCompare(b.created_at);
    });
    return { pendingTodos: pending, completedTodos: completed };
  }, [todos, tz]);

  const sortedAlarms = useMemo(
    () => (showAlarms ? sortAlarmsForDay(alarms) : []),
    [alarms, showAlarms]
  );

  const totalVisible =
    sortedEvents.length +
    pendingTodos.length +
    completedTodos.length +
    sortedAlarms.length;

  const handleToggleTask = (todo: Todo) => {
    const nextDone = !todo.is_completed;
    const recurringNext = toggleTodo(todo.id);
    if (nextDone) {
      triggerTodoCompletionFeedback(soundEnabled, vibrationEnabled);
      if (recurringNext) {
        toast.success("Task marked complete · Next recurring task scheduled");
      } else {
        toast.success("Task marked complete");
      }
    }
  };

  const formatEventTimeLabel = (evt: CalendarEvent): string => {
    if (evt.all_day) return "All day";
    const startLabel = formatTimeByPref(evt.start_at, timePref, tz);
    if (!evt.end_at) return startLabel;
    const startKey = getLocalDateKey(new Date(evt.start_at), tz);
    const endKey = getLocalDateKey(new Date(evt.end_at), tz);
    const endLabel = formatTimeByPref(evt.end_at, timePref, tz);
    if (startKey === endKey) {
      return `${startLabel} – ${endLabel}`;
    }
    return `${startLabel} →`;
  };

  return (
    <div
      className={cn(
        "flex flex-col bg-surface",
        variant === "panel"
          ? "rounded-[18px] border border-hairline shadow-soft overflow-hidden"
          : "h-full min-h-0"
      )}
    >
      {/* Day Header */}
      <div className="border-b border-hairline px-4 py-4 sm:px-5 shrink-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-heading text-[12px] font-bold uppercase tracking-wider text-brand">
                {weekday}
              </span>
              {relativeBadge && (
                <span className="rounded-full bg-selected px-2 py-0.5 font-heading text-[10.5px] font-bold text-brand">
                  {relativeBadge}
                </span>
              )}
            </div>
            <h3 className="mt-0.5 font-heading text-[19px] font-bold tracking-[-0.02em] text-ink truncate">
              {formatted}
            </h3>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div className="inline-flex items-center rounded-[9px] border border-hairline bg-canvas">
              <button
                type="button"
                aria-label="Previous day"
                onClick={() => onStepDay(-1)}
                className="inline-flex h-8 w-8 items-center justify-center text-ink-secondary hover:text-ink cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next day"
                onClick={() => onStepDay(1)}
                className="inline-flex h-8 w-8 items-center justify-center text-ink-secondary hover:text-ink cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close day view"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer ml-0.5"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Summary chips + quick add for this date (Event first, then Task) */}
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F0F9FF] px-2.5 py-0.5 text-[#0284C7] tabular-nums">
              {sortedEvents.length} {sortedEvents.length === 1 ? "Event" : "Events"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-selected px-2.5 py-0.5 text-brand tabular-nums">
              {pendingTodos.length} {pendingTodos.length === 1 ? "Task" : "Tasks"}
            </span>
            {showAlarms && sortedAlarms.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFFBEB] px-2.5 py-0.5 text-[#B45309] tabular-nums">
                {sortedAlarms.length}{" "}
                {sortedAlarms.length === 1 ? "Reminder" : "Reminders"}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onAddEvent}
              className="inline-flex h-7 items-center gap-1 rounded-[8px] border border-[#BAE6FD] bg-[#F0F9FF] px-2.5 font-heading text-[11.5px] font-semibold text-[#0284C7] hover:bg-[#E0F2FE] transition-colors cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              Event
            </button>
            <button
              type="button"
              onClick={onAddTask}
              className="inline-flex h-7 items-center gap-1 rounded-[8px] border border-brand-tint-mid bg-selected px-2.5 font-heading text-[11.5px] font-semibold text-brand hover:bg-[#E1D4FD] transition-colors cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              Task
            </button>
          </div>
        </div>
      </div>

      {/* Day Items Body */}
      <div
        className={cn(
          "flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5",
          variant === "panel" && "lg:max-h-[calc(100vh-270px)]"
        )}
      >
        {totalVisible === 0 ? (
          <div className="rounded-[14px] border border-dashed border-hairline bg-canvas/70 px-5 py-9 text-center">
            <span className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-selected text-brand">
              <CalendarDays className="h-5 w-5" />
            </span>
            <p className="mt-3 font-heading text-[14.5px] font-semibold text-ink">
              Nothing scheduled for this day
            </p>
            <p className="mt-1 text-[12.5px] text-ink-muted">
              Add a task or event directly on {formatted}.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onAddEvent}
                className="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-[#BAE6FD] bg-[#F0F9FF] px-3 font-heading text-[12px] font-semibold text-[#0284C7] hover:bg-[#E0F2FE] transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Event
              </button>
              <button
                type="button"
                onClick={onAddTask}
                className="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-selected px-3 font-heading text-[12px] font-semibold text-brand hover:bg-[#E1D4FD] transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Task
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Events */}
            {sortedEvents.length > 0 && (
              <section className="space-y-2">
                <h4 className="font-heading text-[11.5px] font-bold uppercase tracking-wider text-ink-muted">
                  Events ({sortedEvents.length})
                </h4>
                <div className="space-y-2">
                  {sortedEvents.map((evt) => {
                    const colorMeta = getEventColorMeta(evt.color);
                    return (
                      <button
                        key={evt.id}
                        type="button"
                        onClick={() => onSelectEvent(evt)}
                        className="group flex w-full items-start gap-3 rounded-[12px] border border-hairline bg-canvas/70 p-3 text-left transition-all hover:border-border-strong hover:bg-surface hover:shadow-xs cursor-pointer"
                      >
                        <span
                          className="mt-0.5 h-8 w-1 shrink-0 rounded-full"
                          style={{ backgroundColor: colorMeta.hex }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="inline-flex items-center rounded-[6px] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums"
                                style={{
                                  backgroundColor: colorMeta.bg,
                                  color: colorMeta.text,
                                }}
                              >
                                {formatEventTimeLabel(evt)}
                              </span>
                              {evt.reminder_type && evt.reminder_type !== "none" && (
                                <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#FFFBEB] px-1.5 py-0.5 text-[10.5px] font-medium text-[#B45309]">
                                  {evt.reminder_type === "alarm" ? (
                                    <AlarmClock className="h-2.5 w-2.5" />
                                  ) : (
                                    <Bell className="h-2.5 w-2.5" />
                                  )}
                                  {evt.reminder_offset_mins > 0
                                    ? formatReminderOffsetLabel(evt.reminder_offset_mins)
                                    : evt.reminder_type === "alarm"
                                    ? "Alarm"
                                    : "Push"}
                                </span>
                              )}
                            </div>
                            <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted opacity-0 transition-opacity group-hover:opacity-100 shrink-0" />
                          </div>
                          <p className="mt-1 truncate font-heading text-[13.5px] font-bold text-ink group-hover:text-brand transition-colors">
                            {evt.title}
                          </p>
                          {evt.description && (
                            <p className="mt-0.5 line-clamp-2 text-[12px] text-ink-secondary">
                              {evt.description}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Pending Tasks */}
            {pendingTodos.length > 0 && (
              <section className="space-y-2">
                <h4 className="font-heading text-[11.5px] font-bold uppercase tracking-wider text-ink-muted">
                  Tasks ({pendingTodos.length})
                </h4>
                <div className="space-y-2">
                  {pendingTodos.map((todo) => {
                    const overdue = isTodoOverdueForCalendar(todo, tz);
                    const priorityMeta =
                      todo.priority > 0 ? TODO_PRIORITY_META[todo.priority] : null;
                    const linkedNote = resolveLinkedNoteInfo(
                      todo.note_page_id,
                      notePages,
                      notes
                    );
                    const taskHref = `/todos?todoId=${encodeURIComponent(todo.id)}`;

                    return (
                      <div
                        key={todo.id}
                        className="group flex items-start gap-2.5 rounded-[12px] border border-hairline bg-canvas/70 p-3 transition-all hover:border-border-strong hover:bg-surface hover:shadow-xs"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleTask(todo)}
                          aria-label={`Complete "${todo.title}"`}
                          className={cn(
                            "mt-0.5 inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.75px] transition-colors cursor-pointer",
                            overdue
                              ? "border-[#E11D48] hover:bg-[#FFF1F2]"
                              : "border-border-strong hover:border-brand hover:bg-selected"
                          )}
                        />

                        <div className="min-w-0 flex-1">
                          <Link
                            href={taskHref}
                            className="flex items-start justify-between gap-2 group/link"
                          >
                            <p className="font-heading text-[13.5px] font-semibold text-ink group-hover/link:text-brand transition-colors leading-snug">
                              {todo.title}
                            </p>
                            <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted opacity-70 sm:opacity-0 group-hover:opacity-100 shrink-0 mt-0.5" />
                          </Link>

                          {todo.details && (
                            <p className="mt-0.5 line-clamp-1 text-[12px] text-ink-secondary">
                              {todo.details}
                            </p>
                          )}

                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {todo.has_time && todo.due_at && (
                              <span
                                className={cn(
                                  "inline-flex items-center rounded-[6px] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums",
                                  overdue
                                    ? "bg-[#FFF1F2] text-[#E11D48]"
                                    : "bg-subtle text-ink-secondary"
                                )}
                              >
                                {formatTimeByPref(todo.due_at, timePref, tz)}
                              </span>
                            )}
                            {overdue && (
                              <span className="inline-flex items-center rounded-[6px] bg-[#FFF1F2] px-1.5 py-0.5 font-heading text-[10.5px] font-semibold text-[#E11D48]">
                                Overdue
                              </span>
                            )}
                            {priorityMeta && (
                              <span
                                className="inline-flex items-center rounded-[6px] px-1.5 py-0.5 font-heading text-[10.5px] font-semibold"
                                style={{
                                  backgroundColor: priorityMeta.bg,
                                  color: priorityMeta.color,
                                }}
                              >
                                {priorityMeta.shortLabel}
                              </span>
                            )}
                            {todo.rrule && (
                              <span className="inline-flex items-center gap-1 rounded-[6px] bg-subtle px-1.5 py-0.5 text-[10.5px] font-medium text-ink-secondary">
                                <Repeat className="h-2.5 w-2.5 text-brand" />
                                {describeRrule(todo.rrule)}
                              </span>
                            )}
                            {todo.reminder_type && todo.reminder_type !== "none" && (
                              <span className="inline-flex items-center gap-1 rounded-[6px] bg-[#FFFBEB] px-1.5 py-0.5 text-[10.5px] font-medium text-[#B45309]">
                                <Bell className="h-2.5 w-2.5" />
                                {todo.reminder_type === "alarm" ? "Alarm" : "Push"}
                              </span>
                            )}
                            {linkedNote && (
                              <button
                                type="button"
                                onClick={() => router.push(noteHref(linkedNote.noteId))}
                                className="inline-flex items-center gap-1 rounded-[6px] bg-selected px-1.5 py-0.5 text-[10.5px] font-medium text-brand hover:bg-[#E1D4FD] cursor-pointer max-w-[160px]"
                              >
                                <FileText className="h-2.5 w-2.5 shrink-0" />
                                <span className="truncate">{linkedNote.noteTitle}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Reminders / Alarms */}
            {sortedAlarms.length > 0 && (
              <section className="space-y-2">
                <h4 className="font-heading text-[11.5px] font-bold uppercase tracking-wider text-ink-muted">
                  Reminders ({sortedAlarms.length})
                </h4>
                <div className="space-y-2">
                  {sortedAlarms.map((alarm) => (
                    <Link
                      key={alarm.id}
                      href={`/alarms?alarmId=${encodeURIComponent(alarm.id)}`}
                      className="group flex items-center justify-between gap-3 rounded-[12px] border border-hairline bg-canvas/70 p-3 transition-all hover:border-border-strong hover:bg-surface hover:shadow-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[#FFFBEB] text-[#F59E0B]">
                          <AlarmClock className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-heading text-[13.5px] font-semibold text-ink group-hover:text-brand transition-colors">
                            {alarm.title}
                          </p>
                          <p className="mt-0.5 text-[11.5px] text-ink-secondary">
                            <span className="font-mono font-semibold text-ink tabular-nums">
                              {formatTimeOfDay(alarm.time_of_day, timePref)}
                            </span>{" "}
                            · {describeRrule(alarm.rrule)}
                          </p>
                        </div>
                      </div>
                      <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted opacity-70 sm:opacity-0 group-hover:opacity-100 shrink-0" />
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Completed Tasks */}
            {completedTodos.length > 0 && (
              <section className="border-t border-hairline pt-3">
                <button
                  type="button"
                  onClick={() => setCompletedOpen((v) => !v)}
                  className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
                >
                  {completedOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#12B76A]" />
                  Completed ({completedTodos.length})
                </button>

                {completedOpen && (
                  <div className="mt-2 space-y-1.5">
                    {completedTodos.map((todo) => (
                      <div
                        key={todo.id}
                        className="flex items-center gap-2.5 rounded-[10px] border border-hairline/70 bg-canvas/50 px-3 py-2"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleTask(todo)}
                          aria-label={`Mark "${todo.title}" incomplete`}
                          className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-[#12B76A] text-white cursor-pointer"
                        >
                          <Check className="h-3 w-3 stroke-[2.75]" />
                        </button>
                        <Link
                          href={`/todos?todoId=${encodeURIComponent(todo.id)}`}
                          className="min-w-0 flex-1 truncate text-[13px] text-ink-muted line-through hover:text-brand"
                        >
                          {todo.title}
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
