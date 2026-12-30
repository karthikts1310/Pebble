import type { Json } from "@/types/database";

export interface NoteIconOption {
  value: string;
  label: string;
}

export const NOTE_ICON_PRESETS: NoteIconOption[] = [
  { value: "", label: "Default" },
  { value: "📝", label: "Memo" },
  { value: "💡", label: "Ideas" },
  { value: "🎯", label: "Goals" },
  { value: "📌", label: "Pinned" },
  { value: "📚", label: "Reading" },
  { value: "🧠", label: "Thinking" },
  { value: "🚀", label: "Project" },
  { value: "📅", label: "Planning" },
  { value: "✨", label: "Highlights" },
  { value: "🛠️", label: "Work" },
  { value: "🌿", label: "Personal" },
];

export const NOTE_COLOR_PRESETS: Array<{ hex: string; name: string }> = [
  { hex: "#580CF1", name: "Violet" },
  { hex: "#9B1BFB", name: "Orchid" },
  { hex: "#0EA5E9", name: "Sky" },
  { hex: "#12B76A", name: "Emerald" },
  { hex: "#F59E0B", name: "Amber" },
  { hex: "#E11D48", name: "Rose" },
];

export const DEFAULT_NOTEBOOK_TITLE = "Notebook";
export const DEFAULT_NOTEBOOK_PAGE_TITLE = "Page 1";

export function isDefaultNotebookTitle(title: string | null | undefined): boolean {
  return (title ?? "").trim().toLowerCase() === "notebook";
}

export const DEFAULT_NOTEBOOK_DELETE_HINT_SUMMARY =
  "Default AI notebook · AI recreates it when saving notes.";

export const DEFAULT_NOTEBOOK_DELETE_HINT_DETAIL =
  'AI-assisted commands without a specific target automatically save notes to "Notebook" (Page 1). If you delete it, the AI will automatically recreate "Notebook" and "Page 1" the next time it saves an unspecified note.';

/**
 * Converts a stored note_page into a valid Tiptap JSON document.
 * Falls back cleanly from plain `content_text` for notes created before Phase B.
 */
export function resolveTiptapContent(
  contentJson: Json | null | undefined,
  contentText: string
): Record<string, unknown> {
  if (
    contentJson &&
    typeof contentJson === "object" &&
    !Array.isArray(contentJson) &&
    (contentJson as Record<string, unknown>).type === "doc" &&
    Array.isArray((contentJson as Record<string, unknown>).content)
  ) {
    return contentJson as Record<string, unknown>;
  }

  const trimmed = (contentText || "").trim();
  if (!trimmed) {
    return {
      type: "doc",
      content: [{ type: "paragraph" }],
    };
  }

  const paragraphs = trimmed.split(/\r?\n/).map((line) => ({
    type: "paragraph",
    content: line.length > 0 ? [{ type: "text", text: line }] : undefined,
  }));

  return {
    type: "doc",
    content: paragraphs,
  };
}

/**
 * Converts plain / markdown-ish lines into valid Tiptap JSON nodes
 * so notes created via Command Chat or Meeting AI render cleanly in Pebble's editor.
 */
export function linesToTiptapNodes(lines: string[]): Record<string, unknown>[] {
  const nodes: Record<string, unknown>[] = [];
  let bulletBuffer: Record<string, unknown>[] = [];
  let taskBuffer: Record<string, unknown>[] = [];

  const flushBullets = () => {
    if (bulletBuffer.length > 0) {
      nodes.push({ type: "bulletList", content: bulletBuffer });
      bulletBuffer = [];
    }
  };
  const flushTasks = () => {
    if (taskBuffer.length > 0) {
      nodes.push({ type: "taskList", content: taskBuffer });
      taskBuffer = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const taskMatch = line.match(/^(?:-\s*)?\[( |x|X)\]\s+(.+)$/);
    if (taskMatch) {
      flushBullets();
      taskBuffer.push({
        type: "taskItem",
        attrs: { checked: taskMatch[1].toLowerCase() === "x" },
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: taskMatch[2].trim() }],
          },
        ],
      });
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      flushTasks();
      bulletBuffer.push({
        type: "listItem",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: bulletMatch[1].trim() }],
          },
        ],
      });
      continue;
    }

    flushBullets();
    flushTasks();
    nodes.push({
      type: "paragraph",
      content: [{ type: "text", text: line }],
    });
  }

  flushBullets();
  flushTasks();

  return nodes.length > 0 ? nodes : [{ type: "paragraph" }];
}

export function buildTiptapDocFromLines(lines: string[]): NonNullable<Json> {
  return {
    type: "doc",
    content: linesToTiptapNodes(lines),
  } as NonNullable<Json>;
}

/**
 * Recursively extracts clean plain text from a Tiptap JSON document
 * so global search and note preview cards stay fast and accurate.
 */
