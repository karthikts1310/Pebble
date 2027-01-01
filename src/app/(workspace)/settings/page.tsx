"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  Bell,
  BriefcaseBusiness,
  Check,
  Database,
  Globe,
  Info,
  KeyRound,
  Layers,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  User,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ChangePasswordModal } from "@/components/settings/ChangePasswordModal";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { clearPersistedAuthIdentity, signOutSafely } from "@/lib/auth-persistence";
import { clearUserLocalData } from "@/lib/db/dexie";
import {
  cancelAllNativeAlarms,
  openNativeBatterySettings,
  setNativeAudioPrefs,
  syncNativeAlarms,
} from "@/lib/native-alarms";
import {
  hasActiveWebPushSubscription,
  requestPushPermissionAndSubscribe,
  revokeWebPushSubscription,
} from "@/lib/push";
import { useNativeAlarmPermissions } from "@/lib/use-native-alarm-permissions";
import { PEBBLE_APP_VERSION } from "@/lib/app-release";
import { apiUrl } from "@/lib/routes";
import { createClient } from "@/lib/supabase/client";
import { useWorkspaceStore } from "@/store/workspace";
import {
  cn,
  COMMON_TIMEZONES,
  formatDateByPref,
  formatTimeByPref,
  getInitials,
} from "@/lib/utils";
import type { DateFormatOption, TimeFormatOption, Workspace, WorkspaceType } from "@/types/database";

