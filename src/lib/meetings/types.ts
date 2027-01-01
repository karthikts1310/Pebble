import type { Json, MeetingRow } from "@/types/database";

export type MeetingStatus =
  | "ready"
  | "connecting"
  | "recording"
  | "paused"
  | "completed"
  | "reconnecting"
  | "finishing";

export type Segment = { id: string; at: number; text: string };

export type Proposal = {
  type: "note" | "todo" | "event";
  title: string;
  body?: string;
  startAt?: string;
  endAt?: string;
  allDay?: boolean;
  dueDateYmd?: string;
  dueTimeHm?: string;
  priority?: number;
  saved?: boolean;
};

export type MeetingReply = {
  id: string;
  role: "user" | "assistant";
  text: string;
  isAudio?: boolean;
  proposals?: Proposal[];
};

export type Meeting = {
  id: string;
  userId: string;
  workspaceId: string;
  title: string;
  createdAt: string;
  updatedAt?: string;
  status: MeetingStatus;
  durationMs: number;
  segments: Segment[];
  chat: MeetingReply[];
};

export function meetingToRow(
  meeting: Meeting,
  updatedAt = new Date().toISOString()
): MeetingRow {
  return {
    id: meeting.id,
    user_id: meeting.userId,
    workspace_id: meeting.workspaceId,
    title: meeting.title.trim() || "Untitled meeting",
    status: meeting.status,
    duration_ms: Math.max(0, Math.round(meeting.durationMs)),
    segments: meeting.segments as unknown as NonNullable<Json>,
    chat: meeting.chat as unknown as NonNullable<Json>,
    deleted_at: null,
    created_at: meeting.createdAt,
    updated_at: updatedAt,
  };
}

export function rowToMeeting(
  row: MeetingRow,
  preserveLiveStatus = false
): Meeting {
  const rawStatus = row.status as MeetingStatus;
  const status: MeetingStatus =
    rawStatus === "completed"
      ? "completed"
      : rawStatus === "ready"
        ? "ready"
        : preserveLiveStatus &&
            (rawStatus === "recording" ||
              rawStatus === "connecting" ||
              rawStatus === "reconnecting" ||
              rawStatus === "finishing")
          ? rawStatus
          : "paused";

  return {
    id: row.id,
    userId: row.user_id,
    workspaceId: row.workspace_id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    status,
    durationMs: row.duration_ms,
    segments: Array.isArray(row.segments) ? (row.segments as Segment[]) : [],
    chat: Array.isArray(row.chat) ? (row.chat as MeetingReply[]) : [],
  };
}

export function formatDuration(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
