"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { TodosPageClient } from "@/components/todos/TodosPageClient";

function TodosPageInner() {
  const searchParams = useSearchParams();
  return (
    <TodosPageClient
      initialFilter={searchParams.get("filter") ?? undefined}
      initialQ={searchParams.get("q") ?? ""}
      initialTodoId={searchParams.get("todoId") ?? undefined}
    />
  );
}

export default function TodosPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-9 w-48 rounded-[10px] bg-subtle" />
          <div className="h-10 w-full max-w-md rounded-[10px] bg-surface border border-hairline" />
          <div className="h-44 rounded-[18px] bg-surface border border-hairline" />
        </div>
      }
    >
      <TodosPageInner />
    </Suspense>
  );
}
