"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import {
  AlarmClock,
  Bell,
  Calendar,
  CalendarClock,
  Check,
  FileText,
  GripVertical,
  MoreVertical,
  Pencil,
  Repeat,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { noteHref } from "@/lib/routes";
import {
  formatCompactDueDate,
  formatReminderOffsetLabel,
  getDateInputOffset,
  getTodoAccentColor,
  getTodoBucket,
  resolveLinkedNoteInfo,
  TODO_BUCKET_META,
  TODO_PRIORITY_META,
  triggerTodoCompletionFeedback,
} from "@/lib/todos";
import {
  buildDateTimeIso,
  cn,
  describeRrule,
  formatDateByPref,
  formatRelativeTime,
  formatTimeByPref,
} from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type { DateFormatOption, TimeFormatOption, Todo } from "@/types/database";

interface TodoItemRowProps {
  todo: Todo;
  variant?: "list" | "grid";
  timestampField?: "updated_at" | "created_at";
  showBucketLabel?: boolean;
  showGroupLabel?: boolean;
  compact?: boolean;
  draggable?: boolean;
  isDragging?: boolean;
  onDragStart?: (e: React.DragEvent, todo: Todo) => void;
  onDragEnd?: () => void;
  onEdit: (todo: Todo) => void;
}

export function TodoItemRow({
  todo,
  variant = "list",
  timestampField = "updated_at",
  showBucketLabel = false,
  showGroupLabel = false,
  compact = false,
  draggable = false,
  isDragging = false,
  onDragStart,
  onDragEnd,
  onEdit,
}: TodoItemRowProps) {
  const profile = useWorkspaceStore((s) => s.profile);
  const notes = useWorkspaceStore((s) => s.notes);
  const notePages = useWorkspaceStore((s) => s.notePages);
  const todoGroups = useWorkspaceStore((s) => s.todoGroups);
  const toggleTodo = useWorkspaceStore((s) => s.toggleTodo);
  const updateTodo = useWorkspaceStore((s) => s.updateTodo);
  const deleteTodo = useWorkspaceStore((s) => s.deleteTodo);

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [reschedulePos, setReschedulePos] = useState<{
    top?: number;
    bottom?: number;
    right: number;
    maxHeight: number;
  } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [swipeX, setSwipeX] = useState(0);

  const rescheduleBtnRef = useRef<HTMLButtonElement | null>(null);
  const rescheduleMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; swiping: boolean } | null>(null);

  const tz = profile?.timezone || undefined;
  const datePref = (profile?.date_format ?? "MMM D, YYYY") as DateFormatOption;
  const timePref = (profile?.time_format ?? "12h") as TimeFormatOption;
  const soundEnabled = profile?.sound_enabled ?? true;
  const vibrationEnabled = profile?.vibration_enabled ?? true;

  const bucket = getTodoBucket(todo, new Date(), tz);
  const bucketMeta = TODO_BUCKET_META[bucket];
  const priorityMeta = todo.priority > 0 ? TODO_PRIORITY_META[todo.priority] : null;
  const linkedNote = resolveLinkedNoteInfo(todo.note_page_id, notePages, notes);
  const assignedGroup = todo.group_id
    ? todoGroups.find((g) => g.id === todo.group_id) ?? null
    : null;
  const isOverdue = bucket === "overdue";
  const accent = getTodoAccentColor(todo, bucket);

  const activeIso = todo[timestampField];
  const datePrefix = timestampField === "created_at" ? "Created" : "Updated";
  const exactTimestamp = `${formatDateByPref(activeIso, datePref, tz)}, ${formatTimeByPref(
    activeIso,
    timePref,
    tz
  )}`;

  const computeReschedulePos = () => {
    const btn = rescheduleBtnRef.current;
    if (!btn) return null;
    const rect = btn.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 260 && spaceAbove > spaceBelow;
    const right = Math.max(12, window.innerWidth - rect.right);

    if (openUpward) {
      return {
        bottom: window.innerHeight - rect.top + 6,
        right,
        maxHeight: Math.max(140, Math.min(340, spaceAbove)),
      };
    }
    return {
      top: rect.bottom + 6,
      right,
      maxHeight: Math.max(140, Math.min(340, spaceBelow)),
    };
  };

  useEffect(() => {
    if (!rescheduleOpen) return;

    const updatePosition = () => {
      const next = computeReschedulePos();
      if (next) setReschedulePos(next);
    };

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [rescheduleOpen]);

  useEffect(() => {
    if (!rescheduleOpen && !mobileMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const clickedReschedule =
        (rescheduleBtnRef.current && rescheduleBtnRef.current.contains(target)) ||
        (rescheduleMenuRef.current && rescheduleMenuRef.current.contains(target));
      if (!clickedReschedule) {
        setRescheduleOpen(false);
      }
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(target)) {
        setMobileMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setRescheduleOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [rescheduleOpen, mobileMenuOpen]);

  const handleToggle = () => {
    const markingComplete = !todo.is_completed;
    if (markingComplete) {
      triggerTodoCompletionFeedback(soundEnabled, vibrationEnabled);
    }
    const nextOccurrence = toggleTodo(todo.id);
    if (markingComplete) {
      if (nextOccurrence && nextOccurrence.due_at) {
        toast.success(
          `Task marked complete · Next due ${formatCompactDueDate(nextOccurrence.due_at, datePref, tz)}`
        );
      } else {
        toast.success("Task marked complete");
      }
    }
  };

  const handleConfirmDelete = () => {
    deleteTodo(todo.id);
    setConfirmDeleteOpen(false);
    toast.success(`Deleted "${todo.title}"`);
  };

  const handleQuickReschedule = (daysOffset: number | null, label: string) => {
    setRescheduleOpen(false);
    setMobileMenuOpen(false);
    if (daysOffset === null) {
      updateTodo(todo.id, {
        due_at: null,
        has_time: false,
        reminder_type: "none",
        reminder_offset_mins: 0,
      });
      toast.success("Moved to Anytime");
      return;
    }

    const nextDate = getDateInputOffset(daysOffset, tz);
    let timeStr: string | undefined;
    if (todo.due_at && todo.has_time) {
      const existing = new Date(todo.due_at);
      timeStr = `${String(existing.getHours()).padStart(2, "0")}:${String(
        existing.getMinutes()
      ).padStart(2, "0")}`;
    }
    updateTodo(todo.id, {
      due_at: buildDateTimeIso(nextDate, timeStr),
    });
    toast.success(`Rescheduled to ${label}`);
  };

  const handleMoveToGroup = (groupId: string | null, groupName: string) => {
    setRescheduleOpen(false);
    setMobileMenuOpen(false);
    updateTodo(todo.id, { group_id: groupId });
    toast.success(`Moved to ${groupName}`);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY, swiping: false };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    const t = e.touches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = Math.abs(t.clientY - start.y);
    if (!start.swiping) {
      if (dx > 12 && dx > dy * 1.4) {
        start.swiping = true;
      } else if (dy > 12) {
        touchStartRef.current = null;
        return;
      }
    }
    if (start.swiping) {
      setSwipeX(Math.max(0, Math.min(dx, 92)));
    }
  };

  const onTouchEnd = () => {
    if (swipeX >= 68) {
      handleToggle();
    }
    setSwipeX(0);
    touchStartRef.current = null;
  };

  const dueDisplay = todo.due_at
    ? [
        formatCompactDueDate(todo.due_at, datePref, tz),
        todo.has_time ? formatTimeByPref(todo.due_at, timePref, tz) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  const dueLabelWithHint = dueDisplay ? `Due: ${dueDisplay}` : null;

  const checkboxNode = (
    <motion.button
      type="button"
      whileTap={{ scale: 0.86 }}
      onClick={(e) => {
        e.stopPropagation();
        handleToggle();
      }}
      aria-label={
        todo.is_completed ? `Mark "${todo.title}" incomplete` : `Complete "${todo.title}"`
      }
      className={cn(
        "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border-[1.5px] transition-colors cursor-pointer",
        todo.is_completed
          ? "border-[#12B76A] bg-[#12B76A] text-white"
          : "border-border-strong bg-surface hover:border-brand"
      )}
    >
      {todo.is_completed && (
        <motion.span
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 520, damping: 24 }}
        >
          <Check className="h-3 w-3 stroke-[3]" />
        </motion.span>
      )}
    </motion.button>
  );

  const renderMoveMenuItems = () => (
    <>
      {!todo.is_completed && (
        <>
          <p className="px-2.5 pt-1 pb-0.5 font-heading text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
            Reschedule
          </p>
          <button
            type="button"
            role="menuitem"
            onClick={() => handleQuickReschedule(0, "Today")}
            className="flex w-full items-center rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-medium text-ink hover:bg-subtle cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => handleQuickReschedule(1, "Tomorrow")}
            className="flex w-full items-center rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-medium text-ink hover:bg-subtle cursor-pointer"
          >
            Tomorrow
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => handleQuickReschedule(7, "Next Week")}
            className="flex w-full items-center rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-medium text-ink hover:bg-subtle cursor-pointer"
          >
            Next Week
          </button>
          {todo.due_at && (
            <button
              type="button"
              role="menuitem"
              onClick={() => handleQuickReschedule(null, "Anytime")}
              className="flex w-full items-center rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-medium text-ink-secondary hover:bg-subtle cursor-pointer"
            >
              No due date
            </button>
          )}
        </>
      )}

      {todoGroups.length > 0 && (
        <>
          {!todo.is_completed && <div className="my-1 border-t border-hairline" />}
          <p className="px-2.5 pt-1 pb-0.5 font-heading text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
            Move to group
          </p>
          <button
            type="button"
            role="menuitem"
            onClick={() => handleMoveToGroup(null, "General")}
            className={cn(
              "flex w-full items-center justify-between rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-medium hover:bg-subtle cursor-pointer",
              !todo.group_id ? "bg-selected text-brand" : "text-ink"
            )}
          >
            <span>General</span>
            {!todo.group_id && <Check className="h-3 w-3" />}
          </button>
          {todoGroups.map((g) => (
            <button
              key={g.id}
              type="button"
              role="menuitem"
              onClick={() => handleMoveToGroup(g.id, g.name)}
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-[12.5px] font-medium hover:bg-subtle cursor-pointer",
                todo.group_id === g.id ? "bg-selected text-brand" : "text-ink"
              )}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: g.color }}
                />
                <span className="truncate">{g.name}</span>
              </span>
              {todo.group_id === g.id && <Check className="h-3 w-3 shrink-0" />}
            </button>
          ))}
        </>
      )}
    </>
  );

  const actionsNode = (
    <div className="flex items-center shrink-0">
      {/* Mobile single ⋮ overflow button (opens viewport-safe bottom sheet) */}
      <div className="relative sm:hidden">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMobileMenuOpen((v) => !v);
          }}
          aria-label="Task actions"
          aria-expanded={mobileMenuOpen}
          className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
        >
          <MoreVertical className="h-4 w-4" />
        </button>

        {mobileMenuOpen &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 z-50 flex items-end justify-center bg-[#14121F]/35 backdrop-blur-[2px] pt-[var(--pebble-safe-top)] sm:hidden"
              onClick={(e) => {
                e.stopPropagation();
                setMobileMenuOpen(false);
              }}
              role="dialog"
              aria-modal="true"
              aria-label={`Options for ${todo.title}`}
            >
              <div
                ref={mobileMenuRef}
                role="menu"
                onClick={(e) => e.stopPropagation()}
                className="w-full rounded-t-[22px] border-t border-hairline bg-surface shadow-pebble overflow-hidden flex flex-col max-h-[75dvh]"
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-hairline/70 shrink-0">
                  <p className="truncate font-heading text-[14.5px] font-bold text-ink">
                    {todo.title}
                  </p>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close options"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="overflow-y-auto overscroll-contain p-2 space-y-0.5 pb-[max(1rem,var(--pebble-safe-bottom))]">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onEdit(todo);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[14px] font-medium text-ink hover:bg-subtle cursor-pointer"
                  >
                    <Pencil className="h-4 w-4 text-ink-secondary" />
                    Edit task
                  </button>
                  {(!todo.is_completed || todoGroups.length > 0) && (
                    <>
                      <div className="my-1 border-t border-hairline" />
                      {renderMoveMenuItems()}
                    </>
                  )}
                  <div className="my-1 border-t border-hairline" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setConfirmDeleteOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[14px] font-medium text-[#E11D48] hover:bg-[#FFF1F2] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete task
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}
      </div>

      {/* Desktop hover-reveal icon bar */}
      <div
        className={cn(
          "hidden sm:flex items-center gap-0.5 transition-opacity",
          rescheduleOpen
            ? "opacity-100"
            : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
        )}
      >
        {(!todo.is_completed || todoGroups.length > 0) && (
          <div className="relative">
            <button
              ref={rescheduleBtnRef}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (rescheduleOpen) {
                  setRescheduleOpen(false);
                } else {
                  setReschedulePos(computeReschedulePos());
                  setRescheduleOpen(true);
                }
              }}
              aria-label="Reschedule or move task"
              aria-expanded={rescheduleOpen}
              title="Reschedule / Move"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-subtle hover:text-brand cursor-pointer"
            >
              <CalendarClock className="h-3.5 w-3.5" />
            </button>

            {rescheduleOpen &&
              reschedulePos &&
              typeof document !== "undefined" &&
              createPortal(
                <div
                  ref={rescheduleMenuRef}
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    position: "fixed",
                    top: reschedulePos.top,
                    bottom: reschedulePos.bottom,
                    right: reschedulePos.right,
                    maxHeight: reschedulePos.maxHeight,
                  }}
                  className="z-50 w-48 overflow-y-auto overscroll-contain rounded-[12px] border border-hairline bg-surface p-1 shadow-pebble space-y-0.5"
                >
                  {renderMoveMenuItems()}
                </div>,
                document.body
              )}
          </div>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit(todo);
          }}
          aria-label="Edit task"
          title="Edit"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setConfirmDeleteOpen(true);
          }}
          aria-label="Delete task"
          title="Delete"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-[#FFF1F2] hover:text-[#E11D48] cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  // Plain, clean inline metadata row (no bordered pills for due date, repeat, reminder, or group)
  const renderPlainMetadata = (includeDue: boolean, includePriorityInline = false) => {
    const showDue = includeDue && Boolean(dueLabelWithHint);
    const showReminder = Boolean(
      todo.due_at && todo.reminder_type !== "none" && !todo.is_completed
    );
    const showGroup = showGroupLabel && Boolean(assignedGroup);
    const showPriority = includePriorityInline && Boolean(priorityMeta);

    if (
      !showDue &&
      !showReminder &&
      !todo.rrule &&
      !linkedNote &&
      !showGroup &&
      !showPriority
    ) {
      return null;
    }

    return (
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] leading-snug">
        {showDue && dueLabelWithHint && (
          <span
            className={cn(
              "inline-flex items-center gap-1 whitespace-nowrap tabular-nums",
              isOverdue ? "font-semibold text-[#E11D48]" : "text-ink-secondary"
            )}
          >
            <Calendar className="h-3 w-3 shrink-0 opacity-80" />
            <span>{dueLabelWithHint}</span>
          </span>
        )}

        {showPriority && priorityMeta && (
          <span
            className="inline-flex items-center rounded-[6px] border px-1.5 py-0.5 font-heading text-[10.5px] font-semibold leading-none"
            style={{
              backgroundColor: priorityMeta.bg,
              color: priorityMeta.color,
              borderColor: priorityMeta.border,
            }}
          >
            {priorityMeta.shortLabel}
          </span>
        )}

        {todo.rrule && (
          <span className="inline-flex items-center gap-1 text-ink-muted">
            <Repeat className="h-3 w-3 shrink-0 text-brand" />
            <span>{describeRrule(todo.rrule)}</span>
          </span>
        )}

        {showReminder && (
          <span className="inline-flex items-center gap-1 text-ink-muted">
            {todo.reminder_type === "alarm" ? (
              <AlarmClock className="h-3 w-3 shrink-0 text-[#F59E0B]" />
            ) : (
              <Bell className="h-3 w-3 shrink-0 text-brand" />
            )}
            <span>
              {todo.reminder_type === "alarm" ? "Alarm" : "Push"}
              {todo.reminder_offset_mins > 0
                ? ` (${formatReminderOffsetLabel(todo.reminder_offset_mins)})`
                : ""}
            </span>
          </span>
        )}

        {showGroup && assignedGroup && (
          <span className="inline-flex items-center gap-1.5 text-ink-muted">
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: assignedGroup.color }}
            />
            <span className="max-w-[120px] truncate">{assignedGroup.name}</span>
          </span>
        )}

        {linkedNote && (
          <Link
            href={noteHref(linkedNote.noteId)}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-ink-secondary hover:text-brand hover:underline"
          >
            <FileText className="h-3 w-3 shrink-0" style={{ color: linkedNote.color }} />
            <span className="max-w-[140px] truncate">{linkedNote.noteTitle}</span>
          </Link>
        )}
      </div>
    );
  };

  const confirmDialog = (
    <ConfirmDialog
      open={confirmDeleteOpen}
      title="Delete this task?"
      description={`Are you sure you want to delete "${todo.title}"? This action cannot be undone.`}
      confirmLabel="Delete task"
      onConfirm={handleConfirmDelete}
      onCancel={() => setConfirmDeleteOpen(false)}
    />
  );

  if (variant === "grid") {
    const extraMeta = renderPlainMetadata(false, showBucketLabel);
    return (
      <>
        <div
          draggable={draggable}
          onDragStart={onDragStart ? (e) => onDragStart(e, todo) : undefined}
          onDragEnd={onDragEnd}
          onClick={() => onEdit(todo)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onEdit(todo);
            }
          }}
          className={cn(
            "group relative rounded-[18px] border border-hairline bg-surface p-5 transition-all hover:border-border-strong hover:shadow-soft cursor-pointer flex flex-col",
            isDragging && "opacity-45 scale-[0.98]"
          )}
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[18px]">
            <span
              aria-hidden="true"
              className="block h-[3px] w-full"
              style={{ backgroundColor: accent }}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {draggable && (
                <GripVertical
                  aria-hidden="true"
                  className="hidden sm:block h-4 w-4 shrink-0 text-ink-muted/60 cursor-grab active:cursor-grabbing"
                />
              )}
              {checkboxNode}
              {showBucketLabel ? (
                <span
                  className="inline-flex items-center rounded-[6px] border px-1.5 py-0.5 font-heading text-[10.5px] font-semibold leading-none"
                  style={{
                    backgroundColor: bucketMeta.bg,
                    color: bucketMeta.color,
                    borderColor: bucketMeta.border,
                  }}
                >
                  {bucketMeta.label}
                </span>
              ) : priorityMeta ? (
                <span
                  className="inline-flex items-center rounded-[6px] border px-1.5 py-0.5 font-heading text-[10.5px] font-semibold leading-none"
                  style={{
                    backgroundColor: priorityMeta.bg,
                    color: priorityMeta.color,
                    borderColor: priorityMeta.border,
                  }}
                >
                  {priorityMeta.label}
                </span>
              ) : null}
            </div>
            {actionsNode}
          </div>

          <h3
            className={cn(
              "mt-3.5 line-clamp-2 font-heading text-[16px] font-bold leading-snug",
              todo.is_completed ? "text-ink-muted line-through" : "text-ink"
            )}
          >
            {todo.title}
          </h3>

          <p className="mt-1.5 line-clamp-3 flex-1 text-[13.5px] leading-relaxed text-ink-secondary">
            {todo.details || "No extra details."}
          </p>

          {extraMeta && <div className="mt-3">{extraMeta}</div>}

          <div className="mt-4 flex items-end justify-between gap-2 pt-3 border-t border-hairline/70 text-[11.5px] text-ink-muted">
            <span
              className={cn(
                "font-mono tabular-nums truncate",
                isOverdue ? "font-semibold text-[#E11D48]" : "text-ink-secondary"
              )}
            >
              {dueLabelWithHint || "No due date"}
            </span>
            <div className="text-right leading-snug tabular-nums shrink-0">
              <p className="font-medium text-ink-secondary">
                {datePrefix} {formatRelativeTime(activeIso)}
              </p>
              <p className="text-[10.5px] text-ink-muted">{exactTimestamp}</p>
            </div>
          </div>
        </div>
        {confirmDialog}
      </>
    );
  }

  const listMeta = renderPlainMetadata(true, true);

  return (
    <>
      <div
        className={cn(
          "group/todo relative overflow-visible",
          isDragging && "opacity-45"
        )}
        draggable={draggable}
        onDragStart={onDragStart ? (e) => onDragStart(e, todo) : undefined}
        onDragEnd={onDragEnd}
      >
        {/* Subtle swipe reveal background on mobile */}
        {swipeX > 4 && (
          <div
            aria-hidden="true"
            className="absolute inset-0 flex items-center pl-4 bg-[#ECFDF3] text-[#047857] text-[12.5px] font-heading font-semibold group-first/todo:rounded-t-[17px] group-last/todo:rounded-b-[17px]"
          >
            <Check className="h-4 w-4 mr-1.5" />
            {todo.is_completed ? "Reopen" : "Complete"}
          </div>
        )}

        <div
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          style={swipeX > 0 ? { transform: `translateX(${swipeX}px)` } : undefined}
          className={cn(
            "group relative flex items-start gap-3 bg-surface transition-colors",
            compact
              ? "px-2.5 py-2.5 rounded-[12px] hover:bg-canvas"
              : "px-3.5 sm:px-4 py-3.5 hover:bg-canvas/70 group-first/todo:rounded-t-[17px] group-last/todo:rounded-b-[17px]",
            swipeX === 0 && "transition-transform duration-150"
          )}
        >
          {draggable && (
            <span
              aria-hidden="true"
              title="Drag to move to another group"
              className="hidden sm:inline-flex mt-1 shrink-0 text-ink-muted/60 hover:text-ink-secondary cursor-grab active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4" />
            </span>
          )}

          <div className="mt-0.5 shrink-0">{checkboxNode}</div>

          <div
            onClick={() => onEdit(todo)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onEdit(todo);
              }
            }}
            className="min-w-0 flex-1 cursor-pointer text-left"
          >
            <div className="flex flex-wrap items-center gap-2">
              <p
                className={cn(
                  "text-[14.5px] font-semibold leading-snug break-words",
                  todo.is_completed ? "text-ink-muted line-through font-medium" : "text-ink"
                )}
              >
                {todo.title}
              </p>
              {(showBucketLabel || isOverdue) && (
                <span
                  className="inline-flex items-center rounded-[6px] border px-1.5 py-0.5 font-heading text-[10.5px] font-semibold leading-none"
                  style={{
                    backgroundColor: bucketMeta.bg,
                    color: bucketMeta.color,
                    borderColor: bucketMeta.border,
                  }}
                >
                  {bucketMeta.label}
                </span>
              )}
            </div>

            {!compact && todo.details && (
              <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-relaxed text-ink-muted">
                {todo.details}
              </p>
            )}

            {listMeta && <div className="mt-1.5">{listMeta}</div>}
          </div>

          {!compact && (
            <div className="hidden md:block text-right shrink-0 leading-snug tabular-nums self-center">
              <p className="text-[12px] font-medium text-ink-secondary">
                {datePrefix} {formatRelativeTime(activeIso)}
              </p>
              <p className="text-[11px] text-ink-muted">{exactTimestamp}</p>
            </div>
          )}

          <div className="self-start sm:self-center">{actionsNode}</div>
        </div>
      </div>
      {confirmDialog}
    </>
  );
}
