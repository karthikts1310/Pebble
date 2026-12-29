import { z } from "zod";

export type CommandOrbState =
  | "idle"
  | "listening"
  | "thinking"
  | "acting"
  | "done"
  | "offline"
  | "error";

export type CommandEntityType = "note" | "todo" | "event" | "alarm";

export const WorkingSetItemSchema = z.object({
  ref: z.string(),
  type: z.enum(["note", "todo", "event", "alarm"]),
  id: z.string(),
  pageId: z.string().optional(),
  title: z.string(),
  subtitle: z.string().optional(),
  isCompleted: z.boolean().optional(),
  isActive: z.boolean().optional(),
  priority: z.number().optional(),
});

export type WorkingSetItem = z.infer<typeof WorkingSetItemSchema>;

export const CompactTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string(),
  summary: z.string().optional(),
});

export type CompactTurn = z.infer<typeof CompactTurnSchema>;

export const CommandRequestSchema = z.object({
  message: z.string().max(4000).default(""),
  audioBase64: z.string().max(8_000_000).optional(),
  audioMimeType: z.string().max(80).optional(),
  timezone: z.string().max(100).default("UTC"),
  nowIso: z.string().max(64),
  todayYmd: z.string().max(16),
  workspaceId: z.string().max(64).optional(),
  workspaceName: z.string().max(60).optional(),
  workspaceType: z.enum(["personal", "work"]).optional(),
  otherWorkspaces: z
    .array(
      z.object({
        name: z.string().max(60),
        type: z.enum(["personal", "work"]),
      })
    )
    .max(3)
    .optional(),
  history: z.array(CompactTurnSchema).max(8).default([]),
  lastItems: z.array(WorkingSetItemSchema).max(8).default([]),
  candidates: z.array(WorkingSetItemSchema).max(8).default([]),
  todoGroups: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
      })
    )
    .max(30)
    .default([]),
  needsThreadTitle: z.boolean().optional(),
});

export type CommandRequest = z.infer<typeof CommandRequestSchema>;

export const ParsedActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add_default_note"),
    lines: z.array(z.string()).min(1),
    suggestedTodoTitle: z.string().optional(),
    suggestedTodoDueDateYmd: z.string().nullable().optional(),
    suggestedTodoDueTimeHm: z.string().nullable().optional(),
    suggestedTodoPriority: z.number().int().min(0).max(3).optional(),
  }),
  z.object({
    action: z.literal("create_note"),
    title: z.string().min(1),
    pageTitle: z.string().optional(),
    bodyLines: z.array(z.string()).default([]),
    isPinned: z.boolean().optional(),
    explicitTitle: z.boolean().optional(),
    suggestedTodoTitle: z.string().optional(),
    suggestedTodoDueDateYmd: z.string().nullable().optional(),
    suggestedTodoPriority: z.number().int().min(0).max(3).optional(),
  }),
  z.object({
    action: z.literal("append_note_page"),
    targetRef: z.string().min(1),
    lines: z.array(z.string()).min(1),
    suggestedTodoTitle: z.string().optional(),
    suggestedTodoDueDateYmd: z.string().nullable().optional(),
    suggestedTodoPriority: z.number().int().min(0).max(3).optional(),
  }),
  z.object({
    action: z.literal("create_todo"),
    title: z.string().min(1),
    dueDateYmd: z.string().nullable().optional(),
    dueTimeHm: z.string().nullable().optional(),
    priority: z.number().int().min(0).max(3).optional(),
    details: z.string().optional(),
    rrule: z.string().nullable().optional(),
    reminderType: z.enum(["none", "push", "alarm"]).optional(),
    reminderOffsetMins: z.number().int().min(0).max(1440).optional(),
    groupId: z.string().nullable().optional(),
  }),
  z.object({
    action: z.literal("update_todo"),
    targetRef: z.string().min(1),
    title: z.string().optional(),
    dueDateYmd: z.string().nullable().optional(),
    dueTimeHm: z.string().nullable().optional(),
    priority: z.number().int().min(0).max(3).optional(),
    details: z.string().optional(),
    rrule: z.string().nullable().optional(),
    reminderType: z.enum(["none", "push", "alarm"]).optional(),
    isCompleted: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("toggle_todo"),
    targetRef: z.string().min(1),
    isCompleted: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("create_event"),
    title: z.string().min(1),
    startDateYmd: z.string().min(8),
    startTimeHm: z.string().nullable().optional(),
    endTimeHm: z.string().nullable().optional(),
    allDay: z.boolean().optional(),
    description: z.string().optional(),
    rrule: z.string().nullable().optional(),
    reminderType: z.enum(["none", "push", "alarm"]).optional(),
    reminderOffsetMins: z.number().int().min(0).max(1440).optional(),
  }),
  z.object({
    action: z.literal("update_event"),
    targetRef: z.string().min(1),
    title: z.string().optional(),
    startDateYmd: z.string().optional(),
    startTimeHm: z.string().nullable().optional(),
    endTimeHm: z.string().nullable().optional(),
    allDay: z.boolean().optional(),
    description: z.string().optional(),
    reminderType: z.enum(["none", "push", "alarm"]).optional(),
    reminderOffsetMins: z.number().int().min(0).max(1440).optional(),
  }),
  z.object({
    action: z.literal("create_alarm"),
    title: z.string().min(1),
    timeOfDayHm: z.string().min(4),
    oneTimeDateYmd: z.string().nullable().optional(),
    rrule: z.string().nullable().optional(),
    soundPreset: z.enum(["fresh", "soft", "chime", "pulse", "bell", "vibrate"]).optional(),
  }),
  z.object({
    action: z.literal("update_alarm"),
    targetRef: z.string().min(1),
    title: z.string().optional(),
    timeOfDayHm: z.string().optional(),
    oneTimeDateYmd: z.string().nullable().optional(),
    rrule: z.string().nullable().optional(),
    isActive: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("toggle_alarm"),
    targetRef: z.string().min(1),
    isActive: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("delete_item"),
    targetRef: z.string().min(1),
    reason: z.string().optional(),
  }),
  z.object({
    action: z.literal("query_local"),
    scope: z.enum(["all", "notes", "todos", "events", "alarms"]).default("all"),
    dateFilter: z.enum(["all", "today", "tomorrow", "week", "overdue"]).default("all"),
    searchTerms: z.array(z.string()).default([]),
  }),
]);

