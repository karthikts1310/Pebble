"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckSquare,
  Copy,
  FileText,
  LayoutGrid,
  List,
  Palette,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { noteHref } from "@/lib/routes";
import { useWorkspaceStore } from "@/store/workspace";
import {
  DEFAULT_NOTEBOOK_DELETE_HINT_DETAIL,
  DEFAULT_NOTEBOOK_DELETE_HINT_SUMMARY,
  isDefaultNotebookTitle,
  NOTE_COLOR_PRESETS,
} from "@/lib/notes";
import { loadNotesPrefs, saveNotesPrefs, type NotesPagePrefs } from "@/lib/todos";
import {
  cn,
  formatDateByPref,
  formatRelativeTime,
  formatTimeByPref,
} from "@/lib/utils";
import type { DateFormatOption, TimeFormatOption } from "@/types/database";

export default function NotesListPage() {
  const userId = useWorkspaceStore((s) => s.userId);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const hydrated = useWorkspaceStore((s) => s.hydrated);
  if (!hydrated) {
    return <div className="text-[14px] text-ink-muted">Loading notes...</div>;
  }
  return (
    <NotesListView
      key={`${userId ?? "anon"}:${activeWorkspaceId ?? "none"}`}
      userId={userId}
      workspaceId={activeWorkspaceId}
    />
  );
}

