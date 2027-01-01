"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Highlight from "@tiptap/extension-highlight";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Check,
  CheckSquare,
  ChevronDown,
  Code,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  ListTodo,
  Minus,
  MoreHorizontal,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  extractPlainTextFromDoc,
  extractTaskItemOwnText,
  normalizeLinkedTaskTitle,
  resolveTiptapContent,
} from "@/lib/notes";
import type { Json, Todo } from "@/types/database";

interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  keywords: string[];
  icon: typeof Heading1;
  shortcut?: string;
  run: (editor: Editor) => void;
}

const BLOCK_COMMANDS: SlashCommandItem[] = [
  {
    id: "text",
    label: "Text",
    description: "Plain paragraph",
    keywords: ["p", "paragraph", "text", "normal"],
    icon: Pilcrow,
    run: (editor) => editor.chain().focus().setParagraph().run(),
  },
  {
    id: "h1",
    label: "Heading 1",
    description: "Big section heading",
    keywords: ["h1", "heading", "title", "big"],
    icon: Heading1,
    shortcut: "#",
    run: (editor) => editor.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    id: "h2",
    label: "Heading 2",
    description: "Medium section heading",
    keywords: ["h2", "heading", "subtitle", "section"],
    icon: Heading2,
    shortcut: "##",
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: "h3",
    label: "Heading 3",
    description: "Small sub-heading",
    keywords: ["h3", "heading", "sub"],
    icon: Heading3,
    shortcut: "###",
    run: (editor) => editor.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: "bullet",
    label: "Bullet list",
    description: "Simple bulleted points",
    keywords: ["ul", "bullet", "list", "points"],
    icon: List,
    shortcut: "-",
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    id: "ordered",
    label: "Numbered list",
    description: "Ordered steps",
    keywords: ["ol", "number", "ordered", "list"],
    icon: ListOrdered,
    shortcut: "1.",
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    id: "checklist",
    label: "Checklist",
    description: "Interactive to-do items",
    keywords: ["todo", "task", "check", "checkbox", "checklist"],
    icon: CheckSquare,
    shortcut: "[]",
    run: (editor) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    id: "quote",
    label: "Quote",
    description: "Callout or citation",
    keywords: ["quote", "blockquote", "callout"],
    icon: Quote,
    shortcut: ">",
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    id: "codeblock",
    label: "Code block",
    description: "Monospace snippet",
    keywords: ["code", "pre", "snippet"],
    icon: Code2,
    shortcut: "```",
    run: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: "divider",
    label: "Divider",
    description: "Subtle horizontal line",
    keywords: ["hr", "divider", "line", "rule"],
    icon: Minus,
    shortcut: "---",
    run: (editor) => editor.chain().focus().setHorizontalRule().run(),
  },
];

interface SlashState {
  open: boolean;
  query: string;
  rangeFrom: number;
  rangeTo: number;
  top: number;
  left: number;
  selectedIndex: number;
}

const CLOSED_SLASH: SlashState = {
  open: false,
  query: "",
  rangeFrom: 0,
  rangeTo: 0,
  top: 0,
  left: 0,
  selectedIndex: 0,
};