export type ParsedAction = z.infer<typeof ParsedActionSchema>;

export const CommandApiResponseSchema = z.object({
  transcript: z.string().optional(),
  threadTitle: z.string().optional(),
  reply: z.string().min(1),
  confidence: z.enum(["high", "medium", "low"]).default("high"),
  actions: z.array(ParsedActionSchema).default([]),
  followUpChips: z.array(z.string()).max(4).default([]),
  modelUsed: z.string().optional(),
  latencyMs: z.number().optional(),
});

export type CommandApiResponse = z.infer<typeof CommandApiResponseSchema>;

export interface ExecutedActionCard {
  uid: string;
  actionType: ParsedAction["action"];
  entityType: CommandEntityType;
  entityId: string;
  pageId?: string;
  title: string;
  subtitle: string;
  href: string;
  status: "executed" | "undone" | "pending_confirm" | "confirmed" | "cancelled";
  pendingDeleteAction?: Extract<ParsedAction, { action: "delete_item" }>;
  undoData?:
    | { kind: "delete_created"; entityType: CommandEntityType; entityId: string }
    | { kind: "delete_linked_todo"; todoId: string; todoTitle: string; pageId: string }
    | { kind: "restore_todo"; snapshot: Record<string, unknown> }
    | { kind: "restore_alarm"; snapshot: Record<string, unknown> }
    | { kind: "restore_event"; snapshot: Record<string, unknown> }
    | { kind: "restore_note_page"; pageId: string; contentText: string; contentJson: unknown }
    | { kind: "recreate_deleted"; entityType: CommandEntityType; snapshot: Record<string, unknown> };
}

export interface QueryResultPreview {
  entityType: CommandEntityType;
  entityId: string;
  pageId?: string;
  title: string;
  subtitle: string;
  href: string;
  isCompleted?: boolean;
}

export interface LinkedTodoDraft {
  title: string;
  details: string;
  noteId: string;
  notePageId: string;
  noteTitle: string;
  pageTitle: string;
  anchorLines: string[];
  dueDateYmd?: string | null;
  dueTimeHm?: string | null;
  priority?: number;
}

export interface QuickChipOption {
  label: string;
  kind: "local_patch" | "prompt" | "create_linked_todo";
  promptText?: string;
  targetType?: CommandEntityType;
  targetId?: string;
  patch?: Record<string, unknown>;
  todoDraft?: LinkedTodoDraft;
}

export interface CommandThreadMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  isAudio?: boolean;
  isLocalFastPath?: boolean;
  latencyMs?: number;
  modelUsed?: string;
  cards?: ExecutedActionCard[];
  queryResults?: QueryResultPreview[];
  chips?: QuickChipOption[];
  error?: boolean;
}

export interface CommandThread {
  id: string;
  title: string;
  isCustomTitle?: boolean;
  messages: CommandThreadMessage[];
  lastItems: WorkingSetItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PersistedCommandThreads {
  activeThreadId: string;
  threads: CommandThread[];
}

export interface PersistedCommandThread {
  messages: CommandThreadMessage[];
  lastItems: WorkingSetItem[];
  lastActiveAt: string;
}
