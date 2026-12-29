"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  AlarmClock,
  ArrowUp,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  ExternalLink,
  FileText,
  Info,
  Maximize2,
  Mic,
  MoreVertical,
  PanelRight,
  Pencil,
  RotateCcw,
  SquarePen,
  Trash2,
  UserRound,
  WifiOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AlarmEditorModal } from "@/components/alarms/AlarmEditorModal";
import { EventEditorModal } from "@/components/calendar/EventEditorModal";
import { AnimatedCommandIcon } from "@/components/command/AnimatedCommandIcon";
import { TodoEditorModal } from "@/components/todos/TodoEditorModal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  applyQuickChipPatch,
  confirmDeleteCard,
  executeCommandActions,
  executeLinkedTodoChip,
  findCandidateItems,
  hydrateWorkingSet,
  tryLocalFastParse,
  tryLocalReferentialIntent,
  undoCommandCard,
} from "@/lib/ai/local-engine";
import {
  createEmptyThread,
  deriveThreadTitle,
  loadCommandThreads,
  saveCommandThreads,
} from "@/lib/ai/thread-storage";
import type {
  CommandApiResponse,
  CommandEntityType,
  CommandOrbState,
  CommandThread,
  CommandThreadMessage,
  CompactTurn,
  ExecutedActionCard,
  QuickChipOption,
} from "@/lib/ai/types";
import {
  DEFAULT_NOTEBOOK_DELETE_HINT_DETAIL,
  DEFAULT_NOTEBOOK_DELETE_HINT_SUMMARY,
  isDefaultNotebookTitle,
} from "@/lib/notes";
import { apiUrl, isCapacitorBuild, noteHref } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";
import { getDateInputOffset } from "@/lib/todos";
import { cn, formatRelativeTime, generateId, getBrowserTimezone } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";

export type CommandWorkspaceLayout = "rail" | "expanded" | "mobile";

interface CommandWorkspaceProps {
  layout?: CommandWorkspaceLayout;
  embedded?: boolean;
  onClose?: () => void;
  onExpand?: () => void;
  onRestoreRail?: () => void;
  onNavigateItem?: () => void;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function entityMeta(type: CommandEntityType) {
  if (type === "note") {
    return { label: "Note", icon: FileText, color: "#580CF1", bg: "#ECE5FE" };
  }
  if (type === "todo") {
    return { label: "To-Do", icon: CheckSquare, color: "#12B76A", bg: "#ECFDF3" };
  }
  if (type === "event") {
    return { label: "Event", icon: CalendarDays, color: "#0EA5E9", bg: "#F0F9FF" };
  }
  return { label: "Alarm", icon: AlarmClock, color: "#F59E0B", bg: "#FFFBEB" };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Audio read failed"));
    reader.readAsDataURL(blob);
  });
}

