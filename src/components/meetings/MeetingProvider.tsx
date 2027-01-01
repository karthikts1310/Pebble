"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createClient } from "@/lib/supabase/client";
import { apiUrl } from "@/lib/routes";
import { meetingToRow, rowToMeeting, type Meeting } from "@/lib/meetings/types";
import { useWorkspaceStore } from "@/store/workspace";

type MeetingContextValue = {
  meetings: Meeting[];
  current: Meeting | null;
  interim: string;
  elapsed: number;
  error: string;
  saving: boolean;
  select: (id: string | null) => void;
  prepare: (title: string) => void;
  start: (title: string) => Promise<void>;
  pause: () => void;
  resume: (id?: string) => Promise<void>;
  stop: (id?: string) => void;
  remove: (id: string) => void;
  update: (meeting: Meeting) => void;
  change: (id: string, transform: (meeting: Meeting) => Meeting) => void;
};

const MeetingContext = createContext<MeetingContextValue | null>(null);

export function useMeetings() {
  const ctx = useContext(MeetingContext);
  if (!ctx) throw new Error("Meeting provider missing");
  return ctx;
}

export async function meetingHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  try {
    const { data } = await createClient().auth.getSession();
    if (data.session?.access_token) {
      headers.Authorization = "Bearer " + data.session.access_token;
    }
  } catch {
    // Same-origin web requests fall back to auth cookies on the server.
  }
  return headers;
}

function isLiveStatus(status: Meeting["status"]): boolean {
  return (
    status === "recording" ||
    status === "connecting" ||
    status === "reconnecting" ||
    status === "finishing"
  );
}

