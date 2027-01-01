"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import {
  AlarmClock,
  CalendarDays,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  HelpCircle,
  Home,
  LogOut,
  Menu,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
  Search,
  Settings,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PebbleLogo } from "@/components/brand/PebbleLogo";
import { AnimatedCommandIcon } from "@/components/command/AnimatedCommandIcon";
import { CommandWorkspace } from "@/components/command/CommandWorkspace";
import { MeetingProvider, useMeetings } from "@/components/meetings/MeetingProvider";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SyncStatusBadge } from "@/components/workspace/SyncStatusBadge";
import { GlobalSearchModal } from "@/components/workspace/GlobalSearchModal";
import { QuickCaptureModal } from "@/components/workspace/QuickCaptureModal";
import { HelpModal } from "@/components/workspace/HelpModal";
import { ReminderEngine } from "@/components/workspace/ReminderEngine";
import { WorkspaceCreateForm } from "@/components/workspace/WorkspaceCreateForm";
import { WorkspaceSwitcher } from "@/components/workspace/WorkspaceSwitcher";
import { clearUserLocalData } from "@/lib/db/dexie";
import { signOutSafely } from "@/lib/auth-persistence";
import { cancelAllNativeAlarms } from "@/lib/native-alarms";
import { apiUrl, isCapacitorBuild, noteHref } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";
import { useWorkspaceStore } from "@/store/workspace";
import { cn, getInitials } from "@/lib/utils";
import type { WorkspaceType } from "@/types/database";

const PRIMARY_NAV = [
  { href: "/home", label: "Home", icon: Home },
  { href: "/notes", label: "Notes", icon: FileText },
  { href: "/todos", label: "To-Do", icon: CheckSquare },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/alarms", label: "Alarms", icon: AlarmClock },
  { href: "/meetings", label: "Meeting Recorder", icon: Mic },
];

interface WorkspaceShellProps {
  userId: string;
  userEmail: string | null;
  fallbackFullName?: string;
  children: React.ReactNode;
}

export function WorkspaceShell(props: WorkspaceShellProps) {
  return <MeetingProvider userId={props.userId}><WorkspaceShellContent {...props} /></MeetingProvider>;
}