function formatDurationClock(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function CommandWorkspace({
  layout = "expanded",
  embedded = false,
  onClose,
  onExpand,
  onRestoreRail,
  onNavigateItem,
}: CommandWorkspaceProps) {
  const router = useRouter();
  const userId = useWorkspaceStore((s) => s.userId);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const profile = useWorkspaceStore((s) => s.profile);
  const todoGroups = useWorkspaceStore((s) => s.todoGroups);
  const todos = useWorkspaceStore((s) => s.todos);
  const notes = useWorkspaceStore((s) => s.notes);
  const alarms = useWorkspaceStore((s) => s.alarms);
  const calendarEvents = useWorkspaceStore((s) => s.calendarEvents);
  const toggleTodo = useWorkspaceStore((s) => s.toggleTodo);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? null,
    [workspaces, activeWorkspaceId]
  );

  const [threads, setThreads] = useState<CommandThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>("");
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const threadsLoaded = loadedScope === `${userId ?? ""}:${activeWorkspaceId ?? ""}`;
  const [threadMenuOpen, setThreadMenuOpen] = useState(false);
  const [openThreadMenu, setOpenThreadMenu] = useState<{
    thread: CommandThread;
    top: number;
    left: number;
  } | null>(null);
  const [threadToDelete, setThreadToDelete] = useState<CommandThread | null>(null);
  const [renamingThreadId, setRenamingThreadId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const [input, setInput] = useState("");
  const [orbState, setOrbState] = useState<CommandOrbState>("idle");
  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [apiConfigured, setApiConfigured] = useState<boolean | null>(null);

  // Voice capture states
  const hasSpeechApi = useSyncExternalStore(
    () => () => {},
    () => Boolean(getSpeechRecognitionCtor()),
    () => false
  );
  const [voiceMode, setVoiceMode] = useState<"speech" | "audio">("audio");
  const [recordingState, setRecordingState] = useState<"idle" | "speech" | "audio">("idle");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceLevels, setVoiceLevels] = useState<number[]>([0.2, 0.35, 0.5, 0.35, 0.2]);
  const [liveSpeechPreview, setLiveSpeechPreview] = useState("");

  // Direct zero-AI editor modals
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editingAlarmId, setEditingAlarmId] = useState<string | null>(null);
  const [expandedDeleteHintUid, setExpandedDeleteHintUid] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const threadMenuRef = useRef<HTMLDivElement | null>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const speechTranscriptRef = useRef("");
  const speechCancelRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioDiscardRef = useRef(false);
  const audioStartedAtRef = useRef(0);
  const maxRmsRef = useRef(0);
  const recordingTickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doneTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);

  const timezone = profile?.timezone || getBrowserTimezone();

  const activeThread = useMemo(() => {
    return threads.find((t) => t.id === activeThreadId) || threads[0] || null;
  }, [threads, activeThreadId]);

  const messages = useMemo(() => activeThread?.messages ?? [], [activeThread]);
  const lastItems = useMemo(() => activeThread?.lastItems ?? [], [activeThread]);

  const mutateActiveThread = useCallback(
    (updater: (thread: CommandThread) => CommandThread) => {
      setThreads((prev) =>
        prev.map((t) => {
          if (t.id !== activeThreadId) return t;
          const next = updater(t);
          return {
            ...next,
            title: deriveThreadTitle(next),
            updatedAt: new Date().toISOString(),
          };
        })
      );
    },
    [activeThreadId]
  );

  useEffect(() => {
    const syncOnline = () => setIsOnline(navigator.onLine);
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);

    if (navigator.onLine) {
      fetch(apiUrl("/api/ai/command?warm=1"), { method: "GET" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { configured?: boolean } | null) => {
          if (data && typeof data.configured === "boolean") {
            setApiConfigured(data.configured);
          }
        })
        .catch(() => undefined);
    }

    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  useEffect(() => {
    if (!userId || !activeWorkspaceId) return;
    let active = true;
    const scopeKey = `${userId}:${activeWorkspaceId}`;
    loadCommandThreads(userId, activeWorkspaceId).then((loaded) => {
      if (!active) return;
      setThreads(loaded.threads);
      setActiveThreadId(loaded.activeThreadId);
      setLoadedScope(scopeKey);
      setOrbState(navigator.onLine ? "idle" : "offline");
    });
    return () => {
      active = false;
      aiAbortRef.current?.abort();
      aiAbortRef.current = null;
    };
  }, [userId, activeWorkspaceId]);

  useEffect(() => {
    if (!userId || !activeWorkspaceId || !threadsLoaded || !activeThreadId) return;
    void saveCommandThreads(userId, activeWorkspaceId, { activeThreadId, threads });
  }, [userId, activeWorkspaceId, threadsLoaded, activeThreadId, threads]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, orbState, activeThreadId]);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 768) {
      inputRef.current?.focus();
    }
  }, [layout, activeThreadId]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const maxHeight = layout === "mobile" ? 168 : 208;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${Math.max(nextHeight, 24)}px`;
  }, [input, layout, recordingState]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inThreadMenu = threadMenuRef.current?.contains(target);
      const inActionPortal = (target as HTMLElement)?.closest?.("[data-thread-action-menu]");
      if (!inThreadMenu && !inActionPortal) {
        setThreadMenuOpen(false);
        setOpenThreadMenu(null);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const cleanupVoiceResources = useCallback(() => {
    if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (recordingTickRef.current) {
      clearInterval(recordingTickRef.current);
      recordingTickRef.current = null;
    }
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((t) => t.stop());
      audioStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      aiAbortRef.current?.abort();
      speechCancelRef.current = true;
      speechRef.current?.stop();
      audioDiscardRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      cleanupVoiceResources();
    };
  }, [cleanupVoiceResources]);

  const flashDoneState = useCallback(() => {
    if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    setOrbState("done");
    doneTimerRef.current = setTimeout(() => {
      setOrbState(navigator.onLine ? "idle" : "offline");
    }, 1300);
  }, []);

  const buildCompactHistory = useCallback((msgs: CommandThreadMessage[]): CompactTurn[] => {
    return msgs
      .filter((m) => !m.error)
      .slice(-6)
      .map((m) => {
        if (m.role === "user") {
          return { role: "user", text: m.text };
        }
        const summary = m.cards?.length
          ? m.cards.map((c) => `${c.actionType}: "${c.title}"`).join(", ")
          : undefined;
        return { role: "assistant", text: m.text, summary };
      });
  }, []);

  const openEntityDirectly = useCallback(
    (type: CommandEntityType, id: string, fallbackHref?: string) => {
      onNavigateItem?.();
      if (type === "note") {
        router.push(noteHref(id));
        return;
      }
      if (fallbackHref) {
        router.push(fallbackHref);
        return;
      }
      router.push(type === "todo" ? "/todos" : type === "event" ? "/calendar" : "/alarms");
    },
    [onNavigateItem, router]
  );

  const editEntityDirectly = useCallback(
    (type: CommandEntityType, id: string) => {
      if (type === "note") {
        onNavigateItem?.();
        router.push(noteHref(id));
        return;
      }
      if (type === "todo") {
        setEditingTodoId(id);
        return;
      }
      if (type === "event") {
        setEditingEventId(id);
        return;
      }
      if (type === "alarm") {
        setEditingAlarmId(id);
      }
    },
    [onNavigateItem, router]
  );

  const triggerDirectDeleteCard = useCallback(
    (item: {
      entityType: CommandEntityType;
      entityId: string;
      pageId?: string;
      title: string;
      href: string;
    }) => {
      const confirmCard: ExecutedActionCard = {
        uid: generateId(),
        actionType: "delete_item",
        entityType: item.entityType,
        entityId: item.entityId,
        pageId: item.pageId,
        title: item.title,
        subtitle: `Delete this ${item.entityType}?`,
        href: item.href,
        status: "pending_confirm",
      };
      mutateActiveThread((t) => ({
        ...t,
        messages: [
          ...t.messages,
          {
            id: generateId(),
            role: "assistant",
            text: "Confirm deleting this item?",
            createdAt: new Date().toISOString(),
            isLocalFastPath: true,
            latencyMs: 0,
            cards: [confirmCard],
          },
        ],
      }));
    },
    [mutateActiveThread]
  );

  const processCommand = useCallback(
    async (opts: { text?: string; audioBase64?: string; audioMimeType?: string }) => {
      const cleanText = (opts.text || "").trim();
      if (!cleanText && !opts.audioBase64) return;
      if (orbState === "thinking" || orbState === "acting") return;

      const hydratedWorkingSet = hydrateWorkingSet(lastItems);

      // 0ms local referential UI actions ("view note", "open it", "edit", "delete note")
      if (!opts.audioBase64) {
        const refIntent = tryLocalReferentialIntent(cleanText, hydratedWorkingSet);
        if (refIntent) {
          const item = refIntent.item;
          const itemHref =
            item.type === "note"
              ? noteHref(item.id)
              : item.type === "todo"
              ? "/todos"
              : item.type === "event"
              ? "/calendar"
              : "/alarms";

          if (refIntent.kind === "open") {
            openEntityDirectly(item.type, item.id, itemHref);
            return;
          }
          if (refIntent.kind === "edit") {
            editEntityDirectly(item.type, item.id);
            return;
          }
          if (refIntent.kind === "delete") {
            mutateActiveThread((t) => ({
              ...t,
              messages: [
                ...t.messages,
                {
                  id: generateId(),
                  role: "user",
                  text: cleanText,
                  createdAt: new Date().toISOString(),
                },
              ],
            }));
            setInput("");
            triggerDirectDeleteCard({
              entityType: item.type,
              entityId: item.id,
              pageId: item.pageId,
              title: item.title,
              href: itemHref,
            });
            return;
          }
        }
      }

      const userMsgId = generateId();
      const userMsg: CommandThreadMessage = {
        id: userMsgId,
        role: "user",
        text: cleanText || "Voice command",
        createdAt: new Date().toISOString(),
        isAudio: Boolean(opts.audioBase64),
      };

      mutateActiveThread((t) => ({
        ...t,
        messages: [...t.messages, userMsg],
      }));
      setInput("");

      // 0ms local fast-path (slash commands or offline mode)
      if (!opts.audioBase64) {
        const localHit = tryLocalFastParse(cleanText, navigator.onLine);
        if (localHit) {
          setOrbState("acting");
          const exec = executeCommandActions({
            actions: localHit.actions,
            lastItems: hydratedWorkingSet,
            candidates: [],
          });

          mutateActiveThread((t) => ({
            ...t,
            lastItems: exec.nextWorkingSet,
            messages: [
              ...t.messages,
              {
                id: generateId(),
                role: "assistant",
                text: localHit.reply,
                createdAt: new Date().toISOString(),
                isLocalFastPath: true,
                latencyMs: 1,
                cards: exec.cards,
                queryResults: exec.queryResults,
                chips: exec.quickChips,
              },
            ],
          }));
          flashDoneState();
          return;
        }
      }

      if (!navigator.onLine) {
        setOrbState("offline");
        mutateActiveThread((t) => ({
          ...t,
          messages: [
            ...t.messages,
            {
              id: generateId(),
              role: "assistant",
              text: "You are offline. Use /todo, /note, /alarm, or /event for instant offline capture.",
              createdAt: new Date().toISOString(),
              error: true,
            },
          ],
        }));
        return;
      }

      setOrbState("thinking");

      const originWorkspaceId = activeWorkspaceId;
      const excludeIds = new Set(hydratedWorkingSet.map((i) => i.id));
      const candidates = cleanText ? findCandidateItems(cleanText, excludeIds) : [];

      const needsThreadTitle =
        !activeThread?.isCustomTitle &&
        messages.filter((m) => m.role === "assistant" && !m.error).length === 0;

      const controller = new AbortController();
      aiAbortRef.current?.abort();
      aiAbortRef.current = controller;

      try {
        let accessToken: string | undefined;
        if (isCapacitorBuild || process.env.NEXT_PUBLIC_API_BASE_URL) {
          const supabase = createClient();
          const { data: sessionData } = await supabase.auth.getSession();
          accessToken = sessionData.session?.access_token;
        }

        const otherWorkspaces = workspaces
          .filter((w) => w.id !== originWorkspaceId)
          .map((w) => ({
            name: w.name,
            type: (w.type === "work" ? "work" : "personal") as "personal" | "work",
          }));

        const res = await fetch(apiUrl("/api/ai/command"), {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify({
            message: cleanText,
            audioBase64: opts.audioBase64,
            audioMimeType: opts.audioMimeType,
            timezone,
            nowIso: new Date().toISOString(),
            todayYmd: getDateInputOffset(0, timezone),
            workspaceId: originWorkspaceId ?? undefined,
            workspaceName: activeWorkspace?.name,
            workspaceType:
              activeWorkspace?.type === "work"
                ? "work"
                : activeWorkspace?.type === "personal"
                  ? "personal"
                  : undefined,
            otherWorkspaces,
            history: buildCompactHistory(messages),
            lastItems: hydratedWorkingSet,
            candidates,
            todoGroups: todoGroups.map((g) => ({ id: g.id, name: g.name })),
            needsThreadTitle,
          }),
        });

        // Never apply a late AI result if the user switched workspaces while waiting
        if (originWorkspaceId !== useWorkspaceStore.getState().activeWorkspaceId) {
          return;
        }

        const data = (await res.json().catch(() => null)) as
          | (CommandApiResponse & { error?: string; code?: string })
          | null;

        if (originWorkspaceId !== useWorkspaceStore.getState().activeWorkspaceId) {
          return;
        }

        if (!res.ok || !data) {
          if (data?.code === "MISSING_API_KEY") {
            setApiConfigured(false);
          }
          setOrbState("error");
          mutateActiveThread((t) => ({
            ...t,
            messages: [
              ...t.messages,
              {
                id: generateId(),
                role: "assistant",
                text:
                  data?.error ||
                  "Could not process that right now. Tip: /todo, /note, /alarm, or /event always work locally.",
                createdAt: new Date().toISOString(),
                error: true,
              },
            ],
          }));
          return;
        }

        setOrbState("acting");

        const exec = executeCommandActions({
          actions: data.actions,
          lastItems: hydratedWorkingSet,
          candidates,
        });

        const promptChips: QuickChipOption[] = data.followUpChips.map((label) => ({
          label,
          kind: "prompt",
          promptText: label,
        }));

        const seenLabels = new Set<string>();
        const dedupedChips: QuickChipOption[] = [];
        for (const chip of [...exec.quickChips, ...promptChips]) {
          const norm = chip.label.trim().toLowerCase();
          if (!norm || seenLabels.has(norm)) continue;
          seenLabels.add(norm);
          dedupedChips.push(chip);
          if (dedupedChips.length >= 3) break;
        }

        const resolvedTranscript =
          data.transcript ||
          (opts.audioBase64 && exec.executionSummary ? exec.executionSummary : undefined);

        mutateActiveThread((t) => ({
          ...t,
          ...(needsThreadTitle && data.threadTitle && !t.isCustomTitle
            ? { title: data.threadTitle, isCustomTitle: true }
            : {}),
          lastItems: exec.nextWorkingSet,
          messages: [
            ...t.messages.map((m) =>
              m.id === userMsgId && opts.audioBase64 && resolvedTranscript
                ? { ...m, text: resolvedTranscript }
                : m
            ),
            {
              id: generateId(),
              role: "assistant",
              text: data.reply,
              createdAt: new Date().toISOString(),
              latencyMs: data.latencyMs,
              modelUsed: data.modelUsed,
              cards: exec.cards,
              queryResults: exec.queryResults,
              chips: dedupedChips,
            },
          ],
        }));
        flashDoneState();
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (originWorkspaceId !== useWorkspaceStore.getState().activeWorkspaceId) {
          return;
        }
        setOrbState("error");
        mutateActiveThread((t) => ({
          ...t,
          messages: [
            ...t.messages,
            {
              id: generateId(),
              role: "assistant",
              text: "Network error while contacting the service. You can still use /todo, /note, /alarm, or /event.",
              createdAt: new Date().toISOString(),
              error: true,
            },
          ],
        }));
      }
    },
    [
      orbState,
      activeThread,
      activeWorkspace,
      activeWorkspaceId,
      workspaces,
      lastItems,
      messages,
      timezone,
      todoGroups,
      mutateActiveThread,
      buildCompactHistory,
      flashDoneState,
      openEntityDirectly,
      editEntityDirectly,
      triggerDirectDeleteCard,
    ]
  );

  const startLiveAudioMeter = useCallback((stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      audioCtxRef.current = ctx;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i += 1) {
          const centered = (data[i] - 128) / 128;
          sumSq += centered * centered;
        }
        const rms = Math.sqrt(sumSq / data.length);
        if (rms > maxRmsRef.current) maxRmsRef.current = rms;

        const level = Math.min(1, Math.max(0.14, rms * 5.5));
        setVoiceLevels([
          Math.max(0.16, level * 0.55),
          Math.max(0.2, level * 0.85),
          Math.max(0.24, level),
          Math.max(0.2, level * 0.8),
          Math.max(0.16, level * 0.5),
        ]);
        meterRafRef.current = requestAnimationFrame(tick);
      };
      meterRafRef.current = requestAnimationFrame(tick);
    } catch {
      // Fallback animated pulse if Web Audio meter isn't permitted
    }
  }, []);

  const startMediaAudioRecording = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Microphone is not available on this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";

      const recorder = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 24_000,
      });

      audioChunksRef.current = [];
      audioDiscardRef.current = false;
      audioStartedAtRef.current = Date.now();
      maxRmsRef.current = 0;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const wasDiscarded = audioDiscardRef.current;
        const durationMs = Date.now() - audioStartedAtRef.current;
        const peakRms = maxRmsRef.current;
        cleanupVoiceResources();

        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];

        setRecordingState("idle");
        setRecordingSeconds(0);
        setLiveSpeechPreview("");

        if (wasDiscarded) {
          setOrbState(navigator.onLine ? "idle" : "offline");
          return;
        }

        if (durationMs < 400 || blob.size < 900 || (peakRms > 0 && peakRms < 0.01)) {
          toast.info("Didn't catch any audio. Try speaking a bit closer.");
          setOrbState(navigator.onLine ? "idle" : "offline");
          return;
        }

        const base64 = await blobToBase64(blob);
        void processCommand({
          audioBase64: base64,
          audioMimeType: mimeType.split(";")[0],
        });
      };

      mediaRecorderRef.current = recorder;
      setRecordingState("audio");
      setRecordingSeconds(0);
      setOrbState("listening");
      startLiveAudioMeter(stream);
      recorder.start(250);

      recordingTickRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);

      autoStopTimerRef.current = setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      }, 45_000);
    } catch {
      cleanupVoiceResources();
      toast.error("Microphone permission denied.");
      setRecordingState("idle");
      setOrbState(navigator.onLine ? "idle" : "offline");
    }
  }, [cleanupVoiceResources, processCommand, startLiveAudioMeter]);

  const startVoiceCapture = useCallback(
    async (forcedMode?: "speech" | "audio") => {
      const targetMode = forcedMode ?? (hasSpeechApi ? voiceMode : "audio");

      if (targetMode === "speech") {
        const SpeechCtor = getSpeechRecognitionCtor();
        if (SpeechCtor) {
          try {
            const recognition = new SpeechCtor();
            recognition.lang = "en-IN";
            recognition.interimResults = true;
            recognition.continuous = true;

            speechTranscriptRef.current = "";
            speechCancelRef.current = false;
            setLiveSpeechPreview("");
            setRecordingSeconds(0);
            setRecordingState("speech");
            setOrbState("listening");

            if (navigator.mediaDevices?.getUserMedia) {
              navigator.mediaDevices
                .getUserMedia({ audio: true })
                .then((stream) => {
                  audioStreamRef.current = stream;
                  startLiveAudioMeter(stream);
                })
                .catch(() => undefined);
            }

            recordingTickRef.current = setInterval(() => {
              setRecordingSeconds((s) => s + 1);
            }, 1000);

            recognition.onresult = (event) => {
              const parts: string[] = [];
              for (let i = 0; i < event.results.length; i += 1) {
                parts.push(event.results[i][0]?.transcript || "");
              }
              const joined = parts.join(" ").trim();
              speechTranscriptRef.current = joined;
              setLiveSpeechPreview(joined);
            };

            recognition.onerror = (ev) => {
              const code = ev?.error || "";
              cleanupVoiceResources();
              setRecordingState("idle");
              setRecordingSeconds(0);
              setLiveSpeechPreview("");

              if (code === "network" || code === "service-not-allowed") {
                setVoiceMode("audio");
                void startMediaAudioRecording();
              } else {
                setOrbState(navigator.onLine ? "idle" : "offline");
                if (code === "no-speech") {
                  toast.info("No speech heard. Try again or switch to Audio mode.");
                }
              }
            };

            recognition.onend = () => {
              cleanupVoiceResources();
              const finalSpeech = speechTranscriptRef.current.trim();
              const wasCancelled = speechCancelRef.current;
              setRecordingState("idle");
              setRecordingSeconds(0);
              setLiveSpeechPreview("");

              if (!wasCancelled && finalSpeech) {
                void processCommand({ text: finalSpeech });
              } else {
                setOrbState(navigator.onLine ? "idle" : "offline");
              }
            };

            speechRef.current = recognition;
            recognition.start();
            return;
          } catch {
            cleanupVoiceResources();
          }
        }
      }

      await startMediaAudioRecording();
    },
    [
      hasSpeechApi,
      voiceMode,
      cleanupVoiceResources,
      processCommand,
      startLiveAudioMeter,
      startMediaAudioRecording,
    ]
  );

  const finishVoiceCapture = useCallback(
    (discard: boolean) => {
      if (recordingState === "speech" && speechRef.current) {
        speechCancelRef.current = discard;
        speechRef.current.stop();
        speechRef.current = null;
        return;
      }
      if (recordingState === "audio" && mediaRecorderRef.current) {
        audioDiscardRef.current = discard;
        if (mediaRecorderRef.current.state !== "inactive") {
          mediaRecorderRef.current.stop();
        }
      }
    },
    [recordingState]
  );

  const switchVoiceModeWhileRecording = useCallback(
    (nextMode: "speech" | "audio") => {
      setVoiceMode(nextMode);
      finishVoiceCapture(true);
      setTimeout(() => {
        void startVoiceCapture(nextMode);
      }, 80);
    },
    [finishVoiceCapture, startVoiceCapture]
  );

  const replaceCardInMessages = useCallback(
    (msgId: string, cardUid: string, nextCard: ExecutedActionCard) => {
      mutateActiveThread((t) => ({
        ...t,
        messages: t.messages.map((m) =>
          m.id === msgId && m.cards
            ? {
                ...m,
                cards: m.cards.map((c) => (c.uid === cardUid ? nextCard : c)),
              }
            : m
        ),
      }));
    },
    [mutateActiveThread]
  );

  const handleUndoCard = (msgId: string, cardUid: string) => {
    const targetCard = messages
      .find((m) => m.id === msgId)
      ?.cards?.find((c) => c.uid === cardUid);
    if (!targetCard) return;

    const nextCard = undoCommandCard(targetCard);
    if (!nextCard) return;

    replaceCardInMessages(msgId, cardUid, nextCard);
    toast.success("Action undone");
  };

  const handleConfirmDelete = (msgId: string, cardUid: string, confirmed: boolean) => {
    const targetCard = messages
      .find((m) => m.id === msgId)
      ?.cards?.find((c) => c.uid === cardUid);
    if (!targetCard) return;

    const nextCard: ExecutedActionCard = confirmed
      ? confirmDeleteCard(targetCard)
      : { ...targetCard, status: "cancelled", subtitle: "Kept item" };

    replaceCardInMessages(msgId, cardUid, nextCard);
    if (confirmed) toast.success("Deleted");
  };

  const handleChipClick = (msgId: string, chip: QuickChipOption) => {
    if (chip.kind === "create_linked_todo") {
      const hydratedWorkingSet = hydrateWorkingSet(lastItems);
      const res = executeLinkedTodoChip(chip, hydratedWorkingSet);
      if (res) {
        mutateActiveThread((t) => ({
          ...t,
          lastItems: res.nextWorkingSet,
          messages: [
            ...t.messages.map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    chips: m.chips?.filter((c) => c.kind !== "create_linked_todo"),
                  }
                : m
            ),
            {
              id: generateId(),
              role: "assistant",
              text: res.replyText,
              createdAt: new Date().toISOString(),
              isLocalFastPath: true,
              latencyMs: 0,
              cards: [res.card],
              chips: res.followUpChips,
            },
          ],
        }));
        flashDoneState();
        toast.success(`Added to To-Do & linked to ${chip.todoDraft?.noteTitle || "Notebook"}`);
      }
      return;
    }
    if (chip.kind === "local_patch") {
      const resultText = applyQuickChipPatch(chip);
      if (resultText) {
        toast.success(resultText);
        mutateActiveThread((t) => ({
          ...t,
          messages: t.messages.map((m) =>
            m.id === msgId
              ? { ...m, chips: m.chips?.filter((c) => c.label !== chip.label) }
              : m
          ),
        }));
      }
      return;
    }
    if (chip.promptText) {
      void processCommand({ text: chip.promptText });
    }
  };

  const handleCreateNewThread = () => {
    // If active thread is already empty, just focus input
    if (activeThread && activeThread.messages.length === 0) {
      setThreadMenuOpen(false);
      inputRef.current?.focus();
      return;
    }
    const fresh = createEmptyThread();
    setThreads((prev) => [fresh, ...prev.filter((t) => t.messages.length > 0)]);
    setActiveThreadId(fresh.id);
    setThreadMenuOpen(false);
    setOrbState(isOnline ? "idle" : "offline");
    inputRef.current?.focus();
  };

  const handleSelectThread = (threadId: string) => {
    setThreads((prev) => prev.filter((t) => t.id === threadId || t.messages.length > 0));
    setActiveThreadId(threadId);
    setRenamingThreadId(null);
    setThreadMenuOpen(false);
    setOpenThreadMenu(null);
    setOrbState(isOnline ? "idle" : "offline");
  };

  const handleStartRenameThread = (thread: CommandThread) => {
    setRenamingThreadId(thread.id);
    setRenameDraft(thread.title || "New thread");
  };

  const handleSaveRenameThread = (threadId: string) => {
    const clean = renameDraft.replace(/\s+/g, " ").trim();
    if (!clean) {
      setRenamingThreadId(null);
      return;
    }
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              title: clean.slice(0, 60),
              isCustomTitle: true,
              updatedAt: new Date().toISOString(),
            }
          : t
      )
    );
    setRenamingThreadId(null);
  };

  const handleDeleteThread = (threadId: string) => {
    const remaining = threads.filter((t) => t.id !== threadId);
    if (remaining.length === 0) {
      const fresh = createEmptyThread();
      setThreads([fresh]);
      setActiveThreadId(fresh.id);
    } else {
      setThreads(remaining);
      if (activeThreadId === threadId) {
        setActiveThreadId(remaining[0].id);
      }
    }
    if (renamingThreadId === threadId) {
      setRenamingThreadId(null);
    }
  };

  const statusLabel = useMemo(() => {
    if (recordingState !== "idle") {
      return recordingState === "audio" ? "Recording audio..." : "Listening...";
    }
    if (orbState === "thinking") return "Understanding...";
    if (orbState === "acting") return "Applying...";
    if (orbState === "done") return "Done";
    if (!isOnline || orbState === "offline") return "Offline · Local mode";
    if (orbState === "error") return "Retry ready";
    return "Ready";
  }, [recordingState, orbState, isOnline]);

  const editingTodo = useMemo(
    () => (editingTodoId ? todos.find((t) => t.id === editingTodoId) ?? null : null),
    [editingTodoId, todos]
  );
  const editingEvent = useMemo(
    () =>
      editingEventId
        ? calendarEvents.find((e) => e.id === editingEventId) ?? null
        : null,
    [editingEventId, calendarEvents]
  );
  const editingAlarm = useMemo(
    () => (editingAlarmId ? alarms.find((a) => a.id === editingAlarmId) ?? null : null),
    [editingAlarmId, alarms]
  );

  const containerClasses =
    layout === "rail" || layout === "mobile" || embedded
      ? "flex h-full flex-col bg-surface"
      : "mx-auto flex h-[calc(100dvh-148px-var(--pebble-safe-top)-var(--pebble-safe-bottom))] md:h-[calc(100dvh-108px-var(--pebble-safe-top))] max-w-[820px] flex-col rounded-[20px] border border-hairline bg-surface shadow-pebble overflow-hidden";

  return (
    <>
      <div className={containerClasses}>
        {/* Header with Thread Switcher & Window Controls */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline bg-canvas/80 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1" ref={threadMenuRef}>
            <div className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-selected">
              <AnimatedCommandIcon state={orbState} size={20} variant="surface" />
            </div>

            <div className="relative min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setThreadMenuOpen((v) => !v)}
                aria-expanded={threadMenuOpen}
                aria-label="Switch thread"
                className="flex max-w-full items-center gap-1 rounded-[8px] px-1.5 py-0.5 -ml-1.5 hover:bg-subtle transition-colors cursor-pointer text-left"
              >
                <span className="truncate font-heading text-[13.5px] font-bold text-ink">
                  {activeThread?.title || "New thread"}
                </span>
                <ChevronDown
                  className={cn(
                    "h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-150",
                    threadMenuOpen && "rotate-180"
                  )}
                />
              </button>
              <p className="flex items-center gap-1 text-[11px] text-ink-muted truncate leading-tight">
                {activeWorkspace && (
                  <span className="inline-flex items-center gap-1 font-medium text-brand shrink-0">
                    {activeWorkspace.type === "work" ? (
                      <BriefcaseBusiness className="h-2.5 w-2.5" />
                    ) : (
                      <UserRound className="h-2.5 w-2.5" />
                    )}
                    <span className="max-w-[110px] truncate">{activeWorkspace.name}</span>
                    <span className="text-ink-muted">·</span>
                  </span>
                )}
                <span className="truncate">{statusLabel}</span>
              </p>

              {/* Thread Switcher Dropdown */}
              {threadMenuOpen && (
                <div className="absolute left-0 top-full mt-2 z-50 w-72 max-w-[82vw] rounded-[14px] border border-hairline bg-surface p-1.5 shadow-pebble">
                  <button
                    type="button"
                    onClick={handleCreateNewThread}
                    className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 font-heading text-[12.5px] font-semibold text-brand hover:bg-selected/60 cursor-pointer"
                  >
                    <SquarePen className="h-3.5 w-3.5" />
                    <span>New thread</span>
                  </button>
                  <div className="my-1 border-t border-hairline" />
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {threads.filter((t) => t.messages.length > 0).length === 0 ? (
                      <p className="px-2.5 py-2 text-[12px] text-ink-muted">
                        No saved threads yet
                      </p>
                    ) : (
                      threads
                        .filter((t) => t.messages.length > 0)
                        .map((t) => {
                          const isCurrent = t.id === activeThread?.id;
                          const isRenaming = renamingThreadId === t.id;
                          return (
                            <div
                              key={t.id}
                              className={cn(
                                "group flex items-center justify-between gap-1.5 rounded-[9px] px-2.5 py-2 transition-colors",
                                isCurrent ? "bg-selected/80" : "hover:bg-subtle"
                              )}
                            >
                              {isRenaming ? (
                                <div className="flex items-center gap-1 flex-1 min-w-0">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={renameDraft}
                                    onChange={(e) => setRenameDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        handleSaveRenameThread(t.id);
                                      } else if (e.key === "Escape") {
                                        e.preventDefault();
                                        setRenamingThreadId(null);
                                      }
                                    }}
                                    maxLength={60}
                                    aria-label="Thread name"
                                    className="min-w-0 flex-1 rounded-[6px] border border-brand bg-surface px-2 py-1 text-[12.5px] font-semibold text-ink focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveRenameThread(t.id)}
                                    aria-label="Save thread name"
                                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] bg-brand text-white hover:bg-brand-hover cursor-pointer"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRenamingThreadId(null)}
                                    aria-label="Cancel rename"
                                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-ink-muted hover:bg-subtle cursor-pointer"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleSelectThread(t.id)}
                                    className="min-w-0 flex-1 text-left cursor-pointer"
                                  >
                                    <p
                                      className={cn(
                                        "truncate font-heading text-[12.5px] font-semibold",
                                        isCurrent ? "text-brand" : "text-ink"
                                      )}
                                    >
                                      {t.title || "New thread"}
                                    </p>
                                    <p className="text-[10.5px] text-ink-muted">
                                      {t.messages.length} msgs · {formatRelativeTime(t.updatedAt)}
                                    </p>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (openThreadMenu?.thread.id === t.id) {
                                        setOpenThreadMenu(null);
                                        return;
                                      }
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      const menuHeight = 78;
                                      const spaceBelow = window.innerHeight - rect.bottom - 8;
                                      const top =
                                        spaceBelow < menuHeight
                                          ? Math.max(8, rect.top - menuHeight - 4)
                                          : rect.bottom + 4;
                                      const left = Math.max(
                                        8,
                                        Math.min(rect.right - 128, window.innerWidth - 136)
                                      );
                                      setOpenThreadMenu({ thread: t, top, left });
                                    }}
                                    aria-label="Thread options"
                                    aria-expanded={openThreadMenu?.thread.id === t.id}
                                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-ink-muted hover:bg-surface hover:text-ink cursor-pointer"
                                  >
                                    <MoreVertical className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!isOnline && (
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[10.5px] font-semibold text-[#B45309] border border-[#FDE68A]">
                <WifiOff className="h-3 w-3" />
                Offline
              </span>
            )}

            <button
              type="button"
              onClick={handleCreateNewThread}
              title="New thread"
              aria-label="New thread"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-ink-secondary hover:bg-subtle hover:text-ink transition-colors cursor-pointer"
            >
              <SquarePen className="h-4 w-4" />
            </button>

            {layout === "rail" && onExpand && (
              <button
                type="button"
                onClick={onExpand}
                title="Expand to main view"
                aria-label="Expand to main view"
                className="hidden md:inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-ink-secondary hover:bg-subtle hover:text-ink transition-colors cursor-pointer"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
            )}

            {layout === "expanded" && onRestoreRail && (
              <button
                type="button"
                onClick={onRestoreRail}
                title="Dock to right rail"
                aria-label="Dock to right rail"
                className="hidden md:inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-ink-secondary hover:bg-subtle hover:text-ink transition-colors cursor-pointer"
              >
                <PanelRight className="h-4 w-4" />
              </button>
            )}

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                title="Close"
                aria-label="Close"
                className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-ink-secondary hover:bg-subtle hover:text-ink transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* API Key Notice */}
        {apiConfigured === false && (
          <div className="shrink-0 border-b border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2 text-[12px] text-[#92400E]">
            Add <code className="rounded bg-[#FEF3C7] px-1 py-0.5 font-mono text-[11px]">GEMINI_API_KEY</code> to{" "}
            <code className="rounded bg-[#FEF3C7] px-1 py-0.5 font-mono text-[11px]">.env.local</code> for natural-language parsing. Slash commands (<code className="font-mono">/todo</code>, <code className="font-mono">/note</code>, <code className="font-mono">/alarm</code>, <code className="font-mono">/event</code>) work locally.
          </div>
        )}

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-4 space-y-3.5">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center px-4 py-6">
              <div className="mb-3.5 inline-flex h-14 w-14 items-center justify-center rounded-[20px] bg-selected shadow-soft">
                <AnimatedCommandIcon state={orbState} size={34} variant="surface" />
              </div>
              <p className="font-heading text-[16px] font-bold text-ink">
                Ready when you are
              </p>
              <p className="mt-1 max-w-xs text-[13px] text-ink-secondary leading-relaxed">
                Create or update notes, to-dos, alarms, and calendar events from one place.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === "user") {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[88%] rounded-[15px] rounded-br-[5px] bg-brand-gradient px-3.5 py-2 text-[13.5px] font-medium text-white shadow-soft">
                      <div className="flex items-start gap-1.5">
                        {msg.isAudio && (
                          <Mic
                            aria-label="Voice input"
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-85"
                          />
                        )}
                        <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex items-start gap-2">
                  <div className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] bg-selected">
                    <AnimatedCommandIcon state="idle" size={16} variant="surface" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-2 max-w-[92%]">
                    <div
                      className={cn(
                        "rounded-[15px] rounded-tl-[5px] border px-3.5 py-2 text-[13.5px] leading-relaxed",
                        msg.error
                          ? "border-[#FECDD3] bg-[#FFF1F2] text-[#9F1239]"
                          : "border-hairline bg-canvas text-ink"
                      )}
                    >
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                      {msg.latencyMs !== undefined && !msg.error && (
                        <p className="mt-1 text-[10px] font-mono text-ink-muted tabular-nums">
                          {msg.isLocalFastPath ? "Instant local" : `${msg.latencyMs}ms`}
                        </p>
                      )}
                    </div>

                    {/* Executed / Pending Action Cards */}
                    {msg.cards && msg.cards.length > 0 && (
                      <div className="space-y-2">
                        {msg.cards.map((card) => {
                          const meta = entityMeta(card.entityType);
                          const Icon = meta.icon;

                          const liveNote =
                            card.entityType === "note"
                              ? notes.find((n) => n.id === card.entityId)
                              : undefined;
                          const liveTodo =
                            card.entityType === "todo"
                              ? todos.find((t) => t.id === card.entityId)
                              : undefined;
                          const liveEvent =
                            card.entityType === "event"
                              ? calendarEvents.find((e) => e.id === card.entityId)
                              : undefined;
                          const liveAlarm =
                            card.entityType === "alarm"
                              ? alarms.find((a) => a.id === card.entityId)
                              : undefined;

                          const stillExists = Boolean(
                            liveNote || liveTodo || liveEvent || liveAlarm
                          );
                          const liveTitle =
                            liveNote?.title ||
                            liveTodo?.title ||
                            liveEvent?.title ||
                            liveAlarm?.title ||
                            card.title;

                          const inactive =
                            card.status === "undone" ||
                            card.status === "cancelled" ||
                            card.status === "confirmed" ||
                            !stillExists;

                          return (
                            <div
                              key={card.uid}
                              className={cn(
                                "rounded-[13px] border bg-surface px-3 py-2.5 space-y-2 transition-opacity",
                                inactive ? "border-hairline opacity-65" : "border-hairline shadow-soft"
                              )}
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                <span
                                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px]"
                                  style={{ backgroundColor: meta.bg, color: meta.color }}
                                >
                                  <Icon className="h-3.5 w-3.5" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className="rounded-full px-1.5 py-0.5 text-[9.5px] font-heading font-bold uppercase tracking-wide shrink-0"
                                      style={{ backgroundColor: meta.bg, color: meta.color }}
                                    >
                                      {meta.label}
                                    </span>
                                    <p
                                      className={cn(
                                        "truncate font-heading text-[13px] font-semibold text-ink",
                                        (inactive || liveTodo?.is_completed) &&
                                          "line-through text-ink-muted"
                                      )}
                                    >
                                      {liveTitle}
                                    </p>
                                  </div>
                                  <p className="truncate text-[11.5px] text-ink-secondary mt-0.5">
                                    {!stillExists && card.status === "executed"
                                      ? "Deleted"
                                      : card.subtitle}
                                  </p>
                                </div>
                              </div>

                              {/* Zero-AI Direct Actions */}
                              {card.status === "pending_confirm" ? (
                                <div className="space-y-2">
                                  {card.entityType === "note" && isDefaultNotebookTitle(liveTitle) && (
                                    <div className="rounded-[9px] border border-hairline bg-canvas px-2.5 py-2">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="flex items-center gap-1.5 text-[11px] text-ink-secondary min-w-0">
                                          <Info className="h-3 w-3 shrink-0 text-brand" />
                                          <span className="truncate">
                                            {DEFAULT_NOTEBOOK_DELETE_HINT_SUMMARY}
                                          </span>
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedDeleteHintUid((prev) =>
                                              prev === card.uid ? null : card.uid
                                            )
                                          }
                                          className="inline-flex shrink-0 items-center gap-1 rounded-[6px] px-1.5 py-0.5 font-heading text-[10.5px] font-semibold text-brand hover:bg-selected/70 cursor-pointer"
                                        >
                                          <Info className="h-2.5 w-2.5" />
                                          <span>
                                            {expandedDeleteHintUid === card.uid ? "Hide" : "Details"}
                                          </span>
                                        </button>
                                      </div>
                                      {expandedDeleteHintUid === card.uid && (
                                        <p className="mt-1.5 border-t border-hairline/70 pt-1.5 text-[11px] leading-relaxed text-ink-secondary">
                                          {DEFAULT_NOTEBOOK_DELETE_HINT_DETAIL}
                                        </p>
                                      )}
                                    </div>
                                  )}
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleConfirmDelete(msg.id, card.uid, true)}
                                      className="inline-flex h-7 items-center gap-1 rounded-[7px] bg-[#E11D48] px-2.5 font-heading text-[11.5px] font-semibold text-white hover:bg-[#BE123C] cursor-pointer"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleConfirmDelete(msg.id, card.uid, false)}
                                      className="inline-flex h-7 items-center rounded-[7px] border border-hairline px-2.5 font-heading text-[11.5px] font-semibold text-ink-secondary hover:bg-subtle cursor-pointer"
                                    >
                                      Keep
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center justify-end gap-1">
                                  {!inactive && (
                                    <>
                                      <Link
                                        href={card.href}
                                        onClick={() => onNavigateItem?.()}
                                        className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-hairline bg-canvas px-2 font-heading text-[11.5px] font-semibold text-ink hover:bg-subtle"
                                      >
                                        <span>Open</span>
                                        <ExternalLink className="h-3 w-3 text-ink-muted" />
                                      </Link>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          editEntityDirectly(card.entityType, card.entityId)
                                        }
                                        title={`Edit ${meta.label}`}
                                        aria-label={`Edit ${meta.label}`}
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] border border-hairline bg-surface text-ink-secondary hover:bg-subtle hover:text-ink cursor-pointer"
                                      >
                                        <Pencil className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          triggerDirectDeleteCard({
                                            entityType: card.entityType,
                                            entityId: card.entityId,
                                            pageId: card.pageId,
                                            title: liveTitle,
                                            href: card.href,
                                          })
                                        }
                                        title={`Delete ${meta.label}`}
                                        aria-label={`Delete ${meta.label}`}
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] border border-hairline bg-surface text-ink-secondary hover:bg-[#FFF1F2] hover:border-[#FECDD3] hover:text-[#E11D48] cursor-pointer"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </>
                                  )}
                                  {card.undoData &&
                                    (card.status === "executed" || card.status === "confirmed") && (
                                      <button
                                        type="button"
                                        onClick={() => handleUndoCard(msg.id, card.uid)}
                                        className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-hairline bg-surface px-2 font-heading text-[11.5px] font-semibold text-ink-secondary hover:bg-subtle hover:text-ink cursor-pointer"
                                      >
                                        <RotateCcw className="h-3 w-3" />
                                        <span>Undo</span>
                                      </button>
                                    )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Local Query Results with direct Open / Edit / Delete */}
                    {msg.queryResults && msg.queryResults.length > 0 && (
                      <div className="rounded-[13px] border border-hairline bg-surface divide-y divide-hairline overflow-hidden">
                        {msg.queryResults.map((item) => {
                          const meta = entityMeta(item.entityType);
                          const Icon = meta.icon;
                          const liveTodo =
                            item.entityType === "todo"
                              ? todos.find((t) => t.id === item.entityId)
                              : undefined;
                          const liveExists =
                            item.entityType === "note"
                              ? notes.some((n) => n.id === item.entityId)
                              : item.entityType === "todo"
                              ? Boolean(liveTodo)
                              : item.entityType === "event"
                              ? calendarEvents.some((e) => e.id === item.entityId)
                              : alarms.some((a) => a.id === item.entityId);
                          const completed = liveTodo ? liveTodo.is_completed : item.isCompleted;

                          return (
                            <div
                              key={`${item.entityType}-${item.entityId}`}
                              className={cn(
                                "flex items-center justify-between gap-2 px-3 py-2 hover:bg-canvas/70",
                                !liveExists && "opacity-55"
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {item.entityType === "todo" ? (
                                  <button
                                    type="button"
                                    disabled={!liveExists}
                                    onClick={() => {
                                      const wasCompleted = Boolean(completed);
                                      toggleTodo(item.entityId);
                                      if (!wasCompleted) {
                                        toast.success("Task marked complete");
                                      }
                                    }}
                                    aria-label={completed ? "Mark incomplete" : "Mark complete"}
                                    className={cn(
                                      "inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-[5px] border transition-colors cursor-pointer",
                                      completed
                                        ? "border-[#12B76A] bg-[#12B76A] text-white"
                                        : "border-border-strong bg-surface hover:border-brand"
                                    )}
                                  >
                                    {completed && <Check className="h-3 w-3 stroke-[2.5]" />}
                                  </button>
                                ) : (
                                  <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: meta.color }} />
                                )}
                                <div className="min-w-0">
                                  <p
                                    className={cn(
                                      "truncate text-[12.5px] font-semibold text-ink",
                                      (completed || !liveExists) && "line-through text-ink-muted"
                                    )}
                                  >
                                    {item.title}
                                  </p>
                                  <p className="truncate text-[11px] text-ink-muted">
                                    {liveExists ? item.subtitle : "Deleted"}
                                  </p>
                                </div>
                              </div>

                              {liveExists && (
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <Link
                                    href={item.href}
                                    onClick={() => onNavigateItem?.()}
                                    className="inline-flex h-7 items-center rounded-[6px] px-1.5 text-[11px] font-heading font-semibold text-brand hover:bg-selected/60"
                                  >
                                    Open
                                  </Link>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      editEntityDirectly(item.entityType, item.entityId)
                                    }
                                    title={`Edit ${meta.label}`}
                                    aria-label={`Edit ${meta.label}`}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      triggerDirectDeleteCard({
                                        entityType: item.entityType,
                                        entityId: item.entityId,
                                        pageId: item.pageId,
                                        title: item.title,
                                        href: item.href,
                                      })
                                    }
                                    title={`Delete ${meta.label}`}
                                    aria-label={`Delete ${meta.label}`}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] text-ink-muted hover:bg-[#FFF1F2] hover:text-[#E11D48] cursor-pointer"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Quick Follow-Up Chips */}
                    {msg.chips && msg.chips.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {msg.chips.map((chip, idx) => (
                          <button
                            key={`${chip.kind}-${chip.label}-${idx}`}
                            type="button"
                            onClick={() => handleChipClick(msg.id, chip)}
                            className="rounded-full border border-brand-tint-mid bg-selected/60 px-2.5 py-1 text-[11.5px] font-heading font-semibold text-brand hover:bg-selected transition-colors cursor-pointer"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          {(orbState === "thinking" || orbState === "acting") && (
            <div className="flex items-start gap-2">
              <div className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] bg-selected">
                <AnimatedCommandIcon state={orbState} size={16} variant="surface" />
              </div>
              <div className="rounded-[15px] rounded-tl-[5px] border border-hairline bg-canvas px-3.5 py-2 text-[13px] text-ink-secondary flex items-center gap-2">
                <span className="inline-flex gap-1" aria-hidden="true">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand animate-bounce [animation-delay:-0.2s]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-brand animate-bounce [animation-delay:-0.1s]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-brand animate-bounce" />
                </span>
                <span>{orbState === "acting" ? "Saving..." : "Working on it..."}</span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Bottom Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (recordingState !== "idle") {
              finishVoiceCapture(false);
            } else {
              void processCommand({ text: input });
            }
          }}
          className="shrink-0 border-t border-hairline bg-surface px-3 pt-2.5 pb-3 sm:px-4 sm:pt-3 sm:pb-3.5"
        >
          {recordingState !== "idle" ? (
            <div className="flex items-center gap-2 rounded-[20px] border border-brand bg-selected/35 px-3 py-2.5 ring-4 ring-brand/10">
              <button
                type="button"
                onClick={() => finishVoiceCapture(true)}
                aria-label="Cancel voice recording"
                title="Cancel"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-hairline bg-surface text-ink-secondary hover:bg-[#FFF1F2] hover:text-[#E11D48] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <div className="flex h-6 items-center gap-[3px] shrink-0" aria-hidden="true">
                  {voiceLevels.map((lvl, idx) => (
                    <span
                      key={idx}
                      className="w-[3px] rounded-full bg-brand transition-all duration-100"
                      style={{ height: `${Math.round(lvl * 22)}px` }}
                    />
                  ))}
                </div>

                <span className="font-mono text-[12px] font-semibold text-brand tabular-nums shrink-0">
                  {formatDurationClock(recordingSeconds)}
                </span>

                <p className="truncate text-[12.5px] font-medium text-ink-secondary flex-1">
                  {recordingState === "speech" && liveSpeechPreview
                    ? liveSpeechPreview
                    : recordingState === "audio"
                    ? "Listening (Audio)..."
                    : "Listening..."}
                </p>
              </div>

              {hasSpeechApi && (
                <button
                  type="button"
                  onClick={() =>
                    switchVoiceModeWhileRecording(
                      recordingState === "speech" ? "audio" : "speech"
                    )
                  }
                  title={
                    recordingState === "speech"
                      ? "Switch to direct audio (best for Tanglish)"
                      : "Switch to fast speech-to-text"
                  }
                  className="inline-flex h-7 shrink-0 items-center rounded-full border border-brand-tint-mid bg-surface px-2 font-heading text-[10.5px] font-semibold text-brand hover:bg-selected cursor-pointer"
                >
                  {recordingState === "speech" ? "Text" : "Audio"}
                </button>
              )}

              <button
                type="submit"
                aria-label="Send voice command"
                title="Send voice command"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-white shadow-soft hover:opacity-95 active:scale-95 transition-transform cursor-pointer"
              >
                <ArrowUp className="h-4 w-4 stroke-[2.5]" />
              </button>
            </div>
          ) : (
            <div
              onClick={(e) => {
                if (!(e.target as HTMLElement).closest("button")) {
                  inputRef.current?.focus();
                }
              }}
              className="flex flex-col rounded-[20px] border border-border-strong bg-canvas px-3.5 pt-3 pb-2 shadow-[0_2px_10px_-4px_rgba(20,18,31,0.06)] focus-within:border-brand focus-within:bg-surface focus-within:ring-4 focus-within:ring-brand/10 transition-all cursor-text"
            >
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void processCommand({ text: input });
                  }
                }}
                placeholder="Type a note, to-do, or command..."
                className="w-full min-h-[24px] max-h-[168px] md:max-h-[208px] resize-none overflow-y-auto bg-transparent text-[14.5px] sm:text-[15px] leading-[1.55] font-normal text-ink placeholder:text-ink-muted focus:outline-none"
              />

              <div className="mt-1.5 flex items-center justify-between gap-2 pt-1">
                <span className="hidden sm:inline text-[11px] text-ink-muted select-none">
                  {layout === "expanded"
                    ? "Enter to send · Shift+Enter for new line"
                    : "Shift+Enter for new line"}
                </span>

                <div className="ml-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void startVoiceCapture()}
                    disabled={orbState === "thinking" || orbState === "acting"}
                    title="Speak a command"
                    aria-label="Voice input"
                    className={cn(
                      "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-150 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer",
                      !input.trim()
                        ? "bg-brand text-white hover:bg-brand-hover active:bg-brand-hover shadow-[0_2px_8px_rgba(88,12,241,0.26)]"
                        : "bg-selected text-brand hover:bg-[#E1D4FD] active:bg-[#D5C3FC]"
                    )}
                  >
                    <Mic className="h-[18px] w-[18px]" />
                  </button>

                  <button
                    type="submit"
                    disabled={!input.trim() || orbState === "thinking" || orbState === "acting"}
                    aria-label="Send instruction"
                    className={cn(
                      "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-150",
                      input.trim() && orbState !== "thinking" && orbState !== "acting"
                        ? "bg-brand text-white hover:bg-brand-hover active:bg-brand-hover shadow-[0_2px_8px_rgba(88,12,241,0.26)] cursor-pointer"
                        : "bg-subtle text-ink-muted opacity-60 cursor-not-allowed"
                    )}
                  >
                    <ArrowUp className="h-4 w-4 stroke-[2.5]" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Zero-AI Direct Editor Modals */}
      <TodoEditorModal
        open={Boolean(editingTodo)}
        todo={editingTodo}
        mode="edit"
        onClose={() => setEditingTodoId(null)}
      />
      <EventEditorModal
        open={Boolean(editingEvent)}
        event={editingEvent}
        onClose={() => setEditingEventId(null)}
      />
      <AlarmEditorModal
        open={Boolean(editingAlarm)}
        alarm={editingAlarm}
        onClose={() => setEditingAlarmId(null)}
      />
      <ConfirmDialog
        open={Boolean(threadToDelete)}
        title="Delete this chat thread?"
        description={
          threadToDelete
            ? `Are you sure you want to delete "${threadToDelete.title || "New thread"}"? This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete thread"
        onConfirm={() => {
          if (threadToDelete) {
            handleDeleteThread(threadToDelete.id);
          }
          setThreadToDelete(null);
        }}
        onCancel={() => setThreadToDelete(null)}
      />
      {openThreadMenu &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-thread-action-menu="true"
            role="menu"
            style={{
              position: "fixed",
              top: openThreadMenu.top,
              left: openThreadMenu.left,
            }}
            className="z-[60] w-32 rounded-[11px] border border-hairline bg-surface p-1 shadow-pebble"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = openThreadMenu.thread;
                setOpenThreadMenu(null);
                handleStartRenameThread(target);
              }}
              className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12px] font-medium text-ink hover:bg-subtle cursor-pointer"
            >
              <Pencil className="h-3 w-3 text-ink-secondary" />
              <span>Rename</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = openThreadMenu.thread;
                setOpenThreadMenu(null);
                setThreadMenuOpen(false);
                setThreadToDelete(target);
              }}
              className="flex w-full items-center gap-2 rounded-[7px] px-2.5 py-1.5 text-[12px] font-medium text-[#E11D48] hover:bg-[#FFF1F2] cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
              <span>Delete</span>
            </button>
          </div>,
          document.body
        )}
    </>
  );
}
