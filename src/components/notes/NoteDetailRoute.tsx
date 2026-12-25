"use client";

import { useParams } from "next/navigation";
import { NoteDetailClient } from "@/components/notes/NoteDetailClient";

export function NoteDetailRoute() {
  const { id } = useParams<{ id: string }>();
  return <NoteDetailClient noteId={id} />;
}
