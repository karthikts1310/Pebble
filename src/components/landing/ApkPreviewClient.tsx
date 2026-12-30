"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BatteryCharging,
  ChevronLeft,
  ExternalLink,
  Home,
  LogIn,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserPlus,
  Wifi,
} from "lucide-react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";
import { cn } from "@/lib/utils";

interface DevicePreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

const DEVICE_PRESETS: DevicePreset[] = [
  { id: "standard", label: "Android (390×844)", width: 390, height: 844 },
  { id: "pixel", label: "Pixel Pro (412×915)", width: 412, height: 915 },
  { id: "compact", label: "Compact (360×780)", width: 360, height: 780 },
];

const QUICK_ROUTES = [
  { path: "/apk-welcome", label: "APK Welcome", hint: "Replaces web landing page", icon: Smartphone },
  { path: "/signin", label: "Sign In", hint: "Mobile auth screen", icon: LogIn },
  { path: "/signup", label: "Create Account", hint: "Mobile onboarding", icon: UserPlus },
  { path: "/home", label: "Workspace Home", hint: "Requires sign-in", icon: Home },
] as const;

const APK_DIFFERENCES = [
  {
    title: "Dedicated Welcome Landing",
    description:
      "When built for Android, / renders MobileWelcome instead of the desktop marketing site.",
  },
  {
    title: "Native Android System Bars",
    description:
      "Capacitor handles top status bar and bottom navigation bar insets natively above the WebView.",
  },
  {
    title: "Offline-Persistent Session",
    description:
      "Signed-in users stay authenticated offline and skip straight to /home on app launch.",
  },
];

const STATUS_BAR_HEIGHT = 34;
const GESTURE_BAR_HEIGHT = 22;
const CHASSIS_PADDING = 12;

function normalizePreviewPath(rawPath: string): string {
  if (!rawPath || rawPath === "/") return "/apk-welcome";
  return rawPath.length > 1 && rawPath.endsWith("/") ? rawPath.slice(0, -1) : rawPath;
}

function isWorkspaceRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/home") ||
    pathname.startsWith("/notes") ||
    pathname.startsWith("/todos") ||
    pathname.startsWith("/calendar") ||
    pathname.startsWith("/alarms") ||
    pathname.startsWith("/command") ||
    pathname.startsWith("/settings")
  );
}