export function extractPlainTextFromDoc(doc: unknown): string {
  if (!doc || typeof doc !== "object") return "";
  const node = doc as { type?: string; text?: string; content?: unknown[] };
  if (typeof node.text === "string") return node.text;
  if (!Array.isArray(node.content)) return "";

  const parts = node.content.map((child) => extractPlainTextFromDoc(child));
  const isBlock =
    node.type === "doc" ||
    node.type === "bulletList" ||
    node.type === "orderedList" ||
    node.type === "taskList" ||
    node.type === "blockquote";

  return parts
    .filter((s) => s.length > 0)
    .join(isBlock ? "\n" : " ")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export function countWords(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}

export function estimateReadingTime(words: number): string {
  if (words <= 0) return "0 min read";
  const mins = Math.max(1, Math.round(words / 220));
  return `${mins} min read`;
}

export function normalizeLinkedTaskTitle(title: string): string {
  return title.replace(/\s+/g, " ").trim().toLowerCase();
}

export function extractTaskItemOwnText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as { type?: string; text?: string; content?: unknown[] };
  if (n.type === "taskList" || n.type === "bulletList" || n.type === "orderedList") {
    return "";
  }
  if (typeof n.text === "string") return n.text;
  if (!Array.isArray(n.content)) return "";
  return n.content
    .map((child) => extractTaskItemOwnText(child))
    .filter((s) => s.length > 0)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function updateTaskItemNodes(
  node: unknown,
  normalizedTarget: string,
  checked: boolean
): { node: unknown; changed: boolean } {
  if (!node || typeof node !== "object") return { node, changed: false };
  if (Array.isArray(node)) {
    let anyChanged = false;
    const nextArr = node.map((item) => {
      const res = updateTaskItemNodes(item, normalizedTarget, checked);
      if (res.changed) anyChanged = true;
      return res.node;
    });
    return { node: anyChanged ? nextArr : node, changed: anyChanged };
  }

  const obj = node as Record<string, unknown>;
  let changed = false;
  let nextObj = obj;

  if (obj.type === "taskItem") {
    const label = normalizeLinkedTaskTitle(extractTaskItemOwnText(obj));
    if (label && label === normalizedTarget) {
      const attrs =
        obj.attrs && typeof obj.attrs === "object" && !Array.isArray(obj.attrs)
          ? (obj.attrs as Record<string, unknown>)
          : {};
      if (Boolean(attrs.checked) !== checked) {
        nextObj = {
          ...obj,
          attrs: {
            ...attrs,
            checked,
          },
        };
        changed = true;
      }
    }
  }

  if (Array.isArray(nextObj.content)) {
    const childRes = updateTaskItemNodes(nextObj.content, normalizedTarget, checked);
    if (childRes.changed) {
      nextObj = {
        ...nextObj,
        content: childRes.node,
      };
      changed = true;
    }
  }

  return { node: nextObj, changed };
}

export function syncTaskItemsInTiptapJson(
  contentJson: Json | null | undefined,
  taskTitle: string,
  checked: boolean
): { changed: boolean; nextJson: NonNullable<Json> } | null {
  const normalizedTarget = normalizeLinkedTaskTitle(taskTitle);
  if (!normalizedTarget) return null;
  if (
    !contentJson ||
    typeof contentJson !== "object" ||
    Array.isArray(contentJson) ||
    (contentJson as Record<string, unknown>).type !== "doc"
  ) {
    return null;
  }

  const res = updateTaskItemNodes(contentJson, normalizedTarget, checked);
  if (!res.changed) return { changed: false, nextJson: contentJson as NonNullable<Json> };
  return { changed: true, nextJson: res.node as NonNullable<Json> };
}

function isEmptyParagraphNode(node: unknown): boolean {
  if (!node || typeof node !== "object" || Array.isArray(node)) return false;
  const obj = node as { type?: string; content?: unknown[] };
  if (obj.type !== "paragraph") return false;
  if (!Array.isArray(obj.content) || obj.content.length === 0) return true;
  return extractPlainTextFromDoc(obj).trim().length === 0;
}

export function appendNodesToTiptapDoc(
  contentJson: Json | null | undefined,
  contentText: string,
  newNodes: Record<string, unknown>[]
): { nextJson: NonNullable<Json>; nextText: string } {
  const existingDoc = resolveTiptapContent(contentJson, contentText);
  const existingNodes = Array.isArray(existingDoc.content)
    ? [...(existingDoc.content as Record<string, unknown>[])]
    : [];

  while (existingNodes.length > 0 && isEmptyParagraphNode(existingNodes[existingNodes.length - 1])) {
    existingNodes.pop();
  }

  const combined = [...existingNodes, ...newNodes];
  const nextJson = {
    type: "doc",
    content: combined.length > 0 ? combined : [{ type: "paragraph" }],
  } as NonNullable<Json>;

  return {
    nextJson,
    nextText: extractPlainTextFromDoc(nextJson),
  };
}

function nodeContainsAnchorText(node: unknown, normalizedAnchor: string): boolean {
  if (!normalizedAnchor || !node || typeof node !== "object") return false;
  const normNodeText = normalizeLinkedTaskTitle(extractPlainTextFromDoc(node));
  if (!normNodeText) return false;
  return (
    normNodeText === normalizedAnchor ||
    normNodeText.includes(normalizedAnchor) ||
    normalizedAnchor.includes(normNodeText)
  );
}

function taskListHasTitle(taskListNode: Record<string, unknown>, normalizedTitle: string): boolean {
  if (!Array.isArray(taskListNode.content)) return false;
  return taskListNode.content.some(
    (item) => normalizeLinkedTaskTitle(extractTaskItemOwnText(item)) === normalizedTitle
  );
}

export function insertLinkedTaskItemInTiptapDoc(
  contentJson: Json | null | undefined,
  contentText: string,
  taskTitle: string,
  anchorLines: string[] = []
): { nextJson: NonNullable<Json>; nextText: string } {
  const cleanTitle = taskTitle.trim();
  const normalizedTitle = normalizeLinkedTaskTitle(cleanTitle);
  const existingDoc = resolveTiptapContent(contentJson, contentText);
  const nodes = Array.isArray(existingDoc.content)
    ? [...(existingDoc.content as Record<string, unknown>[])]
    : [];

  while (nodes.length > 0 && isEmptyParagraphNode(nodes[nodes.length - 1])) {
    nodes.pop();
  }

  const taskItemNode: Record<string, unknown> = {
    type: "taskItem",
    attrs: { checked: false },
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: cleanTitle }],
      },
    ],
  };

  const cleanAnchors = anchorLines.map((l) => normalizeLinkedTaskTitle(l)).filter(Boolean);
  const lastAnchor = cleanAnchors[cleanAnchors.length - 1] ?? "";

  let anchorIdx = -1;
  if (lastAnchor) {
    for (let i = nodes.length - 1; i >= 0; i -= 1) {
      if (nodeContainsAnchorText(nodes[i], lastAnchor)) {
        anchorIdx = i;
        break;
      }
    }
  }

  const insertAt = anchorIdx >= 0 ? anchorIdx + 1 : nodes.length;
  const adjacentNode = nodes[insertAt];

  if (
    adjacentNode &&
    typeof adjacentNode === "object" &&
    (adjacentNode as Record<string, unknown>).type === "taskList"
  ) {
    const taskListObj = adjacentNode as Record<string, unknown>;
    if (!taskListHasTitle(taskListObj, normalizedTitle)) {
      const prevItems = Array.isArray(taskListObj.content) ? taskListObj.content : [];
      nodes[insertAt] = {
        ...taskListObj,
        content: [...prevItems, taskItemNode],
      };
    }
  } else if (
    anchorIdx < 0 &&
    nodes.length > 0 &&
    (nodes[nodes.length - 1] as Record<string, unknown>).type === "taskList"
  ) {
    const lastList = nodes[nodes.length - 1] as Record<string, unknown>;
    if (!taskListHasTitle(lastList, normalizedTitle)) {
      const prevItems = Array.isArray(lastList.content) ? lastList.content : [];
      nodes[nodes.length - 1] = {
        ...lastList,
        content: [...prevItems, taskItemNode],
      };
    }
  } else {
    nodes.splice(insertAt, 0, {
      type: "taskList",
      content: [taskItemNode],
    });
  }

  const nextJson = {
    type: "doc",
    content: nodes.length > 0 ? nodes : [{ type: "paragraph" }],
  } as NonNullable<Json>;

  return {
    nextJson,
    nextText: extractPlainTextFromDoc(nextJson),
  };
}

