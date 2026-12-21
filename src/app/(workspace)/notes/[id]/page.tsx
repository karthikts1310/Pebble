"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Pin, Plus, Trash2 } from "lucide-react";
import { useWorkspaceStore } from "@/store/workspace";
import { cn, formatRelativeTime } from "@/lib/utils";

export default function NoteDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const notes = useWorkspaceStore((s) => s.notes);
  const notePages = useWorkspaceStore((s) => s.notePages);
  const updateNote = useWorkspaceStore((s) => s.updateNote);
  const togglePinNote = useWorkspaceStore((s) => s.togglePinNote);
  const deleteNote = useWorkspaceStore((s) => s.deleteNote);
  const createNotePage = useWorkspaceStore((s) => s.createNotePage);
  const updateNotePage = useWorkspaceStore((s) => s.updateNotePage);

  const note = notes.find((n) => n.id === id);
  const pages = notePages
    .filter((p) => p.note_id === id)
    .sort((a, b) => a.sort_order - b.sort_order);

  const [activePageId, setActivePageId] = useState<string | null>(null);

  if (!note) {
    return (
      <div className="rounded-[18px] border border-hairline bg-surface p-10 text-center space-y-3">
        <h2 className="font-heading text-[18px] font-bold text-ink">Note not found</h2>
        <Link href="/notes" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-brand hover:underline">
          <ArrowLeft className="h-4 w-4" /> Back to Notes
        </Link>
      </div>
    );
  }

  const activePage = pages.find((p) => p.id === activePageId) ?? pages[0];

  const handleAddPage = () => {
    const page = createNotePage(note.id, `Page ${pages.length + 1}`);
    if (page) setActivePageId(page.id);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/notes"
          className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ink-secondary hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
          All Notes
        </Link>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline text-[12px] text-ink-muted">
            Saved {formatRelativeTime(note.updated_at)}
          </span>
          <button
            type="button"
            onClick={() => togglePinNote(note.id)}
            aria-label={note.is_pinned ? "Unpin note" : "Pin note"}
            className={cn(
              "inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-hairline cursor-pointer",
              note.is_pinned
                ? "bg-selected text-brand border-brand-tint-mid"
                : "bg-surface text-ink-secondary hover:bg-subtle"
            )}
          >
            <Pin className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              deleteNote(note.id);
              router.replace("/notes");
            }}
            aria-label="Delete note"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-hairline bg-surface text-ink-secondary hover:bg-[#FFF1F2] hover:text-[#E11D48] cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="rounded-[20px] border border-hairline bg-surface p-5 sm:p-8 shadow-soft space-y-5">
        {/* Editable Note Title */}
        <input
          type="text"
          value={note.title}
          onChange={(e) => updateNote(note.id, { title: e.target.value })}
          placeholder="Untitled Note"
          className="w-full bg-transparent font-heading text-[26px] sm:text-[32px] font-bold tracking-[-0.025em] text-ink placeholder:text-ink-muted focus:outline-none"
        />

        {/* Page / Section Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-hairline pb-3">
          {pages.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActivePageId(p.id)}
              className={cn(
                "shrink-0 rounded-full px-3.5 py-1.5 font-heading text-[12.5px] font-semibold transition-colors cursor-pointer",
                activePage?.id === p.id
                  ? "bg-selected text-brand"
                  : "bg-subtle text-ink-secondary hover:text-ink"
              )}
            >
              {p.title}
            </button>
          ))}
          <button
            type="button"
            onClick={handleAddPage}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-border-strong px-3 py-1.5 text-[12px] font-medium text-ink-secondary hover:bg-subtle cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add page
          </button>
        </div>

        {/* Active Page Editor (plain-text instant autosave foundation; Tiptap arrives in Phase B) */}
        {activePage && (
          <div className="space-y-3">
            <input
              type="text"
              value={activePage.title}
              onChange={(e) => updateNotePage(activePage.id, { title: e.target.value })}
              placeholder="Page title"
              className="w-full bg-transparent font-heading text-[16px] font-semibold text-ink-secondary focus:text-ink focus:outline-none"
            />
            <textarea
              value={activePage.content_text}
              onChange={(e) => updateNotePage(activePage.id, { content_text: e.target.value })}
              placeholder="Start writing your thoughts here... Everything saves instantly to your device."
              rows={14}
              className="w-full resize-none bg-transparent text-[15px] leading-[1.7] text-ink placeholder:text-ink-muted focus:outline-none"
            />
          </div>
        )}
      </div>
    </div>
  );
}
