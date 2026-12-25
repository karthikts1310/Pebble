"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckSquare,
  FileText,
  FolderKanban,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { RecurrenceControl } from "@/components/todos/RecurrenceControl";
import { ReminderControl } from "@/components/todos/ReminderControl";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  extractDateAndTimeInputs,
  getDateInputOffset,
  TODO_PRIORITY_META,
} from "@/lib/todos";
import { buildDateTimeIso, cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type { ReminderType, Todo } from "@/types/database";

export interface TodoEditorModalProps {
  open: boolean;
  onClose: () => void;
  todo?: Todo | null;
  mode?: "create" | "edit" | "promote";
  initialTitle?: string;
  initialDate?: string;
  initialGroupId?: string | null;
  initialNotePageId?: string | null;
  initialNotePageTitle?: string;
}

export function TodoEditorModal({
  open,
  onClose,
  todo = null,
  mode,
  initialTitle = "",
  initialDate,
  initialGroupId = null,
  initialNotePageId = null,
  initialNotePageTitle,
}: TodoEditorModalProps) {
  if (!open) return null;
  const resolvedMode = mode ?? (todo ? "edit" : "create");
  return (
    <TodoEditorDialog
      key={todo?.id ?? `${resolvedMode}:${initialNotePageId ?? initialGroupId ?? "new"}`}
      onClose={onClose}
      todo={todo}
      mode={resolvedMode}
      initialTitle={initialTitle}
      initialDate={initialDate}
      initialGroupId={initialGroupId}
      initialNotePageId={initialNotePageId}
      initialNotePageTitle={initialNotePageTitle}
    />
  );
}

function TodoEditorDialog({
  onClose,
  todo,
  mode,
  initialTitle,
  initialDate,
  initialGroupId,
  initialNotePageId,
  initialNotePageTitle,
}: {
  onClose: () => void;
  todo: Todo | null;
  mode: "create" | "edit" | "promote";
  initialTitle: string;
  initialDate?: string;
  initialGroupId: string | null;
  initialNotePageId: string | null;
  initialNotePageTitle?: string;
}) {
  const profile = useWorkspaceStore((s) => s.profile);
  const notes = useWorkspaceStore((s) => s.notes);
  const notePages = useWorkspaceStore((s) => s.notePages);
  const todoGroups = useWorkspaceStore((s) => s.todoGroups);
  const createTodo = useWorkspaceStore((s) => s.createTodo);
  const updateTodo = useWorkspaceStore((s) => s.updateTodo);
  const deleteTodo = useWorkspaceStore((s) => s.deleteTodo);

  const tz = profile?.timezone || undefined;
  const initialSchedule = useMemo(() => {
    if (todo) {
      return extractDateAndTimeInputs(todo.due_at, todo.has_time, tz);
    }
    return {
      date: initialDate !== undefined ? initialDate : getDateInputOffset(0, tz),
      time: "",
    };
  }, [todo, initialDate, tz]);

  const [title, setTitle] = useState(todo ? todo.title : initialTitle.trim());
  const [details, setDetails] = useState(todo ? todo.details : "");
  const [date, setDate] = useState(initialSchedule.date);
  const [time, setTime] = useState(initialSchedule.time);
  const [priority, setPriority] = useState(todo ? todo.priority : mode === "promote" ? 1 : 0);
  const [rrule, setRrule] = useState<string | null>(todo ? todo.rrule : null);
  const [groupId, setGroupId] = useState<string | null>(
    todo ? todo.group_id : initialGroupId
  );
  const [reminderType, setReminderType] = useState<ReminderType>(
    todo ? ((todo.reminder_type as ReminderType) || "none") : "none"
  );
  const [offsetMins, setOffsetMins] = useState(todo ? todo.reminder_offset_mins : 0);
  const [notePageId, setNotePageId] = useState<string | null>(
    todo ? todo.note_page_id : initialNotePageId
  );
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 640) {
      titleInputRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirmDeleteOpen) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, confirmDeleteOpen]);

  const notePageOptions = useMemo(() => {
    const noteMap = new Map(notes.map((n) => [n.id, n]));
    return notePages
      .map((page) => {
        const parent = noteMap.get(page.note_id);
        if (!parent) return null;
        return {
          pageId: page.id,
          label: `${parent.title.trim() || "Untitled"} / ${page.title.trim() || "Untitled Page"}`,
        };
      })
      .filter((x): x is { pageId: string; label: string } => Boolean(x));
  }, [notes, notePages]);

  const todayStr = getDateInputOffset(0, tz);
  const tomorrowStr = getDateInputOffset(1, tz);
  const nextWeekStr = getDateInputOffset(7, tz);

  const handleRruleChange = (nextRrule: string | null) => {
    setRrule(nextRrule);
    if (nextRrule && !date) {
      setDate(todayStr);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;

    const effectiveDate = date || (rrule ? todayStr : "");
    const dueAt = effectiveDate ? buildDateTimeIso(effectiveDate, time || undefined) : null;
    const hasTime = Boolean(effectiveDate && time);
    const resolvedReminder: ReminderType = dueAt ? reminderType : "none";
    const resolvedOffset = resolvedReminder === "none" ? 0 : offsetMins;

    if (mode === "edit" && todo) {
      updateTodo(todo.id, {
        title: clean,
        details: details.trim(),
        due_at: dueAt,
        has_time: hasTime,
        priority,
        group_id: groupId,
        rrule,
        note_page_id: notePageId,
        reminder_type: resolvedReminder,
        reminder_offset_mins: resolvedOffset,
      });
      toast.success("Task updated");
      onClose();
      return;
    }

    createTodo({
      title: clean,
      details: details.trim(),
      dueAt,
      hasTime,
      priority,
      groupId,
      rrule,
      notePageId,
      reminderType: resolvedReminder,
      reminderOffsetMins: resolvedOffset,
    });

    if (mode === "promote" && initialNotePageTitle) {
      toast.success(`Added to To-Do · linked to "${initialNotePageTitle}"`);
    } else {
      toast.success("Task added");
    }
    onClose();
  };

  const handleConfirmDelete = () => {
    if (!todo) return;
    deleteTodo(todo.id);
    setConfirmDeleteOpen(false);
    onClose();
    toast.success(`Deleted "${todo.title}"`);
  };

  const heading =
    mode === "edit"
      ? "Edit Task"
      : mode === "promote"
      ? "Promote to To-Do"
      : "New Task";

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14121F]/35 backdrop-blur-[2px] pt-[var(--pebble-safe-top)] sm:p-4"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={heading}
      >
        <div
          className="w-full sm:max-w-[520px] max-h-[90dvh] flex flex-col rounded-t-[22px] sm:rounded-[20px] border border-hairline bg-surface shadow-pebble overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6 border-b border-hairline/70 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-selected text-brand">
                <CheckSquare className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 className="font-heading text-[17px] font-bold text-ink leading-tight">
                  {heading}
                </h2>
                {mode === "promote" && initialNotePageTitle ? (
                  <p className="truncate text-[12px] text-ink-muted">
                    Linked to page:{" "}
                    <span className="font-medium text-ink-secondary">{initialNotePageTitle}</span>
                  </p>
                ) : (
                  <p className="text-[12px] text-ink-muted">
                    Set schedule, recurrence, priority, and reminder preferences.
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="todo-editor-title"
                  className="block font-heading text-[12.5px] font-semibold text-ink"
                >
                  Task title
                </label>
                <input
                  ref={titleInputRef}
                  id="todo-editor-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Send finalized project proposal"
                  className="h-10 w-full rounded-[10px] border border-hairline bg-canvas px-3.5 text-[14px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="todo-editor-details"
                  className="block font-heading text-[12.5px] font-semibold text-ink"
                >
                  Details (optional)
                </label>
                <textarea
                  id="todo-editor-details"
                  rows={3}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Add notes, links, or checklist context..."
                  className="w-full resize-y min-h-[84px] max-h-[260px] rounded-[10px] border border-hairline bg-canvas px-3.5 py-2 text-[13.5px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
              </div>

              {/* Schedule: Quick date presets + Date & optional Time */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { label: "Today", value: todayStr },
                    { label: "Tomorrow", value: tomorrowStr },
                    { label: "Next Week", value: nextWeekStr },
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
                          setRrule(null);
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <label
                        htmlFor="todo-editor-date"
                        className="block text-[11.5px] font-semibold text-ink-secondary"
                      >
                        Due date
                      </label>
                      <input
                        id="todo-editor-date"
                        type="date"
                        value={date}
                        onChange={(e) => {
                          setDate(e.target.value);
                          if (!e.target.value) {
                            setTime("");
                            setReminderType("none");
                            setRrule(null);
                          }
                        }}
                        className="h-10 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <label
                        htmlFor="todo-editor-time"
                        className="block text-[11.5px] font-semibold text-ink-secondary"
                      >
                        Due time (optional)
                      </label>
                      <div className="relative flex items-center">
                        <input
                          id="todo-editor-time"
                          type="time"
                          value={time}
                          onChange={(e) => setTime(e.target.value)}
                          className="h-10 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 pr-8 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                        />
                        {time && (
                          <button
                            type="button"
                            onClick={() => setTime("")}
                            aria-label="Clear time"
                            title="Clear time"
                            className="absolute right-2 inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Priority */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-heading text-[12px] font-semibold text-ink-secondary mr-1">
                  Priority:
                </span>
                {[0, 1, 2, 3].map((pVal) => {
                  const meta = TODO_PRIORITY_META[pVal];
                  const active = priority === pVal;
                  return (
                    <button
                      key={pVal}
                      type="button"
                      onClick={() => setPriority(pVal)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer",
                        active
                          ? "shadow-xs"
                          : "border-transparent bg-subtle text-ink-secondary hover:text-ink"
                      )}
                      style={
                        active
                          ? {
                              backgroundColor: pVal === 0 ? "#ECE5FE" : meta.bg,
                              color: pVal === 0 ? "#580CF1" : meta.color,
                              borderColor: pVal === 0 ? "#CEBAFC" : meta.border,
                            }
                          : undefined
                      }
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>

              {/* Recurring Task */}
              <RecurrenceControl value={rrule} onChange={handleRruleChange} />

              {/* Reminder Mode */}
              {date && (
                <ReminderControl
                  reminderType={reminderType}
                  offsetMins={offsetMins}
                  dateStr={date}
                  timeStr={time}
                  onChangeType={setReminderType}
                  onChangeOffset={setOffsetMins}
                />
              )}

              {/* Task Group */}
              {todoGroups.length > 0 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="todo-editor-group"
                    className="flex items-center gap-1.5 font-heading text-[12px] font-semibold text-ink-secondary"
                  >
                    <FolderKanban className="h-3.5 w-3.5" />
                    Group / Section
                  </label>
                  <select
                    id="todo-editor-group"
                    value={groupId ?? ""}
                    onChange={(e) => setGroupId(e.target.value || null)}
                    className="h-9 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[13px] text-ink focus:border-brand focus:outline-none"
                  >
                    <option value="">General (Ungrouped)</option>
                    {todoGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Optional Note Linker */}
              {mode !== "promote" && notePageOptions.length > 0 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="todo-editor-note"
                    className="flex items-center gap-1.5 font-heading text-[12px] font-semibold text-ink-secondary"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Link to Note Page (optional)
                  </label>
                  <select
                    id="todo-editor-note"
                    value={notePageId ?? ""}
                    onChange={(e) => setNotePageId(e.target.value || null)}
                    className="h-9 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[13px] text-ink focus:border-brand focus:outline-none"
                  >
                    <option value="">No linked note</option>
                    {notePageOptions.map((opt) => (
                      <option key={opt.pageId} value={opt.pageId}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="flex items-center justify-between gap-2 px-5 py-3.5 sm:px-6 border-t border-hairline bg-surface shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
              {mode === "edit" && todo ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[9px] px-2.5 text-[13px] font-semibold text-[#E11D48] hover:bg-[#FFF1F2] transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={!title.trim()}>
                  {mode === "edit"
                    ? "Save Changes"
                    : mode === "promote"
                    ? "Add to To-Do"
                    : "Create Task"}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete this task?"
        description={
          todo
            ? `Are you sure you want to delete "${todo.title}"? This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete task"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
