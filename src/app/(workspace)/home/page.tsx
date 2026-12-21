"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  AlarmClock,
  ArrowRight,
  Bell,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  Pin,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { QuickCaptureBar } from "@/components/home/QuickCaptureBar";
import { Button } from "@/components/ui/Button";
import { useWorkspaceStore } from "@/store/workspace";
import {
  cn,
  describeRrule,
  doesAlarmOccurOnDate,
  formatLongDateWithWeekday,
  formatRelativeTime,
  formatTimeByPref,
  formatTimeOfDay,
  getFirstName,
  getGreeting,
  getTimeMinutes,
  isOverdueInTz,
  isSameDayInTz,
} from "@/lib/utils";
import type { TimeFormatOption } from "@/types/database";

const PRIORITY_STYLE: Record<number, { label: string; color: string; bg: string }> = {
  3: { label: "High", color: "#E11D48", bg: "#FFF1F2" },
  2: { label: "Med", color: "#D97706", bg: "#FFFBEB" },
  1: { label: "Low", color: "#0EA5E9", bg: "#F0F9FF" },
};

export default function HomeDashboardPage() {
  const router = useRouter();
  const profile = useWorkspaceStore((s) => s.profile);
  const userEmail = useWorkspaceStore((s) => s.userEmail);
  const hydrated = useWorkspaceStore((s) => s.hydrated);
  const notes = useWorkspaceStore((s) => s.notes);
  const notePages = useWorkspaceStore((s) => s.notePages);
  const todos = useWorkspaceStore((s) => s.todos);
  const alarms = useWorkspaceStore((s) => s.alarms);
  const calendarEvents = useWorkspaceStore((s) => s.calendarEvents);

  const updateProfile = useWorkspaceStore((s) => s.updateProfile);
  const toggleTodo = useWorkspaceStore((s) => s.toggleTodo);
  const updateTodo = useWorkspaceStore((s) => s.updateTodo);
  const deleteTodo = useWorkspaceStore((s) => s.deleteTodo);
  const togglePinNote = useWorkspaceStore((s) => s.togglePinNote);
  const createNote = useWorkspaceStore((s) => s.createNote);
  const toggleAlarm = useWorkspaceStore((s) => s.toggleAlarm);
  const openQuickCapture = useWorkspaceStore((s) => s.openQuickCapture);

  const [showCompleted, setShowCompleted] = useState(false);

  const timeZone = profile?.timezone || undefined;
  const timeFormat = (profile?.time_format ?? "12h") as TimeFormatOption;
  const firstName = getFirstName(profile?.full_name, userEmail);
  const today = useMemo(() => new Date(), []);
  const greeting = getGreeting(today, timeZone);
  const dateLabel = formatLongDateWithWeekday(today, timeZone);

  const pendingTodayTodos = useMemo(() => {
    return todos
      .filter(
        (t) =>
          !t.is_completed &&
          (!t.due_at || isSameDayInTz(t.due_at, today, timeZone) || isOverdueInTz(t.due_at, timeZone))
      )
      .sort((a, b) => {
        if (b.priority !== a.priority) return b.priority - a.priority;
        if (a.due_at && b.due_at) return a.due_at.localeCompare(b.due_at);
        return b.created_at.localeCompare(a.created_at);
      });
  }, [todos, today, timeZone]);

  const completedTodayTodos = useMemo(() => {
    return todos.filter(
      (t) =>
        t.is_completed &&
        t.completed_at &&
        isSameDayInTz(t.completed_at, today, timeZone)
    );
  }, [todos, today, timeZone]);

  const todayEvents = useMemo(() => {
    return calendarEvents.filter((e) => isSameDayInTz(e.start_at, today, timeZone));
  }, [calendarEvents, today, timeZone]);

  const todayActiveAlarms = useMemo(() => {
    return alarms.filter((a) => doesAlarmOccurOnDate(a, today, timeZone));
  }, [alarms, today, timeZone]);

  const upcomingSchedule = useMemo(() => {
    const items: Array<{
      id: string;
      type: "event" | "todo" | "alarm";
      timeSort: number;
      timeLabel: string;
      title: string;
      href: string;
      meta?: string;
    }> = [];

    for (const evt of todayEvents) {
      const d = new Date(evt.start_at);
      items.push({
        id: `evt:${evt.id}`,
        type: "event",
        timeSort: evt.all_day ? -1 : d.getHours() * 60 + d.getMinutes(),
        timeLabel: evt.all_day ? "All day" : formatTimeByPref(d, timeFormat, timeZone),
        title: evt.title,
        href: "/calendar",
        meta: "Event",
      });
    }

    for (const todo of pendingTodayTodos) {
      if (todo.due_at && todo.has_time) {
        const d = new Date(todo.due_at);
        items.push({
          id: `todo:${todo.id}`,
          type: "todo",
          timeSort: d.getHours() * 60 + d.getMinutes(),
          timeLabel: formatTimeByPref(d, timeFormat, timeZone),
          title: todo.title,
          href: "/todos",
          meta: "To-Do",
        });
      }
    }

    for (const alarm of todayActiveAlarms) {
      items.push({
        id: `alarm:${alarm.id}`,
        type: "alarm",
        timeSort: getTimeMinutes(alarm.time_of_day),
        timeLabel: formatTimeOfDay(alarm.time_of_day, timeFormat),
        title: alarm.title,
        href: "/alarms",
        meta: describeRrule(alarm.rrule),
      });
    }

    return items.sort((a, b) => a.timeSort - b.timeSort).slice(0, 6);
  }, [todayEvents, pendingTodayTodos, todayActiveAlarms, timeFormat, timeZone]);

  const recentNotes = useMemo(() => {
    const sorted = [...notes].sort((a, b) => {
      if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
      return b.updated_at.localeCompare(a.updated_at);
    });
    return sorted.slice(0, 4);
  }, [notes]);

  const upcomingReminders = useMemo(() => {
    return [...alarms]
      .sort((a, b) => {
        if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
        return a.time_of_day.localeCompare(b.time_of_day);
      })
      .slice(0, 4);
  }, [alarms]);

  const rescheduleTomorrow = (id: string) => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    updateTodo(id, { due_at: tomorrow.toISOString() });
    toast.success("Moved to tomorrow");
  };

  const handleCreateFirstNote = () => {
    const { note } = createNote({ title: "Untitled Note" });
    router.push(`/notes/${note.id}`);
  };

  if (!hydrated) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-16 w-72 rounded-[14px] bg-subtle" />
        <div className="h-28 rounded-[18px] bg-surface border border-hairline" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-[16px] bg-surface border border-hairline" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* One-time Welcome Banner */}
      {profile && !profile.welcome_dismissed && (
        <div className="relative overflow-hidden rounded-[18px] border border-brand-tint-mid bg-surface p-5 sm:p-6 shadow-soft">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full blur-2xl opacity-70"
            style={{ background: "radial-gradient(circle, #DDCDFB, transparent 70%)" }}
          />
          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 font-heading text-[12px] font-bold text-brand">
                <Sparkles className="h-3.5 w-3.5" />
                Welcome to Pebble!
              </div>
              <p className="font-heading text-[17px] font-bold text-ink">
                Your personal space for notes, tasks and everyday planning.
              </p>
              <p className="text-[13.5px] text-ink-secondary">
                Try Quick Capture below to add your first note, task, event, or reminder.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                onClick={() => void updateProfile({ welcome_dismissed: true })}
              >
                Start Exploring
              </Button>
              <button
                type="button"
                onClick={() => void updateProfile({ welcome_dismissed: true })}
                aria-label="Dismiss welcome card"
                className="inline-flex h-9 w-9 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Greeting Section */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="font-heading text-[26px] sm:text-[30px] font-bold tracking-[-0.025em] text-ink leading-tight">
            {greeting}, {firstName}!
          </h2>
          <p className="mt-1 text-[14.5px] text-ink-secondary">
            Here&apos;s what&apos;s happening with your day.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 self-start sm:self-auto rounded-full border border-hairline bg-surface px-3.5 py-1.5 text-[13px] font-medium text-ink-secondary">
          <Sun className="h-3.5 w-3.5 text-[#F59E0B]" />
          <span className="tabular-nums">{dateLabel}</span>
        </div>
      </section>

      {/* Quick Capture */}
      <QuickCaptureBar />

      {/* Today's Overview Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Today's overview">
        {[
          {
            label: "Tasks",
            count: pendingTodayTodos.length,
            href: "/todos?filter=today",
            icon: CheckSquare,
            tint: "#ECE5FE",
            color: "#580CF1",
          },
          {
            label: "Completed",
            count: completedTodayTodos.length,
            href: "/todos?filter=completed",
            icon: CheckCircle2,
            tint: "#ECFDF3",
            color: "#12B76A",
          },
          {
            label: "Events",
            count: todayEvents.length,
            href: "/calendar",
            icon: CalendarDays,
            tint: "#F0F9FF",
            color: "#0EA5E9",
          },
          {
            label: "Reminders",
            count: todayActiveAlarms.length,
            href: "/alarms",
            icon: AlarmClock,
            tint: "#FFFBEB",
            color: "#F59E0B",
          },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <Link
              key={stat.label}
              href={stat.href}
              className="group flex items-center justify-between rounded-[16px] border border-hairline bg-surface p-4 transition-all hover:border-border-strong hover:shadow-soft"
            >
              <div>
                <p className="text-[12.5px] font-medium text-ink-secondary">{stat.label}</p>
                <p className="mt-1 font-heading text-[26px] font-bold tracking-[-0.02em] text-ink tabular-nums leading-none">
                  {String(stat.count).padStart(2, "0")}
                </p>
              </div>
              <span
                className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] transition-transform group-hover:scale-105"
                style={{ backgroundColor: stat.tint, color: stat.color }}
              >
                <Icon className="h-5 w-5" />
              </span>
            </Link>
          );
        })}
      </section>

      {/* Main Dashboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Today's Tasks + Recent Notes */}
        <div className="lg:col-span-7 space-y-5">
          {/* Today's Tasks */}
          <section className="rounded-[18px] border border-hairline bg-surface p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="font-heading text-[16.5px] font-bold text-ink">Today&apos;s Tasks</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openQuickCapture("todo")}
                  className="inline-flex h-8 items-center gap-1 rounded-[9px] bg-selected px-2.5 font-heading text-[12.5px] font-semibold text-brand hover:bg-[#E1D4FD] transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
                <Link
                  href="/todos"
                  className="inline-flex items-center gap-1 text-[12.5px] font-medium text-ink-secondary hover:text-brand"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {pendingTodayTodos.length === 0 && completedTodayTodos.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-hairline bg-canvas/70 px-5 py-8 text-center">
                <span className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-selected text-brand">
                  <CheckSquare className="h-5 w-5" />
                </span>
                <p className="mt-3 font-heading text-[14.5px] font-semibold text-ink">
                  Nothing planned for today.
                </p>
                <p className="mt-1 text-[13px] text-ink-muted">
                  Add your first task to stay effortlessly on track.
                </p>
                <Button
                  variant="soft"
                  size="sm"
                  className="mt-4"
                  onClick={() => openQuickCapture("todo")}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add your first task
                </Button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {pendingTodayTodos.slice(0, 5).map((todo) => {
                  const pStyle = PRIORITY_STYLE[todo.priority];
                  const overdue = todo.due_at ? isOverdueInTz(todo.due_at, timeZone) : false;
                  return (
                    <div
                      key={todo.id}
                      className="group flex items-center gap-3 rounded-[12px] border border-transparent px-2.5 py-2.5 transition-colors hover:border-hairline hover:bg-canvas"
                    >
                      <button
                        type="button"
                        onClick={() => toggleTodo(todo.id)}
                        aria-label={`Mark "${todo.title}" as completed`}
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border-[1.5px] border-border-strong bg-surface text-white hover:border-brand transition-colors cursor-pointer"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-medium text-ink">
                          {todo.title}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px]">
                          {todo.due_at && (
                            <span
                              className={cn(
                                "font-mono tabular-nums",
                                overdue ? "text-[#E11D48] font-medium" : "text-ink-muted"
                              )}
                            >
                              {overdue
                                ? "Overdue"
                                : todo.has_time
                                ? formatTimeByPref(todo.due_at, timeFormat, timeZone)
                                : "Today"}
                            </span>
                          )}
                          {pStyle && (
                            <span
                              className="rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold"
                              style={{ backgroundColor: pStyle.bg, color: pStyle.color }}
                            >
                              {pStyle.label}
                            </span>
                          )}
                          {todo.note_page_id && (
                            <span className="inline-flex items-center gap-1 text-ink-muted">
                              <FileText className="h-3 w-3" /> Linked note
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => rescheduleTomorrow(todo.id)}
                          title="Move to tomorrow"
                          aria-label="Reschedule to tomorrow"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-ink-muted hover:bg-subtle hover:text-brand cursor-pointer"
                        >
                          <CalendarClock className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTodo(todo.id)}
                          title="Delete task"
                          aria-label="Delete task"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-ink-muted hover:bg-[#FFF1F2] hover:text-[#E11D48] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {pendingTodayTodos.length > 5 && (
                  <Link
                    href="/todos"
                    className="block pt-1 text-center text-[12.5px] font-semibold text-brand hover:underline"
                  >
                    + {pendingTodayTodos.length - 5} more tasks
                  </Link>
                )}

                {/* Collapsible completed drawer */}
                {completedTodayTodos.length > 0 && (
                  <div className="mt-3 border-t border-hairline pt-2.5">
                    <button
                      type="button"
                      onClick={() => setShowCompleted((v) => !v)}
                      className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink-muted hover:text-ink cursor-pointer"
                    >
                      {showCompleted ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      Completed today ({completedTodayTodos.length})
                    </button>
                    {showCompleted && (
                      <div className="mt-1.5 space-y-1">
                        {completedTodayTodos.map((todo) => (
                          <div
                            key={todo.id}
                            className="flex items-center gap-3 rounded-[10px] px-2.5 py-2"
                          >
                            <button
                              type="button"
                              onClick={() => toggleTodo(todo.id)}
                              aria-label={`Mark "${todo.title}" as incomplete`}
                              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] bg-[#12B76A] text-white cursor-pointer"
                            >
                              <Check className="h-3 w-3 stroke-[3]" />
                            </button>
                            <span className="truncate text-[13.5px] text-ink-muted line-through">
                              {todo.title}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Recent Notes */}
          <section className="rounded-[18px] border border-hairline bg-surface p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="font-heading text-[16.5px] font-bold text-ink">Recent Notes</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCreateFirstNote}
                  className="inline-flex h-8 items-center gap-1 rounded-[9px] bg-selected px-2.5 font-heading text-[12.5px] font-semibold text-brand hover:bg-[#E1D4FD] transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New
                </button>
                <Link
                  href="/notes"
                  className="inline-flex items-center gap-1 text-[12.5px] font-medium text-ink-secondary hover:text-brand"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {recentNotes.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-hairline bg-canvas/70 px-5 py-8 text-center">
                <span className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-selected text-brand">
                  <FileText className="h-5 w-5" />
                </span>
                <p className="mt-3 font-heading text-[14.5px] font-semibold text-ink">
                  Your ideas start here.
                </p>
                <p className="mt-1 text-[13px] text-ink-muted">
                  Create your first note and organize thoughts into clean pages.
                </p>
                <Button variant="soft" size="sm" className="mt-4" onClick={handleCreateFirstNote}>
                  <Plus className="h-3.5 w-3.5" />
                  Create your first note
                </Button>
              </div>
            ) : (
              <div className="flex sm:grid sm:grid-cols-2 gap-3 overflow-x-auto no-scrollbar pb-1 sm:pb-0 snap-x snap-mandatory">
                {recentNotes.map((note) => {
                  const firstPage = notePages.find((p) => p.note_id === note.id);
                  const preview =
                    firstPage?.content_text?.trim() || "Open note to start writing...";
                  return (
                    <div
                      key={note.id}
                      onClick={() => router.push(`/notes/${note.id}`)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") router.push(`/notes/${note.id}`);
                      }}
                      className="group relative min-w-[230px] sm:min-w-0 snap-start rounded-[14px] border border-hairline bg-canvas p-4 transition-all hover:border-border-strong hover:bg-surface hover:shadow-soft cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className="inline-flex h-8 w-8 items-center justify-center rounded-[9px]"
                          style={{
                            backgroundColor: `${note.color || "#580CF1"}1A`,
                            color: note.color || "#580CF1",
                          }}
                        >
                          <FileText className="h-4 w-4" />
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePinNote(note.id);
                          }}
                          aria-label={note.is_pinned ? "Unpin note" : "Pin note"}
                          className={cn(
                            "inline-flex h-7 w-7 items-center justify-center rounded-[7px] transition-colors cursor-pointer",
                            note.is_pinned
                              ? "text-brand bg-selected"
                              : "text-ink-muted hover:bg-subtle hover:text-ink"
                          )}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <h4 className="mt-3 truncate font-heading text-[14.5px] font-bold text-ink">
                        {note.title}
                      </h4>
                      <p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-ink-secondary">
                        {preview}
                      </p>
                      <p className="mt-3 text-[11px] text-ink-muted">
                        Updated {formatRelativeTime(note.updated_at)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Upcoming Schedule + Reminders */}
        <div className="lg:col-span-5 space-y-5">
          {/* Upcoming Schedule */}
          <section className="rounded-[18px] border border-hairline bg-surface p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="font-heading text-[16.5px] font-bold text-ink">Upcoming Schedule</h3>
              <Link
                href="/calendar"
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-ink-secondary hover:text-brand"
              >
                View calendar
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {upcomingSchedule.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-hairline bg-canvas/70 px-5 py-7 text-center">
                <span className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#F0F9FF] text-[#0EA5E9]">
                  <CalendarDays className="h-5 w-5" />
                </span>
                <p className="mt-3 font-heading text-[14.5px] font-semibold text-ink">
                  Your schedule is clear.
                </p>
                <p className="mt-1 text-[13px] text-ink-muted">
                  Events, timed tasks, and alarms for today will show here.
                </p>
                <Button
                  variant="soft"
                  size="sm"
                  className="mt-4"
                  onClick={() => openQuickCapture("event")}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Event
                </Button>
              </div>
            ) : (
              <ul className="space-y-2">
                {upcomingSchedule.map((item) => {
                  const dotColor =
                    item.type === "event"
                      ? "#0EA5E9"
                      : item.type === "todo"
                      ? "#580CF1"
                      : "#F59E0B";
                  return (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        className="flex items-center gap-3 rounded-[12px] border border-hairline bg-canvas/70 px-3.5 py-3 transition-colors hover:border-border-strong hover:bg-surface"
                      >
                        <span className="w-[68px] shrink-0 font-mono text-[12px] font-semibold text-ink-secondary tabular-nums">
                          {item.timeLabel}
                        </span>
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13.5px] font-semibold text-ink">
                            {item.title}
                          </p>
                          {item.meta && (
                            <p className="truncate text-[11.5px] text-ink-muted">{item.meta}</p>
                          )}
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Upcoming Reminders */}
          <section className="rounded-[18px] border border-hairline bg-surface p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="font-heading text-[16.5px] font-bold text-ink">Reminders</h3>
              <Link
                href="/alarms"
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-ink-secondary hover:text-brand"
              >
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {upcomingReminders.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-hairline bg-canvas/70 px-5 py-7 text-center">
                <span className="mx-auto inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#FFFBEB] text-[#F59E0B]">
                  <Bell className="h-5 w-5" />
                </span>
                <p className="mt-3 font-heading text-[14.5px] font-semibold text-ink">
                  No reminders yet.
                </p>
                <p className="mt-1 text-[13px] text-ink-muted">
                  Create one whenever you need a gentle nudge.
                </p>
                <Button
                  variant="soft"
                  size="sm"
                  className="mt-4"
                  onClick={() => openQuickCapture("reminder")}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create Reminder
                </Button>
              </div>
            ) : (
              <ul className="space-y-2">
                {upcomingReminders.map((alarm) => (
                  <li
                    key={alarm.id}
                    className="flex items-center justify-between gap-3 rounded-[12px] border border-hairline bg-canvas/70 px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <p
                        className={cn(
                          "truncate text-[13.5px] font-semibold",
                          alarm.is_active ? "text-ink" : "text-ink-muted"
                        )}
                      >
                        {alarm.title}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-ink-muted tabular-nums">
                        <span className="font-mono font-medium text-ink-secondary">
                          {formatTimeOfDay(alarm.time_of_day, timeFormat)}
                        </span>{" "}
                        · {describeRrule(alarm.rrule)}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={alarm.is_active}
                      aria-label={`Toggle ${alarm.title}`}
                      onClick={() => toggleAlarm(alarm.id)}
                      className={cn(
                        "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer",
                        alarm.is_active ? "bg-brand" : "bg-[#D9D4E8]"
                      )}
                    >
                      <span
                        className={cn(
                          "inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform mt-0.5",
                          alarm.is_active ? "translate-x-[22px]" : "translate-x-0.5"
                        )}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
