"use client";

import { useCallback } from "react";
import { Bell, CheckCircle2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { syncNativeAlarms } from "@/lib/native-alarms";
import { useNativeAlarmPermissions } from "@/lib/use-native-alarm-permissions";
import { useWorkspaceStore } from "@/store/workspace";
import type { TimeFormatOption } from "@/types/database";

interface AndroidAlarmPermissionBannerProps {
  compact?: boolean;
}

export function AndroidAlarmPermissionBanner({
  compact = false,
}: AndroidAlarmPermissionBannerProps) {
  const allAlarms = useWorkspaceStore((s) => s.allAlarms);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const profile = useWorkspaceStore((s) => s.profile);

  const handlePermissionsGranted = useCallback(() => {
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
    perms,
    grantedFeedback,
    hintMessage,
    dismissGrantedFeedback,
    allowNotifications,
    allowExactAlarms,
    allowFullScreenIntent,
  } = useNativeAlarmPermissions({
    onPermissionsGranted: handlePermissionsGranted,
    autoDismissFeedbackMs: 3500,
  });

  if (!nativeAndroid || !perms) return null;

  const missingNotifs = perms.notifications !== "granted";
  const missingExactAlarm = !perms.exactAlarm;
  const missingFullScreen = !perms.fullScreenIntent;
  const allGranted = !missingNotifs && !missingExactAlarm && !missingFullScreen;

  if (allGranted && !grantedFeedback) {
    return null;
  }

  if (allGranted && grantedFeedback) {
    return (
      <div
        role="status"
        className="flex items-center justify-between gap-3 rounded-[14px] border border-[#A7F3D0] bg-[#ECFDF3] px-4 py-3 text-[#065F46] shadow-xs"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-[#12B76A]" />
          <p className="font-heading text-[13px] font-semibold leading-snug">
            {grantedFeedback}
          </p>
        </div>
        <button
          type="button"
          onClick={dismissGrantedFeedback}
          aria-label="Dismiss feedback"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[#047857] hover:bg-[#D1FAE5] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      className={
        compact
          ? "space-y-2.5 rounded-[12px] border border-brand-tint-mid bg-canvas p-3.5"
          : "flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[16px] border border-brand-tint-mid bg-surface px-4 py-3.5 shadow-xs"
      }
    >
      <div className="flex items-start gap-3 min-w-0">
        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-selected text-brand">
          <Bell className="h-4.5 w-4.5" />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="font-heading text-[13.5px] font-bold text-ink">
            Allow Android alarm permissions
          </p>
          <p className="text-[12.5px] text-ink-secondary">
            Enable notifications, exact alarms, and lock-screen display so Pebble rings and shows actions even when your phone is locked.
          </p>
          {grantedFeedback && (
            <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[#047857]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {grantedFeedback}
            </p>
          )}
          {hintMessage && (
            <p className="text-[12px] font-medium text-[#D97706]">{hintMessage}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {missingNotifs && (
          <Button
            type="button"
            size="sm"
            variant="soft"
            onClick={() => void allowNotifications()}
          >
            Allow Notifications
          </Button>
        )}
        {missingExactAlarm && (
          <Button
            type="button"
            size="sm"
            variant={missingNotifs ? "secondary" : "soft"}
            onClick={() => void allowExactAlarms()}
          >
            Allow Alarms
          </Button>
        )}
        {missingFullScreen && (
          <Button
            type="button"
            size="sm"
            variant={missingNotifs || missingExactAlarm ? "secondary" : "soft"}
            onClick={() => void allowFullScreenIntent()}
          >
            Allow Lock-Screen
          </Button>
        )}
      </div>
    </div>
  );
}
