"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlarmClock,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bell,
  BellOff,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Flag,
  FolderKanban,
  FolderPlus,
  LayoutGrid,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { TodoEditorModal } from "@/components/todos/TodoEditorModal";
import { TodoItemRow } from "@/components/todos/TodoItemRow";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  DUE_FILTER_LABELS,
  getDateInputOffset,
  getTodoBucket,
  loadTodosPrefs,
  matchesDueFilter,
  resolveLinkedNoteInfo,
  saveTodosPrefs,
  sortTodos,
  TODO_BUCKET_META,
  TODO_GROUP_COLORS,
  TODO_PRIORITY_META,
  type TodoBucket,
  type TodoDueFilter,
  type TodoFilterKey,
  type TodoGroupBy,
  type TodoSortDirection,
  type TodoSortField,
  type TodosPagePrefs,
  type TodoViewMode,
} from "@/lib/todos";
import { buildDateTimeIso, cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type { ReminderType, Todo, TodoGroup } from "@/types/database";

const VALID_FILTERS: TodoFilterKey[] = [
  "all",
  "today",
  "upcoming",
  "anytime",
  "overdue",
  "completed",
];

function normalizeFilter(raw: string | undefined): TodoFilterKey | null {
  if (raw && VALID_FILTERS.includes(raw as TodoFilterKey)) {
    return raw as TodoFilterKey;
  }
  return null;
}

interface TodosPageClientProps {
  initialFilter?: string;
  initialQ?: string;
}

export function TodosPageClient({ initialFilter, initialQ = "" }: TodosPageClientProps) {
  const userId = useWorkspaceStore((s) => s.userId);
  const hydrated = useWorkspaceStore((s) => s.hydrated);
  const urlFilter = normalizeFilter(initialFilter);

  if (!hydrated) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-9 w-48 rounded-[10px] bg-subtle" />
        <div className="h-10 w-full max-w-md rounded-[10px] bg-surface border border-hairline" />
        <div className="h-44 rounded-[18px] bg-surface border border-hairline" />
      </div>
    );
  }

  return (
    <TodosView
      key={`${userId ?? "anon"}:${urlFilter ?? ""}:${initialQ}`}
      userId={userId}
      urlFilter={urlFilter}
      initialQuery={initialQ}
    />
  );
}

interface GroupSection {
  id: string;
  title: string;
  color: string;
  items: Todo[];
  customGroup?: TodoGroup;
}

