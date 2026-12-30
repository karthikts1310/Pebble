"use client";

import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronRight,
  PanelRightOpen,
  PanelRightClose,
  Clock3,
  CloudAlert,
  CloudOff,
  CloudUpload,
  FileDown,
  FileText,
  ListChecks,
  MessageSquare,
  Mic,
  Pause,
  Pencil,
  Play,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useMeetings, meetingHeaders } from "./MeetingProvider";
import { formatDuration, type Meeting, type Proposal } from "@/lib/meetings/types";
import { buildTiptapDocFromLines } from "@/lib/notes";
import { apiUrl } from "@/lib/routes";
import { buildDateTimeIso } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import "./meeting-recorder.css";

const suggestions = [
  {
    label: "Summarize meeting",
    prompt: "Summarize this meeting, including key decisions.",
    icon: Sparkles,
  },
  {
    label: "Create meeting notes",
    prompt:
      "Create a structured meeting note with a summary, decisions and action items.",
    icon: FileText,
  },
  {
    label: "Extract action items",
    prompt: "Extract actionable To-Dos from this meeting for review.",
    icon: ListChecks,
  },
  {
    label: "Find key decisions",
    prompt: "What key decisions were made in this meeting?",
    icon: MessageSquare,
  },
];

const timeLabel = (ms: number) =>
  formatDuration(ms).slice(0, 2) === "00"
    ? formatDuration(ms).slice(3)
    : formatDuration(ms);

const dateLabel = (date: string) =>
  new Date(date).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

const fullText = (m: Meeting) =>
  m.segments.map((s) => "[" + timeLabel(s.at) + "]\n" + s.text).join("\n\n");

