"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react";
import { DayAgendaPanel } from "@/components/calendar/DayAgendaPanel";
import { EventEditorModal } from "@/components/calendar/EventEditorModal";
import { TodoEditorModal } from "@/components/todos/TodoEditorModal";
import { Button } from "@/components/ui/Button";
import {
  buildMonthGrid,
  type CalendarFilterType,
  doesEventOccurOnDateKey,
  doesTodoOccurOnDateKey,
  formatDayHeading,
  getEventColorMeta,
  getMonthFromDateKey,
  getWeekdayHeaders,
  isTodoOverdueForCalendar,
  isValidDateKey,
  loadCalendarPrefs,
  saveCalendarPrefs,
  shiftDateKey,
} from "@/lib/calendar";
import { cn, doesAlarmOccurOnDate, getLocalDateKey } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type { Alarm, CalendarEvent, DateFormatOption, Todo } from "@/types/database";

const FILTER_OPTIONS: Array<{ id: CalendarFilterType; label: string }> = [
  { id: "all", label: "All" },
  { id: "events", label: "Events" },
  { id: "tasks", label: "Tasks" },
  { id: "alarms", label: "Reminders" },
];

const MONTH_NAMES_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function CalendarPageInner() {
  const searchParams = useSearchParams();
  const userId = useWorkspaceStore((s) => s.userId);
  const hydrated = useWorkspaceStore((s) => s.hydrated);

  const rawDate = searchParams.get("date");
  const urlDate = isValidDateKey(rawDate) ? rawDate : null;
  const urlEventId = searchParams.get("eventId");

  if (!hydrated) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="flex items-center justify-between">
          <div className="h-9 w-56 rounded-[10px] bg-subtle" />
          <div className="h-9 w-36 rounded-[10px] bg-subtle" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 h-[520px] rounded-[18px] bg-surface border border-hairline" />
          <div className="hidden lg:block lg:col-span-4 h-[520px] rounded-[18px] bg-surface border border-hairline" />
        </div>
      </div>
    );
  }

  return (
    <CalendarView
      key={`${userId ?? "anon"}:${urlDate ?? ""}:${urlEventId ?? ""}`}
      userId={userId}
      urlDate={urlDate}
      urlEventId={urlEventId}
    />
  );
}

export default function CalendarPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-5 animate-pulse">
          <div className="h-9 w-56 rounded-[10px] bg-subtle" />
          <div className="h-[520px] rounded-[18px] bg-surface border border-hairline" />
        </div>
      }
    >
      <CalendarPageInner />
    </Suspense>
  );
}

interface DayCellItems {
  events: CalendarEvent[];
  pendingTodos: Todo[];
  completedTodos: Todo[];
  alarms: Alarm[];
  hasOverdue: boolean;
}

const EMPTY_DAY_ITEMS: DayCellItems = {
  events: [],
  pendingTodos: [],
  completedTodos: [],
  alarms: [],
  hasOverdue: false,
};

