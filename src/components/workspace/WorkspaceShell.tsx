"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { SyncStatusBadge } from "@/components/workspace/SyncStatusBadge";
import { GlobalSearchModal } from "@/components/workspace/GlobalSearchModal";
import { QuickCaptureModal } from "@/components/workspace/QuickCaptureModal";
import { HelpModal } from "@/components/workspace/HelpModal";
import { ReminderEngine } from "@/components/workspace/ReminderEngine";
import { clearUserLocalData } from "@/lib/db/dexie";
import { signOutSafely } from "@/lib/auth-persistence";
import { cancelAllNativeAlarms } from "@/lib/native-alarms";
import { noteHref } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";
import { useWorkspaceStore } from "@/store/workspace";
import { cn, getInitials } from "@/lib/utils";

const PRIMARY_NAV = [
  { href: "/home", label: "Home", icon: Home },
  { href: "/notes", label: "Notes", icon: FileText },
  { href: "/todos", label: "To-Do", icon: CheckSquare },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/alarms", label: "Alarms", icon: AlarmClock },
];

interface WorkspaceShellProps {
  userId: string;
  userEmail: string | null;
  fallbackFullName?: string;
  children: React.ReactNode;
}

export function WorkspaceShell({
  userId,
  userEmail,
  fallbackFullName = "",
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const hydrate = useWorkspaceStore((s) => s.hydrate);
  const syncNow = useWorkspaceStore((s) => s.syncNow);
  const resetWorkspace = useWorkspaceStore((s) => s.resetWorkspace);
  const profile = useWorkspaceStore((s) => s.profile);
  const notes = useWorkspaceStore((s) => s.notes);
  const sidebarCollapsed = useWorkspaceStore((s) => s.sidebarCollapsed);
  const setSidebarCollapsed = useWorkspaceStore((s) => s.setSidebarCollapsed);
  const mobileSidebarOpen = useWorkspaceStore((s) => s.mobileSidebarOpen);
  const setMobileSidebarOpen = useWorkspaceStore((s) => s.setMobileSidebarOpen);
  const setSearchOpen = useWorkspaceStore((s) => s.setSearchOpen);
  const openQuickCapture = useWorkspaceStore((s) => s.openQuickCapture);
  const setHelpOpen = useWorkspaceStore((s) => s.setHelpOpen);

  const [notesExpanded, setNotesExpanded] = useState(true);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  // Mobile FAB state (uncomment alongside the Mobile Quick Capture FAB JSX below to re-enable)
  // const [mobileFabMenuOpen, setMobileFabMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const quickMenuRef = useRef<HTMLDivElement | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void hydrate(userId, userEmail, fallbackFullName);
  }, [userId, userEmail, fallbackFullName, hydrate]);

  // Show one-time welcome toast after email OTP verification
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem("pebble_welcome_toast") === "1") {
        window.sessionStorage.removeItem("pebble_welcome_toast");
        toast.success("Welcome to Pebble! Your workspace is ready.");
      }
    } catch {
      // ignore
    }
  }, []);

  // Auto-sync once every 1 minute when online, plus immediate sync on reconnect & Ctrl/Cmd+K search
  useEffect(() => {
    const AUTO_SYNC_INTERVAL_MS = 60_000;
    const interval = setInterval(() => {
      if (navigator.onLine) {
        void syncNow();
      }
    }, AUTO_SYNC_INTERVAL_MS);

    const onOnline = () => {
      void createClient()
        .auth.getSession()
        .catch(() => undefined)
        .finally(() => void syncNow());
    };
    const onOffline = () => useWorkspaceStore.setState({ syncStatus: "offline" });
    const onSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === "pebble-sync-now") {
        void syncNow();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("keydown", onKeyDown);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onSwMessage);
    }
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("keydown", onKeyDown);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onSwMessage);
      }
    };
  }, [syncNow, setSearchOpen]);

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
    if (cleanPath === "/settings") return "Settings";
    return "Pebble";
  }, [cleanPath, notes]);

  const handleSignOut = async () => {
    await cancelAllNativeAlarms();
    await signOutSafely();
    await clearUserLocalData(userId);
    resetWorkspace();
    router.replace("/");
    router.refresh();
  };

  const handleQuickCreateNote = () => {
    setMobileSidebarOpen(false);
    router.push(noteHref("new"));
  };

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
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            setHelpOpen(true);
          }}
          title={collapsed ? "Help / About" : undefined}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-[13.5px] font-medium text-ink-secondary hover:bg-subtle hover:text-ink transition-colors cursor-pointer",
            collapsed && "justify-center px-0"
          )}
        >
          <HelpCircle className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Help &amp; About</span>}
        </button>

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
            <div className="md:hidden">
              <PebbleLogo size={26} showText={false} href="/home" />
            </div>

            <h1 className="truncate font-heading text-[16px] sm:text-[17px] font-bold tracking-[-0.015em] text-ink">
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
                    onClick={() => void handleSignOut()}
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
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-[calc(86px+var(--pebble-safe-bottom))] md:pb-8">
          <div className="mx-auto w-full max-w-[1160px]">{children}</div>
        </main>
      </div>

      {/* Mobile Quick Capture FAB + Chooser Menu (temporarily disabled; uncomment to re-enable)
      {mobileFabMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-[#14121F]/25 backdrop-blur-[1px]"
          onClick={() => setMobileFabMenuOpen(false)}
        >
          <div
            className="fixed right-4 bottom-[calc(140px+env(safe-area-inset-bottom))] w-48 rounded-[16px] border border-hairline bg-surface p-1.5 shadow-pebble space-y-0.5"
            onClick={(e) => e.stopPropagation()}
            role="menu"
            aria-label="Quick capture options"
          >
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
                  role="menuitem"
                  onClick={() => {
                    setMobileFabMenuOpen(false);
                    openQuickCapture(item.type);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-[14px] font-heading font-semibold text-ink hover:bg-subtle active:bg-selected cursor-pointer"
                >
                  <Icon className="h-4 w-4 shrink-0" style={{ color: item.color }} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setMobileFabMenuOpen((v) => !v)}
        aria-label={mobileFabMenuOpen ? "Close quick capture menu" : "Quick capture"}
        aria-expanded={mobileFabMenuOpen}
        className="md:hidden fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 inline-flex h-14 w-14 items-center justify-center rounded-full bg-brand-gradient text-white shadow-fab active:scale-95 transition-transform"
      >
        <Plus
          className={cn(
            "h-6 w-6 stroke-[2.5] transition-transform duration-150",
            mobileFabMenuOpen && "rotate-45"
          )}
        />
      </button>
      */}

      {/* Mobile Safe-Area Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-surface/95 backdrop-blur-md pb-[var(--pebble-safe-bottom)]"
      >
        <div className="grid grid-cols-5 h-[62px]">
          {PRIMARY_NAV.map((item) => {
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
    </div>
  );
}