export function MeetingProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const workspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const storeMeetings = useWorkspaceStore((s) => s.meetings);
  const upsertMeeting = useWorkspaceStore((s) => s.upsertMeeting);
  const deleteMeetingFromStore = useWorkspaceStore((s) => s.deleteMeeting);

  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [interim, setInterim] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const records = useRef<Meeting[]>([]);
  const active = useRef<string | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const audio = useRef<{
    stream: MediaStream;
    context: AudioContext;
    node: AudioWorkletNode;
  } | null>(null);
  const started = useRef<number | null>(null);
  const rotate = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retries = useRef(0);
  const generation = useRef(0);
  const resumptionHandle = useRef<string | null>(null);
  const writes = useRef<Promise<void>>(Promise.resolve());

  const persist = useCallback(
    (
      m: Meeting,
      options?: { syncSoon?: boolean; syncDelayMs?: number }
    ) => {
      const now = new Date().toISOString();
      const stamped: Meeting = { ...m, updatedAt: now };
      records.current = [
        stamped,
        ...records.current.filter((r) => r.id !== stamped.id),
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setMeetings(records.current);
      setSaving(true);
      writes.current = writes.current
        .catch(() => {})
        .then(async () => {
          await upsertMeeting(meetingToRow(stamped, now), options);
        })
        .catch(() => {
          setError(
            "Could not save locally. Export your transcript to keep a copy."
          );
        })
        .finally(() => setSaving(false));
    },
    [upsertMeeting]
  );

  const release = useCallback(() => {
    generation.current++;
    if (rotate.current) clearTimeout(rotate.current);
    rotate.current = null;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = null;
    const ws = socket.current;
    socket.current = null;
    if (ws) {
      ws.onclose = null;
      ws.onmessage = null;
      ws.onerror = null;
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
        setTimeout(() => ws.close(), 1500);
      } else {
        ws.close();
      }
    }
    const a = audio.current;
    audio.current = null;
    if (a) {
      a.node.port.onmessage = null;
      a.stream.getTracks().forEach((t) => t.stop());
      void a.context.close().catch(() => {});
    }
  }, []);

  // Reset active session state when the user or workspace changes.
  useEffect(() => {
    release();
    started.current = null;
    active.current = null;
    resumptionHandle.current = null;
    records.current = [];
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMeetings([]);
    setSelected(null);
    setInterim("");
    setError("");
    setElapsed(0);
    return () => {
      release();
    };
  }, [userId, workspaceId, release]);

  // Synchronize meetings loaded/merged in Zustand (Dexie + Supabase sync) into MeetingProvider.
  useEffect(() => {
    if (!workspaceId) return;
    const prevMap = new Map(records.current.map((m) => [m.id, m]));
    const next: Meeting[] = storeMeetings
      .filter((row) => row.user_id === userId && row.workspace_id === workspaceId)
      .map((row) => {
        const local = prevMap.get(row.id);
        if (local && row.id === active.current && isLiveStatus(local.status)) {
          return local;
        }
        if (local?.updatedAt && local.updatedAt > row.updated_at) {
          return local;
        }
        return rowToMeeting(row);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    records.current = next;
    setMeetings(next);

    if (!active.current) {
      const unfinished = next.find((m) => m.status === "paused");
      if (unfinished) active.current = unfinished.id;
    }
  }, [storeMeetings, userId, workspaceId]);

  const getActive = () =>
    records.current.find((m) => m.id === active.current) ?? null;

  const duration = (m: Meeting) =>
    m.durationMs +
    (started.current === null ? 0 : Date.now() - started.current);

  const freeze = useCallback(
    (syncSoon = true) => {
      const m = records.current.find((r) => r.id === active.current);
      if (!m) return;
      const ms =
        m.durationMs +
        (started.current === null ? 0 : Date.now() - started.current);
      started.current = null;
      setElapsed(ms);
      const nextStatus: Meeting["status"] =
        ms === 0 && m.segments.length === 0 && m.status === "connecting"
          ? "ready"
          : "paused";
      persist(
        { ...m, durationMs: ms, status: nextStatus },
        { syncSoon, syncDelayMs: 600 }
      );
    },
    [persist]
  );

  useEffect(() => {
    const timer = setInterval(() => {
      const m = records.current.find((r) => r.id === active.current);
      if (m && started.current !== null) {
        const ms = m.durationMs + Date.now() - started.current;
        setElapsed(ms);
        // Checkpoint running timer locally every 5s so a refresh recovers the session.
        if (ms - m.durationMs >= 5000) {
          started.current = Date.now();
          persist({ ...m, durationMs: ms }, { syncSoon: false });
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [persist]);

  function scheduleReconnect() {
    const m = getActive();
    if (!m) return;
    if (retries.current >= 5) {
      setError("Transcription disconnected. Resume to reconnect.");
      return;
    }
    const delay = Math.min(15000, 1000 * 2 ** retries.current++);
    persist({ ...m, status: "reconnecting" }, { syncSoon: false });
    setError(
      "Reconnecting to transcription. Audio is paused until the connection returns."
    );
    retryTimer.current = setTimeout(() => {
      void connect(true);
    }, delay);
  }

  async function connect(retrying = false) {
    const m = getActive();
    if (!m) return;
    release();
    const gen = generation.current;
    persist({ ...m, status: "connecting" }, { syncSoon: false });
    setError("");
    setInterim("");
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "Microphone access requires a supported browser and a secure connection."
        );
      }
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true },
      });
      if (gen !== generation.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      context = new AudioContext();
      await context.audioWorklet.addModule("/meeting-pcm-worklet.js");
      if (gen !== generation.current) {
        stream.getTracks().forEach((t) => t.stop());
        await context.close();
        return;
      }
      const response = await fetch(apiUrl("/api/meetings/token"), {
        method: "POST",
        headers: await meetingHeaders(),
      });
      const data = (await response.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
      };
      if (!response.ok || !data.token) {
        throw new Error(data.error || "Could not connect to transcription.");
      }
      if (gen !== generation.current) {
        stream.getTracks().forEach((t) => t.stop());
        await context.close();
        return;
      }

      const ws = new WebSocket(
        "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=" +
          encodeURIComponent(data.token)
      );
      ws.binaryType = "arraybuffer";
      socket.current = ws;
      const node = new AudioWorkletNode(context, "meeting-pcm");
      audio.current = { stream, context, node };
      context.createMediaStreamSource(stream).connect(node);
      // Keep the worklet running without playing microphone audio.
      const mute = context.createGain();
      mute.gain.value = 0;
      node.connect(mute);
      mute.connect(context.destination);

      let ready = false;
      node.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
        if (ws.readyState !== WebSocket.OPEN || !ready) return;
        const bytes = new Uint8Array(event.data);
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        ws.send(
          JSON.stringify({
            realtimeInput: {
              audio: {
                data: btoa(binary),
                mimeType: "audio/pcm;rate=16000",
              },
            },
          })
        );
      };

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            setup: {
              model: "models/gemini-transcribe-live-1",
              generationConfig: { responseModalities: ["TEXT"] },
              inputAudioTranscription: { languageCodes: [], mode: "VERBATIM" },
              sessionResumption: resumptionHandle.current
                ? { handle: resumptionHandle.current }
                : {},
            },
          })
        );
      };

      rotate.current = setTimeout(() => {
        freeze();
        release();
        if (retrying) scheduleReconnect();
        else setError("Connection timed out. Resume to try again.");
      }, 20_000);

      ws.onmessage = async (event) => {
        if (gen !== generation.current) return;
        let rawText = "";
        if (typeof event.data === "string") {
          rawText = event.data;
        } else if (event.data instanceof ArrayBuffer) {
          rawText = new TextDecoder().decode(event.data);
        } else if (event.data instanceof Blob) {
          rawText = await event.data.text();
        }
        if (gen !== generation.current || !rawText) return;

        let msg: {
          setupComplete?: unknown;
          error?: { message?: string };
          serverContent?: {
            interimInputTranscription?: { text?: string };
            inputTranscription?: { text?: string };
          };
          goAway?: unknown;
          sessionResumptionUpdate?: {
            newHandle?: string;
            resumable?: boolean;
          };
        };
        try {
          msg = JSON.parse(rawText);
        } catch {
          return;
        }

        if (msg.error?.message) {
          setError(msg.error.message);
          return;
        }

        if (msg.sessionResumptionUpdate?.newHandle && msg.sessionResumptionUpdate.resumable !== false) {
          resumptionHandle.current = msg.sessionResumptionUpdate.newHandle;
        }

        if (msg.setupComplete) {
          if (rotate.current) clearTimeout(rotate.current);
          ready = true;
          retries.current = 0;
          const current = getActive();
          if (!current) return;
          started.current = Date.now();
          persist({ ...current, status: "recording" }, { syncSoon: true, syncDelayMs: 1000 });
          void context?.resume();
          rotate.current = setTimeout(() => {
            freeze(false);
            release();
            void connect(true);
          }, 9 * 60_000);
        }

        const content = msg.serverContent;
        if (content?.interimInputTranscription) {
          setInterim(content.interimInputTranscription.text || "");
        }
        const text = content?.inputTranscription?.text?.trim();
        if (text) {
          const current = getActive();
          if (current) {
            persist(
              {
                ...current,
                segments: [
                  ...current.segments,
                  { id: crypto.randomUUID(), at: duration(current), text },
                ],
              },
              { syncSoon: true, syncDelayMs: 2500 }
            );
          }
          setInterim("");
        }

        if (msg.goAway && ready) {
          freeze(false);
          release();
          void connect(true);
        }
      };

      ws.onerror = () => {
        if (gen !== generation.current) return;
        setError(
          "Live transcription connection failed. Your saved transcript is available."
        );
      };

      ws.onclose = (ev) => {
        if (gen !== generation.current) return;
        const wasReady = ready;
        if (!wasReady) {
          resumptionHandle.current = null;
        }
        freeze(false);
        release();
        if (!wasReady && ev.reason) {
          setError(ev.reason);
        }
        scheduleReconnect();
      };
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      if (context && context.state !== "closed") {
        void context.close().catch(() => {});
      }
      if (gen !== generation.current) return;
      freeze();
      release();
      if (retrying) scheduleReconnect();
      else setError(e instanceof Error ? e.message : "Could not start recording.");
    }
  }

  function prepare(title: string) {
    if (!workspaceId) {
      setError("Select a workspace first.");
      return;
    }
    const m: Meeting = {
      id: crypto.randomUUID(),
      userId,
      workspaceId,
      title: title.trim() || "Untitled meeting",
      createdAt: new Date().toISOString(),
      status: "ready",
      durationMs: 0,
      segments: [],
      chat: [],
    };
    setSelected(m.id);
    setInterim("");
    setError("");
    persist(m, { syncSoon: true, syncDelayMs: 800 });
  }

  async function start(title: string) {
    if (!workspaceId) {
      setError("Select a workspace first.");
      return;
    }
    const existingActive = getActive();
    if (existingActive && existingActive.status !== "completed" && isLiveStatus(existingActive.status)) {
      setSelected(existingActive.id);
      setError("Finish or pause your active recording before starting another.");
      return;
    }
    const m: Meeting = {
      id: crypto.randomUUID(),
      userId,
      workspaceId,
      title: title.trim() || "Untitled meeting",
      createdAt: new Date().toISOString(),
      status: "paused",
      durationMs: 0,
      segments: [],
      chat: [],
    };
    retries.current = 0;
    resumptionHandle.current = null;
    active.current = m.id;
    setSelected(m.id);
    setElapsed(0);
    persist(m, { syncSoon: true, syncDelayMs: 800 });
    await connect();
  }

  function pause() {
    freeze(true);
    release();
    setInterim("");
  }

  async function resume(id?: string) {
    const targetId = id || selected || active.current;
    const target = records.current.find((m) => m.id === targetId);
    if (!target || target.status === "completed") return;
    if (
      active.current &&
      active.current !== target.id &&
      isLiveStatus(getActive()?.status ?? "paused")
    ) {
      freeze(true);
      release();
      resumptionHandle.current = null;
    }
    if (active.current !== target.id) {
      resumptionHandle.current = null;
    }
    active.current = target.id;
    setSelected(target.id);
    setElapsed(target.durationMs);
    retries.current = 0;
    await connect();
  }

  function stop(id?: string) {
    const targetId = id || active.current || selected;
    const m = records.current.find((r) => r.id === targetId);
    if (!m || m.status === "completed") return;
    const ms =
      m.id === active.current ? duration(m) : m.durationMs;
    if (m.id === active.current) {
      started.current = null;
      setElapsed(ms);
    }
    if (rotate.current) clearTimeout(rotate.current);
    const ws = m.id === active.current ? socket.current : null;
    const a = m.id === active.current ? audio.current : null;
    if (m.id === active.current) {
      audio.current = null;
      if (a) {
        a.node.port.onmessage = null;
        a.stream.getTracks().forEach((t) => t.stop());
        void a.context.close().catch(() => {});
      }
    }
    const finish = () => {
      const latest = records.current.find((r) => r.id === m.id) ?? m;
      if (active.current === m.id) {
        release();
        active.current = null;
        resumptionHandle.current = null;
        setInterim("");
        setError("");
      }
      persist(
        { ...latest, durationMs: ms, status: "completed" },
        { syncSoon: true, syncDelayMs: 400 }
      );
    };
    if (ws?.readyState === WebSocket.OPEN && m.status === "recording") {
      ws.onclose = null;
      persist({ ...m, durationMs: ms, status: "finishing" }, { syncSoon: false });
      ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      // Allow the service to return the final speech segment.
      setTimeout(finish, 1500);
    } else {
      finish();
    }
  }

  function remove(id: string) {
    if (active.current === id) {
      release();
      started.current = null;
      active.current = null;
      resumptionHandle.current = null;
      setInterim("");
      setError("");
      setElapsed(0);
    }
    records.current = records.current.filter((m) => m.id !== id);
    setMeetings(records.current);
    if (selected === id) {
      setSelected(null);
    }
    deleteMeetingFromStore(id);
  }

  function update(m: Meeting) {
    if (m.userId === userId && m.workspaceId === workspaceId) {
      persist(m, { syncSoon: true, syncDelayMs: 800 });
    }
  }

  function change(id: string, transform: (meeting: Meeting) => Meeting) {
    const m = records.current.find((record) => record.id === id);
    if (m) update(transform(m));
  }

  function select(id: string | null) {
    setSelected(id);
    setInterim("");
    setError("");
    const m = records.current.find((r) => r.id === id);
    setElapsed(m ? (m.id === active.current ? duration(m) : m.durationMs) : 0);
  }

  return (
    <MeetingContext.Provider
      value={{
        meetings,
        current: meetings.find((m) => m.id === selected) ?? null,
        interim,
        elapsed,
        error,
        saving,
        select,
        prepare,
        start,
        pause,
        resume,
        stop,
        remove,
        update,
        change,
      }}
    >
      {children}
    </MeetingContext.Provider>
  );
}
