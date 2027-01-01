"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { ArrowUp, Mic, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export type VoiceRecordingState = "idle" | "speech" | "audio";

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

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmitText: (text: string) => void;
  onSubmitAudio: (audioBase64: string, audioMimeType: string) => void;
  onVoiceStateChange?: (state: VoiceRecordingState) => void;
  disabled?: boolean;
  canSubmit?: boolean;
  micDisabled?: boolean;
  micTitle?: string;
  placeholder?: string;
  hintText?: string;
  maxHeight?: number;
  maxLength?: number;
  textareaAriaLabel?: string;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  className?: string;
}

export function ChatComposer({
  value,
  onChange,
  onSubmitText,
  onSubmitAudio,
  onVoiceStateChange,
  disabled = false,
  canSubmit = true,
  micDisabled = false,
  micTitle = "Speak a command",
  placeholder = "Type a note, to-do, or command...",
  hintText = "Shift+Enter for new line",
  maxHeight = 208,
  maxLength = 4000,
  textareaAriaLabel,
  textareaRef: externalTextareaRef,
  className,
}: ChatComposerProps) {
  const hasSpeechApi = useSyncExternalStore(
    () => () => {},
    () => Boolean(getSpeechRecognitionCtor()),
    () => false
  );
  const [voiceMode, setVoiceMode] = useState<"speech" | "audio">("audio");
  const [recordingState, setRecordingState] = useState<VoiceRecordingState>("idle");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceLevels, setVoiceLevels] = useState<number[]>([0.2, 0.35, 0.5, 0.35, 0.2]);
  const [liveSpeechPreview, setLiveSpeechPreview] = useState("");

  const internalTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const inputRef = externalTextareaRef ?? internalTextareaRef;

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

  const updateRecordingState = useCallback(
    (next: VoiceRecordingState) => {
      setRecordingState(next);
      onVoiceStateChange?.(next);
    },
    [onVoiceStateChange]
  );

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${Math.max(nextHeight, 24)}px`;
  }, [value, maxHeight, recordingState, inputRef]);

  const cleanupVoiceResources = useCallback(() => {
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
      speechCancelRef.current = true;
      speechRef.current?.stop();
      audioDiscardRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      cleanupVoiceResources();
    };
  }, [cleanupVoiceResources]);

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

        setRecordingSeconds(0);
        setLiveSpeechPreview("");

        if (wasDiscarded) {
          updateRecordingState("idle");
          return;
        }

        if (durationMs < 400 || blob.size < 900 || (peakRms > 0 && peakRms < 0.01)) {
          toast.info("Didn't catch any audio. Try speaking a bit closer.");
          updateRecordingState("idle");
          return;
        }

        const base64 = await blobToBase64(blob);
        updateRecordingState("idle");
        onSubmitAudio(base64, mimeType.split(";")[0]);
      };

      mediaRecorderRef.current = recorder;
      setRecordingSeconds(0);
      updateRecordingState("audio");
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
      updateRecordingState("idle");
    }
  }, [cleanupVoiceResources, onSubmitAudio, startLiveAudioMeter, updateRecordingState]);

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
            updateRecordingState("speech");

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
              setRecordingSeconds(0);
              setLiveSpeechPreview("");

              if (code === "network" || code === "service-not-allowed") {
                setVoiceMode("audio");
                void startMediaAudioRecording();
              } else {
                updateRecordingState("idle");
                if (code === "no-speech") {
                  toast.info("No speech heard. Try again or switch to Audio mode.");
                }
              }
            };

            recognition.onend = () => {
              cleanupVoiceResources();
              const finalSpeech = speechTranscriptRef.current.trim();
              const wasCancelled = speechCancelRef.current;
              setRecordingSeconds(0);
              setLiveSpeechPreview("");
              updateRecordingState("idle");

              if (!wasCancelled && finalSpeech) {
                onSubmitText(finalSpeech);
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
      onSubmitText,
      startLiveAudioMeter,
      startMediaAudioRecording,
      updateRecordingState,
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

  const canSendText = Boolean(value.trim()) && canSubmit && !disabled;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (recordingState !== "idle") {
          finishVoiceCapture(false);
        } else if (canSendText) {
          onSubmitText(value);
        }
      }}
      className={cn(
        "shrink-0 border-t border-hairline bg-surface px-3 pt-2.5 pb-3 sm:px-4 sm:pt-3 sm:pb-3.5",
        className
      )}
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

          <div className="flex min-w-0 flex-1 items-center gap-2">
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
          className="mr-composer-box flex flex-col rounded-[20px] border border-border-strong bg-canvas px-3.5 pt-3 pb-2 shadow-[0_2px_10px_-4px_rgba(20,18,31,0.06)] focus-within:border-brand focus-within:bg-surface focus-within:ring-4 focus-within:ring-brand/10 transition-all cursor-text"
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={value}
            maxLength={maxLength}
            aria-label={textareaAriaLabel}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (canSendText) {
                  onSubmitText(value);
                }
              }
            }}
            placeholder={placeholder}
            className="mr-composer-textarea w-full min-h-[24px] resize-none overflow-y-auto bg-transparent text-[14.5px] sm:text-[15px] leading-[1.55] font-normal text-ink placeholder:text-ink-muted focus:outline-none"
            style={{ maxHeight: `${maxHeight}px` }}
          />

          <div className="mt-1.5 flex items-center justify-between gap-2 pt-1">
            <span className="hidden sm:inline text-[11px] text-ink-muted select-none">
              {hintText}
            </span>

            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void startVoiceCapture()}
                disabled={disabled || micDisabled}
                title={micTitle}
                aria-label="Voice input"
                className={cn(
                  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-150 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer",
                  !value.trim()
                    ? "bg-brand text-white hover:bg-brand-hover active:bg-brand-hover shadow-[0_2px_8px_rgba(88,12,241,0.26)]"
                    : "bg-selected text-brand hover:bg-[#E1D4FD] active:bg-[#D5C3FC]"
                )}
              >
                <Mic className="h-[18px] w-[18px]" />
              </button>

              <button
                type="submit"
                disabled={!canSendText}
                aria-label="Send instruction"
                className={cn(
                  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-150",
                  canSendText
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
  );
}
