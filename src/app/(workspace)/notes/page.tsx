"use client";

import { useRouter } from "next/navigation";
import { FileText, Pin, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useWorkspaceStore } from "@/store/workspace";
import { cn, formatRelativeTime } from "@/lib/utils";

export default function NotesListPage() {
  const router = useRouter();
  const notes = useWorkspaceStore((s) => s.notes);
  const notePages = useWorkspaceStore((s) => s.notePages);
  const createNote = useWorkspaceStore((s) => s.createNote);
  const togglePinNote = useWorkspaceStore((s) => s.togglePinNote);
  const deleteNote = useWorkspaceStore((s) => s.deleteNote);

  const sortedNotes = [...notes].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    return b.updated_at.localeCompare(a.updated_at);
  });

  const handleNew = () => {
    const { note } = createNote({ title: "Untitled Note" });
    router.push(`/notes/${note.id}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-[24px] font-bold tracking-[-0.02em] text-ink">
            Notes
          </h2>
          <p className="mt-0.5 text-[14px] text-ink-secondary">
            Capture thoughts and organize them into pages. Full rich-text editor arrives next in Phase B.
          </p>
        </div>
        <Button onClick={handleNew}>
          <Plus className="h-4 w-4" />
          New Note
        </Button>
      </div>

      {sortedNotes.length === 0 ? (
        <div className="rounded-[18px] border border-dashed border-hairline bg-surface px-6 py-16 text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-selected text-brand">
            <FileText className="h-6 w-6" />
          </span>
          <h3 className="mt-4 font-heading text-[17px] font-bold text-ink">
            Your ideas start here.
          </h3>
          <p className="mt-1 text-[14px] text-ink-muted">
            Create your first note and add as many pages as you like.
          </p>
          <Button className="mt-5" onClick={handleNew}>
            <Plus className="h-4 w-4" />
            Create Note
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortedNotes.map((note) => {
            const pages = notePages.filter((p) => p.note_id === note.id);
            const snippet = pages[0]?.content_text?.trim() || "Click to start writing...";
            return (
              <div
                key={note.id}
                onClick={() => router.push(`/notes/${note.id}`)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") router.push(`/notes/${note.id}`);
                }}
                className="group rounded-[16px] border border-hairline bg-surface p-5 transition-all hover:border-border-strong hover:shadow-soft cursor-pointer flex flex-col"
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className="inline-flex h-9 w-9 items-center justify-center rounded-[10px]"
                    style={{
                      backgroundColor: `${note.color || "#580CF1"}1A`,
                      color: note.color || "#580CF1",
                    }}
                  >
                    <FileText className="h-4 w-4" />
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePinNote(note.id);
                      }}
                      aria-label={note.is_pinned ? "Unpin note" : "Pin note"}
                      className={cn(
                        "inline-flex h-8 w-8 items-center justify-center rounded-[8px] cursor-pointer",
                        note.is_pinned
                          ? "bg-selected text-brand"
                          : "text-ink-muted hover:bg-subtle hover:text-ink"
                      )}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteNote(note.id);
                      }}
                      aria-label="Delete note"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-[#FFF1F2] hover:text-[#E11D48] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <h3 className="mt-3.5 truncate font-heading text-[16px] font-bold text-ink">
                  {note.title}
                </h3>
                <p className="mt-1.5 line-clamp-3 flex-1 text-[13.5px] leading-relaxed text-ink-secondary">
                  {snippet}
                </p>
                <div className="mt-4 flex items-center justify-between text-[11.5px] text-ink-muted">
                  <span>{pages.length} page{pages.length === 1 ? "" : "s"}</span>
                  <span>{formatRelativeTime(note.updated_at)}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