interface NoteRichEditorProps {
  pageId: string;
  initialJson: Json | null | undefined;
  initialText: string;
  linkedTodos?: Todo[];
  onToggleLinkedTodo?: (todoId: string) => void;
  onSave: (contentJson: NonNullable<Json>, contentText: string) => void;
  onPromoteTodo: (text: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  getContentRef?: React.MutableRefObject<(() => { json: NonNullable<Json>; text: string } | null) | null>;
}

function collectTaskStates(editor: Editor): Map<string, boolean[]> {
  const map = new Map<string, boolean[]>();
  editor.state.doc.descendants((node) => {
    if (node.type.name === "taskItem") {
      const norm = normalizeLinkedTaskTitle(extractTaskItemOwnText(node.toJSON()));
      if (norm) {
        const list = map.get(norm) ?? [];
        list.push(Boolean(node.attrs.checked));
        map.set(norm, list);
      }
      return true;
    }
    return true;
  });
  return map;
}

function getSlashContext(editor: Editor): Omit<SlashState, "selectedIndex"> | null {
  const { selection } = editor.state;
  if (!selection.empty) return null;
  const { $from } = selection;
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, "\n", "\0");
  const match = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9]*)$/);
  if (!match) return null;

  const query = match[1] ?? "";
  const slashLength = query.length + 1;
  const rangeFrom = $from.pos - slashLength;
  const rangeTo = $from.pos;

  let top = 120;
  let left = 24;
  try {
    const coords = editor.view.coordsAtPos($from.pos);
    const maxLeft = Math.max(16, window.innerWidth - 280);
    left = Math.min(Math.max(16, coords.left), maxLeft);
    const spaceBelow = window.innerHeight - coords.bottom;
    top = spaceBelow < 290 ? Math.max(16, coords.top - 280) : coords.bottom + 8;
  } catch {
    // Fallback position
  }

  return { open: true, query, rangeFrom, rangeTo, top, left };
}

function getActiveBlockInfo(editor: Editor): { id: string; label: string; icon: typeof Pilcrow } {
  if (editor.isActive("heading", { level: 1 })) return { id: "h1", label: "Heading 1", icon: Heading1 };
  if (editor.isActive("heading", { level: 2 })) return { id: "h2", label: "Heading 2", icon: Heading2 };
  if (editor.isActive("heading", { level: 3 })) return { id: "h3", label: "Heading 3", icon: Heading3 };
  if (editor.isActive("taskList")) return { id: "checklist", label: "Checklist", icon: CheckSquare };
  if (editor.isActive("bulletList")) return { id: "bullet", label: "Bullet list", icon: List };
  if (editor.isActive("orderedList")) return { id: "ordered", label: "Numbered", icon: ListOrdered };
  if (editor.isActive("blockquote")) return { id: "quote", label: "Quote", icon: Quote };
  if (editor.isActive("codeBlock")) return { id: "codeblock", label: "Code block", icon: Code2 };
  return { id: "text", label: "Text", icon: Pilcrow };
}

function ToolbarBtn({
  active,
  onClick,
  title,
  disabled = false,
  className,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  title: string;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed",
        active
          ? "bg-selected text-brand"
          : "text-ink-secondary hover:bg-subtle hover:text-ink",
        className
      )}
    >
      {children}
    </button>
  );
}

