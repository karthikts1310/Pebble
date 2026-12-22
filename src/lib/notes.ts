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