function WorkspaceShellContent({
  userId,
  userEmail,
  fallbackFullName = "",
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { meetings, select: selectMeeting } = useMeetings();
  const liveMeeting = meetings.find((m) => m.status === "recording" || m.status === "connecting" || m.status === "reconnecting");

  const hydrate = useWorkspaceStore((s) => s.hydrate);
  const syncNow = useWorkspaceStore((s) => s.syncNow);
  const flushSyncNow = useWorkspaceStore((s) => s.flushSyncNow);
  const resetWorkspace = useWorkspaceStore((s) => s.resetWorkspace);
  const profile = useWorkspaceStore((s) => s.profile);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const workspaceResolved = useWorkspaceStore((s) => s.workspaceResolved);
  const hydrated = useWorkspaceStore((s) => s.hydrated);
  const syncStatus = useWorkspaceStore((s) => s.syncStatus);
  const lastSyncedAt = useWorkspaceStore((s) => s.lastSyncedAt);
  const createWorkspaceOpen = useWorkspaceStore((s) => s.createWorkspaceOpen);
  const setCreateWorkspaceOpen = useWorkspaceStore((s) => s.setCreateWorkspaceOpen);
  const createWorkspace = useWorkspaceStore((s) => s.createWorkspace);
  const switchWorkspace = useWorkspaceStore((s) => s.switchWorkspace);
  const notes = useWorkspaceStore((s) => s.notes);
  const sidebarCollapsed = useWorkspaceStore((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = useWorkspaceStore((s) => s.setSidebarCollapsed);
  const mobileSidebarOpen = useWorkspaceStore((s) => s.mobileSidebarOpen);
  const setMobileSidebarOpen = useWorkspaceStore((s) => s.setMobileSidebarOpen);
  const setSearchOpen = useWorkspaceStore((s) => s.setSearchOpen);
  const openQuickCapture = useWorkspaceStore((s) => s.openQuickCapture);
  const setHelpOpen = useWorkspaceStore((s) => s.setHelpOpen);
  const commandPanelMode = useWorkspaceStore((s) => s.commandPanelMode);
  const setCommandPanelMode = useWorkspaceStore((s) => s.setCommandPanelMode);
  const toggleCommandPanel = useWorkspaceStore((s) => s.toggleCommandPanel);

  const [notesExpanded, setNotesExpanded] = useState(true);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  // Mobile FAB state (uncomment alongside the Mobile Quick Capture FAB JSX below to re-enable)
  // const [mobileFabMenuOpen, setMobileFabMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [fabCornerOverride, setFabCornerOverride] = useState<"left" | "right" | null>(null);
  const storedFabCorner = useSyncExternalStore<"left" | "right">(
    (onStoreChange) => {
      window.addEventListener("storage", onStoreChange);
      return () => window.removeEventListener("storage", onStoreChange);
    },
    () => {
      try {
        const savedCorner =
          window.localStorage.getItem(`pebble_command_fab_corner:${userId}`) ??
          window.localStorage.getItem("pebble_command_fab_corner");
        return savedCorner === "left" ? "left" : "right";
      } catch {
        return "right";
      }
    },
    () => "right"
  );
  const fabCorner = fabCornerOverride ?? storedFabCorner;
  const [fabDragPos, setFabDragPos] = useState<{ x: number; y: number } | null>(null);
  const [fabPreviewCorner, setFabPreviewCorner] = useState<"left" | "right" | null>(null);

  const [railWidthOverride, setRailWidthOverride] = useState<number | null>(null);
  const storedRailWidth = useSyncExternalStore<number>(
    (onStoreChange) => {
      window.addEventListener("storage", onStoreChange);
      return () => window.removeEventListener("storage", onStoreChange);
    },
    () => {
      try {
        const savedWidth =
          window.localStorage.getItem(`pebble_command_rail_width:${userId}`) ??
          window.localStorage.getItem("pebble_command_rail_width");
        const parsedWidth = savedWidth ? Number.parseInt(savedWidth, 10) : Number.NaN;
        if (!Number.isNaN(parsedWidth) && parsedWidth >= 340 && parsedWidth <= 760) {
          return parsedWidth;
        }
      } catch {
        // ignore storage errors
      }
      return 420;
    },
    () => 420
  );
  const railWidth = railWidthOverride ?? storedRailWidth;
  const [resizingRail, setResizingRail] = useState(false);

  const quickMenuRef = useRef<HTMLDivElement | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const suppressFabClickRef = useRef(false);

  useEffect(() => {
    try {
      const savedSidebar =
        window.localStorage.getItem(`pebble_sidebar_collapsed:${userId}`) ??
        window.localStorage.getItem("pebble_sidebar_collapsed");
      if (savedSidebar === "1" && !sidebarCollapsed) {
        setSidebarCollapsed(true);
      }
    } catch {
      // ignore storage errors
    }
    // Sync initial sidebar preference on mount before async hydrate completes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    void hydrate(userId, userEmail, fallbackFullName);
  }, [userId, userEmail, fallbackFullName, hydrate]);

  // Show one-time welcome toast after email OTP verification once user has a workspace
  useEffect(() => {
    if (!workspaceResolved || workspaces.length === 0) return;
    try {
      if (window.sessionStorage.getItem("pebble_welcome_toast") === "1") {
        window.sessionStorage.removeItem("pebble_welcome_toast");
        toast.success("Welcome to Pebble! Your workspace is ready.");
      }
    } catch {
      // ignore
    }
  }, [workspaceResolved, workspaces.length]);

  // Honor ?workspaceId=... query param when opening from a cross-workspace notification or link
  useEffect(() => {
    if (!workspaceResolved || workspaces.length === 0 || typeof window === "undefined") return;
    const requestedWs = new URLSearchParams(window.location.search).get("workspaceId");
    if (!requestedWs || requestedWs === activeWorkspaceId) return;
    if (workspaces.some((w) => w.id === requestedWs)) {
      window.dispatchEvent(new CustomEvent("pebble:flush-editors"));
      void switchWorkspace(requestedWs);
    }
  }, [workspaceResolved, workspaces, activeWorkspaceId, pathname, switchWorkspace]);

  // Auto-sync once every 1 minute when online, plus foreground/background lifecycle sync & Ctrl/Cmd+K search
  useEffect(() => {
    const AUTO_SYNC_INTERVAL_MS = 60_000;
    const interval = setInterval(() => {
      if (navigator.onLine) {
        void syncNow();
      }
    }, AUTO_SYNC_INTERVAL_MS);

    const isNativeCap = Capacitor.isNativePlatform();
    if (isCapacitorBuild && isNativeCap) {
      void createClient().auth.startAutoRefresh().catch(() => undefined);
    }

    const syncAfterAuthRefresh = () => {
      if (!navigator.onLine) return;
      void createClient()
        .auth.getSession()
        .catch(() => undefined)
        .finally(() => void syncNow());
    };

    const flushAndPushBeforeSuspend = () => {
      window.dispatchEvent(new CustomEvent("pebble:flush-editors"));
      if (navigator.onLine) {
        void flushSyncNow();
      }
    };

    const onOnline = () => {
      syncAfterAuthRefresh();
    };
    const onOffline = () => useWorkspaceStore.setState({ syncStatus: "offline" });
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushAndPushBeforeSuspend();
      } else if (document.visibilityState === "visible") {
        syncAfterAuthRefresh();
      }
    };
    const onPageHide = () => {
      flushAndPushBeforeSuspend();
    };
    const onSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === "pebble-sync-now") {
        void syncNow();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggleCommandPanel();
      }
    };

    let appStateHandle: { remove: () => Promise<void> } | null = null;
    if (isNativeCap) {
      void CapacitorApp.addListener("appStateChange", ({ isActive }) => {
        if (isActive) {
          if (isCapacitorBuild) {
            void createClient().auth.startAutoRefresh().catch(() => undefined);
          }
          syncAfterAuthRefresh();
        } else {
          flushAndPushBeforeSuspend();
          if (isCapacitorBuild) {
            void createClient().auth.stopAutoRefresh().catch(() => undefined);
          }
        }
      }).then((handle) => {
        appStateHandle = handle;
      });
    }

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("visibilitychange", onVisibilityChange);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onSwMessage);
    }
    return () => {
      clearInterval(interval);
      if (appStateHandle) void appStateHandle.remove();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onSwMessage);
      }
    };
  }, [syncNow, flushSyncNow, setSearchOpen, toggleCommandPanel]);

  // Close popovers on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (quickMenuRef.current && !quickMenuRef.current.contains(e.target as Node)) {
        setQuickMenuOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const pinnedNotes = useMemo(() => notes.filter((n) => n.is_pinned).slice(0, 4), [notes]);
  const recentNotes = useMemo(() => notes.filter((n) => !n.is_pinned).slice(0, 5), [notes]);

  const displayName = profile?.full_name?.trim() || fallbackFullName || userEmail || "Pebble User";
  const initials = getInitials(displayName, userEmail);

  const cleanPath = useMemo(() => {
    if (pathname.length > 1 && pathname.endsWith("/")) return pathname.slice(0, -1);
    return pathname;
  }, [pathname]);

  const pageTitle = useMemo(() => {
    if (cleanPath === "/home") return "Home";
    if (cleanPath === "/notes") return "Notes";
    if (cleanPath.startsWith("/notes/")) {
      const id = cleanPath.split("/")[2];
      if (id === "new") return "New Note";
      if (id === "open") return "Notes";
      const match = notes.find((n) => n.id === id);
      return match ? `Notes / ${match.title.trim() || "Untitled"}` : "Notes";
    }
    if (cleanPath === "/todos") return "To-Do";
    if (cleanPath === "/calendar") return "Calendar";
    if (cleanPath === "/alarms") return "Alarms";
    if (cleanPath === "/meetings") return "Meeting Recorder";
    if (cleanPath === "/command") return "Quick Chat";
    if (cleanPath === "/settings") return "Settings";
    return "Pebble";
  }, [cleanPath, notes]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await cancelAllNativeAlarms();
      await signOutSafely();
      await clearUserLocalData(userId);
      resetWorkspace();
      setSignOutConfirmOpen(false);
      router.replace("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const getMainAreaLeftOffset = useCallback(() => {
    if (typeof window === "undefined") return 0;
    if (window.innerWidth < 1024) return 0;
    return sidebarCollapsed ? 72 : 260;
  }, [sidebarCollapsed]);

  const handleFabPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (typeof window === "undefined" || window.innerWidth < 768 || e.button !== 0) {
        return;
      }
      const btn = e.currentTarget;
      const rect = btn.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const offsetX = startX - rect.left;
      const offsetY = startY - rect.top;
      let moved = false;

      const onPointerMove = (moveEv: PointerEvent) => {
        const dx = moveEv.clientX - startX;
        const dy = moveEv.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        moved = true;
        suppressFabClickRef.current = true;

        const mainLeft = getMainAreaLeftOffset();
        const minX = mainLeft + 16;
        const maxX = Math.max(minX, window.innerWidth - 72);
        const minY = 16;
        const maxY = Math.max(minY, window.innerHeight - 72);
        const nextX = Math.min(maxX, Math.max(minX, moveEv.clientX - offsetX));
        const nextY = Math.min(maxY, Math.max(minY, moveEv.clientY - offsetY));
        setFabDragPos({ x: nextX, y: nextY });

        const mainMid = mainLeft + (window.innerWidth - mainLeft) / 2;
        const centerX = nextX + rect.width / 2;
        setFabPreviewCorner(centerX < mainMid ? "left" : "right");
      };

      const onPointerUp = (upEv: PointerEvent) => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);

        if (moved) {
          const mainLeft = getMainAreaLeftOffset();
          const minX = mainLeft + 16;
          const maxX = Math.max(minX, window.innerWidth - 72);
          const nextX = Math.min(maxX, Math.max(minX, upEv.clientX - offsetX));
          const mainMid = mainLeft + (window.innerWidth - mainLeft) / 2;
          const chosen: "left" | "right" = nextX + rect.width / 2 < mainMid ? "left" : "right";
          setFabCornerOverride(chosen);
          try {
            window.localStorage.setItem("pebble_command_fab_corner", chosen);
            if (userId) {
              window.localStorage.setItem(`pebble_command_fab_corner:${userId}`, chosen);
            }
          } catch {
            // ignore storage errors
          }
          setTimeout(() => {
            suppressFabClickRef.current = false;
          }, 60);
        }
        setFabDragPos(null);
        setFabPreviewCorner(null);
      };

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    },
    [getMainAreaLeftOffset, userId]
  );

  const handleStartRailResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (typeof window === "undefined" || e.button !== 0) return;
      e.preventDefault();
      setResizingRail(true);
      const prevSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = "none";
      document.body.style.cursor = "ew-resize";

      let latestWidth = railWidth;

      const onPointerMove = (moveEv: PointerEvent) => {
        const maxWidth = Math.max(360, Math.min(760, window.innerWidth - 120));
        latestWidth = Math.round(Math.min(maxWidth, Math.max(340, window.innerWidth - moveEv.clientX)));
        setRailWidthOverride(latestWidth);
      };

      const onPointerUp = () => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);
        document.body.style.userSelect = prevSelect;
        document.body.style.cursor = prevCursor;
        setResizingRail(false);
        try {
          window.localStorage.setItem("pebble_command_rail_width", String(latestWidth));
          if (userId) {
            window.localStorage.setItem(`pebble_command_rail_width:${userId}`, String(latestWidth));
          }
        } catch {
          // ignore storage errors
        }
      };

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    },
    [railWidth, userId]
  );

  const handleQuickCreateNote = () => {
    setMobileSidebarOpen(false);
    router.push(noteHref("new"));
  };

  const switcherOptions = useMemo(
    () =>
      workspaces.map((w) => ({
        id: w.id,
        name: w.name,
        type: (w.type === "work" ? "work" : "personal") as WorkspaceType,
      })),
    [workspaces]
  );

  const handleSwitchWorkspace = useCallback(
    async (targetId: string) => {
      if (targetId === activeWorkspaceId) return;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("pebble:flush-editors"));
      }
      const switched = await switchWorkspace(targetId);
      if (!switched) return;
      if (cleanPath.startsWith("/notes/")) {
        router.replace("/notes");
      }
      toast.success(`Switched to ${switched.name}`);
    },
    [activeWorkspaceId, cleanPath, router, switchWorkspace]
  );

  const handleCreateWorkspace = useCallback(
    async (name: string, type: WorkspaceType, isOnboarding: boolean) => {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("pebble:flush-editors"));
      }
      const created = await createWorkspace(name, type);
      if (isOnboarding) {
        try {
          window.sessionStorage.removeItem("pebble_welcome_toast");
        } catch {
          // ignore
        }
        toast.success(`Welcome to Pebble! "${created.name}" is ready.`);
        router.replace("/home");
      } else {
        toast.success(`Created and switched to ${created.name}`);
        router.push("/home");
      }
    },
    [createWorkspace, router]
  );

  const renderSidebarContent = (collapsed: boolean, onNavigate?: () => void) => (
    <div className="flex h-full flex-col">
      {/* Brand header */}
      <div
        className={cn(
          "flex h-[60px] shrink-0 items-center border-b border-hairline px-3.5",
          collapsed ? "justify-center" : "justify-between"
        )}
      >
        <PebbleLogo size={28} showText={!collapsed} href="/home" textClassName="text-[17px]" />
        {!collapsed && !onNavigate && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(true)}
            aria-label="Collapse sidebar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
        {onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Close navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {collapsed && !onNavigate && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            aria-label="Expand sidebar"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Workspace Switcher */}
      <div className={cn("shrink-0 px-2.5 pt-2.5 pb-1", collapsed && "px-2")}>
        <WorkspaceSwitcher
          workspaces={switcherOptions}
          activeId={activeWorkspaceId}
          variant={collapsed ? "collapsed" : "sidebar"}
          onSwitch={(id) => void handleSwitchWorkspace(id)}
          onCreate={() => {
            onNavigate?.();
            setCreateWorkspaceOpen(true);
          }}
          onNavigate={onNavigate}
        />
      </div>

      {/* Primary Nav */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5" aria-label="Workspace navigation">
        <div className="space-y-0.5">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active =
              cleanPath === item.href ||
              (item.href !== "/home" && cleanPath.startsWith(`${item.href}/`));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 font-heading text-[14px] font-semibold transition-colors",
                  collapsed && "justify-center px-0",
                  active
                    ? "bg-selected text-brand"
                    : "text-ink-secondary hover:bg-subtle hover:text-ink"
                )}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </div>

        {/* Notes Shortcut Area */}
        {!collapsed && (
          <div className="border-t border-hairline pt-4">
            <div className="flex items-center justify-between px-2 mb-1.5">
              <button
                type="button"
                onClick={() => setNotesExpanded((v) => !v)}
                className="flex items-center gap-1 font-heading text-[11.5px] font-bold uppercase tracking-wider text-ink-muted hover:text-ink-secondary cursor-pointer"
              >
                {notesExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                Notes
              </button>
              <button
                type="button"
                onClick={handleQuickCreateNote}
                aria-label="Create note"
                title="New note"
                className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-ink-muted hover:bg-subtle hover:text-brand cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            {notesExpanded && (
              <div className="space-y-2.5">
                {pinnedNotes.length > 0 && (
                  <div className="space-y-0.5">
                    <p className="px-2.5 text-[11px] font-medium text-ink-muted">Pinned</p>
                    {pinnedNotes.map((note) => (
                      <Link
                        key={note.id}
                        href={noteHref(note.id)}
                        onClick={onNavigate}
                        className={cn(
                          "flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-[13px] transition-colors",
                          cleanPath === `/notes/${note.id}`
                            ? "bg-selected font-semibold text-brand"
                            : "text-ink-secondary hover:bg-subtle hover:text-ink"
                        )}
                      >
                        <Pin className="h-3 w-3 shrink-0 text-brand" />
                        <span className="truncate">{note.title.trim() || "Untitled"}</span>
                      </Link>
                    ))}
                  </div>
                )}

                <div className="space-y-0.5">
                  {pinnedNotes.length > 0 && (
                    <p className="px-2.5 text-[11px] font-medium text-ink-muted">Recent</p>
                  )}
                  {recentNotes.length === 0 && pinnedNotes.length === 0 ? (
                    <button
                      type="button"
                      onClick={handleQuickCreateNote}
                      className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-[12.5px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Create your first note</span>
                    </button>
                  ) : (
                    recentNotes.map((note) => (
                      <Link
                        key={note.id}
                        href={noteHref(note.id)}
                        onClick={onNavigate}
                        className={cn(
                          "flex items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-[13px] transition-colors",
                          cleanPath === `/notes/${note.id}`
                            ? "bg-selected font-semibold text-brand"
                            : "text-ink-secondary hover:bg-subtle hover:text-ink"
                        )}
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: note.color || "#580CF1" }}
                        />
                        <span className="truncate">{note.title.trim() || "Untitled"}</span>
                      </Link>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </nav>

      {/* Bottom Sidebar */}
      <div className="shrink-0 border-t border-hairline p-2.5 space-y-1">
        <Link
          href="/settings"
          onClick={onNavigate}
          title={collapsed ? "Settings" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-[13.5px] font-medium transition-colors",
            collapsed && "justify-center px-0",
            pathname === "/settings"
              ? "bg-selected text-brand"
              : "text-ink-secondary hover:bg-subtle hover:text-ink"
          )}
        >
          <Settings className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Settings</span>}
        </Link>

        {/* User profile row */}
        <Link
          href="/settings"
          onClick={onNavigate}
          className={cn(
            "mt-1 flex items-center gap-2.5 rounded-[12px] border border-hairline bg-canvas p-2 transition-colors hover:border-border-strong",
            collapsed && "justify-center p-1.5 border-0 bg-transparent"
          )}
        >
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-gradient font-heading text-[12px] font-bold text-white">
            {initials}
          </span>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate font-heading text-[13px] font-semibold text-ink leading-tight">
                {displayName}
              </p>
              <p className="truncate text-[11px] text-ink-muted">{userEmail}</p>
            </div>
          )}
        </Link>
      </div>
    </div>
  );

  if (!hydrated || !workspaceResolved) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-canvas gap-4 pt-[var(--pebble-safe-top)] pb-[var(--pebble-safe-bottom)]">
        <PebbleLogo size={40} showText textClassName="text-[21px]" />
        <div
          role="status"
          aria-label="Opening workspace"
          className="h-7 w-7 animate-spin rounded-full border-[2.5px] border-brand-tint-mid border-t-brand"
        />
      </div>
    );
  }

  if (workspaces.length === 0) {
    const needsOnlineFirstSync = syncStatus !== "synced" && lastSyncedAt === null;
    if (needsOnlineFirstSync) {
      return (
        <>
          <div className="min-h-dvh bg-canvas px-4 py-8 flex flex-col items-center justify-center pt-[max(2rem,var(--pebble-safe-top))] pb-[max(2rem,var(--pebble-safe-bottom))]">
            <div className="w-full max-w-[440px] rounded-[24px] border border-hairline bg-surface p-6 sm:p-8 text-center shadow-soft space-y-4">
              <div className="flex justify-center">
                <PebbleLogo size={38} />
              </div>
              <h1 className="font-heading text-[22px] font-bold text-ink">
                Connect to load your workspaces
              </h1>
              <p className="text-[14px] leading-relaxed text-ink-secondary">
                We couldn&apos;t reach Pebble yet to check your workspaces. Check your internet connection and try again.
              </p>
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  className="h-11 flex-1 rounded-[12px] bg-brand font-heading text-[14.5px] font-semibold text-white hover:bg-brand-hover cursor-pointer"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setSignOutConfirmOpen(true)}
                  className="h-11 flex-1 rounded-[12px] border border-hairline bg-surface font-heading text-[14.5px] font-semibold text-ink-secondary hover:bg-subtle cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            </div>
          </div>
          <ConfirmDialog
            open={signOutConfirmOpen}
            title="Sign out of Pebble?"
            description="Your local cache on this device will be cleared and your current session will end."
            confirmLabel="Sign Out"
            loading={signingOut}
            onConfirm={() => void handleSignOut()}
            onCancel={() => setSignOutConfirmOpen(false)}
          />
        </>
      );
    }

    return (
      <>
        <WorkspaceCreateForm
          count={0}
          onCreate={(name, type) => handleCreateWorkspace(name, type, true)}
          onSignOut={() => setSignOutConfirmOpen(true)}
        />
        <ConfirmDialog
          open={signOutConfirmOpen}
          title="Sign out of Pebble?"
          description="Your local cache on this device will be cleared and your current session will end."
          confirmLabel="Sign Out"
          loading={signingOut}
          onConfirm={() => void handleSignOut()}
          onCancel={() => setSignOutConfirmOpen(false)}
        />
      </>
    );
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink flex">
      {/* Desktop Left Sidebar */}
      <aside
        className={cn(
          "hidden lg:flex flex-col shrink-0 border-r border-hairline bg-surface sticky top-0 h-dvh pt-[var(--pebble-safe-top)] transition-[width] duration-200",
          sidebarCollapsed ? "w-[72px]" : "w-[260px]"
        )}
      >
        {renderSidebarContent(sidebarCollapsed)}
      </aside>

      {/* Tablet Slide-Over Drawer */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-[#14121F]/30 backdrop-blur-[2px]"
          onClick={() => setMobileSidebarOpen(false)}
        >
          <aside
            className="w-[272px] max-w-[85vw] h-full bg-surface border-r border-hairline shadow-pebble pt-[var(--pebble-safe-top)] pb-[var(--pebble-safe-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarContent(false, () => setMobileSidebarOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 border-b border-hairline bg-surface/90 backdrop-blur-md pt-[var(--pebble-safe-top)]">
          <div className="flex h-[56px] lg:h-[60px] items-center justify-between gap-3 px-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* Tablet drawer trigger */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open menu"
              className="hidden md:inline-flex lg:hidden h-9 w-9 items-center justify-center rounded-[10px] border border-hairline bg-surface text-ink hover:bg-subtle"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Mobile brand logo */}
            <div className="md:hidden shrink-0">
              <PebbleLogo size={26} showText={false} href="/home" />
            </div>

            {/* Mobile / Tablet compact workspace quick switcher */}
            <div className="lg:hidden shrink-0">
              <WorkspaceSwitcher
                workspaces={switcherOptions}
                activeId={activeWorkspaceId}
                variant="compact"
                onSwitch={(id) => void handleSwitchWorkspace(id)}
                onCreate={() => setCreateWorkspaceOpen(true)}
              />
            </div>

            <h1 className="hidden sm:block truncate font-heading text-[16px] sm:text-[17px] font-bold tracking-[-0.015em] text-ink">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {/* Desktop Global Search Bar Button */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hidden md:flex h-9 w-[210px] xl:w-[270px] items-center justify-between gap-2 rounded-[10px] border border-hairline bg-canvas px-3 text-[13px] text-ink-muted hover:border-border-strong transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Search workspace...</span>
              </span>
              <kbd className="rounded-[5px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted">
                ⌘K
              </kbd>
            </button>

            {/* Mobile Search Icon */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search"
              className="inline-flex md:hidden h-9 w-9 items-center justify-center rounded-[10px] text-ink-secondary hover:bg-subtle"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>

            {/* Quick Add (+) Dropdown (Desktop / Tablet) */}
            <div className="relative hidden sm:block" ref={quickMenuRef}>
              <button
                type="button"
                onClick={() => setQuickMenuOpen((v) => !v)}
                aria-label="Quick add"
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-brand px-3 font-heading text-[13px] font-semibold text-white hover:bg-brand-hover transition-colors cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden xl:inline">New</span>
              </button>
              {quickMenuOpen && (
                <div className="absolute right-0 mt-2 w-44 rounded-[14px] border border-hairline bg-surface p-1.5 shadow-pebble">
                  {[
                    { type: "note" as const, label: "New Note", icon: FileText, color: "#580CF1" },
                    { type: "todo" as const, label: "New To-Do", icon: CheckSquare, color: "#12B76A" },
                    { type: "event" as const, label: "New Event", icon: CalendarDays, color: "#0EA5E9" },
                    { type: "reminder" as const, label: "New Reminder", icon: AlarmClock, color: "#F59E0B" },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.type}
                        type="button"
                        onClick={() => {
                          setQuickMenuOpen(false);
                          openQuickCapture(item.type);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-[9px] px-3 py-2 text-[13.5px] font-medium text-ink hover:bg-subtle cursor-pointer"
                      >
                        <Icon className="h-4 w-4" style={{ color: item.color }} />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Desktop Right-Rail Quick Toggle */}
            {cleanPath !== "/command" && (
              <button
                type="button"
                onClick={() => {
                  if (navigator.onLine) {
                    void fetch(apiUrl("/api/ai/command?warm=1")).catch(() => undefined);
                  }
                  toggleCommandPanel();
                }}
                aria-label={commandPanelMode === "closed" ? "Open command panel" : "Close command panel"}
                title="Toggle command rail (Ctrl/Cmd + J)"
                className={cn(
                  "hidden md:inline-flex h-9 w-9 items-center justify-center rounded-[10px] border transition-colors cursor-pointer",
                  commandPanelMode === "closed"
                    ? "border-hairline bg-surface hover:bg-subtle"
                    : "border-brand-tint-mid bg-selected"
                )}
              >
                <AnimatedCommandIcon state="idle" size={19} variant="surface" />
              </button>
            )}

            {/* Sync Status */}
            <SyncStatusBadge compact />

            {/* Profile Avatar Dropdown */}
            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-label="Account menu"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand-gradient font-heading text-[12px] font-bold text-white cursor-pointer hover:opacity-95 transition-opacity"
              >
                {initials}
              </button>
              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-[14px] border border-hairline bg-surface p-1.5 shadow-pebble">
                  <div className="px-3 py-2 border-b border-hairline mb-1">
                    <p className="truncate font-heading text-[13.5px] font-semibold text-ink">
                      {displayName}
                    </p>
                    <p className="truncate text-[12px] text-ink-muted">{userEmail}</p>
                  </div>
                  <Link
                    href="/settings"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-[9px] px-3 py-2 text-[13.5px] font-medium text-ink hover:bg-subtle"
                  >
                    <Settings className="h-4 w-4 text-ink-secondary" />
                    Profile &amp; Settings
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setHelpOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[9px] px-3 py-2 text-[13.5px] font-medium text-ink hover:bg-subtle cursor-pointer"
                  >
                    <HelpCircle className="h-4 w-4 text-ink-secondary" />
                    Help &amp; Shortcuts
                  </button>
                  <div className="my-1 border-t border-hairline" />
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setSignOutConfirmOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[9px] px-3 py-2 text-[13.5px] font-medium text-[#E11D48] hover:bg-[#FFF1F2] cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
          </div>
        </header>

        {/* Page body */}
        <main
          className={cn(
            "flex-1 min-w-0",
            cleanPath === "/meetings"
              ? "px-3 sm:px-4 py-3 pb-[calc(76px+var(--pebble-safe-bottom))] md:pb-3"
              : "px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-[calc(86px+var(--pebble-safe-bottom))] md:pb-8"
          )}
        >
          <div className={cn("w-full", cleanPath === "/meetings" ? "" : "mx-auto max-w-[1160px]")}>
            {liveMeeting && cleanPath !== "/meetings" && (
              <Link href="/meetings" onClick={() => selectMeeting(liveMeeting.id)} className="mb-4 flex items-center gap-2 rounded-xl border border-hairline bg-surface px-4 py-3 text-sm font-semibold text-brand">
                <span className="h-2 w-2 rounded-full bg-rose-500" />
                Meeting recording · {liveMeeting.title}
                <ChevronRight className="ml-auto h-4 w-4" />
              </Link>
            )}
            {children}
          </div>
        </main>
      </div>

      {/* Desktop Right-Side Overlay Command Rail (renders as layer, never squeezes pages) */}
      {commandPanelMode === "rail" && cleanPath !== "/command" && (
        <aside
          aria-label="Command rail"
          style={{ width: `${railWidth}px` }}
          className="hidden md:flex fixed right-0 top-0 bottom-0 z-[45] max-w-[92vw] flex-col border-l border-hairline bg-surface shadow-[-18px_0_44px_-14px_rgba(20,18,31,0.16)] pt-[var(--pebble-safe-top)]"
        >
          {/* Left-edge drag resize handle */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize AI command panel"
            title="Drag left or right to resize"
            onPointerDown={handleStartRailResize}
            className="group absolute left-0 top-0 bottom-0 z-20 flex w-2.5 -translate-x-1/2 cursor-ew-resize items-center justify-center"
          >
            <span
              className={cn(
                "h-14 w-1 rounded-full transition-colors duration-150",
                resizingRail
                  ? "bg-brand"
                  : "bg-transparent group-hover:bg-brand/60"
              )}
            />
          </div>
          <CommandWorkspace
            key={activeWorkspaceId ?? "none"}
            layout="rail"
            onClose={() => setCommandPanelMode("closed")}
            onExpand={() => setCommandPanelMode("expanded")}
          />
        </aside>
      )}

      {/* Desktop Expanded Overlay Layer */}
      {commandPanelMode === "expanded" && cleanPath !== "/command" && (
        <div
          className="hidden md:flex fixed inset-0 z-[45] items-center justify-center bg-[#14121F]/22 backdrop-blur-[1.5px] p-6 pt-[calc(24px+var(--pebble-safe-top))]"
          onClick={() => setCommandPanelMode("closed")}
        >
          <div
            className="w-full max-w-[840px] h-[min(86dvh,780px)] rounded-[22px] border border-hairline bg-surface shadow-pebble overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <CommandWorkspace
              key={activeWorkspaceId ?? "none"}
              layout="expanded"
              embedded
              onClose={() => setCommandPanelMode("closed")}
              onRestoreRail={() => setCommandPanelMode("rail")}
            />
          </div>
        </div>
      )}

      {/* Mobile Full-Height Command Sheet */}
      {commandPanelMode !== "closed" && cleanPath !== "/command" && (
        <div
          className="md:hidden fixed inset-0 z-[45] flex flex-col bg-surface pt-[var(--pebble-safe-top)] pb-[var(--pebble-safe-bottom)]"
          role="dialog"
          aria-modal="true"
          aria-label="Quick command"
        >
          <CommandWorkspace
            key={activeWorkspaceId ?? "none"}
            layout="mobile"
            onClose={() => setCommandPanelMode("closed")}
            onNavigateItem={() => setCommandPanelMode("closed")}
          />
        </div>
      )}

      {/* Desktop Drag Snap Corner Guides */}
      {fabDragPos && commandPanelMode === "closed" && cleanPath !== "/command" && cleanPath !== "/meetings" && (
        <>
          <div
            aria-hidden="true"
            className={cn(
              "hidden md:flex fixed bottom-6 z-[39] h-14 w-14 items-center justify-center rounded-full border-2 border-dashed transition-all pointer-events-none",
              sidebarCollapsed ? "md:left-6 lg:left-[96px]" : "md:left-6 lg:left-[284px]",
              fabPreviewCorner === "left"
                ? "border-brand bg-selected/70 scale-110"
                : "border-border-strong bg-surface/60 opacity-70"
            )}
          />
          <div
            aria-hidden="true"
            className={cn(
              "hidden md:flex fixed right-6 bottom-6 z-[39] h-14 w-14 items-center justify-center rounded-full border-2 border-dashed transition-all pointer-events-none",
              fabPreviewCorner === "right"
                ? "border-brand bg-selected/70 scale-110"
                : "border-border-strong bg-surface/60 opacity-70"
            )}
          />
        </>
      )}

      {/* Floating Quick Command FAB (visible when panel is closed; draggable to left/right main corner on desktop) */}
      {commandPanelMode === "closed" && cleanPath !== "/command" && cleanPath !== "/meetings" && (
        <button
          type="button"
          onPointerDown={handleFabPointerDown}
          onClick={() => {
            if (suppressFabClickRef.current) return;
            if (navigator.onLine) {
              void fetch(apiUrl("/api/ai/command?warm=1")).catch(() => undefined);
            }
            setCommandPanelMode("rail");
          }}
          onPointerEnter={() => {
            if (navigator.onLine) {
              void fetch(apiUrl("/api/ai/command?warm=1")).catch(() => undefined);
            }
          }}
          style={
            fabDragPos
              ? { left: `${fabDragPos.x}px`, top: `${fabDragPos.y}px`, right: "auto", bottom: "auto" }
              : undefined
          }
          aria-label="Open quick command"
          title="Open quick command (Ctrl/Cmd + J) · Drag to move corner"
          className={cn(
            "fixed z-40 inline-flex h-14 w-14 items-center justify-center rounded-full bg-brand-gradient text-white shadow-fab focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/30",
            fabDragPos
              ? "cursor-grabbing scale-105 transition-none"
              : cn(
                  "cursor-pointer hover:scale-[1.04] active:scale-95 transition-transform",
                  "right-4 bottom-[calc(76px+var(--pebble-safe-bottom))] md:bottom-6",
                  fabCorner === "left"
                    ? sidebarCollapsed
                      ? "md:right-auto md:left-6 lg:left-[96px]"
                      : "md:right-auto md:left-6 lg:left-[284px]"
                    : "md:right-6"
                )
          )}
        >
          <AnimatedCommandIcon state="idle" size={28} variant="fab" />
        </button>
      )}

      {/* Mobile Safe-Area Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-surface/95 backdrop-blur-md pb-[var(--pebble-safe-bottom)]"
      >
        <div className="grid grid-cols-5 h-[62px]">
          {PRIMARY_NAV.filter((item) => item.href !== "/meetings").map((item) => {
            const Icon = item.icon;
            const active =
              cleanPath === item.href ||
              (item.href !== "/home" && cleanPath.startsWith(`${item.href}/`));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-heading font-semibold transition-colors",
                  active ? "text-brand" : "text-ink-muted"
                )}
              >
                <span
                  className={cn(
                    "inline-flex h-7 w-10 items-center justify-center rounded-full transition-colors",
                    active && "bg-selected"
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Global Overlays */}
      <GlobalSearchModal />
      <QuickCaptureModal />
      <HelpModal />
      <ReminderEngine />
      {createWorkspaceOpen && (
        <div
          className="fixed inset-0 z-[60] overflow-y-auto bg-canvas"
          role="dialog"
          aria-modal="true"
          aria-label="Create workspace"
        >
          <WorkspaceCreateForm
            count={workspaces.length}
            onCreate={(name, type) => handleCreateWorkspace(name, type, false)}
            onCancel={() => setCreateWorkspaceOpen(false)}
          />
        </div>
      )}
      <ConfirmDialog
        open={signOutConfirmOpen}
        title="Sign out of Pebble?"
        description="Your local cache on this device will be cleared and your current session will end."
        confirmLabel="Sign Out"
        loading={signingOut}
        onConfirm={() => void handleSignOut()}
        onCancel={() => setSignOutConfirmOpen(false)}
      />
    </div>
  );
}
