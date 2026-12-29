"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  CloudCheck,
  CloudOff,
  CloudUpload,
  Copy,
  FileText,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { NoteRichEditor } from "@/components/notes/NoteRichEditor";
import { NoteStylePicker } from "@/components/notes/NoteStylePicker";
import { PromoteTodoModal } from "@/components/notes/PromoteTodoModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  countWords,
  DEFAULT_NOTEBOOK_DELETE_HINT_DETAIL,
  DEFAULT_NOTEBOOK_DELETE_HINT_SUMMARY,
  estimateReadingTime,
  isDefaultNotebookTitle,
} from "@/lib/notes";
import { noteHref } from "@/lib/routes";
import { getLocalDb } from "@/lib/db/dexie";
import { cn, formatRelativeTime } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type { Json } from "@/types/database";

export function NoteDetailClient({ noteId }: { noteId: string }) {
  const router = useRouter();
  const isDraft = noteId === "new";

  const userId = useWorkspaceStore((s) => s.userId);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const switchWorkspace = useWorkspaceStore((s) => s.switchWorkspace);
  const notes = useWorkspaceStore((s) => s.notes);
  const notePages = useWorkspaceStore((s) => s.notePages);
  const todos = useWorkspaceStore((s) => s.todos);
  const syncStatus = useWorkspaceStore((s) => s.syncStatus);
  const pendingCount = useWorkspaceStore((s) => s.pendingCount);

  const createNote = useWorkspaceStore((s) => s.createNote);
  const updateNote = useWorkspaceStore((s) => s.updateNote);
  const togglePinNote = useWorkspaceStore((s) => s.togglePinNote);
  const deleteNote = useWorkspaceStore((s) => s.deleteNote);
  const createNotePage = useWorkspaceStore((s) => s.createNotePage);
  const updateNotePage = useWorkspaceStore((s) => s.updateNotePage);
  const reorderNotePages = useWorkspaceStore((s) => s.reorderNotePages);
  const duplicateNotePage = useWorkspaceStore((s) => s.duplicateNotePage);
  const deleteNotePage = useWorkspaceStore((s) => s.deleteNotePage);
  const toggleTodo = useWorkspaceStore((s) => s.toggleTodo);
  const flushSyncNow = useWorkspaceStore((s) => s.flushSyncNow);

  // Draft state (never persisted to Dexie or Supabase until user clicks Save)
  const [draftTitle, setDraftTitle] = useState("");
  const [draftPageTitle, setDraftPageTitle] = useState("");
  const [draftIcon, setDraftIcon] = useState<string | null>(null);
  const [draftColor, setDraftColor] = useState("#580CF1");
  const [draftPinned, setDraftPinned] = useState(false);
  const [draftText, setDraftText] = useState("");
  const draftJsonRef = useRef<NonNullable<Json>>({});
  const getContentRef = useRef<(() => { json: NonNullable<Json>; text: string } | null) | null>(null);

  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [railCollapsedOverride, setRailCollapsedOverride] = useState<boolean | null>(null);
  const storedRailCollapsed = useSyncExternalStore(
    (onStoreChange) => {
      const onStorage = () => onStoreChange();
      window.addEventListener("storage", onStorage);
      return () => window.removeEventListener("storage", onStorage);
    },
    () => {
      try {
        const userVal = userId
          ? window.localStorage.getItem(`pebble_notes_rail_collapsed:${userId}`)
          : null;
        const saved = userVal ?? window.localStorage.getItem("pebble_notes_rail_collapsed");
        return saved === "1";
      } catch {
        return false;
      }
    },
    () => false
  );
  const railCollapsed = railCollapsedOverride ?? storedRailCollapsed;
  const toggleRailCollapsed = useCallback(
    (next: boolean) => {
      setRailCollapsedOverride(next);
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem("pebble_notes_rail_collapsed", next ? "1" : "0");
        if (userId) {
          window.localStorage.setItem(`pebble_notes_rail_collapsed:${userId}`, next ? "1" : "0");
        }
      } catch {
        // ignore storage errors
      }
    },
    [userId]
  );
  const [pageMenuId, setPageMenuId] = useState<string | null>(null);
  const [noteMenuOpen, setNoteMenuOpen] = useState(false);
  const [linkedOpen, setLinkedOpen] = useState(true);
  const [promoteDraft, setPromoteDraft] = useState<string | null>(null);
  const [editorDirty, setEditorDirty] = useState(false);
  const [savingManual, setSavingManual] = useState(false);
  const [confirmDeleteNote, setConfirmDeleteNote] = useState(false);
  const [pageToDelete, setPageToDelete] = useState<{ id: string; title: string } | null>(null);
  const [otherWorkspaceLookup, setOtherWorkspaceLookup] = useState<{
    noteId: string;
    activeWorkspaceId: string | null;
    ownerId: string | null;
  } | null>(null);

  const note = isDraft ? null : notes.find((n) => n.id === noteId);
  const otherWorkspaceOwner = useMemo(() => {
    if (
      isDraft ||
      note ||
      !otherWorkspaceLookup ||
      otherWorkspaceLookup.noteId !== noteId ||
      otherWorkspaceLookup.activeWorkspaceId !== activeWorkspaceId ||
      !otherWorkspaceLookup.ownerId
    ) {
      return null;
    }
    return workspaces.find((w) => w.id === otherWorkspaceLookup.ownerId) ?? null;
  }, [isDraft, note, otherWorkspaceLookup, noteId, activeWorkspaceId, workspaces]);

  useEffect(() => {
    if (isDraft || note || !userId) return;
    let active = true;
    void getLocalDb()
      .notes.get(noteId)
      .then((dbNote) => {
        if (!active) return;
        const ownerId =
          dbNote &&
          !dbNote.deleted_at &&
          dbNote.user_id === userId &&
          dbNote.workspace_id !== activeWorkspaceId
            ? dbNote.workspace_id
            : null;
        setOtherWorkspaceLookup({
          noteId,
          activeWorkspaceId,
          ownerId,
        });
      });
    return () => {
      active = false;
    };
  }, [isDraft, note, noteId, userId, activeWorkspaceId]);
  const pages = useMemo(
    () =>
      isDraft
        ? []
        : notePages
            .filter((p) => p.note_id === noteId)
            .sort((a, b) => a.sort_order - b.sort_order),
    [isDraft, notePages, noteId]
  );

  const activePage = isDraft ? null : pages.find((p) => p.id === activePageId) ?? pages[0];

  const linkedTodos = useMemo(() => {
    if (!activePage) return [];
    return todos.filter((t) => t.note_page_id === activePage.id);
  }, [todos, activePage]);

  const handleManualSave = useCallback(async () => {
    const latest = getContentRef.current?.() ?? null;
    if (isDraft) {
      const finalJson = latest?.json ?? draftJsonRef.current;
      const finalText = latest?.text ?? draftText;
      const cleanTitle = draftTitle.trim();
      const cleanPageTitle = draftPageTitle.trim();
      const cleanBody = finalText.trim();
      if (!cleanTitle && !cleanPageTitle && !cleanBody) {
        toast.info("Add a title or write something before saving.");
        return;
      }
      setSavingManual(true);
      try {
        const { note: created } = createNote({
          title: cleanTitle,
          pageTitle: cleanPageTitle,
          icon: draftIcon,
          color: draftColor,
          isPinned: draftPinned,
          bodyText: finalText,
          contentJson: finalJson,
        });
        await flushSyncNow();
        toast.success("Note saved");
        router.replace(noteHref(created.id));
      } finally {
        setSavingManual(false);
      }
      return;
    }

    if (!note) return;
    setSavingManual(true);
    try {
      if (latest && activePage) {
        updateNotePage(activePage.id, {
          content_json: latest.json,
          content_text: latest.text,
        });
      }
      await flushSyncNow();
      toast.success("Saved");
    } finally {
      setSavingManual(false);
    }
  }, [
    isDraft,
    draftTitle,
    draftPageTitle,
    draftText,
    draftIcon,
    draftColor,
    draftPinned,
    createNote,
    updateNotePage,
    activePage,
    flushSyncNow,
    router,
    note,
  ]);

  // Keyboard shortcut: Ctrl/Cmd + S saves immediately
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleManualSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleManualSave]);

  if (!isDraft && !note) {
    if (otherWorkspaceOwner) {
      return (
        <div className="mx-auto max-w-lg rounded-[20px] border border-hairline bg-surface p-8 sm:p-10 text-center space-y-4">
          <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-[12px] bg-selected text-brand">
            <FileText className="h-5 w-5" />
          </span>
          <div className="space-y-1.5">
            <h2 className="font-heading text-[18px] font-bold text-ink">
              This note is in {otherWorkspaceOwner.name}
            </h2>
            <p className="text-[13.5px] leading-relaxed text-ink-secondary">
              Switch to <strong className="text-ink">{otherWorkspaceOwner.name}</strong> to view or edit it. Notes stay separate across workspaces.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                void switchWorkspace(otherWorkspaceOwner.id).then((ws) => {
                  if (ws) toast.success(`Switched to ${ws.name}`);
                });
              }}
              className="inline-flex h-10 items-center justify-center rounded-[11px] bg-brand px-4 font-heading text-[13.5px] font-semibold text-white hover:bg-brand-hover cursor-pointer"
            >
              Switch to {otherWorkspaceOwner.name}
            </button>
            <Link
              href="/notes"
              className="inline-flex h-10 items-center gap-1.5 rounded-[11px] border border-hairline bg-surface px-4 font-heading text-[13.5px] font-semibold text-ink-secondary hover:bg-subtle"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Notes
            </Link>
          </div>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-lg rounded-[20px] border border-hairline bg-surface p-10 text-center space-y-3">
        <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-[12px] bg-selected text-brand">
          <FileText className="h-5 w-5" />
        </span>
        <h2 className="font-heading text-[18px] font-bold text-ink">Note not found</h2>
        <p className="text-[13.5px] text-ink-muted">
          This note may have been deleted, belongs to another workspace, or hasn&apos;t synced yet.
        </p>
        <Link
          href="/notes"
          className="inline-flex items-center gap-1.5 font-heading text-[14px] font-semibold text-brand hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Notes
        </Link>
      </div>
    );
  }

  const currentTitle = isDraft ? draftTitle : note!.title;
  const currentPageTitle = isDraft ? draftPageTitle : activePage?.title ?? "";
  const currentIcon = isDraft ? draftIcon : note!.icon;
  const accent = isDraft ? draftColor : note!.color || "#580CF1";
  const currentPinned = isDraft ? draftPinned : note!.is_pinned;
  const currentBodyText = isDraft ? draftText : activePage?.content_text ?? "";
  const wordCount = countWords(currentBodyText);
  const draftHasContent = Boolean(draftTitle.trim() || draftPageTitle.trim() || draftText.trim());
  const isUnsaved = isDraft ? draftHasContent : editorDirty || pendingCount > 0 || syncStatus === "syncing";

  const handleAddPage = () => {
    if (isDraft) {
      toast.info("Save this note first to add more pages.");
      return;
    }
    const page = createNotePage(note!.id, "");
    if (page) setActivePageId(page.id);
  };

  const handleMovePage = (pageId: string, dir: -1 | 1) => {
    if (isDraft) return;
    const idx = pages.findIndex((p) => p.id === pageId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= pages.length) return;
    const ordered = pages.map((p) => p.id);
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(nextIdx, 0, moved);
    reorderNotePages(note!.id, ordered);
    setPageMenuId(null);
  };

  const handleDuplicatePage = (pageId: string) => {
    const copy = duplicateNotePage(pageId);
    if (copy) {
      setActivePageId(copy.id);
      toast.success("Page duplicated");
    }
    setPageMenuId(null);
  };

  const handleDeletePage = (pageId: string) => {
    if (pages.length <= 1) {
      toast.error("A note must have at least one page.");
      setPageMenuId(null);
      return;
    }
    const target = pages.find((p) => p.id === pageId);
    setPageMenuId(null);
    setPageToDelete({
      id: pageId,
      title: target?.title.trim() || "Untitled",
    });
  };

  const handleConfirmDeletePage = () => {
    if (!pageToDelete) return;
    deleteNotePage(pageToDelete.id);
    if (activePage?.id === pageToDelete.id) {
      const next = pages.find((p) => p.id !== pageToDelete.id);
      setActivePageId(next?.id ?? null);
    }
    setPageToDelete(null);
    toast.success("Page deleted");
  };

  const handleCopyPlainText = async () => {
    try {
      await navigator.clipboard.writeText(
        `${currentTitle}\n${currentPageTitle}\n\n${currentBodyText}`.trim()
      );
      toast.success("Page text copied to clipboard");
    } catch {
      toast.error("Unable to copy right now.");
    }
    setNoteMenuOpen(false);
  };

  const SyncIcon =
    syncStatus === "offline"
      ? CloudOff
      : isUnsaved
      ? CloudUpload
      : CloudCheck;

  const isSyncing = syncStatus === "syncing";
  const statusLabel = isDraft
    ? draftHasContent
      ? "Unsaved draft"
      : "Draft"
    : syncStatus === "offline"
    ? "Offline"
    : isSyncing
    ? "Syncing…"
    : isUnsaved
    ? "Pending sync"
    : `Saved ${formatRelativeTime(note!.updated_at)}`;

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-2.5">
        <Link
          href="/notes"
          className="inline-flex items-center gap-1.5 font-heading text-[13.5px] font-semibold text-ink-secondary hover:text-ink transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          All Notes
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Cloud Status Pill */}
          <span
            className={cn(
              "hidden md:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium tabular-nums",
              isDraft
                ? "border-hairline bg-subtle text-ink-secondary"
                : syncStatus === "offline"
                ? "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]"
                : isUnsaved
                ? "border-brand-tint-mid bg-selected text-brand"
                : "border-[#A7F3D0] bg-[#ECFDF3] text-[#047857]"
            )}
          >
            {!isDraft && <SyncIcon className={cn("h-3.5 w-3.5", isSyncing && "animate-pulse")} />}
            {statusLabel}
          </span>

          {/* Explicit Save Icon Button */}
          <button
            type="button"
            onClick={() => void handleManualSave()}
            disabled={savingManual}
            title="Save note (Ctrl/⌘ + S)"
            aria-label="Save note"
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3 font-heading text-[13px] font-semibold transition-all cursor-pointer disabled:opacity-60",
              isDraft || isUnsaved
                ? "border-transparent bg-brand text-white hover:bg-brand-hover shadow-[0_1px_2px_rgba(65,7,227,0.18)]"
                : "border-hairline bg-surface text-ink-secondary hover:bg-subtle hover:text-ink"
            )}
          >
            <Save className="h-4 w-4" />
            <span>{savingManual ? "Saving…" : "Save"}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              isDraft ? setDraftPinned((v) => !v) : togglePinNote(note!.id)
            }
            aria-label={currentPinned ? "Unpin note" : "Pin note"}
            title={currentPinned ? "Unpin note" : "Pin note"}
            className={cn(
              "inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-hairline transition-colors cursor-pointer",
              currentPinned
                ? "bg-selected text-brand border-brand-tint-mid"
                : "bg-surface text-ink-secondary hover:bg-subtle hover:text-ink"
            )}
          >
            <Pin className="h-4 w-4" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setNoteMenuOpen((v) => !v)}
              aria-label="More note actions"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-hairline bg-surface text-ink-secondary hover:bg-subtle hover:text-ink cursor-pointer"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {noteMenuOpen && (
              <div
                className="absolute right-0 mt-1.5 z-40 w-48 rounded-[13px] border border-hairline bg-surface p-1.5 shadow-pebble"
                onMouseLeave={() => setNoteMenuOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => void handleCopyPlainText()}
                  className="flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-[13px] font-medium text-ink hover:bg-subtle cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5 text-ink-secondary" />
                  Copy page text
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNoteMenuOpen(false);
                    if (isDraft) {
                      router.replace("/notes");
                    } else {
                      setConfirmDeleteNote(true);
                    }
                  }}
                  className="flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-[13px] font-medium text-[#E11D48] hover:bg-[#FFF1F2] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isDraft ? "Discard draft" : "Delete note"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Split-Pane Editor Card */}
      <div className="rounded-[22px] border border-hairline bg-surface shadow-soft overflow-x-clip flex flex-col lg:flex-row min-h-[600px]">
        {/* Desktop Collapsible Pages Rail */}
        {railCollapsed ? (
          <aside className="hidden lg:flex w-11 shrink-0 flex-col items-center border-r border-hairline bg-canvas/70 py-3 gap-2">
            <button
              type="button"
              onClick={() => toggleRailCollapsed(false)}
              aria-label="Expand pages rail"
              title={`Show pages rail (${isDraft ? 1 : pages.length})`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleAddPage}
              aria-label="Add page"
              title="Add new page"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-secondary hover:bg-selected hover:text-brand cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </aside>
        ) : (
          <aside className="hidden lg:flex w-[220px] shrink-0 flex-col border-r border-hairline bg-canvas/70">
            <div className="flex items-center justify-between px-3.5 py-3 border-b border-hairline">
              <span className="font-heading text-[11.5px] font-bold uppercase tracking-wider text-ink-muted">
                Pages ({isDraft ? 1 : pages.length})
              </span>
              <button
                type="button"
                onClick={() => toggleRailCollapsed(true)}
                aria-label="Collapse pages rail"
                title="Collapse pages rail"
                className="inline-flex h-6 w-6 items-center justify-center rounded-[7px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
              >
                <PanelLeftClose className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {isDraft ? (
                <div className="flex items-center justify-between rounded-[10px] bg-selected px-2.5 py-2 font-heading text-[13px] font-semibold text-brand">
                  <span className="truncate">{draftPageTitle.trim() || "Untitled"}</span>
                </div>
              ) : (
                pages.map((p, idx) => {
                  const active = activePage?.id === p.id;
                  const menuOpen = pageMenuId === p.id;
                  return (
                    <div key={p.id} className="relative group">
                      <div
                        onClick={() => setActivePageId(p.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") setActivePageId(p.id);
                        }}
                        className={cn(
                          "flex items-center justify-between gap-1.5 rounded-[10px] px-2.5 py-2 text-[13px] transition-colors cursor-pointer",
                          active
                            ? "bg-selected font-heading font-semibold text-brand"
                            : "text-ink-secondary hover:bg-subtle hover:text-ink"
                        )}
                      >
                        <span className="truncate">{p.title.trim() || "Untitled"}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPageMenuId(menuOpen ? null : p.id);
                          }}
                          aria-label={`Page actions for ${p.title || "Untitled"}`}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-surface/80 text-ink-muted hover:text-ink cursor-pointer"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {menuOpen && (
                        <div
                          className="absolute right-1 top-full mt-1 z-30 w-40 rounded-[12px] border border-hairline bg-surface p-1 shadow-pebble"
                          onMouseLeave={() => setPageMenuId(null)}
                        >
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMovePage(p.id, -1)}
                            className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] text-ink hover:bg-subtle disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" /> Move up
                          </button>
                          <button
                            type="button"
                            disabled={idx === pages.length - 1}
                            onClick={() => handleMovePage(p.id, 1)}
                            className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] text-ink hover:bg-subtle disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" /> Move down
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicatePage(p.id)}
                            className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] text-ink hover:bg-subtle cursor-pointer"
                          >
                            <Copy className="h-3.5 w-3.5" /> Duplicate
                          </button>
                          <div className="my-1 border-t border-hairline" />
                          <button
                            type="button"
                            onClick={() => handleDeletePage(p.id)}
                            className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12.5px] text-[#E11D48] hover:bg-[#FFF1F2] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleAddPage}
                  className="flex w-full items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-border-strong bg-surface py-2 font-heading text-[12.5px] font-semibold text-ink-secondary hover:border-brand hover:text-brand transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Page
                </button>
              </div>
            </div>
          </aside>
        )}

        {/* Right Paper Editor Area */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Mobile Horizontal Page Pills */}
          <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-hairline bg-canvas/70 px-4 py-2.5">
            {isDraft ? (
              <span className="shrink-0 rounded-full bg-selected px-3.5 py-1.5 font-heading text-[12.5px] font-semibold text-brand">
                {draftPageTitle.trim() || "Untitled"}
              </span>
            ) : (
              pages.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActivePageId(p.id)}
                  className={cn(
                    "shrink-0 rounded-full px-3.5 py-1.5 font-heading text-[12.5px] font-semibold transition-colors",
                    activePage?.id === p.id
                      ? "bg-selected text-brand"
                      : "bg-surface border border-hairline text-ink-secondary"
                  )}
                >
                  {p.title.trim() || "Untitled"}
                </button>
              ))
            )}
            <button
              type="button"
              onClick={handleAddPage}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-border-strong bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink-secondary"
            >
              <Plus className="h-3.5 w-3.5" />
              Page
            </button>
          </div>

          <div
            className={cn(
              "flex-1 min-w-0 w-full px-4 sm:px-7 lg:px-9 py-6 sm:py-8 mx-auto space-y-5",
              "max-w-[920px]"
            )}
          >
            {/* Icon/Color Picker + Note Title */}
            <div className="flex items-start gap-3.5">
              <NoteStylePicker
                icon={currentIcon}
                color={accent}
                onChange={(patch) => {
                  if (isDraft) {
                    if ("icon" in patch) setDraftIcon(patch.icon ?? null);
                    if (patch.color) setDraftColor(patch.color);
                  } else {
                    updateNote(note!.id, patch);
                  }
                }}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <input
                  type="text"
                  autoFocus={isDraft}
                  value={currentTitle}
                  onChange={(e) =>
                    isDraft
                      ? setDraftTitle(e.target.value)
                      : updateNote(note!.id, { title: e.target.value })
                  }
                  placeholder="Note title"
                  className="w-full bg-transparent font-heading text-[24px] sm:text-[30px] font-extrabold leading-tight tracking-[-0.025em] text-ink placeholder:text-ink-muted/70 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-muted">
                  <span className="tabular-nums">{wordCount} words</span>
                  <span>·</span>
                  <span className="tabular-nums">{estimateReadingTime(wordCount)}</span>
                  {linkedTodos.length > 0 && (
                    <>
                      <span>·</span>
                      <span className="font-medium text-brand">
                        {linkedTodos.filter((t) => !t.is_completed).length} linked task
                        {linkedTodos.filter((t) => !t.is_completed).length === 1 ? "" : "s"}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Active Page Title Row (Empty by default — never prefilled with "Overview") */}
            <div className="flex items-center justify-between gap-2 border-b border-hairline pb-3">
              <input
                type="text"
                value={currentPageTitle}
                onChange={(e) =>
                  isDraft
                    ? setDraftPageTitle(e.target.value)
                    : activePage && updateNotePage(activePage.id, { title: e.target.value })
                }
                placeholder="Page title"
                aria-label="Active page title"
                className="flex-1 min-w-0 bg-transparent font-heading text-[15px] font-bold text-ink-secondary placeholder:text-ink-muted/70 focus:text-ink focus:outline-none"
              />
              {!isDraft && activePage && (
                <div className="flex lg:hidden items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleDuplicatePage(activePage.id)}
                    aria-label="Duplicate page"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-ink-muted hover:bg-subtle"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePage(activePage.id)}
                    aria-label="Delete page"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] text-ink-muted hover:bg-[#FFF1F2] hover:text-[#E11D48]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Collapsible Linked To-Dos */}
            {!isDraft && linkedTodos.length > 0 && (
              <div className="rounded-[14px] border border-brand-tint-mid/70 bg-canvas/80 px-4 py-3 space-y-2">
                <button
                  type="button"
                  onClick={() => setLinkedOpen((v) => !v)}
                  className="flex w-full items-center justify-between text-left cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 font-heading text-[12.5px] font-bold text-brand">
                    <CheckSquare className="h-3.5 w-3.5" />
                    Linked Tasks ({linkedTodos.length})
                  </span>
                  {linkedOpen ? (
                    <ChevronDown className="h-4 w-4 text-brand" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-brand" />
                  )}
                </button>
                {linkedOpen && (
                  <ul className="space-y-1.5 pt-1">
                    {linkedTodos.map((t) => (
                      <li key={t.id} className="flex items-center gap-2.5 text-[13.5px]">
                        <button
                          type="button"
                          onClick={() => {
                            const wasCompleted = t.is_completed;
                            toggleTodo(t.id);
                            if (!wasCompleted) {
                              toast.success("Task marked complete");
                            }
                          }}
                          aria-label={`Toggle ${t.title}`}
                          className={cn(
                            "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors cursor-pointer",
                            t.is_completed
                              ? "border-[#12B76A] bg-[#12B76A] text-white"
                              : "border-border-strong bg-surface hover:border-brand"
                          )}
                        >
                          {t.is_completed && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                        </button>
                        <span
                          className={cn(
                            "truncate",
                            t.is_completed ? "text-ink-muted line-through" : "text-ink font-medium"
                          )}
                        >
                          {t.title}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Tiptap Rich Editor */}
            <NoteRichEditor
              key={isDraft ? "draft" : activePage?.id}
              pageId={isDraft ? "draft" : activePage?.id ?? "draft"}
              initialJson={isDraft ? {} : activePage?.content_json}
              initialText={isDraft ? "" : activePage?.content_text ?? ""}
              linkedTodos={isDraft ? [] : linkedTodos}
              onToggleLinkedTodo={(todoId) => {
                const target = linkedTodos.find((t) => t.id === todoId);
                toggleTodo(todoId);
                if (target && !target.is_completed) {
                  toast.success("Task marked complete");
                }
              }}
              getContentRef={getContentRef}
              onDirtyChange={setEditorDirty}
              onSave={(json: NonNullable<Json>, text: string) => {
                if (isDraft) {
                  draftJsonRef.current = json;
                  setDraftText(text);
                } else if (activePage) {
                  updateNotePage(activePage.id, { content_json: json, content_text: text });
                }
              }}
              onPromoteTodo={(text) => {
                if (isDraft) {
                  toast.info("Save this note first to link tasks to it.");
                  return;
                }
                setPromoteDraft(text);
              }}
            />
          </div>
        </div>
      </div>

      {/* Promote to To-Do Modal */}
      {promoteDraft !== null && activePage && (
        <PromoteTodoModal
          initialTitle={promoteDraft}
          notePageId={activePage.id}
          notePageTitle={activePage.title.trim() || "Untitled"}
          onClose={() => setPromoteDraft(null)}
        />
      )}

      <ConfirmDialog
        open={confirmDeleteNote}
        title="Delete this note?"
        description={`Are you sure you want to delete "${currentTitle.trim() || "Untitled"}" and all of its pages? This action cannot be undone.`}
        hintSummary={
          isDefaultNotebookTitle(currentTitle)
            ? DEFAULT_NOTEBOOK_DELETE_HINT_SUMMARY
            : undefined
        }
        hintDetail={
          isDefaultNotebookTitle(currentTitle)
            ? DEFAULT_NOTEBOOK_DELETE_HINT_DETAIL
            : undefined
        }
        confirmLabel="Delete note"
        onConfirm={() => {
          if (!note) return;
          deleteNote(note.id);
          setConfirmDeleteNote(false);
          toast.success("Note deleted");
          router.replace("/notes");
        }}
        onCancel={() => setConfirmDeleteNote(false)}
      />

      <ConfirmDialog
        open={Boolean(pageToDelete)}
        title="Delete this page?"
        description={
          pageToDelete
            ? `Are you sure you want to delete "${pageToDelete.title}"? This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete page"
        onConfirm={handleConfirmDeletePage}
        onCancel={() => setPageToDelete(null)}
      />
    </div>
  );
}