function exportMeeting(m: Meeting) {
  const text =
    "MEETING TRANSCRIPT\n\nMeeting: " +
    m.title +
    "\nDate: " +
    dateLabel(m.createdAt) +
    "\nDuration: " +
    formatDuration(m.durationMs) +
    "\n\n" +
    fullText(m) +
    "\n";
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" })
  );
  const a = document.createElement("a");
  a.href = url;
  a.download =
    (m.title.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "") ||
      "Meeting") +
    "_" +
    m.createdAt.slice(0, 10) +
    ".txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function MeetingRecorder({
  initialMeetingId,
}: {
  initialMeetingId?: string | null;
}) {
  const {
    meetings,
    current,
    interim,
    elapsed,
    error,
    saving,
    select,
    start,
    pause,
    resume,
    stop,
    remove,
    change,
  } = useMeetings();
  const workspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const syncStatus = useWorkspaceStore((s) => s.syncStatus);
  const pendingCount = useWorkspaceStore((s) => s.pendingCount);
  const flushSyncNow = useWorkspaceStore((s) => s.flushSyncNow);

  const [title, setTitle] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [search, setSearch] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [editingSegment, setEditingSegment] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Meeting | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  const assistantPanel = useRef<HTMLElement>(null);
  const recordingHeader = useRef<HTMLDivElement>(null);
  const followChat = useRef(false);
  const follow = useRef(true);
  const appliedDeepLink = useRef<string | null>(null);
  const [jump, setJump] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(true);

  const recording = current?.status === "recording";
  const connecting =
    current?.status === "connecting" || current?.status === "reconnecting";
  const completed = current?.status === "completed";
  const finishing = current?.status === "finishing";
  const activeMeeting = meetings.find((m) => m.status !== "completed");

  useEffect(() => {
    if (!initialMeetingId || appliedDeepLink.current === initialMeetingId) return;
    if (meetings.some((m) => m.id === initialMeetingId)) {
      appliedDeepLink.current = initialMeetingId;
      select(initialMeetingId);
    }
  }, [initialMeetingId, meetings, select]);

  useEffect(() => {
    if (!recording || !scroll.current) return;
    if (follow.current) {
      scroll.current.scrollTop = scroll.current.scrollHeight;
    } else if (!follow.current && (interim || current?.segments.length)) {
      setJump(true);
    }
  }, [current?.segments.length, interim, recording]);

  useEffect(() => {
    if (followChat.current && chatEnd.current) {
      const body = chatEnd.current.parentElement;
      body?.scrollTo({ top: body.scrollHeight, behavior: "smooth" });
      if (!busy) followChat.current = false;
    }
  }, [current?.chat.length, busy]);


  useEffect(() => {
    follow.current = true;
    // Clear transient editor state when switching meetings.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setJump(false);
    setSearch("");
    setNotice("");
    setEditingSegment(null);
  }, [current?.id]);

  async function ask(value: string) {
    if (!current || !value.trim() || busy || !current.segments.length) return;
    const meeting = current;
    const originWorkspaceId = workspaceId;
    const cleanInstruction = value.trim();
    const userTurn = {
      id: crypto.randomUUID(),
      role: "user" as const,
      text: cleanInstruction,
    };
    change(meeting.id, (latest) => ({
      ...latest,
      chat: [...latest.chat, userTurn],
    }));
    setPrompt("");
    setBusy(true);
    followChat.current = true;
    setNotice("");
    try {
      const res = await fetch(apiUrl("/api/meetings/assistant"), {
        method: "POST",
        headers: await meetingHeaders(),
        body: JSON.stringify({
          title: meeting.title,
          transcript: fullText(meeting),
          instruction: cleanInstruction,
          history: meeting.chat
            .slice(-12)
            .map(({ role, text }) => ({ role, text: text.slice(0, 12000) })),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          now: new Date().toISOString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not reach Pebble AI.");
      if (originWorkspaceId !== useWorkspaceStore.getState().activeWorkspaceId) {
        return;
      }
      // Read the latest record because transcription can continue during the request.
      change(meeting.id, (latest) => ({
        ...latest,
        chat: [
          ...latest.chat,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            text: data.text,
            proposals: data.proposals,
          },
        ],
      }));
    } catch (e) {
      if (originWorkspaceId === useWorkspaceStore.getState().activeWorkspaceId) {
        setNotice(
          e instanceof Error ? e.message : "Could not reach Pebble AI."
        );
      }
    } finally {
      setBusy(false);
    }
  }

  function saveProposal(replyId: string, index: number, p: Proposal) {
    if (!current) return;
    const store = useWorkspaceStore.getState();
    try {
      if (p.type === "note") {
        const body = p.body || "";
        const lines = body.split(/\r?\n/);
        store.createNote({
          title: p.title,
          pageTitle: "Meeting notes",
          bodyText: body,
          contentJson: buildTiptapDocFromLines(lines),
        });
      } else if (p.type === "todo") {
        const hasTime = Boolean(p.dueDateYmd && p.dueTimeHm);
        const dueAt = p.dueDateYmd
          ? buildDateTimeIso(p.dueDateYmd, p.dueTimeHm || undefined)
          : null;
        if (
          !store.createTodo({
            title: p.title,
            details: p.body || "",
            dueAt,
            hasTime,
            priority: p.priority ?? 0,
          })
        ) {
          throw new Error("Could not create To-Do.");
        }
      } else {
        const allDay = Boolean(p.allDay);
        const startAt =
          p.startAt || (p.dueDateYmd ? buildDateTimeIso(p.dueDateYmd) : undefined);
        if (
          !startAt ||
          !store.createEvent({
            title: p.title,
            startAt,
            endAt: p.endAt ?? null,
            allDay,
            description: p.body || "",
          })
        ) {
          throw new Error("A valid event time is required.");
        }
      }

      change(current.id, (latest) => ({
        ...latest,
        chat: latest.chat.map((r) =>
          r.id === replyId
            ? {
                ...r,
                proposals: r.proposals?.map((item, i) =>
                  i === index ? { ...item, saved: true } : item
                ),
              }
            : r
        ),
      }));
      setNotice(
        p.type === "note"
          ? "Saved to Notebook."
          : p.type === "todo"
            ? "To-Do created."
            : "Event created."
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not save.");
    }
  }


  const filtered =
    current?.segments.filter((s) =>
      s.text.toLowerCase().includes(search.toLowerCase().trim())
    ) ?? [];

  const syncFootLabel = saving
    ? "Saving locally…"
    : syncStatus === "offline"
      ? "Offline · Saved on this device"
      : syncStatus === "error"
        ? "Saved locally · Sync failed"
        : syncStatus === "syncing"
          ? "Saved locally · Syncing…"
          : pendingCount > 0
            ? "Saved locally · Pending sync"
            : "Saved locally · Synced";

  const SyncFootIcon =
    syncStatus === "offline"
      ? CloudOff
      : syncStatus === "error"
        ? CloudAlert
        : syncStatus === "syncing" || pendingCount > 0 || saving
          ? CloudUpload
          : CheckCheck;

  return (
    <div className={current ? "mr-page mr-detail" : "mr-page"}>

      {!current ? (
        <>
          <div className="mr-page-heading">
            <div>
              <h1>Meeting Recorder</h1>
            </div>
          </div>

          <section className="mr-start-card">
            <div className="mr-start-copy">
              <div className="mr-icon-box">
                <Mic size={23} />
              </div>
              <h2>Ready when your meeting is</h2>
              <p>
                Record live with a running transcript. Pause anytime, then ask
                Pebble AI to help organize the discussion.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void start(
                    title ||
                      "Meeting · " +
                        new Date().toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })
                  );
                }}
              >
                <label htmlFor="mr-title">Meeting title</label>
                <div className="mr-start-form">
                  <input
                    id="mr-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={200}
                    placeholder="e.g. Weekly project sync"
                  />
                  <button className="mr-primary" disabled={!workspaceId}>
                    <Mic size={17} /> Start recording
                  </button>
                </div>
              </form>
            </div>
            <div className="mr-wave-art" aria-hidden="true">
              <div className="mr-wave-ring">
                <AudioLines size={45} />
              </div>
              <div className="mr-wave-bars">
                {Array.from({ length: 31 }, (_, i) => (
                  <i
                    key={i}
                    style={{
                      height:
                        12 +
                        Math.abs(Math.sin(i * 1.8) * Math.cos(i * 0.17)) * 72,
                    }}
                  />
                ))}
              </div>
            </div>
          </section>

          {error && (
            <p className="mr-alert" role="alert">
              {error}
            </p>
          )}

          <section className="mr-library">
            <div className="mr-section-head">
              <div>
                <h2>Meeting library</h2>
                <p>Your saved recordings in this workspace.</p>
              </div>
              <span className="mr-count">{meetings.length} meetings</span>
            </div>
            {meetings.length ? (
              <div className="mr-library-list">
                {meetings.map((m) => (
                  <button
                    key={m.id}
                    className="mr-library-row"
                    onClick={() => select(m.id)}
                  >
                    <span className="mr-row-icon">
                      <FileText size={19} />
                    </span>
                    <span className="mr-row-name">
                      <strong>{m.title}</strong>
                      <small>
                        {dateLabel(m.createdAt)} · {formatDuration(m.durationMs)}
                      </small>
                    </span>
                    <span className="mr-badge">
                      {m.status === "completed"
                        ? "Completed"
                        : m.status === "recording"
                          ? "Recording"
                          : "Paused"}
                    </span>
                    <ChevronRight size={17} />
                  </button>
                ))}
              </div>
            ) : (
              <div className="mr-empty-library">
                <FileText size={22} />
                <strong>No meetings yet</strong>
                <span>
                  Your recordings will appear here after you start one.
                </span>
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          <div className="mr-recording-header" ref={recordingHeader}>
            <div className="mr-meeting-heading">
              <div className="mr-title-group">
                <button
                  className="mr-back mr-icon-btn"
                  aria-label="Back to meeting library"
                  title="Meeting library"
                  onClick={() => {
                    appliedDeepLink.current = null;
                    if (typeof window !== "undefined" && window.location.search) {
                      window.history.replaceState(null, "", "/meetings");
                    }
                    select(null);
                  }}
                >
                  <ArrowLeft size={16} />
                </button>
                {editingTitle ? (
                  <input
                    autoFocus
                    aria-label="Meeting title"
                    className="mr-title-input"
                    defaultValue={current.title}
                    maxLength={200}
                    onBlur={(e) => {
                      const nextTitle = e.target.value.trim();
                      if (nextTitle) {
                        change(current.id, (latest) => ({
                          ...latest,
                          title: nextTitle,
                        }));
                      }
                      setEditingTitle(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                ) : (
                  <>
                    <h1 className="mr-meeting-title">{current.title}</h1>
                    <button
                      className="mr-icon-btn"
                      aria-label="Rename meeting"
                      onClick={() => setEditingTitle(true)}
                    >
                      <Pencil size={15} />
                    </button>
                  </>
                )}
              </div>

              <div className="mr-controls">
              <span
                className={"mr-status " + (recording ? "is-recording" : "")}
              >
                <i />
                {recording
                  ? "Recording"
                  : completed
                    ? "Completed"
                    : finishing
                      ? "Finishing"
                      : connecting
                        ? "Connecting"
                        : "Paused"}
              </span>
              <span className="mr-timer">
                <Clock3 size={15} />
                {formatDuration(
                  current.id === activeMeeting?.id ? elapsed : current.durationMs
                )}
              </span>
              {!completed && !finishing && (
                <>
                  {recording || connecting ? (
                    <button className="mr-secondary" onClick={pause}>
                      <Pause size={16} /> Pause
                    </button>
                  ) : (
                    <button
                      className="mr-primary"
                      onClick={() => void resume(current.id)}
                    >
                      <Play size={16} /> Resume
                    </button>
                  )}
                  <button
                    className="mr-stop"
                    onClick={() => stop(current.id)}
                  >
                    <Square size={14} /> Stop
                  </button>
                </>
              )}
              {completed && (
                <button
                  className="mr-secondary"
                  onClick={() => exportMeeting(current)}
                >
                  <FileDown size={16} /> Export TXT
                </button>
              )}
              {!recording && !connecting && !finishing && (
                <button
                  className="mr-icon-btn"
                  title="Delete meeting"
                  aria-label="Delete meeting"
                  onClick={() => setDeleteTarget(current)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          </div>
          </div>

          {(error || notice) && (
            <p className="mr-alert" role="status">
              {error || notice}
            </p>
          )}

          <div className={"mr-panels" + (assistantOpen ? " assistant-open" : "")}>
            <section className="mr-panel mr-transcript">
              <div className="mr-panel-head">
                <div className="mr-panel-label">
                  <span className="mr-small-icon">
                    <AudioLines size={18} />
                  </span>
                  <div>
                    <h2>Transcript</h2>
                    <p>
                      {completed
                        ? "Complete meeting transcript"
                        : "Live speech to text"}
                    </p>
                  </div>
                </div>
                {!assistantOpen && (
                  <button
                    type="button"
                    className="mr-icon-btn mr-panel-toggle"
                    aria-expanded={false}
                    aria-controls="meeting-ai-panel"
                    aria-label="Open Pebble AI"
                    title="Open Pebble AI"
                    onClick={() => setAssistantOpen(true)}
                  >
                    <PanelRightOpen size={17} />
                  </button>
                )}
              </div>

              <div className="mr-search">
                <Search size={16} />
                <input
                  aria-label="Search transcript"
                  placeholder="Search transcript"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <div
                className="mr-transcript-content"
                ref={scroll}
                onScroll={() => {
                  const el = scroll.current;
                  if (!el) return;
                  follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
                  if (follow.current) setJump(false);
                }}
              >
                {!filtered.length && (
                  <div className="mr-transcript-empty">
                    <AudioLines size={30} />
                    <strong>
                      {search
                        ? "No matching passages"
                        : "Your transcript will appear here"}
                    </strong>
                    <span>
                      {search
                        ? "Try a different search."
                        : "As people speak, finalized text will be added below."}
                    </span>
                  </div>
                )}

                {filtered.map((s) => (
                  <article className="mr-segment" key={s.id}>
                    <div className="mr-segment-meta">
                      <time>{timeLabel(s.at)}</time>
                      {completed && (
                        <button
                          className="mr-icon-btn"
                          aria-label="Edit passage"
                          onClick={() => {
                            setEditingSegment(s.id);
                            setDraft(s.text);
                          }}
                        >
                          <Pencil size={14} />
                        </button>
                      )}
                    </div>
                    {editingSegment === s.id ? (
                      <>
                        <textarea
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          aria-label="Edit transcript passage"
                        />
                        <div className="mr-edit-actions">
                          <button
                            className="mr-secondary"
                            onClick={() => setEditingSegment(null)}
                          >
                            Cancel
                          </button>
                          <button
                            className="mr-primary"
                            onClick={() => {
                              const nextDraft = draft.trim();
                              if (nextDraft) {
                                change(current.id, (latest) => ({
                                  ...latest,
                                  segments: latest.segments.map((seg) =>
                                    seg.id === s.id
                                      ? { ...seg, text: nextDraft }
                                      : seg
                                  ),
                                }));
                              }
                              setEditingSegment(null);
                            }}
                          >
                            Save
                          </button>
                        </div>
                      </>
                    ) : (
                      <p>{s.text}</p>
                    )}
                  </article>
                ))}
                {interim && recording && <p className="mr-interim">{interim}</p>}
              </div>

              {jump && !search && (
                <button
                  className="mr-jump"
                  onClick={() => {
                    follow.current = true;
                    setJump(false);
                    scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: "smooth" });
                  }}
                >
                  <ArrowDown size={14} /> Jump to latest
                </button>
              )}

              <div className="mr-panel-foot">
                <button
                  type="button"
                  className="mr-sync-btn"
                  onClick={() => void flushSyncNow()}
                  title="Sync meetings with cloud"
                >
                  <SyncFootIcon size={16} />
                  {syncFootLabel}
                </button>
                <span>{current.segments.length} passages</span>
              </div>
            </section>

            {assistantOpen && <section id="meeting-ai-panel" ref={assistantPanel} className="mr-panel mr-assistant">
              <div className="mr-panel-head">
                <div className="mr-panel-label">
                  <span className="mr-ai-icon">
                    <Sparkles size={19} />
                  </span>
                  <div>
                    <h2>Pebble AI</h2>
                    <p>Meeting assistant</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="mr-icon-btn mr-panel-toggle"
                  aria-expanded={true}
                  aria-controls="meeting-ai-panel"
                  aria-label="Collapse Pebble AI"
                  title="Collapse Pebble AI"
                  onClick={() => setAssistantOpen(false)}
                >
                  <PanelRightClose size={17} />
                </button>
              </div>

              <div className="mr-chat-body">
                {current.chat.length === 0 && (
                  <>
                    <h3>What would you like to do?</h3>
                    <p>
                      Ask about this meeting or turn the transcript into notes
                      and tasks.
                    </p>
                    <div className="mr-suggestions">
                      {suggestions.map(({ label, prompt: p, icon: Icon }) => (
                        <button
                          key={label}
                          disabled={!current.segments.length || busy}
                          onClick={() => void ask(p)}
                        >
                          <Icon size={16} />
                          <span>{label}</span>
                          <ArrowRight size={15} />
                        </button>
                      ))}
                    </div>
                    {!current.segments.length && (
                      <small>
                        Actions become available when a passage is saved.
                      </small>
                    )}
                  </>
                )}

                {current.chat.map((r) => (
                  <div
                    key={r.id}
                    className={
                      "mr-message " + (r.role === "user" ? "from-user" : "")
                    }
                  >
                    <strong>{r.role === "user" ? "You" : "Pebble AI"}</strong>
                    <p>{r.text}</p>
                    {r.proposals?.map((p, i) => (
                      <div className="mr-proposal" key={i}>
                        <div>
                          {p.type === "note" ? (
                            <FileText size={16} />
                          ) : p.type === "todo" ? (
                            <ListChecks size={16} />
                          ) : (
                            <CalendarDays size={16} />
                          )}
                          <strong>{p.title}</strong>
                        </div>
                        {p.body && <p>{p.body}</p>}
                        {p.startAt && (
                          <small>{new Date(p.startAt).toLocaleString()}</small>
                        )}
                        {!p.startAt && p.dueDateYmd && (
                          <small>
                            Due {p.dueDateYmd}
                            {p.dueTimeHm ? ` at ${p.dueTimeHm}` : ""}
                          </small>
                        )}
                        <button
                          className="mr-secondary"
                          disabled={p.saved || !workspaceId}
                          onClick={() => saveProposal(r.id, i, p)}
                        >
                          {p.saved ? (
                            <>
                              <Check size={14} /> Saved
                            </>
                          ) : (
                            "Confirm " +
                            (p.type === "todo" ? "To-Do" : p.type)
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
                {busy && (
                  <p className="mr-interim" role="status">
                    Pebble AI is preparing a response…
                  </p>
                )}
                <div ref={chatEnd} />
              </div>

              <form
                className="mr-composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  void ask(prompt);
                }}
              >
                <textarea
                  aria-label="Ask Pebble AI"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  maxLength={4000}
                  placeholder="Ask about this meeting…"
                  rows={2}
                />
                <div>
                  <span>Uses this transcript</span>
                  <button
                    className="mr-primary"
                    aria-label="Send instruction"
                    disabled={
                      !prompt.trim() || !current.segments.length || busy
                    }
                  >
                    <Send size={16} />
                  </button>
                </div>
              </form>
            </section>}
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete meeting recording?"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.title}"? This removes the transcript and meeting AI chat from your workspace.`
            : ""
        }
        confirmLabel="Delete"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            remove(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