export function NoteRichEditor({
  pageId,
  initialJson,
  initialText,
  linkedTodos = [],
  onToggleLinkedTodo,
  onSave,
  onPromoteTodo,
  onDirtyChange,
  getContentRef,
}: NoteRichEditorProps) {
  const [slash, setSlash] = useState<SlashState>(CLOSED_SLASH);
  const [blockMenuOpen, setBlockMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const blockMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const slashRef = useRef<SlashState>(CLOSED_SLASH);
  const slashMenuRef = useRef<HTMLDivElement | null>(null);
  const slashItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const slashShouldScrollRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPayloadRef = useRef<{ json: NonNullable<Json>; text: string } | null>(null);
  const onSaveRef = useRef(onSave);
  const onDirtyRef = useRef(onDirtyChange);
  const linkedTodosRef = useRef<Todo[]>(linkedTodos);
  const onToggleLinkedTodoRef = useRef(onToggleLinkedTodo);
  const prevTaskStatesRef = useRef<Map<string, boolean[]>>(new Map());
  const isApplyingExternalSyncRef = useRef(false);
  const lastLocalSaveJsonRef = useRef<string>("");
  const editorRef = useRef<Editor | null>(null);
  const [, forceToolbarTick] = useState(0);

  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  useEffect(() => {
    onDirtyRef.current = onDirtyChange;
  }, [onDirtyChange]);

  useEffect(() => {
    linkedTodosRef.current = linkedTodos;
  }, [linkedTodos]);

  useEffect(() => {
    onToggleLinkedTodoRef.current = onToggleLinkedTodo;
  }, [onToggleLinkedTodo]);

  useEffect(() => {
    slashRef.current = slash;
  }, [slash]);

  // Close menus on outside click / Escape
  useEffect(() => {
    if (!blockMenuOpen && !moreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (blockMenuRef.current && !blockMenuRef.current.contains(e.target as Node)) {
        setBlockMenuOpen(false);
      }
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setBlockMenuOpen(false);
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [blockMenuOpen, moreMenuOpen]);

  const filteredCommands = useMemo(() => {
    const q = slash.query.trim().toLowerCase();
    if (!q) return BLOCK_COMMANDS;
    return BLOCK_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.keywords.some((k) => k.includes(q))
    );
  }, [slash.query]);

  const filteredRef = useRef(filteredCommands);
  useEffect(() => {
    filteredRef.current = filteredCommands;
  }, [filteredCommands]);

  useEffect(() => {
    if (!slash.open || !slashShouldScrollRef.current) return;
    slashShouldScrollRef.current = false;

    const container = slashMenuRef.current;
    if (!container || filteredCommands.length === 0) return;

    const clampedIndex = Math.min(slash.selectedIndex, filteredCommands.length - 1);
    const item = slashItemRefs.current[clampedIndex];
    if (!item) return;

    if (clampedIndex === 0) {
      container.scrollTop = 0;
      return;
    }

    const padding = 6;
    const itemTop = item.offsetTop;
    const itemBottom = itemTop + item.offsetHeight;
    const viewTop = container.scrollTop;
    const viewBottom = viewTop + container.clientHeight;

    if (itemTop - padding < viewTop) {
      container.scrollTop = Math.max(0, itemTop - padding);
    } else if (itemBottom + padding > viewBottom) {
      container.scrollTop = itemBottom + padding - container.clientHeight;
    }
  }, [slash.open, slash.selectedIndex, slash.query, filteredCommands.length]);

  const syncSlashFromEditor = (ed: Editor) => {
    const ctx = getSlashContext(ed);
    if (ctx) {
      if (!slashRef.current.open || slashRef.current.query !== ctx.query) {
        slashShouldScrollRef.current = true;
      }
      setSlash((prev) => ({
        ...ctx,
        selectedIndex: prev.query === ctx.query ? prev.selectedIndex : 0,
      }));
    } else if (slashRef.current.open) {
      setSlash(CLOSED_SLASH);
    }
  };

  const flushSave = () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingPayloadRef.current) {
      lastLocalSaveJsonRef.current = JSON.stringify(pendingPayloadRef.current.json);
      onSaveRef.current(pendingPayloadRef.current.json, pendingPayloadRef.current.text);
      pendingPayloadRef.current = null;
    }
    onDirtyRef.current?.(false);
  };

  useEffect(() => {
    const onFlush = () => {
      flushSave();
    };
    window.addEventListener("pebble:flush-editors", onFlush);
    return () => {
      window.removeEventListener("pebble:flush-editors", onFlush);
      flushSave();
    };
  }, [pageId]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        underline: false,
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      Highlight.configure({ multicolor: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: ({ node }) => {
          if (node.type.name === "heading") return "Heading";
          return "Start writing, or type '/' for commands…";
        },
        includeChildren: true,
      }),
    ],
    content: resolveTiptapContent(initialJson, initialText),
    editorProps: {
      attributes: {
        class: "focus:outline-none",
        spellcheck: "true",
      },
      handleKeyDown: (_view, event) => {
        const cur = slashRef.current;
        if (!cur.open) return false;
        const list = filteredRef.current;

        if (list.length === 0) {
          if (event.key === "Escape") {
            event.preventDefault();
            setSlash(CLOSED_SLASH);
            return true;
          }
          return false;
        }

        if (event.key === "ArrowDown") {
          event.preventDefault();
          slashShouldScrollRef.current = true;
          setSlash((prev) => ({
            ...prev,
            selectedIndex: (prev.selectedIndex + 1) % list.length,
          }));
          return true;
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          slashShouldScrollRef.current = true;
          setSlash((prev) => ({
            ...prev,
            selectedIndex: (prev.selectedIndex - 1 + list.length) % list.length,
          }));
          return true;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          setSlash(CLOSED_SLASH);
          return true;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          const chosen = list[Math.min(cur.selectedIndex, list.length - 1)];
          const activeEd = editorRef.current;
          if (chosen && activeEd) {
            activeEd.chain().focus().deleteRange({ from: cur.rangeFrom, to: cur.rangeTo }).run();
            chosen.run(activeEd);
            setSlash(CLOSED_SLASH);
          }
          return true;
        }
        return false;
      },
    },
    onTransaction: () => {
      forceToolbarTick((n) => n + 1);
    },
    onSelectionUpdate: ({ editor: ed }) => {
      syncSlashFromEditor(ed);
    },
    onUpdate: ({ editor: ed }) => {
      const nextStates = collectTaskStates(ed);
      if (!isApplyingExternalSyncRef.current) {
        const prevStates = prevTaskStatesRef.current;
        const toggleFn = onToggleLinkedTodoRef.current;
        const currentLinked = linkedTodosRef.current;
        if (toggleFn && currentLinked.length > 0) {
          for (const [norm, curList] of nextStates.entries()) {
            const prevList = prevStates.get(norm);
            if (!prevList || prevList.length !== curList.length) continue;
            for (let i = 0; i < curList.length; i++) {
              if (prevList[i] !== curList[i]) {
                const desiredChecked = curList[i];
                for (const t of currentLinked) {
                  if (
                    normalizeLinkedTaskTitle(t.title) === norm &&
                    t.is_completed !== desiredChecked
                  ) {
                    toggleFn(t.id);
                  }
                }
              }
            }
          }
        }
      }
      prevTaskStatesRef.current = nextStates;

      if (isApplyingExternalSyncRef.current) {
        return;
      }

      const json = ed.getJSON() as NonNullable<Json>;
      const text = extractPlainTextFromDoc(json);
      pendingPayloadRef.current = { json, text };
      onDirtyRef.current?.(true);

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        flushSave();
      }, 220);

      syncSlashFromEditor(ed);
    },
  });

  useEffect(() => {
    editorRef.current = editor;
    if (editor) {
      prevTaskStatesRef.current = collectTaskStates(editor);
      lastLocalSaveJsonRef.current = JSON.stringify(editor.getJSON());
    }
    if (getContentRef) {
      getContentRef.current = () => {
        if (!editor) return null;
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
        }
        pendingPayloadRef.current = null;
        const json = editor.getJSON() as NonNullable<Json>;
        const text = extractPlainTextFromDoc(json);
        lastLocalSaveJsonRef.current = JSON.stringify(json);
        onDirtyRef.current?.(false);
        return { json, text };
      };
    }
    return () => {
      if (getContentRef) getContentRef.current = null;
    };
  }, [editor, getContentRef]);

  // Sync external page updates (e.g. from AI Command Chat or background sync) into open editor
  useEffect(() => {
    if (!editor || pendingPayloadRef.current) return;
    const resolved = resolveTiptapContent(initialJson, initialText);
    const incomingSerialized = JSON.stringify(resolved);
    if (
      incomingSerialized === lastLocalSaveJsonRef.current ||
      incomingSerialized === JSON.stringify(editor.getJSON())
    ) {
      return;
    }

    isApplyingExternalSyncRef.current = true;
    editor.commands.setContent(resolved, { emitUpdate: false });
    prevTaskStatesRef.current = collectTaskStates(editor);
    lastLocalSaveJsonRef.current = JSON.stringify(editor.getJSON());
    isApplyingExternalSyncRef.current = false;
  }, [editor, initialJson, initialText]);

  // Keep note checklist items synced with linked To-Do completion status
  useEffect(() => {
    if (!editor || linkedTodos.length === 0) return;

    const desiredMap = new Map<string, boolean>();
    for (const t of linkedTodos) {
      const norm = normalizeLinkedTaskTitle(t.title);
      if (!norm) continue;
      const existingDesired = desiredMap.get(norm);
      desiredMap.set(
        norm,
        existingDesired === undefined ? t.is_completed : existingDesired && t.is_completed
      );
    }

    const tr = editor.state.tr;
    let mutated = false;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "taskItem") {
        const norm = normalizeLinkedTaskTitle(extractTaskItemOwnText(node.toJSON()));
        const desired = desiredMap.get(norm);
        if (desired !== undefined && Boolean(node.attrs.checked) !== desired) {
          tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked: desired });
          mutated = true;
        }
      }
      return true;
    });

    if (mutated) {
      isApplyingExternalSyncRef.current = true;
      tr.setMeta("addToHistory", false);
      editor.view.dispatch(tr);
      prevTaskStatesRef.current = collectTaskStates(editor);
      isApplyingExternalSyncRef.current = false;
    }
  }, [editor, linkedTodos]);

  const runSlashItem = (cmd: SlashCommandItem) => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .deleteRange({ from: slash.rangeFrom, to: slash.rangeTo })
      .run();
    cmd.run(editor);
    setSlash(CLOSED_SLASH);
  };

  const handlePromoteClick = () => {
    if (!editor) {
      onPromoteTodo("");
      return;
    }
    const { from, to, empty } = editor.state.selection;
    const extracted = !empty
      ? editor.state.doc.textBetween(from, to, " ").trim()
      : editor.state.selection.$from.parent.textContent.trim();
    onPromoteTodo(extracted);
  };

  if (!editor) {
    return (
      <div className="min-h-[360px] animate-pulse space-y-3 pt-4">
        <div className="h-4 w-3/4 rounded bg-subtle" />
        <div className="h-4 w-1/2 rounded bg-subtle" />
        <div className="h-4 w-2/3 rounded bg-subtle" />
      </div>
    );
  }

  const activeBlock = getActiveBlockInfo(editor);
  const ActiveBlockIcon = activeBlock.icon;

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Calm, single-row Notion/Craft-inspired Formatting Bar */}
      <div className="sticky top-[calc(56px+var(--pebble-safe-top))] lg:top-[calc(60px+var(--pebble-safe-top))] z-20 -mx-1 px-1 py-1 bg-surface/92 backdrop-blur-md">
        <div className="flex items-center justify-between gap-1.5 rounded-[12px] border border-hairline bg-canvas/90 px-1.5 py-1 shadow-[0_2px_10px_-6px_rgba(20,18,31,0.12)]">
          <div className="flex items-center gap-0.5 min-w-0">
            {/* History (desktop) */}
            <div className="hidden sm:flex items-center gap-0.5">
              <ToolbarBtn
                title="Undo (Ctrl+Z)"
                disabled={!editor.can().undo()}
                onClick={() => editor.chain().focus().undo().run()}
              >
                <Undo2 className="h-4 w-4" />
              </ToolbarBtn>
              <ToolbarBtn
                title="Redo (Ctrl+Shift+Z)"
                disabled={!editor.can().redo()}
                onClick={() => editor.chain().focus().redo().run()}
              >
                <Redo2 className="h-4 w-4" />
              </ToolbarBtn>
              <span className="mx-1 h-4 w-px bg-hairline" />
            </div>

            {/* Block Style Dropdown */}
            <div className="relative" ref={blockMenuRef}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setMoreMenuOpen(false);
                  setBlockMenuOpen((v) => !v);
                }}
                aria-expanded={blockMenuOpen}
                aria-haspopup="menu"
                title="Change text style"
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2 font-heading text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap",
                  blockMenuOpen
                    ? "bg-selected text-brand"
                    : "text-ink hover:bg-subtle"
                )}
              >
                <ActiveBlockIcon className="h-3.5 w-3.5 shrink-0 text-ink-secondary" />
                <span className="hidden sm:inline">{activeBlock.label}</span>
                <ChevronDown className="h-3 w-3 text-ink-muted" />
              </button>

              {blockMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 top-[calc(100%+8px)] z-40 w-[236px] max-h-[320px] overflow-y-auto rounded-[14px] border border-hairline bg-surface p-1.5 shadow-pebble"
                >
                  <p className="px-2.5 py-1 font-heading text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                    Turn into
                  </p>
                  {BLOCK_COMMANDS.map((cmd) => {
                    const Icon = cmd.icon;
                    const isCurrent = activeBlock.id === cmd.id;
                    return (
                      <button
                        key={cmd.id}
                        type="button"
                        role="menuitem"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          cmd.run(editor);
                          setBlockMenuOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-[9px] px-2.5 py-2 text-left transition-colors cursor-pointer",
                          isCurrent ? "bg-selected text-brand" : "text-ink hover:bg-subtle"
                        )}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="h-4 w-4 shrink-0 text-ink-secondary" />
                          <span className="text-[13px] font-medium truncate">{cmd.label}</span>
                        </span>
                        {isCurrent ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-brand" />
                        ) : cmd.shortcut ? (
                          <span className="font-mono text-[10.5px] text-ink-muted">
                            {cmd.shortcut}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <span className="mx-0.5 sm:mx-1 h-4 w-px bg-hairline" />

            {/* Core inline styles */}
            <ToolbarBtn
              title="Bold (Ctrl+B)"
              active={editor.isActive("bold")}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <Bold className="h-4 w-4" />
            </ToolbarBtn>
            <ToolbarBtn
              title="Italic (Ctrl+I)"
              active={editor.isActive("italic")}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <Italic className="h-4 w-4" />
            </ToolbarBtn>
            <ToolbarBtn
              title="Underline (Ctrl+U)"
              active={editor.isActive("underline")}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon className="h-4 w-4" />
            </ToolbarBtn>
            <ToolbarBtn
              title="Highlight"
              active={editor.isActive("highlight")}
              onClick={() => editor.chain().focus().toggleHighlight().run()}
              className="hidden sm:inline-flex"
            >
              <Highlighter className="h-4 w-4" />
            </ToolbarBtn>

            <span className="mx-0.5 sm:mx-1 h-4 w-px bg-hairline" />

            {/* Direct Checklist toggle */}
            <ToolbarBtn
              title="Checklist"
              active={editor.isActive("taskList")}
              onClick={() => editor.chain().focus().toggleTaskList().run()}
            >
              <CheckSquare className="h-4 w-4" />
            </ToolbarBtn>

            {/* More formatting popover */}
            <div className="relative" ref={moreMenuRef}>
              <ToolbarBtn
                title="More formatting options"
                active={moreMenuOpen}
                onClick={() => {
                  setBlockMenuOpen(false);
                  setMoreMenuOpen((v) => !v);
                }}
              >
                <MoreHorizontal className="h-4 w-4" />
              </ToolbarBtn>

              {moreMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 sm:left-0 sm:right-auto top-[calc(100%+8px)] z-40 w-[224px] rounded-[14px] border border-hairline bg-surface p-1.5 shadow-pebble space-y-0.5"
                >
                  {/* History shortcuts inside More on mobile */}
                  <div className="flex sm:hidden items-center gap-1 border-b border-hairline pb-1.5 mb-1">
                    <button
                      type="button"
                      disabled={!editor.can().undo()}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        editor.chain().focus().undo().run();
                      }}
                      className="flex flex-1 h-8 items-center justify-center gap-1.5 rounded-[8px] text-[12.5px] font-medium text-ink-secondary hover:bg-subtle disabled:opacity-35"
                    >
                      <Undo2 className="h-3.5 w-3.5" /> Undo
                    </button>
                    <button
                      type="button"
                      disabled={!editor.can().redo()}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        editor.chain().focus().redo().run();
                      }}
                      className="flex flex-1 h-8 items-center justify-center gap-1.5 rounded-[8px] text-[12.5px] font-medium text-ink-secondary hover:bg-subtle disabled:opacity-35"
                    >
                      <Redo2 className="h-3.5 w-3.5" /> Redo
                    </button>
                  </div>

                  {[
                    {
                      label: "Highlight",
                      icon: Highlighter,
                      active: editor.isActive("highlight"),
                      action: () => editor.chain().focus().toggleHighlight().run(),
                      shortcut: "",
                    },
                    {
                      label: "Strikethrough",
                      icon: Strikethrough,
                      active: editor.isActive("strike"),
                      action: () => editor.chain().focus().toggleStrike().run(),
                      shortcut: "⇧X",
                    },
                    {
                      label: "Inline code",
                      icon: Code,
                      active: editor.isActive("code"),
                      action: () => editor.chain().focus().toggleCode().run(),
                      shortcut: "⌘E",
                    },
                    {
                      label: "Bullet list",
                      icon: List,
                      active: editor.isActive("bulletList"),
                      action: () => editor.chain().focus().toggleBulletList().run(),
                      shortcut: "",
                    },
                    {
                      label: "Numbered list",
                      icon: ListOrdered,
                      active: editor.isActive("orderedList"),
                      action: () => editor.chain().focus().toggleOrderedList().run(),
                      shortcut: "",
                    },
                    {
                      label: "Quote",
                      icon: Quote,
                      active: editor.isActive("blockquote"),
                      action: () => editor.chain().focus().toggleBlockquote().run(),
                      shortcut: "",
                    },
                    {
                      label: "Code block",
                      icon: Code2,
                      active: editor.isActive("codeBlock"),
                      action: () => editor.chain().focus().toggleCodeBlock().run(),
                      shortcut: "",
                    },
                    {
                      label: "Divider line",
                      icon: Minus,
                      active: false,
                      action: () => editor.chain().focus().setHorizontalRule().run(),
                      shortcut: "",
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        role="menuitem"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          item.action();
                          setMoreMenuOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer",
                          item.active ? "bg-selected text-brand" : "text-ink hover:bg-subtle"
                        )}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 text-ink-secondary" />
                          {item.label}
                        </span>
                        {item.shortcut && (
                          <span className="font-mono text-[10.5px] text-ink-muted">
                            {item.shortcut}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right action: Promote to To-Do */}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handlePromoteClick();
            }}
            title="Turn current line or selection into a To-Do"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] border border-brand-tint-mid bg-selected px-2.5 font-heading text-[12px] font-semibold text-brand transition-colors hover:bg-[#E1D4FD] cursor-pointer whitespace-nowrap"
          >
            <ListTodo className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">To-Do</span>
          </button>
        </div>
      </div>

      {/* Rich Document Canvas */}
      <div className="pebble-editor px-1 sm:px-2">
        <EditorContent editor={editor} />
      </div>

      {/* `/` Slash Command Popover */}
      {slash.open && filteredCommands.length > 0 && (
        <div
          ref={slashMenuRef}
          className="fixed z-50 w-[264px] max-h-[268px] overflow-y-auto rounded-[14px] border border-hairline bg-surface p-1.5 shadow-pebble"
          style={{ top: slash.top, left: slash.left }}
          role="listbox"
          aria-label="Formatting commands"
        >
          <p className="px-2.5 py-1 font-heading text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
            Insert block
          </p>
          {filteredCommands.map((cmd, idx) => {
            const Icon = cmd.icon;
            const selected = idx === Math.min(slash.selectedIndex, filteredCommands.length - 1);
            return (
              <button
                key={cmd.id}
                ref={(el) => {
                  slashItemRefs.current[idx] = el;
                }}
                type="button"
                role="option"
                aria-selected={selected}
                onMouseDown={(e) => {
                  e.preventDefault();
                  runSlashItem(cmd);
                }}
                onMouseMove={() => {
                  slashShouldScrollRef.current = false;
                  setSlash((p) => (p.selectedIndex === idx ? p : { ...p, selectedIndex: idx }));
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left transition-colors cursor-pointer",
                  selected ? "bg-selected" : "hover:bg-subtle"
                )}
              >
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-hairline bg-surface text-ink-secondary">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-heading text-[13px] font-semibold text-ink leading-tight">
                    {cmd.label}
                  </p>
                  <p className="truncate text-[11.5px] text-ink-muted">{cmd.description}</p>
                </div>
                {cmd.shortcut && (
                  <span className="font-mono text-[10.5px] text-ink-muted shrink-0">
                    {cmd.shortcut}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