function NotesListView({
  userId,
  workspaceId,
}: {
  userId: string | null;
  workspaceId: string | null;
}) {
  const router = useRouter();
  const notes = useWorkspaceStore((s) => s.notes);
  const notePages = useWorkspaceStore((s) => s.notePages);
  const todos = useWorkspaceStore((s) => s.todos);
  const profile = useWorkspaceStore((s) => s.profile);
  const createNote = useWorkspaceStore((s) => s.createNote);
  const togglePinNote = useWorkspaceStore((s) => s.togglePinNote);
  const deleteNote = useWorkspaceStore((s) => s.deleteNote);

  const [prefs, setPrefs] = useState<NotesPagePrefs>(() =>
    loadNotesPrefs(userId, workspaceId)
  );
  const { tab, colorFilter, sortField, sortDir, view } = prefs;
  const updatePrefs = (patch: Partial<NotesPagePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveNotesPrefs(userId, next, workspaceId);
      return next;
    });
  };

  const [query, setQuery] = useState("");
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<{ id: string; title: string } | null>(null);

  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const colorMenuRef = useRef<HTMLDivElement | null>(null);

  const datePref = (profile?.date_format ?? "MMM D, YYYY") as DateFormatOption;
  const timePref = (profile?.time_format ?? "12h") as TimeFormatOption;
  const timeZone = profile?.timezone || undefined;

  useEffect(() => {
    if (!sortMenuOpen && !colorMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
      if (colorMenuRef.current && !colorMenuRef.current.contains(e.target as Node)) {
        setColorMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSortMenuOpen(false);
        setColorMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [sortMenuOpen, colorMenuOpen]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...notes]
      .filter((n) => {
        if (tab === "pinned" && !n.is_pinned) return false;
        if (colorFilter && (n.color || "#580CF1").toLowerCase() !== colorFilter.toLowerCase()) {
          return false;
        }
        if (!q) return true;
        if (n.title.toLowerCase().includes(q)) return true;
        const pages = notePages.filter((p) => p.note_id === n.id);
        return pages.some(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            p.content_text.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        // Keep pinned notes grouped at the top
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        const av = a[sortField];
        const bv = b[sortField];
        const cmp = av.localeCompare(bv);
        return sortDir === "desc" ? -cmp : cmp;
      });
  }, [notes, notePages, query, tab, colorFilter, sortField, sortDir]);

  const pinnedCount = useMemo(() => notes.filter((n) => n.is_pinned).length, [notes]);
  const activeColor = NOTE_COLOR_PRESETS.find((c) => c.hex === colorFilter);

  const formatExactTimestamp = (iso: string) =>
    `${formatDateByPref(iso, datePref, timeZone)}, ${formatTimeByPref(iso, timePref, timeZone)}`;

  const handleNew = () => {
    router.push(noteHref("new"));
  };

  const handleDuplicate = (noteId: string) => {
    const src = notes.find((n) => n.id === noteId);
    if (!src) return;
    const firstPage = notePages.find((p) => p.note_id === noteId);
    createNote({
      title: `${src.title || "Untitled"} (Copy)`,
      color: src.color,
      icon: src.icon,
      pageTitle: firstPage?.title || "",
      bodyText: firstPage?.content_text || "",
      contentJson: firstPage?.content_json ?? {},
    });
    toast.success("Note duplicated");
  };

  const handleDelete = (noteId: string, title: string) => {
    setNoteToDelete({ id: noteId, title });
  };

  const handleConfirmDeleteNote = () => {
    if (!noteToDelete) return;
    deleteNote(noteToDelete.id);
    toast.success(`Deleted "${noteToDelete.title}"`);
    setNoteToDelete(null);
  };

  const hasFilters = Boolean(query.trim() || tab !== "all" || colorFilter);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-[24px] sm:text-[26px] font-bold tracking-[-0.025em] text-ink">
            Notes
          </h2>
          <p className="mt-0.5 text-[14px] text-ink-secondary">
            {/* Capture ideas and organize your writing into clear, structured pages. */}
          </p>
        </div>
        <Button onClick={handleNew}>
          <Plus className="h-4 w-4" />
          New Note
        </Button>
      </div>

      {/* Calm, Uncluttered Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-0 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search notes..."
              className="h-9 w-full rounded-[10px] border border-hairline bg-surface pl-9 pr-8 text-[13.5px] text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/10"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex shrink-0 rounded-[10px] border border-hairline bg-surface p-0.5">
            <button
              type="button"
              onClick={() => updatePrefs({ tab: "all" })}
              className={cn(
                "rounded-[8px] px-2.5 sm:px-3 py-1 font-heading text-[12.5px] font-semibold transition-colors cursor-pointer",
                tab === "all" ? "bg-selected text-brand" : "text-ink-secondary hover:text-ink"
              )}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => updatePrefs({ tab: "pinned" })}
              className={cn(
                "rounded-[8px] px-2.5 sm:px-3 py-1 font-heading text-[12.5px] font-semibold transition-colors cursor-pointer",
                tab === "pinned" ? "bg-selected text-brand" : "text-ink-secondary hover:text-ink"
              )}
            >
              Pinned{pinnedCount > 0 ? ` (${pinnedCount})` : ""}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 shrink-0">
          {/* Sort Dropdown */}
          <div className="relative" ref={sortMenuRef}>
            <button
              type="button"
              onClick={() => {
                setColorMenuOpen(false);
                setSortMenuOpen((v) => !v);
              }}
              aria-expanded={sortMenuOpen}
              aria-haspopup="menu"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3 font-heading text-[12.5px] font-semibold transition-colors cursor-pointer",
                sortMenuOpen
                  ? "border-brand-tint-mid bg-selected text-brand"
                  : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
              )}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{sortField === "updated_at" ? "Modified" : "Created"}</span>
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
                {[
                  { key: "updated_at" as const, label: "Last modified" },
                  { key: "created_at" as const, label: "Date created" },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    role="menuitem"
                    onClick={() => updatePrefs({ sortField: opt.key })}
                    className={cn(
                      "flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-[13px] font-medium transition-colors cursor-pointer",
                      sortField === opt.key ? "bg-selected text-brand" : "text-ink hover:bg-subtle"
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
                {[
                  { key: "desc" as const, label: "Newest first", icon: ArrowDown },
                  { key: "asc" as const, label: "Oldest first", icon: ArrowUp },
                ].map((opt) => {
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
                        sortDir === opt.key ? "bg-selected text-brand" : "text-ink hover:bg-subtle"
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

          {/* Color Filter Dropdown */}
          <div className="relative" ref={colorMenuRef}>
            <button
              type="button"
              onClick={() => {
                setSortMenuOpen(false);
                setColorMenuOpen((v) => !v);
              }}
              aria-expanded={colorMenuOpen}
              aria-haspopup="menu"
              title="Filter notes by color"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3 font-heading text-[12.5px] font-semibold transition-colors cursor-pointer",
                colorMenuOpen || activeColor
                  ? "border-brand-tint-mid bg-selected text-brand"
                  : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
              )}
            >
              {activeColor ? (
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: activeColor.hex }}
                />
              ) : (
                <Palette className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{activeColor ? activeColor.name : "Color"}</span>
            </button>

            {colorMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+6px)] z-30 w-[184px] rounded-[14px] border border-hairline bg-surface p-1.5 shadow-pebble space-y-0.5"
              >
                <p className="px-2.5 pt-1 pb-0.5 font-heading text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                  Filter by color
                </p>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    updatePrefs({ colorFilter: null });
                    setColorMenuOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-[13px] font-medium cursor-pointer",
                    !colorFilter ? "bg-selected text-brand" : "text-ink hover:bg-subtle"
                  )}
                >
                  <span>All colors</span>
                  {!colorFilter && <Check className="h-3.5 w-3.5" />}
                </button>
                {NOTE_COLOR_PRESETS.map((c) => {
                  const active = colorFilter === c.hex;
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        updatePrefs({ colorFilter: active ? null : c.hex });
                        setColorMenuOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-[13px] font-medium cursor-pointer",
                        active ? "bg-selected text-brand" : "text-ink hover:bg-subtle"
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: c.hex }}
                        />
                        {c.name}
                      </span>
                      {active && <Check className="h-3.5 w-3.5" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Grid / List Toggle */}
          <div className="inline-flex rounded-[10px] border border-hairline bg-surface p-0.5">
            <button
              type="button"
              aria-label="Grid view"
              title="Grid view"
              onClick={() => updatePrefs({ view: "grid" })}
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-[7px] cursor-pointer",
                view === "grid" ? "bg-selected text-brand" : "text-ink-muted hover:text-ink"
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="List view"
              title="List view"
              onClick={() => updatePrefs({ view: "list" })}
              className={cn(
                "inline-flex h-7 w-7 items-center justify-center rounded-[7px] cursor-pointer",
                view === "list" ? "bg-selected text-brand" : "text-ink-muted hover:text-ink"
              )}
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Active Color Filter Chip (only shown when active) */}
      {activeColor && (
        <div className="flex items-center gap-2 text-[12px]">
          <span className="text-ink-muted">Showing:</span>
          <button
            type="button"
            onClick={() => updatePrefs({ colorFilter: null })}
            className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 py-0.5 font-medium text-ink hover:bg-subtle cursor-pointer"
          >
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: activeColor.hex }}
            />
            {activeColor.name}
            <X className="h-3 w-3 text-ink-muted" />
          </button>
        </div>
      )}

      {/* Empty States */}
      {notes.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-hairline bg-surface px-6 py-16 text-center">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-[14px] bg-selected text-brand">
            <FileText className="h-6 w-6" />
          </span>
          <h3 className="mt-4 font-heading text-[17px] font-bold text-ink">
            Your ideas start here.
          </h3>
          <p className="mt-1 max-w-sm mx-auto text-[14px] text-ink-muted">
            Create your first note and organize thoughts with pages, checklists, and clean formatting.
          </p>
          <Button className="mt-5" onClick={handleNew}>
            <Plus className="h-4 w-4" />
            Create Note
          </Button>
        </div>
      ) : filteredNotes.length === 0 ? (
        <div className="rounded-[18px] border border-dashed border-hairline bg-surface px-6 py-12 text-center space-y-3">
          <p className="font-heading text-[15.5px] font-bold text-ink">No matching notes</p>
          <p className="text-[13.5px] text-ink-muted">
            Try clearing your search term or color filter.
          </p>
          {hasFilters && (
            <Button
              variant="soft"
              size="sm"
              onClick={() => {
                setQuery("");
                updatePrefs({ tab: "all", colorFilter: null });
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      ) : view === "grid" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredNotes.map((note) => {
            const pages = notePages
              .filter((p) => p.note_id === note.id)
              .sort((a, b) => a.sort_order - b.sort_order);
            const pageIds = new Set(pages.map((p) => p.id));
            const linkedTodoCount = todos.filter(
              (t) => !t.is_completed && t.note_page_id && pageIds.has(t.note_page_id)
            ).length;
            const snippet =
              pages.find((p) => p.content_text.trim())?.content_text.trim() ||
              "Open note to start writing...";
            const accent = note.color || "#580CF1";
            const displayTitle = note.title.trim() || "Untitled";
            const activeIso = note[sortField];
            const datePrefix = sortField === "created_at" ? "Created" : "Updated";

            return (
              <div
                key={note.id}
                onClick={() => router.push(noteHref(note.id))}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") router.push(noteHref(note.id));
                }}
                className="group relative overflow-hidden rounded-[18px] border border-hairline bg-surface p-5 transition-all hover:border-border-strong hover:shadow-soft cursor-pointer flex flex-col"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[3px]"
                  style={{ backgroundColor: accent }}
                />

                <div className="flex items-start justify-between gap-2">
                  <span
                    className="inline-flex h-10 w-10 items-center justify-center rounded-[11px] shrink-0"
                    style={{ backgroundColor: `${accent}16`, color: accent }}
                  >
                    {note.icon ? (
                      <span className="text-[19px] leading-none">{note.icon}</span>
                    ) : (
                      <FileText className="h-4.5 w-4.5" />
                    )}
                  </span>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePinNote(note.id);
                      }}
                      aria-label={note.is_pinned ? "Unpin note" : "Pin note"}
                      title={note.is_pinned ? "Unpin" : "Pin"}
                      className={cn(
                        "inline-flex h-8 w-8 items-center justify-center rounded-[8px] transition-colors cursor-pointer",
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
                        handleDuplicate(note.id);
                      }}
                      aria-label="Duplicate note"
                      title="Duplicate"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted opacity-100 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-subtle hover:text-ink transition-all cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(note.id, displayTitle);
                      }}
                      aria-label="Delete note"
                      title="Delete"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted opacity-100 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-[#FFF1F2] hover:text-[#E11D48] transition-all cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <h3 className="mt-3.5 truncate font-heading text-[16px] font-bold text-ink">
                  {displayTitle}
                </h3>
                <p className="mt-1.5 line-clamp-3 flex-1 text-[13.5px] leading-relaxed text-ink-secondary">
                  {snippet}
                </p>

                <div className="mt-4 flex items-end justify-between gap-2 pt-3 border-t border-hairline/70 text-[11.5px] text-ink-muted">
                  <div className="flex items-center gap-2 shrink-0">
                    <span>
                      {pages.length} page{pages.length === 1 ? "" : "s"}
                    </span>
                    {linkedTodoCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-selected px-2 py-0.5 font-medium text-brand">
                        <CheckSquare className="h-3 w-3" />
                        {linkedTodoCount}
                      </span>
                    )}
                  </div>
                  <div className="text-right leading-snug tabular-nums">
                    <p className="font-medium text-ink-secondary">
                      {datePrefix} {formatRelativeTime(activeIso)}
                    </p>
                    <p className="text-[10.5px] text-ink-muted">
                      {formatExactTimestamp(activeIso)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[18px] border border-hairline bg-surface divide-y divide-hairline overflow-hidden">
          {filteredNotes.map((note) => {
            const pages = notePages.filter((p) => p.note_id === note.id);
            const snippet = pages[0]?.content_text?.trim() || "Empty note";
            const accent = note.color || "#580CF1";
            const displayTitle = note.title.trim() || "Untitled";
            const activeIso = note[sortField];
            const datePrefix = sortField === "created_at" ? "Created" : "Updated";
            return (
              <div
                key={note.id}
                onClick={() => router.push(noteHref(note.id))}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") router.push(noteHref(note.id));
                }}
                className="flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-canvas/70 cursor-pointer"
              >
                <span
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
                  style={{ backgroundColor: `${accent}16`, color: accent }}
                >
                  {note.icon ? (
                    <span className="text-[17px]">{note.icon}</span>
                  ) : (
                    <FileText className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {note.is_pinned && <Pin className="h-3 w-3 shrink-0 text-brand" />}
                    <p className="truncate font-heading text-[14.5px] font-bold text-ink">
                      {displayTitle}
                    </p>
                  </div>
                  <p className="truncate text-[12.5px] text-ink-muted">{snippet}</p>
                  <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums md:hidden">
                    {formatRelativeTime(activeIso)} · {formatExactTimestamp(activeIso)}
                  </p>
                </div>
                <span className="hidden lg:inline text-[12px] text-ink-muted shrink-0">
                  {pages.length} page{pages.length === 1 ? "" : "s"}
                </span>
                <div className="hidden md:block text-right shrink-0 leading-snug tabular-nums">
                  <p className="text-[12px] font-medium text-ink-secondary">
                    {datePrefix} {formatRelativeTime(activeIso)}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    {formatExactTimestamp(activeIso)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(note.id, displayTitle);
                  }}
                  aria-label="Delete note"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-ink-muted hover:bg-[#FFF1F2] hover:text-[#E11D48] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(noteToDelete)}
        title="Delete this note?"
        description={
          noteToDelete
            ? `Are you sure you want to delete "${noteToDelete.title}" and all of its pages? This action cannot be undone.`
            : ""
        }
        hintSummary={
          isDefaultNotebookTitle(noteToDelete?.title)
            ? DEFAULT_NOTEBOOK_DELETE_HINT_SUMMARY
            : undefined
        }
        hintDetail={
          isDefaultNotebookTitle(noteToDelete?.title)
            ? DEFAULT_NOTEBOOK_DELETE_HINT_DETAIL
            : undefined
        }
        confirmLabel="Delete note"
        onConfirm={handleConfirmDeleteNote}
        onCancel={() => setNoteToDelete(null)}
      />
    </div>
  );
}