function TodosView({
  userId,
  urlFilter,
  initialQuery,
}: {
  userId: string | null;
  urlFilter: TodoFilterKey | null;
  initialQuery: string;
}) {
  const todos = useWorkspaceStore((s) => s.todos);
  const todoGroups = useWorkspaceStore((s) => s.todoGroups);
  const notes = useWorkspaceStore((s) => s.notes);
  const notePages = useWorkspaceStore((s) => s.notePages);
  const profile = useWorkspaceStore((s) => s.profile);
  const createTodo = useWorkspaceStore((s) => s.createTodo);
  const updateTodo = useWorkspaceStore((s) => s.updateTodo);
  const createTodoGroup = useWorkspaceStore((s) => s.createTodoGroup);
  const deleteTodoGroup = useWorkspaceStore((s) => s.deleteTodoGroup);
  const clearCompletedTodos = useWorkspaceStore((s) => s.clearCompletedTodos);

  const savedInitial = useMemo(() => loadTodosPrefs(userId), [userId]);

  const [prefs, setPrefs] = useState<TodosPagePrefs>(() => ({
    ...savedInitial,
    filter: urlFilter ?? savedInitial.filter,
  }));

  const activeFilter = prefs.filter;
  const { dueFilter, priorityFilter, sortField, sortDir, view, groupBy } = prefs;

  const updatePrefs = (patch: Partial<TodosPagePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveTodosPrefs(userId, next);
      return next;
    });
  };

  const [query, setQuery] = useState(initialQuery);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [dueMenuOpen, setDueMenuOpen] = useState(false);
  const [priorityMenuOpen, setPriorityMenuOpen] = useState(false);
  const [groupMenuOpen, setGroupMenuOpen] = useState(false);

  // Create group dialog
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupColor, setNewGroupColor] = useState(TODO_GROUP_COLORS[0]);

  // Confirmation dialogs
  const [confirmClearCompleted, setConfirmClearCompleted] = useState(false);
  const [groupToDelete, setGroupToDelete] = useState<TodoGroup | null>(null);

  // Drag & drop state
  const [draggingTodo, setDraggingTodo] = useState<Todo | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  // Sleek collapsible inline quick-add state
  const [inlineTitle, setInlineTitle] = useState("");
  const [inlineExpanded, setInlineExpanded] = useState(false);
  const [inlinePreset, setInlinePreset] = useState<"today" | "tomorrow" | "none">(() =>
    activeFilter === "upcoming"
      ? "tomorrow"
      : activeFilter === "anytime"
      ? "none"
      : "today"
  );
  const [inlinePriority, setInlinePriority] = useState(0);
  const [inlineReminder, setInlineReminder] = useState<ReminderType>("none");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTodo, setEditingTodo] = useState<Todo | null>(null);
  const [modalInitialTitle, setModalInitialTitle] = useState("");
  const [modalInitialGroupId, setModalInitialGroupId] = useState<string | null>(null);

  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const dueMenuRef = useRef<HTMLDivElement | null>(null);
  const priorityMenuRef = useRef<HTMLDivElement | null>(null);
  const groupMenuRef = useRef<HTMLDivElement | null>(null);
  const inlineFormRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (!sortMenuOpen && !dueMenuOpen && !priorityMenuOpen && !groupMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (sortMenuRef.current && !sortMenuRef.current.contains(target)) setSortMenuOpen(false);
      if (dueMenuRef.current && !dueMenuRef.current.contains(target)) setDueMenuOpen(false);
      if (priorityMenuRef.current && !priorityMenuRef.current.contains(target))
        setPriorityMenuOpen(false);
      if (groupMenuRef.current && !groupMenuRef.current.contains(target)) setGroupMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSortMenuOpen(false);
        setDueMenuOpen(false);
        setPriorityMenuOpen(false);
        setGroupMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [sortMenuOpen, dueMenuOpen, priorityMenuOpen, groupMenuOpen]);

  useEffect(() => {
    if (!inlineExpanded) return;
    const onDown = (e: MouseEvent) => {
      if (
        inlineFormRef.current &&
        !inlineFormRef.current.contains(e.target as Node) &&
        !inlineTitle.trim()
      ) {
        setInlineExpanded(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [inlineExpanded, inlineTitle]);

  const tz = profile?.timezone || undefined;
  const today = useMemo(() => new Date(), []);

  const syncUrlParams = (nextFilter: TodoFilterKey, nextQ: string) => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams();
    if (nextFilter !== "all") params.set("filter", nextFilter);
    if (nextQ.trim()) params.set("q", nextQ.trim());
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `/todos?${qs}` : "/todos");
  };

  const clearSearchQuery = () => {
    setQuery("");
    if (initialQuery) {
      syncUrlParams(activeFilter, "");
    }
  };

  const selectFilter = (next: TodoFilterKey) => {
    updatePrefs({ filter: next });
    if (next === "upcoming") setInlinePreset("tomorrow");
    else if (next === "anytime") {
      setInlinePreset("none");
      setInlineReminder("none");
    } else {
      setInlinePreset("today");
    }
    syncUrlParams(next, initialQuery ? query : "");
  };

  const counts = useMemo(() => {
    const map: Record<TodoFilterKey, number> = {
      all: todos.length,
      today: 0,
      upcoming: 0,
      anytime: 0,
      overdue: 0,
      completed: 0,
    };
    for (const t of todos) {
      const b: TodoBucket = getTodoBucket(t, today, tz);
      map[b] += 1;
    }
    return map;
  }, [todos, today, tz]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = todos.filter((t) => {
      const bucket = getTodoBucket(t, today, tz);
      if (activeFilter !== "all" && bucket !== activeFilter) return false;
      if (!matchesDueFilter(t, dueFilter, today, tz)) return false;
      if (priorityFilter !== null && t.priority !== priorityFilter) return false;
      if (!q) return true;
      if (t.title.toLowerCase().includes(q) || t.details.toLowerCase().includes(q)) {
        return true;
      }
      const linked = resolveLinkedNoteInfo(t.note_page_id, notePages, notes);
      if (linked) {
        return (
          linked.noteTitle.toLowerCase().includes(q) ||
          linked.pageTitle.toLowerCase().includes(q)
        );
      }
      return false;
    });
    return sortTodos(list, sortField, sortDir);
  }, [
    todos,
    today,
    tz,
    activeFilter,
    dueFilter,
    priorityFilter,
    query,
    notePages,
    notes,
    sortField,
    sortDir,
  ]);

  const sections = useMemo<GroupSection[]>(() => {
    if (groupBy === "none") return [];

    if (groupBy === "custom") {
      const byGroup = new Map<string, Todo[]>();
      for (const g of todoGroups) byGroup.set(g.id, []);
      const ungrouped: Todo[] = [];
      for (const t of filtered) {
        if (t.group_id && byGroup.has(t.group_id)) {
          byGroup.get(t.group_id)!.push(t);
        } else {
          ungrouped.push(t);
        }
      }
      const result: GroupSection[] = todoGroups.map((g) => ({
        id: g.id,
        title: g.name,
        color: g.color,
        items: byGroup.get(g.id) ?? [],
        customGroup: g,
      }));
      result.push({
        id: "__ungrouped__",
        title: "General",
        color: "#8E88A8",
        items: ungrouped,
      });
      return result;
    }

    if (groupBy === "priority") {
      return [3, 2, 1, 0].map((pVal) => {
        const meta = TODO_PRIORITY_META[pVal];
        return {
          id: `priority:${pVal}`,
          title: `${meta.label} Priority`,
          color: meta.color,
          items: filtered.filter((t) => t.priority === pVal),
        };
      });
    }

    const order: TodoBucket[] = ["overdue", "today", "upcoming", "anytime", "completed"];
    return order
      .filter((b) => activeFilter === "all" || activeFilter === b)
      .map((b) => {
        const meta = TODO_BUCKET_META[b];
        return {
          id: `bucket:${b}`,
          title: meta.label,
          color: meta.color,
          items: filtered.filter((t) => getTodoBucket(t, today, tz) === b),
        };
      });
  }, [groupBy, todoGroups, filtered, activeFilter, today, tz]);

  const handleDropIntoSection = (sectionId: string) => {
    setDropTargetId(null);
    if (!draggingTodo) return;
    const task = draggingTodo;
    setDraggingTodo(null);

    if (groupBy === "custom") {
      const nextGroupId = sectionId === "__ungrouped__" ? null : sectionId;
      if (task.group_id === nextGroupId) return;
      updateTodo(task.id, { group_id: nextGroupId });
      const label =
        nextGroupId === null
          ? "General"
          : todoGroups.find((g) => g.id === nextGroupId)?.name ?? "group";
      toast.success(`Moved to ${label}`);
      return;
    }

    if (groupBy === "priority") {
      const nextPriority = Number.parseInt(sectionId.replace("priority:", ""), 10);
      if (Number.isNaN(nextPriority) || task.priority === nextPriority) return;
      updateTodo(task.id, { priority: nextPriority });
      toast.success(`Priority set to ${TODO_PRIORITY_META[nextPriority].label}`);
      return;
    }

    if (groupBy === "bucket") {
      const targetBucket = sectionId.replace("bucket:", "") as TodoBucket;
      if (targetBucket === "completed") {
        if (!task.is_completed) {
          updateTodo(task.id, { is_completed: true, completed_at: new Date().toISOString() });
          toast.success("Task marked completed");
        }
        return;
      }
      if (targetBucket === "anytime") {
        updateTodo(task.id, {
          is_completed: false,
          completed_at: null,
          due_at: null,
          has_time: false,
        });
        toast.success("Moved to Anytime");
        return;
      }
      if (targetBucket === "today" || targetBucket === "upcoming") {
        const offset = targetBucket === "today" ? 0 : 1;
        const dateStr = getDateInputOffset(offset, tz);
        let timeStr: string | undefined;
        if (task.due_at && task.has_time) {
          const ex = new Date(task.due_at);
          timeStr = `${String(ex.getHours()).padStart(2, "0")}:${String(
            ex.getMinutes()
          ).padStart(2, "0")}`;
        }
        updateTodo(task.id, {
          is_completed: false,
          completed_at: null,
          due_at: buildDateTimeIso(dateStr, timeStr),
        });
        toast.success(`Moved to ${targetBucket === "today" ? "Today" : "Upcoming"}`);
      }
    }
  };

  const handleInlineAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inlineTitle.trim();
    if (!clean) return;
    const dueAt =
      inlinePreset === "none"
        ? null
        : buildDateTimeIso(
            getDateInputOffset(inlinePreset === "today" ? 0 : 1, tz)
          );
    createTodo({
      title: clean,
      dueAt,
      hasTime: false,
      priority: inlinePriority,
      reminderType: dueAt ? inlineReminder : "none",
      reminderOffsetMins: 0,
    });
    setInlineTitle("");
    toast.success("Task added");
  };

  const openCreateModal = (prefillTitle = "", groupId: string | null = null) => {
    setEditingTodo(null);
    setModalInitialTitle(prefillTitle);
    setModalInitialGroupId(groupId);
    setModalOpen(true);
  };

  const openEditModal = (todo: Todo) => {
    setEditingTodo(todo);
    setModalInitialTitle("");
    setModalInitialGroupId(null);
    setModalOpen(true);
  };

  const handleConfirmClearCompleted = () => {
    const count = clearCompletedTodos();
    setConfirmClearCompleted(false);
    if (count > 0) {
      toast.success(`Cleared ${count} completed task${count === 1 ? "" : "s"}`);
    }
  };

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newGroupName.trim();
    if (!clean) return;
    createTodoGroup(clean, newGroupColor);
    setNewGroupName("");
    setNewGroupOpen(false);
    updatePrefs({ groupBy: "custom" });
    toast.success(`Group "${clean}" created`);
  };

  const filters: Array<{ key: TodoFilterKey; label: string }> = [
    { key: "all", label: "All" },
    { key: "today", label: "Today" },
    { key: "upcoming", label: "Upcoming" },
    { key: "anytime", label: "Anytime" },
    { key: "overdue", label: "Overdue" },
    { key: "completed", label: "Completed" },
  ];

  const activePriorityMeta =
    priorityFilter !== null ? TODO_PRIORITY_META[priorityFilter] : null;
  const hasFilters = Boolean(
    query.trim() || activeFilter !== "all" || priorityFilter !== null || dueFilter !== "all"
  );
  const timestampField: "updated_at" | "created_at" =
    sortField === "created_at" ? "created_at" : "updated_at";
  const sortButtonLabel =
    sortField === "due_at"
      ? "Due"
      : sortField === "priority"
      ? "Priority"
      : sortField === "created_at"
      ? "Created"
      : "Modified";

  const groupButtonLabel =
    groupBy === "custom"
      ? "Groups"
      : groupBy === "bucket"
      ? "Status"
      : groupBy === "priority"
      ? "Priority"
      : "Group";

  const defaultModalDate =
    activeFilter === "upcoming"
      ? getDateInputOffset(1, tz)
      : activeFilter === "anytime"
      ? ""
      : getDateInputOffset(0, tz);

  const viewToggleNode = (
    <div className="inline-flex shrink-0 rounded-[10px] border border-hairline bg-surface p-0.5">
      {(
        [
          { mode: "grid" as TodoViewMode, label: "Grid view", icon: LayoutGrid },
          { mode: "list" as TodoViewMode, label: "List view", icon: List },
        ] as const
      ).map((btn) => {
        const Icon = btn.icon;
        return (
          <button
            key={btn.mode}
            type="button"
            aria-label={btn.label}
            title={btn.label}
            onClick={() => updatePrefs({ view: btn.mode })}
            className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-[7px] cursor-pointer",
              view === btn.mode
                ? "bg-selected text-brand"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
    </div>
  );

  const renderTaskCollection = (items: Todo[]) =>
    view === "grid" ? (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((todo) => (
          <TodoItemRow
            key={todo.id}
            todo={todo}
            variant="grid"
            timestampField={timestampField}
            showBucketLabel={activeFilter === "all"}
            showGroupLabel={groupBy !== "custom"}
            draggable={groupBy !== "none"}
            isDragging={draggingTodo?.id === todo.id}
            onDragStart={(e, t) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", t.id);
              setDraggingTodo(t);
            }}
            onDragEnd={() => {
              setDraggingTodo(null);
              setDropTargetId(null);
            }}
            onEdit={openEditModal}
          />
        ))}
      </div>
    ) : (
      <div className="rounded-[18px] border border-hairline bg-surface divide-y divide-hairline overflow-visible">
        {items.map((todo) => (
          <TodoItemRow
            key={todo.id}
            todo={todo}
            variant="list"
            timestampField={timestampField}
            showBucketLabel={activeFilter === "all"}
            showGroupLabel={groupBy !== "custom"}
            draggable={groupBy !== "none"}
            isDragging={draggingTodo?.id === todo.id}
            onDragStart={(e, t) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", t.id);
              setDraggingTodo(t);
            }}
            onDragEnd={() => {
              setDraggingTodo(null);
              setDropTargetId(null);
            }}
            onEdit={openEditModal}
          />
        ))}
      </div>
    );

  return (
    <div className="space-y-4">
      {/* Header (compact single-line actions on mobile, full on md+) */}
      <div className="flex items-start sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-heading text-[22px] sm:text-[26px] font-bold tracking-[-0.025em] text-ink">
            To-Do
          </h2>
          <p className="mt-0.5 text-[13.5px] sm:text-[14px] text-ink-secondary">
            Manage everyday tasks, priorities, recurring schedules, and task groups.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {activeFilter === "completed" && counts.completed > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmClearCompleted(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear completed</span>
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setNewGroupOpen(true)}
            aria-label="New Group"
            title="New Group"
          >
            <FolderPlus className="h-4 w-4" />
            <span className="hidden sm:inline">New Group</span>
          </Button>
          <Button size="sm" className="sm:h-10 sm:px-4 sm:text-[14px]" onClick={() => openCreateModal("")}>
            <Plus className="h-4 w-4" />
            New Task
          </Button>
        </div>
      </div>

      {/* Segmented Filter Tabs */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto no-scrollbar rounded-[10px] border border-hairline bg-surface p-0.5">
          {filters.map((f) => {
            const active = activeFilter === f.key;
            const count = counts[f.key];
            const isOverdueAlert = f.key === "overdue" && count > 0 && !active;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => selectFilter(f.key)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-[8px] px-2.5 sm:px-3 py-1 font-heading text-[12.5px] font-semibold transition-colors cursor-pointer",
                  active
                    ? "bg-selected text-brand"
                    : "text-ink-secondary hover:text-ink"
                )}
              >
                <span>{f.label}</span>
                <span
                  className={cn(
                    "inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10.5px] font-bold tabular-nums",
                    active
                      ? "bg-brand text-white"
                      : isOverdueAlert
                      ? "bg-[#FFF1F2] text-[#E11D48]"
                      : "bg-subtle text-ink-secondary"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Calm Utility Toolbar (no orphan view-toggle row on mobile) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-0 lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tasks..."
              className="h-9 w-full rounded-[10px] border border-hairline bg-surface pl-9 pr-8 text-[13.5px] text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/10"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={clearSearchQuery}
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="lg:hidden">{viewToggleNode}</div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 lg:justify-end shrink-0">
          {/* Group By Dropdown */}
          <div className="relative" ref={groupMenuRef}>
            <button
              type="button"
              onClick={() => {
                setSortMenuOpen(false);
                setDueMenuOpen(false);
                setPriorityMenuOpen(false);
                setGroupMenuOpen((v) => !v);
              }}
              aria-expanded={groupMenuOpen}
              aria-haspopup="menu"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-2.5 sm:px-3 font-heading text-[12px] sm:text-[12.5px] font-semibold transition-colors cursor-pointer",
                groupMenuOpen || groupBy !== "none"
                  ? "border-brand-tint-mid bg-selected text-brand"
                  : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
              )}
            >
              <FolderKanban className="h-3.5 w-3.5" />
              <span>{groupButtonLabel}</span>
            </button>

            {groupMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 sm:left-auto sm:right-0 top-[calc(100%+6px)] z-30 w-[205px] rounded-[14px] border border-hairline bg-surface p-1.5 shadow-pebble space-y-0.5"
              >
                <p className="px-2.5 pt-1 pb-0.5 font-heading text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                  Group tasks by
                </p>
                {(
                  [
                    { key: "none", label: "No grouping" },
                    { key: "custom", label: "Custom groups" },
                    { key: "bucket", label: "Due status" },
                    { key: "priority", label: "Priority" },
                  ] as Array<{ key: TodoGroupBy; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      updatePrefs({ groupBy: opt.key });
                      setGroupMenuOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-[13px] font-medium cursor-pointer",
                      groupBy === opt.key
                        ? "bg-selected text-brand"
                        : "text-ink hover:bg-subtle"
                    )}
                  >
                    <span>{opt.label}</span>
                    {groupBy === opt.key && <Check className="h-3.5 w-3.5" />}
                  </button>
                ))}
                <div className="my-1 border-t border-hairline" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setGroupMenuOpen(false);
                    setNewGroupOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-2 text-[13px] font-semibold text-brand hover:bg-selected cursor-pointer"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  Create new group
                </button>
              </div>
            )}
          </div>

          {/* Due Filter Dropdown */}
          <div className="relative" ref={dueMenuRef}>
            <button
              type="button"
              onClick={() => {
                setSortMenuOpen(false);
                setPriorityMenuOpen(false);
                setGroupMenuOpen(false);
                setDueMenuOpen((v) => !v);
              }}
              aria-expanded={dueMenuOpen}
              aria-haspopup="menu"
              title="Filter tasks by due date"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-2.5 sm:px-3 font-heading text-[12px] sm:text-[12.5px] font-semibold transition-colors cursor-pointer",
                dueMenuOpen || dueFilter !== "all"
                  ? "border-brand-tint-mid bg-selected text-brand"
                  : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
              )}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {dueFilter === "all" ? "Due" : DUE_FILTER_LABELS[dueFilter]}
              </span>
            </button>

            {dueMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 sm:left-auto sm:right-0 top-[calc(100%+6px)] z-30 w-[196px] rounded-[14px] border border-hairline bg-surface p-1.5 shadow-pebble space-y-0.5"
              >
                <p className="px-2.5 pt-1 pb-0.5 font-heading text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                  Filter by due
                </p>
                {(Object.keys(DUE_FILTER_LABELS) as TodoDueFilter[]).map((key) => {
                  const active = dueFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        updatePrefs({ dueFilter: key });
                        setDueMenuOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-[13px] font-medium cursor-pointer",
                        active ? "bg-selected text-brand" : "text-ink hover:bg-subtle"
                      )}
                    >
                      <span>{DUE_FILTER_LABELS[key]}</span>
                      {active && <Check className="h-3.5 w-3.5" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Priority Filter Dropdown */}
          <div className="relative" ref={priorityMenuRef}>
            <button
              type="button"
              onClick={() => {
                setSortMenuOpen(false);
                setDueMenuOpen(false);
                setGroupMenuOpen(false);
                setPriorityMenuOpen((v) => !v);
              }}
              aria-expanded={priorityMenuOpen}
              aria-haspopup="menu"
              title="Filter tasks by priority"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-2.5 sm:px-3 font-heading text-[12px] sm:text-[12.5px] font-semibold transition-colors cursor-pointer",
                priorityMenuOpen || activePriorityMeta
                  ? "border-brand-tint-mid bg-selected text-brand"
                  : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
              )}
            >
              {activePriorityMeta ? (
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: activePriorityMeta.color }}
                />
              ) : (
                <Flag className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {activePriorityMeta ? activePriorityMeta.label : "Priority"}
              </span>
            </button>

            {priorityMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+6px)] z-30 w-[184px] rounded-[14px] border border-hairline bg-surface p-1.5 shadow-pebble space-y-0.5"
              >
                <p className="px-2.5 pt-1 pb-0.5 font-heading text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                  Filter by priority
                </p>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    updatePrefs({ priorityFilter: null });
                    setPriorityMenuOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-[13px] font-medium cursor-pointer",
                    priorityFilter === null
                      ? "bg-selected text-brand"
                      : "text-ink hover:bg-subtle"
                  )}
                >
                  <span>All priorities</span>
                  {priorityFilter === null && <Check className="h-3.5 w-3.5" />}
                </button>
                {[3, 2, 1, 0].map((pVal) => {
                  const meta = TODO_PRIORITY_META[pVal];
                  const active = priorityFilter === pVal;
                  return (
                    <button
                      key={pVal}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        updatePrefs({ priorityFilter: active ? null : pVal });
                        setPriorityMenuOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-[13px] font-medium cursor-pointer",
                        active ? "bg-selected text-brand" : "text-ink hover:bg-subtle"
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        {meta.label}
                      </span>
                      {active && <Check className="h-3.5 w-3.5" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sort Dropdown */}
          <div className="relative" ref={sortMenuRef}>
            <button
              type="button"
              onClick={() => {
                setDueMenuOpen(false);
                setPriorityMenuOpen(false);
                setGroupMenuOpen(false);
                setSortMenuOpen((v) => !v);
              }}
              aria-expanded={sortMenuOpen}
              aria-haspopup="menu"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-2.5 sm:px-3 font-heading text-[12px] sm:text-[12.5px] font-semibold transition-colors cursor-pointer",
                sortMenuOpen
                  ? "border-brand-tint-mid bg-selected text-brand"
                  : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
              )}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{sortButtonLabel}</span>
              {sortDir === "desc" ? (
                <ArrowDown className="h-3 w-3 opacity-75" />
              ) : (
                <ArrowUp className="h-3 w-3 opacity-75" />
              )}
            </button>

            {sortMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+6px)] z-30 w-[210px] rounded-[14px] border border-hairline bg-surface p-1.5 shadow-pebble space-y-1"
              >
                <p className="px-2.5 pt-1 pb-0.5 font-heading text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                  Sort by
                </p>
                {(
                  [
                    { key: "due_at", label: "Due date", defaultDir: "asc" as const },
                    { key: "priority", label: "Priority", defaultDir: "desc" as const },
                    { key: "updated_at", label: "Last modified", defaultDir: "desc" as const },
                    { key: "created_at", label: "Date created", defaultDir: "desc" as const },
                  ] as Array<{
                    key: TodoSortField;
                    label: string;
                    defaultDir: TodoSortDirection;
                  }>
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      updatePrefs({ sortField: opt.key, sortDir: opt.defaultDir });
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-[13px] font-medium transition-colors cursor-pointer",
                      sortField === opt.key
                        ? "bg-selected text-brand"
                        : "text-ink hover:bg-subtle"
                    )}
                  >
                    <span>{opt.label}</span>
                    {sortField === opt.key && <Check className="h-3.5 w-3.5" />}
                  </button>
                ))}

                <div className="my-1 border-t border-hairline" />

                <p className="px-2.5 pt-0.5 pb-0.5 font-heading text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                  Order
                </p>
                {(
                  [
                    {
                      key: "asc" as const,
                      label:
                        sortField === "due_at"
                          ? "Earliest first"
                          : sortField === "priority"
                          ? "Lowest first"
                          : "Oldest first",
                      icon: ArrowUp,
                    },
                    {
                      key: "desc" as const,
                      label:
                        sortField === "due_at"
                          ? "Latest first"
                          : sortField === "priority"
                          ? "Highest first"
                          : "Newest first",
                      icon: ArrowDown,
                    },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        updatePrefs({ sortDir: opt.key });
                        setSortMenuOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-[13px] font-medium transition-colors cursor-pointer",
                        sortDir === opt.key
                          ? "bg-selected text-brand"
                          : "text-ink hover:bg-subtle"
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <Icon className="h-3.5 w-3.5 opacity-75" />
                        {opt.label}
                      </span>
                      {sortDir === opt.key && <Check className="h-3.5 w-3.5" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="hidden lg:block">{viewToggleNode}</div>
        </div>
      </div>

      {/* Active Filter Chips */}
      {(dueFilter !== "all" || activePriorityMeta) && (
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="text-ink-muted">Showing:</span>
          {dueFilter !== "all" && (
            <button
              type="button"
              onClick={() => updatePrefs({ dueFilter: "all" })}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 py-0.5 font-medium text-ink hover:bg-subtle cursor-pointer"
            >
              <CalendarDays className="h-3 w-3 text-brand" />
              {DUE_FILTER_LABELS[dueFilter]}
              <X className="h-3 w-3 text-ink-muted" />
            </button>
          )}
          {activePriorityMeta && (
            <button
              type="button"
              onClick={() => updatePrefs({ priorityFilter: null })}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 py-0.5 font-medium text-ink hover:bg-subtle cursor-pointer"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: activePriorityMeta.color }}
              />
              {activePriorityMeta.label} priority
              <X className="h-3 w-3 text-ink-muted" />
            </button>
          )}
        </div>
      )}

      {/* Compact, Expandable Inline Quick-Add Strip */}
      <form
        ref={inlineFormRef}
        onSubmit={handleInlineAdd}
        className="rounded-[14px] border border-hairline bg-surface px-3 py-2 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/10"
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-selected text-brand">
            <Plus className="h-3.5 w-3.5" />
          </span>
          <input
            type="text"
            value={inlineTitle}
            onFocus={() => setInlineExpanded(true)}
            onChange={(e) => {
              setInlineTitle(e.target.value);
              if (!inlineExpanded) setInlineExpanded(true);
            }}
            placeholder="Quick-add a task..."
            className="w-full bg-transparent text-[14px] font-medium text-ink placeholder:text-ink-muted focus:outline-none"
          />
          {(inlineExpanded || inlineTitle.trim()) && (
            <div className="flex items-center gap-1.5 shrink-0">
              {inlineTitle.trim() && (
                <button
                  type="button"
                  onClick={() => openCreateModal(inlineTitle)}
                  title="Open full task options"
                  className="hidden sm:inline-flex h-8 items-center gap-1 rounded-[8px] border border-hairline bg-canvas px-2.5 font-heading text-[12px] font-semibold text-ink-secondary hover:border-border-strong hover:text-ink cursor-pointer"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  Details
                </button>
              )}
              <Button type="submit" size="sm" disabled={!inlineTitle.trim()}>
                Add
              </Button>
            </div>
          )}
        </div>

        {(inlineExpanded || inlineTitle.trim()) && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-hairline/70 pt-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: "today", label: "Today" },
                  { key: "tomorrow", label: "Tomorrow" },
                  { key: "none", label: "No date" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setInlinePreset(opt.key);
                    if (opt.key === "none") setInlineReminder("none");
                  }}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 font-heading text-[11.5px] font-semibold transition-colors cursor-pointer",
                    inlinePreset === opt.key
                      ? "bg-selected text-brand"
                      : "bg-canvas text-ink-secondary hover:bg-subtle hover:text-ink"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setInlinePriority((p) => (p + 1) % 4)}
                title="Cycle priority"
                className="inline-flex items-center gap-1 rounded-full border border-hairline bg-canvas px-2.5 py-0.5 font-heading text-[11.5px] font-semibold transition-colors hover:border-border-strong cursor-pointer"
                style={{
                  color:
                    inlinePriority === 0
                      ? "#5B5675"
                      : TODO_PRIORITY_META[inlinePriority].color,
                  backgroundColor:
                    inlinePriority === 0
                      ? undefined
                      : TODO_PRIORITY_META[inlinePriority].bg,
                }}
              >
                <Flag className="h-3 w-3" />
                {inlinePriority === 0
                  ? "Priority"
                  : TODO_PRIORITY_META[inlinePriority].shortLabel}
              </button>

              {inlinePreset !== "none" && (
                <button
                  type="button"
                  onClick={() =>
                    setInlineReminder((r) =>
                      r === "none" ? "push" : r === "push" ? "alarm" : "none"
                    )
                  }
                  title="Cycle reminder style"
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-heading text-[11.5px] font-semibold transition-colors cursor-pointer",
                    inlineReminder === "none"
                      ? "border-hairline bg-canvas text-ink-secondary hover:border-border-strong"
                      : "border-brand-tint-mid bg-selected text-brand"
                  )}
                >
                  {inlineReminder === "alarm" ? (
                    <AlarmClock className="h-3 w-3 text-[#F59E0B]" />
                  ) : inlineReminder === "push" ? (
                    <Bell className="h-3 w-3 text-brand" />
                  ) : (
                    <BellOff className="h-3 w-3" />
                  )}
                  {inlineReminder === "none"
                    ? "Silent"
                    : inlineReminder === "push"
                    ? "Push"
                    : "Alarm"}
                </button>
              )}
            </div>
          </div>
        )}
      </form>

      {/* Main Content */}
      {todos.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-hairline bg-surface px-6 py-16 text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-selected text-brand">
            <CheckSquare className="h-6 w-6" />
          </span>
          <h3 className="mt-4 font-heading text-[17px] font-bold text-ink">
            Your to-do list starts here.
          </h3>
          <p className="mt-1 max-w-sm mx-auto text-[14px] text-ink-muted">
            Create your first task and stay on top of deadlines, priorities, and reminders.
          </p>
          <Button className="mt-5" onClick={() => openCreateModal("")}>
            <Plus className="h-4 w-4" />
            Create Task
          </Button>
        </div>
      ) : filtered.length === 0 && groupBy !== "custom" ? (
        <div className="rounded-[18px] border border-dashed border-hairline bg-surface px-6 py-12 text-center space-y-3">
          <p className="font-heading text-[15.5px] font-bold text-ink">
            {query.trim() || priorityFilter !== null || dueFilter !== "all"
              ? "No matching tasks"
              : `No ${activeFilter} tasks`}
          </p>
          <p className="text-[13.5px] text-ink-muted">
            {query.trim() || priorityFilter !== null || dueFilter !== "all"
              ? "Try clearing your search term or active filters."
              : "Tasks scheduled here will appear automatically."}
          </p>
          {hasFilters ? (
            <Button
              variant="soft"
              size="sm"
              onClick={() => {
                clearSearchQuery();
                updatePrefs({ dueFilter: "all", priorityFilter: null });
                if (activeFilter !== "all") selectFilter("all");
              }}
            >
              Clear filters
            </Button>
          ) : (
            <Button size="sm" onClick={() => openCreateModal("")}>
              <Plus className="h-4 w-4" />
              Create Task
            </Button>
          )}
        </div>
      ) : groupBy !== "none" ? (
        <div className="space-y-4">
          <p className="hidden sm:block text-[12px] text-ink-muted">
            Tip: Drag and drop any task into a section below to reorganize it.
          </p>
          {sections.map((section) => {
            const collapsed = Boolean(collapsedSections[section.id]);
            const isDropTarget = dropTargetId === section.id;
            return (
              <section
                key={section.id}
                onDragOver={(e) => {
                  if (!draggingTodo) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dropTargetId !== section.id) setDropTargetId(section.id);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    if (dropTargetId === section.id) setDropTargetId(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropIntoSection(section.id);
                }}
                className={cn(
                  "rounded-[18px] border p-3.5 sm:p-4 transition-all",
                  isDropTarget
                    ? "border-brand bg-selected/35 ring-2 ring-brand/15"
                    : "border-hairline bg-canvas/60"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedSections((prev) => ({
                        ...prev,
                        [section.id]: !prev[section.id],
                      }))
                    }
                    className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                  >
                    {collapsed ? (
                      <ChevronRight className="h-4 w-4 text-ink-muted shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-ink-muted shrink-0" />
                    )}
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: section.color }}
                    />
                    <h3 className="truncate font-heading text-[14.5px] font-bold text-ink">
                      {section.title}
                    </h3>
                    <span className="rounded-full bg-surface border border-hairline px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-secondary tabular-nums">
                      {section.items.length}
                    </span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {section.customGroup && (
                      <>
                        <button
                          type="button"
                          onClick={() => openCreateModal("", section.customGroup!.id)}
                          title={`Add task to ${section.title}`}
                          aria-label={`Add task to ${section.title}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface hover:text-brand cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setGroupToDelete(section.customGroup!)}
                          title={`Delete group ${section.title}`}
                          aria-label={`Delete group ${section.title}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] text-ink-muted hover:bg-[#FFF1F2] hover:text-[#E11D48] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {!collapsed && (
                  <div className="mt-3">
                    {section.items.length === 0 ? (
                      <div
                        className={cn(
                          "rounded-[12px] border border-dashed py-5 text-center text-[12.5px] transition-colors",
                          isDropTarget
                            ? "border-brand bg-surface text-brand font-medium"
                            : "border-hairline bg-surface/60 text-ink-muted"
                        )}
                      >
                        {isDropTarget
                          ? `Drop task here to move to ${section.title}`
                          : "No tasks in this section yet — drag a task here or click +"}
                      </div>
                    ) : (
                      renderTaskCollection(section.items)
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        renderTaskCollection(filtered)
      )}

      {/* Task Create / Edit Modal */}
      <TodoEditorModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingTodo(null);
          setModalInitialTitle("");
          setModalInitialGroupId(null);
        }}
        todo={editingTodo}
        mode={editingTodo ? "edit" : "create"}
        initialTitle={modalInitialTitle}
        initialDate={editingTodo ? undefined : defaultModalDate}
        initialGroupId={editingTodo ? undefined : modalInitialGroupId}
      />

      {/* New Task Group Modal */}
      {newGroupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14121F]/35 backdrop-blur-[2px] sm:p-4"
          onClick={() => setNewGroupOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Create task group"
        >
          <form
            onSubmit={handleCreateGroup}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[400px] rounded-t-[22px] sm:rounded-[20px] border border-hairline bg-surface p-5 sm:p-6 shadow-pebble space-y-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-[17px] font-bold text-ink">
                New Task Group
              </h3>
              <button
                type="button"
                onClick={() => setNewGroupOpen(false)}
                aria-label="Close"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="new-group-name"
                className="block font-heading text-[12.5px] font-semibold text-ink"
              >
                Group name
              </label>
              <input
                id="new-group-name"
                autoFocus
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="e.g., Work, Personal, Shopping"
                className="h-10 w-full rounded-[10px] border border-hairline bg-canvas px-3.5 text-[14px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block font-heading text-[12.5px] font-semibold text-ink">
                Color
              </span>
              <div className="flex items-center gap-2">
                {TODO_GROUP_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setNewGroupColor(hex)}
                    aria-label={`Select color ${hex}`}
                    className={cn(
                      "h-7 w-7 rounded-full border-2 transition-transform cursor-pointer",
                      newGroupColor === hex ? "scale-110 border-ink" : "border-transparent"
                    )}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button variant="secondary" size="sm" onClick={() => setNewGroupOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!newGroupName.trim()}>
                Create Group
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Clear Completed */}
      <ConfirmDialog
        open={confirmClearCompleted}
        title="Clear all completed tasks?"
        description={`This will permanently remove ${counts.completed} completed task${
          counts.completed === 1 ? "" : "s"
        }.`}
        confirmLabel="Clear completed"
        onConfirm={handleConfirmClearCompleted}
        onCancel={() => setConfirmClearCompleted(false)}
      />

      {/* Confirm Delete Group */}
      <ConfirmDialog
        open={Boolean(groupToDelete)}
        title="Delete this task group?"
        description={
          groupToDelete
            ? `Are you sure you want to delete "${groupToDelete.name}"? Tasks inside it will be moved to General.`
            : ""
        }
        confirmLabel="Delete group"
        onConfirm={() => {
          if (!groupToDelete) return;
          deleteTodoGroup(groupToDelete.id);
          toast.success(`Deleted group "${groupToDelete.name}"`);
          setGroupToDelete(null);
        }}
        onCancel={() => setGroupToDelete(null)}
      />
    </div>
  );
}
