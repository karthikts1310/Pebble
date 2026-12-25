"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { NoteDetailClient } from "@/components/notes/NoteDetailClient";

function NoteOpenInner() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id") || "new";
  return <NoteDetailClient noteId={id} />;
}

export default function NoteOpenPage() {
  return (
    <Suspense
      fallback={<div className="text-[14px] text-ink-muted">Loading note...</div>}
    >
      <NoteOpenInner />
    </Suspense>
  );
}