export default function SettingsPage() {
  const router = useRouter();
  const userId = useWorkspaceStore((s) => s.userId);
  const userEmail = useWorkspaceStore((s) => s.userEmail);
  const profile = useWorkspaceStore((s) => s.profile);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const notes = useWorkspaceStore((s) => s.notes);
  const todos = useWorkspaceStore((s) => s.todos);
  const alarms = useWorkspaceStore((s) => s.alarms);
  const calendarEvents = useWorkspaceStore((s) => s.calendarEvents);
  const meetings = useWorkspaceStore((s) => s.meetings);
  const syncStatus = useWorkspaceStore((s) => s.syncStatus);
  const lastSyncedAt = useWorkspaceStore((s) => s.lastSyncedAt);
  const pendingCount = useWorkspaceStore((s) => s.pendingCount);
  const syncError = useWorkspaceStore((s) => s.syncError);
  const updateProfile = useWorkspaceStore((s) => s.updateProfile);
  const switchWorkspace = useWorkspaceStore((s) => s.switchWorkspace);
  const updateWorkspace = useWorkspaceStore((s) => s.updateWorkspace);
  const deleteWorkspace = useWorkspaceStore((s) => s.deleteWorkspace);
  const setCreateWorkspaceOpen = useWorkspaceStore((s) => s.setCreateWorkspaceOpen);
  const syncNow = useWorkspaceStore((s) => s.syncNow);
  const resetWorkspace = useWorkspaceStore((s) => s.resetWorkspace);

  const [editingName, setEditingName] = useState(false);
  const [fullNameDraft, setFullNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const [pushOverride, setPushOverride] = useState<NotificationPermission | null>(null);
  const [hasWebPushSub, setHasWebPushSub] = useState(false);
  const [revokingWebPush, setRevokingWebPush] = useState(false);
  const allAlarms = useWorkspaceStore((s) => s.allAlarms);

  const handleSyncAlarmsOnPermChange = useCallback(() => {
    const workspaceNames: Record<string, string> = {};
    for (const ws of workspaces) {
      workspaceNames[ws.id] = ws.name;
    }
    void syncNativeAlarms(allAlarms, {
      timeFormat: (profile?.time_format ?? "12h") as TimeFormatOption,
      soundEnabled: profile?.sound_enabled ?? true,
      vibrationEnabled: profile?.vibration_enabled ?? true,
      workspaceNames,
    });
  }, [allAlarms, workspaces, profile?.time_format, profile?.sound_enabled, profile?.vibration_enabled]);

  const {
    nativeAndroid,
    perms: nativePerms,
    allowNotifications,
    allowExactAlarms,
    allowFullScreenIntent,
    revokeNotifications,
    revokeExactAlarms,
    revokeFullScreenIntent,
  } = useNativeAlarmPermissions({
    onPermissionsGranted: handleSyncAlarmsOnPermChange,
    onPermissionsRevoked: handleSyncAlarmsOnPermChange,
  });

  const detectedPushState = useSyncExternalStore<NotificationPermission | "unsupported">(
    () => () => {},
    () => ("Notification" in window ? Notification.permission : "unsupported"),
    () => "default"
  );
  const pushState = pushOverride ?? detectedPushState;

  useEffect(() => {
    if (nativeAndroid) return;
    void hasActiveWebPushSubscription().then(setHasWebPushSub);
  }, [nativeAndroid, pushState]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [editingWorkspaceId, setEditingWorkspaceId] = useState<string | null>(null);
  const [wsNameDraft, setWsNameDraft] = useState("");
  const [wsTypeDraft, setWsTypeDraft] = useState<WorkspaceType>("personal");
  const [savingWorkspace, setSavingWorkspace] = useState(false);
  const [workspaceToDelete, setWorkspaceToDelete] = useState<Workspace | null>(null);
  const [deletingWorkspace, setDeletingWorkspace] = useState(false);

  const startEditWorkspace = (ws: Workspace) => {
    setEditingWorkspaceId(ws.id);
    setWsNameDraft(ws.name);
    setWsTypeDraft(ws.type === "work" ? "work" : "personal");
  };

  const handleSaveWorkspace = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    const clean = wsNameDraft.trim();
    if (!clean || clean.length > 60) {
      toast.error("Enter a workspace name of up to 60 characters.");
      return;
    }
    setSavingWorkspace(true);
    try {
      await updateWorkspace(id, { name: clean, type: wsTypeDraft });
      setEditingWorkspaceId(null);
      toast.success("Workspace updated");
    } finally {
      setSavingWorkspace(false);
    }
  };

  const handleConfirmDeleteWorkspace = async () => {
    if (!workspaceToDelete) return;
    setDeletingWorkspace(true);
    try {
      const removedName = workspaceToDelete.name;
      await deleteWorkspace(workspaceToDelete.id);
      setWorkspaceToDelete(null);
      toast.success(`Deleted "${removedName}"`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete workspace.");
    } finally {
      setDeletingWorkspace(false);
    }
  };

  const handleStartEditName = () => {
    setFullNameDraft(profile?.full_name ?? "");
    setEditingName(true);
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = fullNameDraft.trim();
    if (clean.length < 2) {
      toast.error("Full name must be at least 2 characters.");
      return;
    }
    setSavingName(true);
    try {
      await updateProfile({ full_name: clean });
      setEditingName(false);
      toast.success("Profile name updated");
    } finally {
      setSavingName(false);
    }
  };

  const handleRequestNotification = async () => {
    const res = await requestPushPermissionAndSubscribe();
    if (res.permission === "unsupported") {
      toast.error("Notifications are not supported in this browser.");
      return;
    }
    setPushOverride(res.permission);
    setHasWebPushSub(res.subscribed);
    if (res.permission === "granted") toast.success("Notifications enabled for Pebble.");
    else if (res.permission === "denied") toast.error("Notifications are blocked in browser settings.");
  };

  const handleRevokeWebPush = async () => {
    setRevokingWebPush(true);
    try {
      const res = await revokeWebPushSubscription();
      setHasWebPushSub(false);
      if (res.revoked) {
        toast.success("Push alerts revoked for this device.");
      } else {
        toast.info("No active push subscription found on this browser.");
      }
    } finally {
      setRevokingWebPush(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await cancelAllNativeAlarms();
      await signOutSafely();
      if (userId) await clearUserLocalData(userId);
      resetWorkspace();
      setSignOutOpen(false);
      router.replace("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirm !== "DELETE") return;
    setDeleting(true);
    try {
      const supabase = createClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const headers: Record<string, string> = {};
      if (sessionData.session?.access_token) {
        headers.Authorization = `Bearer ${sessionData.session.access_token}`;
      }
      const res = await fetch(apiUrl("/api/account"), {
        method: "DELETE",
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(
          data.error ||
            "Server-side account deletion is not configured yet. Set SUPABASE_SERVICE_ROLE_KEY in your environment."
        );
        return;
      }
      clearPersistedAuthIdentity();
      if (userId) await clearUserLocalData(userId);
      resetWorkspace();
      toast.success("Account deleted");
      router.replace("/");
      router.refresh();
    } finally {
      setDeleting(false);
    }
  };

  const dateFormat = (profile?.date_format ?? "MMM D, YYYY") as DateFormatOption;
  const timeFormat = (profile?.time_format ?? "12h") as TimeFormatOption;

  const timezoneOptions = Array.from(
    new Set([profile?.timezone || "UTC", ...COMMON_TIMEZONES])
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="font-heading text-[24px] font-bold tracking-[-0.02em] text-ink">
          Profile &amp; Settings
        </h2>
        <p className="mt-1 text-[14px] text-ink-secondary">
          Manage your account, regional preferences, notifications, and sync status.
        </p>
      </div>

      {/* Account */}
      <section className="rounded-[18px] border border-hairline bg-surface p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <User className="h-4 w-4 text-brand" />
          <h3 className="font-heading text-[16px] font-bold text-ink">Account</h3>
        </div>

        <div className="rounded-[14px] border border-hairline bg-canvas p-4 space-y-3">
          <div className="flex items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-gradient font-heading text-[16px] font-bold text-white">
                {getInitials(profile?.full_name, userEmail)}
              </span>
              <div className="min-w-0 flex-1">
                {!editingName ? (
                  <p className="truncate font-heading text-[15px] font-bold text-ink">
                    {profile?.full_name || "Pebble User"}
                  </p>
                ) : (
                  <form
                    onSubmit={handleSaveName}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      id="settings-name"
                      type="text"
                      autoFocus
                      value={fullNameDraft}
                      onChange={(e) => setFullNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setEditingName(false);
                      }}
                      placeholder="Your name"
                      aria-label="Full Name"
                      className="h-9 min-w-[160px] flex-1 rounded-[9px] border border-brand bg-surface px-3 text-[13.5px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand/15"
                    />
                    <Button type="submit" size="sm" loading={savingName}>
                      Save
                    </Button>
                    <button
                      type="button"
                      onClick={() => setEditingName(false)}
                      disabled={savingName}
                      aria-label="Cancel edit name"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-[9px] border border-hairline bg-surface text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </form>
                )}
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <p className="truncate text-[13px] text-ink-secondary">{userEmail}</p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF3] px-2 py-0.5 text-[10.5px] font-semibold text-[#047857]">
                    <Check className="h-2.5 w-2.5 stroke-[3]" /> Verified
                  </span>
                </div>
              </div>
            </div>

            {!editingName && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleStartEditName}
                aria-label="Edit name"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </Button>
            )}
          </div>
        </div>

        <div className="border-t border-hairline pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="font-heading text-[14px] font-bold text-ink">Password</h4>
            <p className="text-[12.5px] text-ink-muted">
              Update your password using your current password or email OTP.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setPasswordModalOpen(true)}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Change Password
          </Button>
        </div>
      </section>

      {/* Workspaces */}
      <section
        id="workspaces"
        className="rounded-[18px] border border-hairline bg-surface p-5 sm:p-6 space-y-4 scroll-mt-20"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2.5">
              <Layers className="h-4 w-4 text-brand" />
              <h3 className="font-heading text-[16px] font-bold text-ink">Workspaces</h3>
              <span className="rounded-full bg-subtle px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink-secondary tabular-nums">
                {workspaces.length} / 3
              </span>
            </div>
            <p className="text-[12.5px] text-ink-muted">
              Keep personal and work notes, tasks, events, and alarms completely separate.
            </p>
          </div>
          <Button
            size="sm"
            variant="soft"
            disabled={workspaces.length >= 3}
            onClick={() => setCreateWorkspaceOpen(true)}
          >
            <Plus className="h-3.5 w-3.5" />
            New Workspace
          </Button>
        </div>

        <div className="space-y-2.5">
          {workspaces.map((ws) => {
            const isActive = ws.id === activeWorkspaceId;
            const isEditing = editingWorkspaceId === ws.id;
            const WsIcon = ws.type === "work" ? BriefcaseBusiness : UserRound;

            return (
              <div
                key={ws.id}
                className={cn(
                  "rounded-[14px] border p-3.5 transition-colors",
                  isActive
                    ? "border-brand-tint-mid bg-selected/35"
                    : "border-hairline bg-canvas"
                )}
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => void handleSaveWorkspace(e, ws.id)}
                    className="space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        autoFocus
                        maxLength={60}
                        value={wsNameDraft}
                        onChange={(e) => setWsNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setEditingWorkspaceId(null);
                        }}
                        aria-label="Workspace name"
                        className="h-9 flex-1 rounded-[9px] border border-brand bg-surface px-3 text-[13.5px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand/15"
                      />
                      <div className="inline-flex rounded-[9px] border border-hairline bg-surface p-0.5 shrink-0">
                        {(["personal", "work"] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setWsTypeDraft(t)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1 font-heading text-[12px] font-semibold cursor-pointer",
                              wsTypeDraft === t
                                ? "bg-selected text-brand"
                                : "text-ink-secondary hover:text-ink"
                            )}
                          >
                            {t === "work" ? (
                              <BriefcaseBusiness className="h-3.5 w-3.5" />
                            ) : (
                              <UserRound className="h-3.5 w-3.5" />
                            )}
                            <span className="capitalize">{t}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={savingWorkspace}
                        onClick={() => setEditingWorkspaceId(null)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" loading={savingWorkspace}>
                        Save
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span
                        className={cn(
                          "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px]",
                          isActive
                            ? "bg-surface text-brand border border-brand-tint-mid"
                            : "bg-surface text-ink-secondary border border-hairline"
                        )}
                      >
                        <WsIcon className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-heading text-[14.5px] font-bold text-ink">
                            {ws.name}
                          </p>
                          {isActive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 font-heading text-[10.5px] font-semibold text-white">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12px] text-ink-secondary">
                          <span className="capitalize">{ws.type}</span> · Created{" "}
                          {formatDateByPref(ws.created_at, dateFormat, profile?.timezone)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isActive && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            void switchWorkspace(ws.id).then((switched) => {
                              if (switched) toast.success(`Switched to ${switched.name}`);
                            });
                          }}
                        >
                          Switch
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEditWorkspace(ws)}
                        aria-label={`Rename ${ws.name}`}
                        title="Rename or change type"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-hairline bg-surface text-ink-secondary hover:bg-subtle hover:text-ink cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {workspaces.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setWorkspaceToDelete(ws)}
                          aria-label={`Delete ${ws.name}`}
                          title="Delete workspace"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-hairline bg-surface text-ink-muted hover:border-[#FECDD3] hover:bg-[#FFF1F2] hover:text-[#E11D48] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Preferences */}
      <section className="rounded-[18px] border border-hairline bg-surface p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Globe className="h-4 w-4 text-brand" />
          <h3 className="font-heading text-[16px] font-bold text-ink">Preferences</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="pref-tz" className="block font-heading text-[13px] font-semibold text-ink">
              Timezone
            </label>
            <select
              id="pref-tz"
              value={profile?.timezone || "UTC"}
              onChange={(e) => {
                void updateProfile({ timezone: e.target.value });
                toast.success("Timezone updated");
              }}
              className="h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pref-week" className="block font-heading text-[13px] font-semibold text-ink">
              Start of Week
            </label>
            <select
              id="pref-week"
              value={profile?.week_start ?? 0}
              onChange={(e) => {
                void updateProfile({ week_start: Number(e.target.value) });
                toast.success("Start of week updated");
              }}
              className="h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
            >
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pref-date" className="block font-heading text-[13px] font-semibold text-ink">
              Date Format
            </label>
            <select
              id="pref-date"
              value={dateFormat}
              onChange={(e) => {
                void updateProfile({ date_format: e.target.value as DateFormatOption });
                toast.success("Date format updated");
              }}
              className="h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
            >
              <option value="MMM D, YYYY">Dec 21, 2026 (MMM D, YYYY)</option>
              <option value="DD/MM/YYYY">21/12/2026 (DD/MM/YYYY)</option>
              <option value="MM/DD/YYYY">12/21/2026 (MM/DD/YYYY)</option>
              <option value="YYYY-MM-DD">2026-12-21 (YYYY-MM-DD)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pref-time" className="block font-heading text-[13px] font-semibold text-ink">
              Time Format
            </label>
            <select
              id="pref-time"
              value={timeFormat}
              onChange={(e) => {
                void updateProfile({ time_format: e.target.value as TimeFormatOption });
                toast.success("Time format updated");
              }}
              className="h-10 w-full rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
            >
              <option value="12h">12-hour (09:00 AM)</option>
              <option value="24h">24-hour (09:00)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Notifications */}
      <section className="rounded-[18px] border border-hairline bg-surface p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Bell className="h-4 w-4 text-brand" />
          <h3 className="font-heading text-[16px] font-bold text-ink">Notifications</h3>
        </div>

        {nativeAndroid ? (
          <div className="space-y-2.5">
            {/* Android Notification Permission Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[12px] border border-hairline bg-canvas p-3.5">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-heading text-[14px] font-semibold text-ink">
                    Notifications
                  </p>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-heading text-[10.5px] font-semibold",
                      nativePerms?.notifications === "granted"
                        ? "bg-[#ECFDF3] text-[#047857]"
                        : "bg-[#FFF1F2] text-[#BE123C]"
                    )}
                  >
                    {nativePerms
                      ? nativePerms.notifications === "granted"
                        ? "Allowed"
                        : nativePerms.notifications === "denied"
                          ? "Denied"
                          : "Not set"
                      : "Checking..."}
                  </span>
                </div>
                <p className="text-[12.5px] text-ink-secondary">
                  {nativePerms?.notifications === "granted"
                    ? "Pebble can display alarm and reminder alerts. Revoke in device settings anytime."
                    : "Allow notifications so Pebble can show lockscreen alarm and reminder alerts."}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {nativePerms?.notifications === "granted" ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void revokeNotifications()}
                  >
                    Revoke
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => void allowNotifications()}
                  >
                    Allow
                  </Button>
                )}
              </div>
            </div>

            {/* Android Exact Alarm Permission Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[12px] border border-hairline bg-canvas p-3.5">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-heading text-[14px] font-semibold text-ink">
                    Exact Alarms
                  </p>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-heading text-[10.5px] font-semibold",
                      nativePerms?.exactAlarm
                        ? "bg-[#ECFDF3] text-[#047857]"
                        : "bg-[#FFFBEB] text-[#B45309]"
                    )}
                  >
                    {nativePerms
                      ? nativePerms.exactAlarm
                        ? "Allowed"
                        : "Restricted"
                      : "Checking..."}
                  </span>
                </div>
                <p className="text-[12.5px] text-ink-secondary">
                  {nativePerms?.exactAlarm
                    ? "Alarms & reminders permission is active. Revoke in device settings if needed."
                    : "Allow exact alarms so scheduled alarms ring on time even when Pebble is closed."}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {nativePerms?.exactAlarm ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void revokeExactAlarms()}
                  >
                    Revoke
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => void allowExactAlarms()}
                  >
                    Allow Alarms
                  </Button>
                )}
              </div>
            </div>

            {/* Android Lock-Screen Display Permission Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[12px] border border-hairline bg-canvas p-3.5">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-heading text-[14px] font-semibold text-ink">
                    Lock-Screen Alarms
                  </p>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-heading text-[10.5px] font-semibold",
                      nativePerms?.fullScreenIntent
                        ? "bg-[#ECFDF3] text-[#047857]"
                        : "bg-[#FFFBEB] text-[#B45309]"
                    )}
                  >
                    {nativePerms
                      ? nativePerms.fullScreenIntent
                        ? "Allowed"
                        : "Restricted"
                      : "Checking..."}
                  </span>
                </div>
                <p className="text-[12.5px] text-ink-secondary">
                  {nativePerms?.fullScreenIntent
                    ? "Pebble can wake your screen and show Snooze & Dismiss buttons while locked."
                    : "Allow full-screen alarms so ringing alarms wake your screen and show Snooze & Dismiss on the lock screen."}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {nativePerms?.fullScreenIntent ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void revokeFullScreenIntent()}
                  >
                    Manage
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => void allowFullScreenIntent()}
                  >
                    Allow Lock-Screen
                  </Button>
                )}
              </div>
            </div>

            {/* Battery Optimization Helper */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[12px] border border-hairline bg-canvas p-3.5">
              <div>
                <p className="font-heading text-[13.5px] font-semibold text-ink">
                  Background Reliability
                </p>
                <p className="text-[12px] text-ink-secondary">
                  Disable battery restrictions if alarms are delayed when your screen is off.
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0 self-start sm:self-auto"
                onClick={() => void openNativeBatterySettings()}
              >
                Battery Settings
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[12px] border border-hairline bg-canvas p-4">
            <div>
              <p className="font-heading text-[14px] font-semibold text-ink">
                Browser Push Permission
              </p>
              <p className="text-[12.5px] text-ink-secondary">
                Status:{" "}
                <span className="font-semibold text-ink capitalize">
                  {pushState === "unsupported" ? "Not supported" : pushState}
                </span>
                {pushState === "granted" && !hasWebPushSub
                  ? " · Push notifications unsubscribed on this device"
                  : ""}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {pushState === "default" && (
                <Button size="sm" variant="soft" onClick={() => void handleRequestNotification()}>
                  Enable Notifications
                </Button>
              )}
              {pushState === "granted" && hasWebPushSub && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={revokingWebPush}
                  onClick={() => void handleRevokeWebPush()}
                >
                  Revoke Push
                </Button>
              )}
              {pushState === "granted" && !hasWebPushSub && (
                <Button size="sm" variant="soft" onClick={() => void handleRequestNotification()}>
                  Re-enable Push
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="space-y-3">
          {[
            {
              key: "sound_enabled" as const,
              title: "Sound effects & alarm chime",
              desc: "Play alarm tones and reminder chimes when alarms or alerts trigger.",
              val: profile?.sound_enabled ?? true,
            },
            {
              key: "vibration_enabled" as const,
              title: "Vibrate for alarms & reminders",
              desc: "Vibrate your mobile device when alarms ring, reminders trigger, or tones are previewed.",
              val: profile?.vibration_enabled ?? true,
            },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[14px] font-medium text-ink">{item.title}</p>
                <p className="text-[12.5px] text-ink-muted">{item.desc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={item.val}
                onClick={() => {
                  const nextVal = !item.val;
                  const nextSound =
                    item.key === "sound_enabled" ? nextVal : (profile?.sound_enabled ?? true);
                  const nextVib =
                    item.key === "vibration_enabled"
                      ? nextVal
                      : (profile?.vibration_enabled ?? true);
                  void updateProfile({ [item.key]: nextVal });
                  void setNativeAudioPrefs({
                    soundEnabled: nextSound,
                    vibrationEnabled: nextVib,
                  });
                }}
                className={cn(
                  "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer",
                  item.val ? "bg-brand" : "bg-[#D9D4E8]"
                )}
              >
                <span
                  className={cn(
                    "inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform mt-0.5",
                    item.val ? "translate-x-[22px]" : "translate-x-0.5"
                  )}
                />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Data & Sync */}
      <section className="rounded-[18px] border border-hairline bg-surface p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Database className="h-4 w-4 text-brand" />
            <h3 className="font-heading text-[16px] font-bold text-ink">Data &amp; Sync</h3>
          </div>
          <Button
            size="sm"
            variant="secondary"
            loading={syncStatus === "syncing"}
            onClick={() =>
              void syncNow().then(() => {
                const next = useWorkspaceStore.getState();
                if (next.syncStatus === "error") {
                  toast.error(next.syncError || "Sync failed. Please try again.");
                } else if (next.syncStatus === "offline") {
                  toast.info("You're offline — changes are saved locally.");
                } else {
                  toast.success("Sync complete");
                }
              })
            }
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync Now
          </Button>
        </div>

        {syncStatus === "error" && syncError && (
          <div className="rounded-[12px] border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2.5 text-[12.5px] font-medium text-[#BE123C]">
            {syncError}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: "Notes", value: notes.length },
            { label: "To-Dos", value: todos.length },
            { label: "Events", value: calendarEvents.length },
            { label: "Reminders", value: alarms.length },
            { label: "Meetings", value: meetings.length },
          ].map((c) => (
            <div key={c.label} className="rounded-[12px] border border-hairline bg-canvas p-3">
              <p className="text-[11.5px] text-ink-muted">{c.label}</p>
              <p className="mt-0.5 font-heading text-[20px] font-bold text-ink tabular-nums">
                {c.value}
              </p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-ink-secondary">
          <span>
            Status: <strong className="capitalize text-ink">{syncStatus}</strong>
            {pendingCount > 0 ? ` (${pendingCount} queued)` : ""}
          </span>
          <span className="tabular-nums">
            Last synced:{" "}
            {lastSyncedAt
              ? `${formatDateByPref(lastSyncedAt, dateFormat, profile?.timezone)} · ${formatTimeByPref(lastSyncedAt, timeFormat, profile?.timezone)}`
              : "Not synced yet"}
          </span>
        </div>
      </section>

      {/* Application */}
      <section className="rounded-[18px] border border-hairline bg-surface p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <Info className="h-4 w-4 text-brand" />
          <h3 className="font-heading text-[16px] font-bold text-ink">Application</h3>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-[13.5px]">
          <span className="text-ink-secondary">
            Pebble by TrexaSoft · Version {PEBBLE_APP_VERSION}
          </span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="font-medium text-brand hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="font-medium text-brand hover:underline">
              Terms of Service
            </Link>
          </div>
        </div>
      </section>

      {/* Account Management */}
      <section className="rounded-[18px] border border-[#FECDD3] bg-surface p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Shield className="h-4 w-4 text-[#E11D48]" />
          <h3 className="font-heading text-[16px] font-bold text-ink">Account Management</h3>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[14px] font-medium text-ink">Sign out of Pebble</p>
            <p className="text-[12.5px] text-ink-muted">
              Clears your local cache on this device and ends your session.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setSignOutOpen(true)}>
            <LogOut className="h-4 w-4" />
            Sign Out
          </Button>
        </div>

        <div className="border-t border-hairline pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[14px] font-medium text-[#BE123C]">Delete Account</p>
            <p className="text-[12.5px] text-ink-muted">
              Permanently remove your account and all synced data.
            </p>
          </div>
          <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="h-4 w-4" />
            Delete Account
          </Button>
        </div>
      </section>

      {/* Delete Confirmation Modal */}
      {deleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14121F]/35 backdrop-blur-[2px] p-4 pt-[max(1rem,var(--pebble-safe-top))]"
          onClick={() => setDeleteOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-[420px] rounded-[18px] border border-hairline bg-surface p-6 shadow-pebble space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="font-heading text-[18px] font-bold text-ink">Delete your account?</h4>
            <p className="text-[13.5px] leading-relaxed text-ink-secondary">
              This action permanently deletes your Pebble account and cannot be undone. Type{" "}
              <strong className="font-mono text-ink">DELETE</strong> below to confirm.
            </p>
            <input
              type="text"
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              placeholder="DELETE"
              className="h-10 w-full rounded-[10px] border border-hairline bg-canvas px-3 font-mono text-[14px] text-ink focus:border-[#E11D48] focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setDeleteOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={deleting}
                disabled={deleteConfirm !== "DELETE"}
                onClick={() => void handleDeleteAccount()}
              >
                Permanently Delete
              </Button>
            </div>
          </div>
        </div>
      )}
      <ChangePasswordModal
        open={passwordModalOpen}
        userEmail={userEmail || ""}
        onClose={() => setPasswordModalOpen(false)}
      />

      <ConfirmDialog
        open={signOutOpen}
        title="Sign out of Pebble?"
        description="Your local cache on this device will be cleared and your current session will end."
        confirmLabel="Sign Out"
        loading={signingOut}
        onConfirm={() => void handleSignOut()}
        onCancel={() => setSignOutOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(workspaceToDelete)}
        title={`Delete "${workspaceToDelete?.name ?? ""}"?`}
        description="All notes, pages, to-dos, calendar events, and alarms in this workspace will be permanently deleted. Other workspaces will not be affected."
        confirmLabel="Delete Workspace"
        loading={deletingWorkspace}
        onConfirm={() => void handleConfirmDeleteWorkspace()}
        onCancel={() => setWorkspaceToDelete(null)}
      />
    </div>
  );
}