export function removeTaskItemFromTiptapDoc(
  contentJson: Json | null | undefined,
  contentText: string,
  taskTitle: string
): { changed: boolean; nextJson: NonNullable<Json>; nextText: string } {
  const normalizedTarget = normalizeLinkedTaskTitle(taskTitle);
  const existingDoc = resolveTiptapContent(contentJson, contentText);
  const nodes = Array.isArray(existingDoc.content)
    ? (existingDoc.content as Record<string, unknown>[])
    : [];

  let changed = false;
  const nextNodes: Record<string, unknown>[] = [];

  for (const node of nodes) {
    if (node && typeof node === "object" && node.type === "taskList" && Array.isArray(node.content)) {
      const filteredItems = node.content.filter((item) => {
        const label = normalizeLinkedTaskTitle(extractTaskItemOwnText(item));
        if (label && label === normalizedTarget) {
          changed = true;
          return false;
        }
        return true;
      });
      if (filteredItems.length > 0) {
        nextNodes.push(
          filteredItems.length === node.content.length
            ? node
            : { ...node, content: filteredItems }
        );
      }
      continue;
    }
    nextNodes.push(node);
  }

  if (!changed) {
    return {
      changed: false,
      nextJson: existingDoc as NonNullable<Json>,
      nextText: contentText,
    };
  }

  const nextJson = {
    type: "doc",
    content: nextNodes.length > 0 ? nextNodes : [{ type: "paragraph" }],
  } as NonNullable<Json>;

  return {
    changed: true,
    nextJson,
    nextText: extractPlainTextFromDoc(nextJson),
  };
}