function CalendarView({
  userId,
  urlDate,
  urlEventId,
}: {
  userId: string | null;
  urlDate: string | null;
  urlEventId: string | null;
}) {
  const calendarEvents = useWorkspaceStore((s) => s.calendarEvents);
  const todos = useWorkspaceStore((s) => s.todos);
  const alarms = useWorkspaceStore((s) => s.alarms);
  const profile = useWorkspaceStore((s) => s.profile);

  const tz = profile?.timezone || undefined;
  const weekStart = profile?.week_start ?? 0;
  const datePref = (profile?.date_format ?? "MMM D, YYYY") as DateFormatOption;
  const todayKey = useMemo(() => getLocalDateKey(new Date(), tz), [tz]);

  const initialMatchedEvent = useMemo(
    () =>
      urlEventId
        ? calendarEvents.find((e) => e.id === urlEventId) ?? null
        : null,
    [calendarEvents, urlEventId]
  );

  const initialSelectedDate = useMemo(() => {
    if (urlDate) return urlDate;
    if (initialMatchedEvent) {
      const evtKey = getLocalDateKey(new Date(initialMatchedEvent.start_at), tz);
      if (isValidDateKey(evtKey)) return evtKey;
    }
    return todayKey;
  }, [urlDate, initialMatchedEvent, tz, todayKey]);

  const [prefs, setPrefs] = useState(() => loadCalendarPrefs(userId));
  const [selectedDateKey, setSelectedDateKey] = useState(initialSelectedDate);
  const [cursor, setCursor] = useState(() =>
    getMonthFromDateKey(initialSelectedDate)
  );
  const [mobileSheetOpen, setMobileSheetOpen] = useState(() =>
    Boolean(urlDate && !urlEventId)
  );
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);

  // Modals
  const [eventModalOpen, setEventModalOpen] = useState(() =>
    Boolean(initialMatchedEvent)
  );
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(
    () => initialMatchedEvent
  );
  const [taskModalOpen, setTaskModalOpen] = useState(false);

  const monthPickerRef = useRef<HTMLDivElement | null>(null);

  const updatePrefs = (patch: Partial<typeof prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveCalendarPrefs(userId, next);
      return next;
    });
  };

  useEffect(() => {
    if (!monthPickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        monthPickerRef.current &&
        !monthPickerRef.current.contains(e.target as Node)
      ) {
        setMonthPickerOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMonthPickerOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [monthPickerOpen]);

  useEffect(() => {
    if (!mobileSheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !eventModalOpen && !taskModalOpen) {
        setMobileSheetOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileSheetOpen, eventModalOpen, taskModalOpen]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const monthLabel = cursor.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  const weekdayHeaders = useMemo(() => getWeekdayHeaders(weekStart), [weekStart]);

  const gridDays = useMemo(
    () => buildMonthGrid(year, month, weekStart, todayKey),
    [year, month, weekStart, todayKey]
  );

  const showEvents = prefs.filter === "all" || prefs.filter === "events";
  const showTasks = prefs.filter === "all" || prefs.filter === "tasks";
  const showAlarms = prefs.filter === "all" || prefs.filter === "alarms";

  const cellItemsByDate = useMemo(() => {
    const map = new Map<string, DayCellItems>();
    const targetKeys = new Set(gridDays.map((g) => g.dateKey));
    targetKeys.add(selectedDateKey);

    for (const key of targetKeys) {
      map.set(key, {
        events: [],
        pendingTodos: [],
        completedTodos: [],
        alarms: [],
        hasOverdue: false,
      });
    }

    for (const evt of calendarEvents) {
      for (const key of targetKeys) {
        if (doesEventOccurOnDateKey(evt, key, tz)) {
          map.get(key)!.events.push(evt);
        }
      }
    }

    for (const todo of todos) {
      if (!todo.due_at) continue;
      for (const key of targetKeys) {
        if (doesTodoOccurOnDateKey(todo, key, tz)) {
          const entry = map.get(key)!;
          if (todo.is_completed) {
            entry.completedTodos.push(todo);
          } else {
            entry.pendingTodos.push(todo);
            if (isTodoOverdueForCalendar(todo, tz)) {
              entry.hasOverdue = true;
            }
          }
        }
      }
    }

    for (const cell of gridDays) {
      const entry = map.get(cell.dateKey)!;
      entry.alarms = alarms.filter((a) => doesAlarmOccurOnDate(a, cell.date, tz));
    }
    if (!gridDays.some((g) => g.dateKey === selectedDateKey)) {
      const [sy, sm, sd] = selectedDateKey.split("-").map((n) => Number.parseInt(n, 10));
      const d = new Date(sy, sm - 1, sd, 12, 0, 0);
      map.get(selectedDateKey)!.alarms = alarms.filter((a) =>
        doesAlarmOccurOnDate(a, d, tz)
      );
    }

    return map;
  }, [gridDays, selectedDateKey, calendarEvents, todos, alarms, tz]);

  const monthStats = useMemo(() => {
    let eventCount = 0;
    let taskCount = 0;
    for (const cell of gridDays) {
      if (!cell.inMonth) continue;
      const entry = cellItemsByDate.get(cell.dateKey);
      if (!entry) continue;
      eventCount += entry.events.length;
      taskCount += entry.pendingTodos.length;
    }
    return { eventCount, taskCount };
  }, [gridDays, cellItemsByDate]);

  const selectedDayItems = cellItemsByDate.get(selectedDateKey) ?? EMPTY_DAY_ITEMS;

  const selectedDayTodos = useMemo(
    () => [
      ...selectedDayItems.pendingTodos,
      ...selectedDayItems.completedTodos,
    ],
    [selectedDayItems]
  );

  const selectedHeading = useMemo(
    () => formatDayHeading(selectedDateKey, datePref),
    [selectedDateKey, datePref]
  );

  const clearUrlParams = () => {
    if (typeof window !== "undefined" && (urlDate || urlEventId)) {
      window.history.replaceState(null, "", "/calendar");
    }
  };

  const handleSelectDay = (dateKey: string, inMonth: boolean) => {
    setSelectedDateKey(dateKey);
    if (!inMonth) {
      setCursor(getMonthFromDateKey(dateKey));
    }
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileSheetOpen(true);
    }
  };

  const handleStepDay = (deltaDays: number) => {
    const nextKey = shiftDateKey(selectedDateKey, deltaDays);
    setSelectedDateKey(nextKey);
    const nextMonth = getMonthFromDateKey(nextKey);
    if (
      nextMonth.getFullYear() !== year ||
      nextMonth.getMonth() !== month
    ) {
      setCursor(nextMonth);
    }
  };

  const handleJumpToday = () => {
    setCursor(getMonthFromDateKey(todayKey));
    setSelectedDateKey(todayKey);
  };

  const handleOpenNewEvent = () => {
    setEditingEvent(null);
    setEventModalOpen(true);
  };

  const handleOpenEditEvent = (evt: CalendarEvent) => {
    setEditingEvent(evt);
    setEventModalOpen(true);
  };

  const monthNavControls = (compact = false) => (
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <Button
        size="sm"
        variant="secondary"
        onClick={handleJumpToday}
        className={compact ? "h-8 px-2 text-[11.5px]" : undefined}
      >
        Today
      </Button>
      <div className="inline-flex items-center rounded-[10px] border border-hairline bg-surface">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => setCursor(new Date(year, month - 1, 1))}
          className={cn(
            "inline-flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer",
            compact ? "h-8 w-7" : "h-9 w-9"
          )}
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => setCursor(new Date(year, month + 1, 1))}
          className={cn(
            "inline-flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer",
            compact ? "h-8 w-7" : "h-9 w-9"
          )}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {/* Month-Year Picker Trigger (full month name always visible, never truncated) */}
            <div className="relative shrink-0" ref={monthPickerRef}>
              <button
                type="button"
                onClick={() => setMonthPickerOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-[10px] px-1.5 sm:px-2 py-1 -ml-1.5 sm:-ml-2 font-heading text-[16.5px] sm:text-[23px] font-bold tracking-[-0.02em] text-ink whitespace-nowrap hover:bg-subtle transition-colors cursor-pointer"
              >
                <span>{monthLabel}</span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-ink-muted transition-transform",
                    monthPickerOpen && "rotate-180"
                  )}
                />
              </button>

              {monthPickerOpen && (
                <div className="absolute left-0 top-full z-30 mt-1.5 w-[256px] rounded-[16px] border border-hairline bg-surface p-3 shadow-pebble space-y-2.5">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      aria-label="Previous year"
                      onClick={() => setCursor(new Date(year - 1, month, 1))}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-secondary hover:bg-subtle hover:text-ink cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="font-heading text-[14px] font-bold text-ink tabular-nums">
                      {year}
                    </span>
                    <button
                      type="button"
                      aria-label="Next year"
                      onClick={() => setCursor(new Date(year + 1, month, 1))}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-secondary hover:bg-subtle hover:text-ink cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {MONTH_NAMES_SHORT.map((mName, mIdx) => {
                      const active = mIdx === month;
                      return (
                        <button
                          key={mName}
                          type="button"
                          onClick={() => {
                            setCursor(new Date(year, mIdx, 1));
                            setMonthPickerOpen(false);
                          }}
                          className={cn(
                            "rounded-[8px] py-1.5 font-heading text-[12.5px] font-semibold transition-colors cursor-pointer",
                            active
                              ? "bg-selected text-brand"
                              : "text-ink-secondary hover:bg-subtle hover:text-ink"
                          )}
                        >
                          {mName}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <span className="hidden xl:inline-flex items-center gap-1.5 rounded-full bg-surface border border-hairline px-3 py-1 text-[12px] font-medium text-ink-secondary tabular-nums shrink-0">
              <span>
                {monthStats.taskCount}{" "}
                {monthStats.taskCount === 1 ? "task" : "tasks"}
              </span>
              <span className="text-ink-muted">·</span>
              <span>
                {monthStats.eventCount}{" "}
                {monthStats.eventCount === 1 ? "event" : "events"}
              </span>
            </span>
          </div>

          <div className="md:hidden shrink-0">{monthNavControls(true)}</div>
        </div>

        <div className="flex items-center justify-between md:justify-end gap-2 shrink-0">
          <div className="hidden md:flex shrink-0">{monthNavControls(false)}</div>

          <div className="flex items-center gap-2 shrink-0">
            <Button variant="soft" size="sm" onClick={() => setTaskModalOpen(true)}>
              <Plus className="h-4 w-4" />
              New Task
            </Button>
            <Button size="sm" onClick={handleOpenNewEvent}>
              <Plus className="h-4 w-4" />
              New Event
            </Button>
          </div>
        </div>
      </div>

      {/* Filter & Display Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-[12px] border border-hairline bg-surface p-1">
          {FILTER_OPTIONS.map((opt) => {
            const active = prefs.filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updatePrefs({ filter: opt.id })}
                className={cn(
                  "rounded-[8px] px-3 py-1 font-heading text-[12px] font-semibold transition-colors cursor-pointer",
                  active
                    ? "bg-selected text-brand"
                    : "text-ink-secondary hover:bg-subtle hover:text-ink"
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => updatePrefs({ showCompleted: !prefs.showCompleted })}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-heading text-[12px] font-semibold transition-colors cursor-pointer",
            prefs.showCompleted
              ? "border-[#A7F3D0] bg-[#ECFDF3] text-[#047857]"
              : "border-hairline bg-surface text-ink-secondary hover:bg-subtle hover:text-ink"
          )}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Completed on grid
        </button>
      </div>

      {/* Main Split Layout: Month Grid (Left) + Desktop Day Panel (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Month Grid */}
        <div className="lg:col-span-8 rounded-[18px] border border-hairline bg-surface overflow-hidden shadow-xs">
          <div className="grid grid-cols-7 border-b border-hairline bg-canvas">
            {weekdayHeaders.map((w) => (
              <div
                key={w}
                className="py-2.5 text-center font-heading text-[11px] font-bold uppercase tracking-wider text-ink-secondary"
              >
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {gridDays.map((cell, idx) => {
              const items = cellItemsByDate.get(cell.dateKey)!;
              const isSelected = cell.dateKey === selectedDateKey;
              const isBottomLeft = idx === gridDays.length - 7;
              const isBottomRight = idx === gridDays.length - 1;

              const visibleEvents = showEvents ? items.events : [];
              const visibleTasks = showTasks
                ? prefs.showCompleted
                  ? [...items.pendingTodos, ...items.completedTodos]
                  : items.pendingTodos
                : [];
              const visibleAlarms = showAlarms ? items.alarms : [];

              // Build unified pill list for desktop cell (max 3 pills + "+N more")
              const pills: Array<{
                key: string;
                label: string;
                bg: string;
                color: string;
                strike?: boolean;
              }> = [];

              for (const evt of visibleEvents) {
                const c = getEventColorMeta(evt.color);
                pills.push({
                  key: `e:${evt.id}`,
                  label: evt.title,
                  bg: c.bg,
                  color: c.text,
                });
              }
              for (const todo of visibleTasks) {
                const overdue = isTodoOverdueForCalendar(todo, tz);
                pills.push({
                  key: `t:${todo.id}`,
                  label: todo.title,
                  bg: todo.is_completed
                    ? "#ECFDF3"
                    : overdue
                    ? "#FFF1F2"
                    : "#ECE5FE",
                  color: todo.is_completed
                    ? "#047857"
                    : overdue
                    ? "#E11D48"
                    : "#580CF1",
                  strike: todo.is_completed,
                });
              }
              for (const alarm of visibleAlarms) {
                pills.push({
                  key: `a:${alarm.id}`,
                  label: alarm.title,
                  bg: "#FFFBEB",
                  color: "#B45309",
                });
              }

              const shownPills = pills.slice(0, 3);
              const extraCount = pills.length - shownPills.length;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => handleSelectDay(cell.dateKey, cell.inMonth)}
                  aria-label={`Select ${cell.dateKey}`}
                  aria-pressed={isSelected}
                  className={cn(
                    "group relative flex flex-col items-stretch text-left min-h-[68px] sm:min-h-[104px] p-1.5 sm:p-2 border-r border-b border-hairline [&:nth-child(7n)]:border-r-0 [&:nth-last-child(-n+7)]:border-b-0 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand",
                    isBottomLeft && "rounded-bl-[17px]",
                    isBottomRight && "rounded-br-[17px]",
                    !cell.inMonth && !isSelected && "bg-canvas/55 text-ink-muted",
                    cell.inMonth && !isSelected && "hover:bg-canvas/70",
                    isSelected && "bg-selected/45 ring-2 ring-inset ring-brand z-10"
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={cn(
                        "inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-[12px] font-semibold tabular-nums transition-colors",
                        cell.isToday
                          ? "bg-brand text-white"
                          : isSelected
                          ? "bg-selected text-brand font-bold"
                          : cell.inMonth
                          ? "text-ink group-hover:bg-subtle"
                          : "text-ink-muted"
                      )}
                    >
                      {cell.dayNumber}
                    </span>

                    {items.hasOverdue && showTasks && (
                      <span
                        title="Has overdue task"
                        className="h-1.5 w-1.5 rounded-full bg-[#E11D48] shrink-0"
                      />
                    )}
                  </div>

                  {/* Desktop item pills */}
                  <div className="mt-1.5 space-y-0.5 hidden sm:block">
                    {shownPills.map((pill) => (
                      <div
                        key={pill.key}
                        className={cn(
                          "truncate rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-medium leading-tight",
                          pill.strike && "line-through opacity-75"
                        )}
                        style={{ backgroundColor: pill.bg, color: pill.color }}
                      >
                        {pill.label}
                      </div>
                    ))}
                    {extraCount > 0 && (
                      <div className="px-1 text-[10px] font-semibold text-ink-secondary tabular-nums">
                        +{extraCount} more
                      </div>
                    )}
                  </div>

                  {/* Mobile dot indicators */}
                  {pills.length > 0 && (
                    <div className="mt-auto pt-1 flex sm:hidden items-center gap-1 flex-wrap">
                      {visibleEvents.length > 0 && (
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            backgroundColor: getEventColorMeta(
                              visibleEvents[0].color
                            ).hex,
                          }}
                        />
                      )}
                      {visibleTasks.length > 0 && (
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            items.hasOverdue ? "bg-[#E11D48]" : "bg-brand"
                          )}
                        />
                      )}
                      {visibleAlarms.length > 0 && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
                      )}
                      {pills.length > 2 && (
                        <span className="font-mono text-[9.5px] font-bold text-ink-secondary tabular-nums leading-none">
                          {pills.length}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop Sticky Day Agenda Panel */}
        <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-[84px]">
          <DayAgendaPanel
            dateKey={selectedDateKey}
            todayKey={todayKey}
            events={showEvents ? selectedDayItems.events : []}
            todos={showTasks ? selectedDayTodos : []}
            alarms={selectedDayItems.alarms}
            showAlarms={showAlarms}
            onStepDay={handleStepDay}
            onAddEvent={handleOpenNewEvent}
            onAddTask={() => setTaskModalOpen(true)}
            onSelectEvent={handleOpenEditEvent}
            variant="panel"
          />
        </aside>
      </div>

      {/* Mobile / Tablet Quick Selected-Day Bar */}
      <div className="lg:hidden">
        <button
          type="button"
          onClick={() => setMobileSheetOpen(true)}
          className="flex w-full items-center justify-between gap-3 rounded-[16px] border border-hairline bg-surface px-4 py-3.5 text-left shadow-xs hover:border-border-strong transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-selected text-brand">
              <CalendarDays className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-heading text-[14px] font-bold text-ink">
                {selectedHeading.weekday}, {selectedHeading.formatted}
              </p>
              <p className="mt-0.5 text-[12px] text-ink-secondary tabular-nums">
                {selectedDayItems.events.length}{" "}
                {selectedDayItems.events.length === 1 ? "event" : "events"} ·{" "}
                {selectedDayItems.pendingTodos.length}{" "}
                {selectedDayItems.pendingTodos.length === 1 ? "task" : "tasks"}
                {showAlarms && selectedDayItems.alarms.length > 0
                  ? ` · ${selectedDayItems.alarms.length} ${
                      selectedDayItems.alarms.length === 1 ? "reminder" : "reminders"
                    }`
                  : ""}
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full bg-selected px-3 py-1 font-heading text-[12px] font-semibold text-brand">
            View day
          </span>
        </button>
      </div>

      {/* Mobile / Tablet Day Agenda Bottom Sheet */}
      {mobileSheetOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-[#14121F]/35 backdrop-blur-[2px] pt-[var(--pebble-safe-top)] lg:hidden"
          onClick={() => setMobileSheetOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Day agenda"
        >
          <div
            className="w-full max-w-[600px] h-[78dvh] flex flex-col rounded-t-[22px] border border-hairline bg-surface shadow-pebble overflow-hidden pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <DayAgendaPanel
              dateKey={selectedDateKey}
              todayKey={todayKey}
              events={showEvents ? selectedDayItems.events : []}
              todos={showTasks ? selectedDayTodos : []}
              alarms={selectedDayItems.alarms}
              showAlarms={showAlarms}
              onStepDay={handleStepDay}
              onAddEvent={handleOpenNewEvent}
              onAddTask={() => setTaskModalOpen(true)}
              onSelectEvent={handleOpenEditEvent}
              onClose={() => setMobileSheetOpen(false)}
              variant="sheet"
            />
          </div>
        </div>
      )}

      {/* Event Create / Edit Modal */}
      <EventEditorModal
        open={eventModalOpen}
        event={editingEvent}
        initialDate={editingEvent ? undefined : selectedDateKey}
        onClose={() => {
          setEventModalOpen(false);
          setEditingEvent(null);
          clearUrlParams();
        }}
      />

      {/* Task Create Modal (prefilled with selected calendar date) */}
      <TodoEditorModal
        open={taskModalOpen}
        mode="create"
        initialDate={selectedDateKey}
        onClose={() => setTaskModalOpen(false)}
      />
    </div>
  );
}
