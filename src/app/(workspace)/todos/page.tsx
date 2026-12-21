"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Check, CheckSquare, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useWorkspaceStore } from "@/store/workspace";
import {
  cn,
  formatDateByPref,
  isOverdueInTz,
  isSameDayInTz,
} from "@/lib/utils";
import type { DateFormatOption } from "@/types/database";

type FilterKey = "today" | "upcoming" | "anytime" | "overdue" | "completed";

function TodosContent() {
  const searchParams = useSearchParams();
  const initialFilter = (searchParams.get("filter") as FilterKey) || "today";
  const [filter, setFilter] = useState<FilterKey>(initialFilter);

  const todos = useWorkspaceStore((s) => s.todos);
  const profile = useWorkspaceStore((s) => s.profile);
  const toggleTodo = useWorkspaceStore((s) => s.toggleTodo);
  const deleteTodo = useWorkspaceStore((s) => s.deleteTodo);
  const openQuickCapture = useWorkspaceStore((s) => s.openQuickCapture);

  const tz = profile?.timezone || undefined;
  const datePref = (profile?.date_format ?? "MMM D, YYYY") as DateFormatOption;
  const today = useMemo(() => new Date(), []);

  const filtered = useMemo(() => {
    return todos.filter((t) => {
      if (filter === "completed") return t.is_completed;
      if (t.is_completed) return false;
      if (filter === "today") return Boolean(t.due_at && isSameDayInTz(t.due_at, today, tz));
      if (filter === "overdue") return Boolean(t.due_at && isOverdueInTz(t.due_at, tz));
      if (filter === "upcoming") {
        return Boolean(
          t.due_at && !isSameDayInTz(t.due_at, today, tz) && !isOverdueInTz(t.due_at, tz)
        );
      }
      return !t.due_at;
    });
  }, [todos, filter, today, tz]);

  const filters: Array<{ key: FilterKey; label: string }> = [
    { key: "today", label: "Today" },
    { key: "upcoming", label: "Upcoming" },
    { key: "anytime", label: "Anytime" },
    { key: "overdue", label: "Overdue" },
    { key: "completed", label: "Completed" },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-[24px] font-bold tracking-[-0.02em] text-ink">To-Do</h2>
          <p className="mt-0.5 text-[14px] text-ink-secondary">
            Manage everyday tasks, priorities, and deadlines.
          </p>
        </div>
        <Button onClick={() => openQuickCapture("todo")}>
          <Plus className="h-4 w-4" />
          New Task
        </Button>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 font-heading text-[13px] font-semibold transition-colors cursor-pointer",
              filter === f.key
                ? "bg-selected text-brand"
                : "bg-surface border border-hairline text-ink-secondary hover:bg-subtle"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[18px] border border-dashed border-hairline bg-surface px-6 py-14 text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-selected text-brand">
            <CheckSquare className="h-6 w-6" />
          </span>
          <p className="mt-3 font-heading text-[16px] font-bold text-ink">
            No {filter} tasks
          </p>
          <p className="mt-1 text-[13.5px] text-ink-muted">
            Add a task whenever something comes to mind.
          </p>
        </div>
      ) : (
        <div className="rounded-[18px] border border-hairline bg-surface divide-y divide-hairline overflow-hidden">
          {filtered.map((todo) => (
            <div key={todo.id} className="flex items-center gap-3 px-4 py-3.5 hover:bg-canvas/60">
              <button
                type="button"
                onClick={() => toggleTodo(todo.id)}
                className={cn(
                  "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors cursor-pointer",
                  todo.is_completed
                    ? "border-[#12B76A] bg-[#12B76A] text-white"
                    : "border-border-strong bg-surface hover:border-brand"
                )}
              >
                {todo.is_completed && <Check className="h-3 w-3 stroke-[3]" />}
              </button>
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "text-[14.5px] font-medium",
                    todo.is_completed ? "text-ink-muted line-through" : "text-ink"
                  )}
                >
                  {todo.title}
                </p>
                {todo.due_at && (
                  <p className="text-[12px] text-ink-muted tabular-nums">
                    {formatDateByPref(todo.due_at, datePref, tz)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => deleteTodo(todo.id)}
                aria-label="Delete task"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-[#FFF1F2] hover:text-[#E11D48] cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TodosPage() {
  return (
    <Suspense fallback={<div className="text-[14px] text-ink-muted">Loading tasks...</div>}>
      <TodosContent />
    </Suspense>
  );
}