export function ApkPreviewClient() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const launchTimerRef = useRef<number | null>(null);

  const [presetId, setPresetId] = useState<string>("standard");
  const [fitToScreen, setFitToScreen] = useState(true);
  const [scale, setScale] = useState(1);
  const [currentPath, setCurrentPath] = useState("/apk-welcome");
  const [isLaunching, setIsLaunching] = useState(false);
  const [clockText, setClockText] = useState("8:24");

  const preset = useMemo(
    () => DEVICE_PRESETS.find((p) => p.id === presetId) ?? DEVICE_PRESETS[0],
    [presetId]
  );

  const chassisWidth = preset.width + CHASSIS_PADDING * 2;
  const chassisHeight = preset.height + CHASSIS_PADDING * 2;
  const webviewHeight = preset.height - STATUS_BAR_HEIGHT - GESTURE_BAR_HEIGHT;
  const workspaceSurface = isWorkspaceRoute(currentPath);

  // Live Android status bar clock
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const hours = now.getHours() % 12 || 12;
      const mins = String(now.getMinutes()).padStart(2, "0");
      setClockText(`${hours}:${mins}`);
    };
    updateClock();
    const timer = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Auto-scale phone chassis to fit available laptop viewport cleanly
  useEffect(() => {
    const computeScale = () => {
      if (!fitToScreen) {
        setScale(1);
        return;
      }
      const stage = stageRef.current;
      const availableW = stage ? stage.clientWidth - 24 : window.innerWidth - 48;
      const availableH = Math.max(420, window.innerHeight - 136);
      const next = Math.min(1, availableW / chassisWidth, availableH / chassisHeight);
      setScale(Math.max(0.48, Number(next.toFixed(3))));
    };

    computeScale();
    window.addEventListener("resize", computeScale);
    const observer =
      typeof ResizeObserver !== "undefined" && stageRef.current
        ? new ResizeObserver(computeScale)
        : null;
    if (observer && stageRef.current) {
      observer.observe(stageRef.current);
    }
    return () => {
      window.removeEventListener("resize", computeScale);
      observer?.disconnect();
    };
  }, [fitToScreen, chassisWidth, chassisHeight]);

  // Track same-origin iframe navigation (including Next.js soft Link clicks)
  // and keep `/` routed to `/apk-welcome` so tapping logos stays in APK mode.
  const syncIframeRoute = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const win = iframe.contentWindow;
      if (!win) return;
      const rawPath = win.location.pathname;
      if (rawPath === "/") {
        win.location.replace("/apk-welcome");
        setCurrentPath("/apk-welcome");
        return;
      }
      setCurrentPath(normalizePreviewPath(rawPath));
    } catch {
      // Ignore cross-origin edge cases if user follows an external link
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(syncIframeRoute, 250);
    return () => window.clearInterval(timer);
  }, [syncIframeRoute]);

  useEffect(() => {
    return () => {
      if (launchTimerRef.current !== null) {
        window.clearTimeout(launchTimerRef.current);
      }
    };
  }, []);

  const navigatePhone = useCallback((path: string) => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    setCurrentPath(path);
    try {
      if (iframe.contentWindow) {
        iframe.contentWindow.location.assign(path);
        return;
      }
    } catch {
      // Fallback below
    }
    iframe.src = path;
  }, []);

  const handleBack = useCallback(() => {
    try {
      iframeRef.current?.contentWindow?.history.back();
    } catch {
      // ignore
    }
  }, []);

  const handleReload = useCallback(() => {
    try {
      iframeRef.current?.contentWindow?.location.reload();
    } catch {
      if (iframeRef.current) {
        iframeRef.current.src = currentPath;
      }
    }
  }, [currentPath]);

  const handleReplayLaunch = useCallback(() => {
    if (launchTimerRef.current !== null) {
      window.clearTimeout(launchTimerRef.current);
    }
    setIsLaunching(true);
    navigatePhone("/apk-welcome");
    launchTimerRef.current = window.setTimeout(() => {
      setIsLaunching(false);
    }, 650);
  }, [navigatePhone]);

  const scaledWidth = Math.round(chassisWidth * scale);
  const scaledHeight = Math.round(chassisHeight * scale);

  return (
    <div className="min-h-dvh bg-canvas text-ink flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <PebbleLogo size={30} href="/" textClassName="text-[18px]" />
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-brand-tint-mid bg-selected px-2.5 py-0.5 font-heading text-[11px] font-bold uppercase tracking-wider text-brand">
              <Smartphone className="h-3 w-3" />
              Android APK Preview
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/apk-welcome"
              target="_blank"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-[10px] border border-hairline bg-surface px-3 py-1.5 font-heading text-[12.5px] font-semibold text-ink-secondary hover:border-border-strong hover:text-ink transition-colors"
            >
              <span>Open welcome standalone</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-[10px] border border-hairline bg-surface px-3 py-1.5 font-heading text-[13px] font-semibold text-ink-secondary hover:border-border-strong hover:text-ink transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Web landing</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,380px)_1fr] lg:items-start lg:gap-10">
        {/* Left Controls & APK Context */}
        <aside className="space-y-4 order-2 lg:order-1">
          <section className="rounded-[20px] border border-hairline bg-surface p-5 shadow-soft space-y-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-selected px-2.5 py-1 font-heading text-[11px] font-bold uppercase tracking-wider text-brand">
                <Sparkles className="h-3 w-3" />
                Live APK Perspective
              </span>
              <h1 className="mt-2.5 font-heading text-[22px] font-bold tracking-[-0.025em] text-ink">
                How Pebble works as an APK
              </h1>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-secondary">
                Interact directly inside the smartphone frame. Tap{" "}
                <strong className="font-semibold text-ink">Sign in</strong> or{" "}
                <strong className="font-semibold text-ink">Create account</strong> to step through
                the actual mobile screens bundled in the Android build.
              </p>
            </div>

            {/* Quick APK Route Switcher */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-heading text-[11.5px] font-bold uppercase tracking-wider text-ink-muted">
                  APK Screens
                </span>
                <span className="rounded-md bg-subtle px-2 py-0.5 font-mono text-[11px] text-brand">
                  {currentPath}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {QUICK_ROUTES.map(({ path, label, hint, icon: Icon }) => {
                  const active = currentPath === path;
                  return (
                    <button
                      key={path}
                      type="button"
                      onClick={() => navigatePhone(path)}
                      className={cn(
                        "flex flex-col items-start rounded-[12px] border p-2.5 text-left transition-colors cursor-pointer",
                        active
                          ? "border-brand-tint-mid bg-selected text-brand"
                          : "border-hairline bg-canvas/60 text-ink hover:border-border-strong hover:bg-subtle/60"
                      )}
                    >
                      <span className="flex items-center gap-1.5 font-heading text-[12.5px] font-bold">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        {label}
                      </span>
                      <span className="mt-0.5 text-[11px] text-ink-muted">{hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Phone Controls */}
            <div className="border-t border-hairline pt-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleReplayLaunch}
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-brand px-3 py-1.5 font-heading text-[12.5px] font-semibold text-white hover:bg-brand-hover transition-colors cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  Replay launch
                </button>
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center gap-1 rounded-[10px] border border-hairline bg-surface px-2.5 py-1.5 font-heading text-[12.5px] font-semibold text-ink-secondary hover:bg-subtle hover:text-ink transition-colors cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleReload}
                  aria-label="Reload phone screen"
                  className="inline-flex items-center gap-1 rounded-[10px] border border-hairline bg-surface px-2.5 py-1.5 font-heading text-[12.5px] font-semibold text-ink-secondary hover:bg-subtle hover:text-ink transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reload
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[12px] font-medium text-ink-secondary">
                  <span>Device</span>
                  <select
                    value={presetId}
                    onChange={(e) => setPresetId(e.target.value)}
                    className="rounded-[8px] border border-hairline bg-canvas px-2 py-1 text-[12px] font-medium text-ink focus:border-brand focus:outline-none"
                  >
                    {DEVICE_PRESETS.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => setFitToScreen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-[8px] border border-hairline bg-canvas px-2.5 py-1 text-[12px] font-semibold text-ink-secondary hover:border-border-strong hover:text-ink transition-colors cursor-pointer"
                >
                  {fitToScreen ? (
                    <>
                      <Maximize2 className="h-3 w-3" />
                      <span>Fit ({Math.round(scale * 100)}%)</span>
                    </>
                  ) : (
                    <>
                      <Minimize2 className="h-3 w-3" />
                      <span>100% scale</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* APK vs Web Mobile Differences */}
          <section className="rounded-[20px] border border-hairline bg-surface p-5 shadow-soft space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-brand" />
              <h2 className="font-heading text-[14px] font-bold text-ink">
                APK vs. Web Mobile View
              </h2>
            </div>
            <ul className="space-y-2.5">
              {APK_DIFFERENCES.map((item) => (
                <li
                  key={item.title}
                  className="rounded-[12px] border border-hairline bg-canvas/70 px-3.5 py-2.5"
                >
                  <p className="font-heading text-[12.5px] font-bold text-ink">{item.title}</p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">
                    {item.description}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </aside>

        {/* Right Smartphone Stage */}
        <section
          ref={stageRef}
          aria-label="Android smartphone APK preview"
          className="order-1 lg:order-2 flex flex-col items-center justify-center py-2"
        >
          <div
            className="relative shrink-0"
            style={{ width: scaledWidth, height: scaledHeight }}
          >
            {/* Hardware Smartphone Chassis */}
            <div
              className="relative select-none shadow-[0_28px_70px_-18px_rgba(32,20,68,0.34),0_8px_22px_-8px_rgba(20,18,31,0.18)]"
              style={{
                width: chassisWidth,
                height: chassisHeight,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
                padding: CHASSIS_PADDING,
                borderRadius: 48,
                background: "linear-gradient(155deg, #2B2638 0%, #191622 65%, #231E30 100%)",
                boxShadow:
                  "inset 0 0 0 1.5px rgba(255,255,255,0.14), 0 28px 70px -18px rgba(32,20,68,0.36)",
              }}
            >
              {/* Side Hardware Buttons (Volume + Power) */}
              <div
                aria-hidden="true"
                className="absolute -right-[3px] top-[148px] h-[64px] w-[3px] rounded-r-sm bg-[#3A334D]"
              />
              <div
                aria-hidden="true"
                className="absolute -right-[3px] top-[232px] h-[42px] w-[3px] rounded-r-sm bg-[#3A334D]"
              />

              {/* Inner Phone Screen */}
              <div
                className="relative flex flex-col overflow-hidden bg-canvas"
                style={{
                  width: preset.width,
                  height: preset.height,
                  borderRadius: 36,
                }}
              >
                {/* Android System Status Bar (Light mode, native inset) */}
                <div
                  aria-hidden="true"
                  className={cn(
                    "relative z-20 flex shrink-0 items-center justify-between px-6 text-[12px] font-semibold tracking-tight text-ink transition-colors",
                    workspaceSurface ? "bg-surface" : "bg-canvas"
                  )}
                  style={{ height: STATUS_BAR_HEIGHT }}
                >
                  <span className="font-mono tabular-nums">{clockText}</span>

                  {/* Punch-Hole Front Camera */}
                  <span className="absolute left-1/2 top-1/2 flex h-[14px] w-[14px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#14121C] ring-1 ring-black/20">
                    <span className="h-[5px] w-[5px] rounded-full bg-[#2E294E]" />
                  </span>

                  <div className="flex items-center gap-1.5 text-ink">
                    <span className="font-heading text-[10px] font-bold">5G</span>
                    <Wifi className="h-3.5 w-3.5" />
                    <div className="flex items-center gap-0.5">
                      <BatteryCharging className="h-3.5 w-3.5" />
                      <span className="font-mono text-[10.5px] tabular-nums">92%</span>
                    </div>
                  </div>
                </div>

                {/* Live Pebble WebView Content */}
                <div className="relative flex-1 bg-canvas" style={{ height: webviewHeight }}>
                  <iframe
                    ref={iframeRef}
                    name="pebble-apk-preview"
                    title="Pebble Android APK interactive screen"
                    src="/apk-welcome"
                    onLoad={syncIframeRoute}
                    className="h-full w-full border-0 bg-canvas"
                  />

                  {/* Optional Cold-Start Launch Overlay (simulates LandingAuthGate) */}
                  {isLaunching && (
                    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-canvas px-4">
                      <PebbleLogo size={42} showText textClassName="text-[22px]" />
                      <div
                        role="status"
                        aria-label="Loading Pebble"
                        className="h-7 w-7 animate-spin rounded-full border-[2.5px] border-brand-tint-mid border-t-brand"
                      />
                    </div>
                  )}
                </div>

                {/* Android Gesture Navigation Bar */}
                <div
                  aria-hidden="true"
                  className={cn(
                    "relative z-20 flex shrink-0 items-center justify-center transition-colors",
                    workspaceSurface ? "bg-surface" : "bg-canvas"
                  )}
                  style={{ height: GESTURE_BAR_HEIGHT }}
                >
                  <span className="h-[4px] w-[108px] rounded-full bg-ink/25" />
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
