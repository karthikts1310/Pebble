"use client";

import { App as CapacitorApp } from "@capacitor/app";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  getNativeAlarmPermissions,
  isNativeAndroid,
  openNativeExactAlarmSettings,
  openNativeFullScreenIntentSettings,
  openNativeNotificationSettings,
  requestNativeAlarmPermissions,
  type NativeAlarmPermissions,
} from "@/lib/native-alarms";

type PendingIntentKind =
  | "notifications"
  | "exactAlarm"
  | "fullScreenIntent"
  | "revoke-notifications"
  | "revoke-exactAlarm"
  | "revoke-fullScreenIntent"
  | null;

export interface UseNativeAlarmPermissionsOptions {
  onPermissionsGranted?: (perms: NativeAlarmPermissions) => void;
  onPermissionsRevoked?: (perms: NativeAlarmPermissions) => void;
  autoDismissFeedbackMs?: number;
}

export function useNativeAlarmPermissions(
  options: UseNativeAlarmPermissionsOptions = {}
) {
  const nativeAndroid = isNativeAndroid();
  const autoDismissMs = options.autoDismissFeedbackMs ?? 3500;

  const [perms, setPerms] = useState<NativeAlarmPermissions | null>(null);
  const [grantedFeedback, setGrantedFeedback] = useState<string | null>(null);
  const [hintMessage, setHintMessage] = useState<string | null>(null);

  const prevPermsRef = useRef<NativeAlarmPermissions | null>(null);
  const pendingIntentRef = useRef<PendingIntentKind>(null);
  const inFlightRef = useRef<Promise<NativeAlarmPermissions | null> | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onGrantedRef = useRef(options.onPermissionsGranted);
  const onRevokedRef = useRef(options.onPermissionsRevoked);

  useEffect(() => {
    onGrantedRef.current = options.onPermissionsGranted;
    onRevokedRef.current = options.onPermissionsRevoked;
  }, [options.onPermissionsGranted, options.onPermissionsRevoked]);

  const clearDismissTimer = useCallback(() => {
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const dismissGrantedFeedback = useCallback(() => {
    clearDismissTimer();
    setGrantedFeedback(null);
  }, [clearDismissTimer]);

  const applyUpdate = useCallback(
    (next: NativeAlarmPermissions, source: "mount" | "action" | "resume") => {
      const prev = prevPermsRef.current;
      prevPermsRef.current = next;
      setPerms(next);

      if (!prev) {
        return;
      }

      const notifGranted =
        prev.notifications !== "granted" && next.notifications === "granted";
      const exactGranted = !prev.exactAlarm && next.exactAlarm;
      const fullScreenGranted = !prev.fullScreenIntent && next.fullScreenIntent;
      const notifRevoked =
        prev.notifications === "granted" && next.notifications !== "granted";
      const exactRevoked = prev.exactAlarm && !next.exactAlarm;
      const fullScreenRevoked = prev.fullScreenIntent && !next.fullScreenIntent;

      if (notifGranted || exactGranted || fullScreenGranted) {
        pendingIntentRef.current = null;
        setHintMessage(null);

        let message: string;
        if (fullScreenGranted && next.notifications === "granted" && next.exactAlarm) {
          message = "Lock-screen alarm permission granted! Alarms are ready.";
        } else if (fullScreenGranted) {
          message = "Lock-screen alarm display enabled!";
        } else if (notifGranted && exactGranted) {
          message = "Alarm & notification permissions granted!";
        } else if (exactGranted && next.notifications === "granted") {
          message = "Alarm permission granted! Pebble will ring reliably.";
        } else if (exactGranted) {
          message = "Exact alarm permission granted!";
        } else if (next.exactAlarm) {
          message = "Notification permission granted! Alarms are ready.";
        } else {
          message = "Notification permission granted!";
        }

        clearDismissTimer();
        setGrantedFeedback(message);
        toast.success(message);
        onGrantedRef.current?.(next);

        if (
          next.notifications === "granted" &&
          next.exactAlarm &&
          next.fullScreenIntent &&
          autoDismissMs > 0
        ) {
          dismissTimerRef.current = setTimeout(() => {
            setGrantedFeedback(null);
          }, autoDismissMs);
        }
        return;
      }

      if (notifRevoked || exactRevoked || fullScreenRevoked) {
        pendingIntentRef.current = null;
        clearDismissTimer();
        setGrantedFeedback(null);

        if (notifRevoked && exactRevoked) {
          toast.info("Notification and alarm permissions revoked");
        } else if (notifRevoked) {
          toast.info("Notification permission revoked");
        } else if (exactRevoked) {
          toast.info("Alarm permission revoked");
        } else {
          toast.info("Lock-screen alarm display disabled");
        }
        onRevokedRef.current?.(next);
        return;
      }

      if (source === "resume" && pendingIntentRef.current) {
        const pending = pendingIntentRef.current;
        pendingIntentRef.current = null;
        if (pending === "exactAlarm" && !next.exactAlarm) {
          setHintMessage(
            "Alarm permission is still off. Turn on 'Alarms & reminders' in device settings, then return here."
          );
        } else if (pending === "notifications" && next.notifications !== "granted") {
          setHintMessage(
            "Notifications are still off. Enable notifications in device settings, then return here."
          );
        } else if (pending === "fullScreenIntent" && !next.fullScreenIntent) {
          setHintMessage(
            "Lock-screen alarm display is still off. Turn on full-screen notifications in device settings, then return here."
          );
        }
      }
    },
    [autoDismissMs, clearDismissTimer]
  );

  const refresh = useCallback(
    async (source: "mount" | "action" | "resume" = "resume") => {
      if (!nativeAndroid) return null;
      if (inFlightRef.current) return inFlightRef.current;
      const job = getNativeAlarmPermissions()
        .then((res) => {
          if (res) applyUpdate(res, source);
          return res;
        })
        .finally(() => {
          inFlightRef.current = null;
        });
      inFlightRef.current = job;
      return job;
    },
    [nativeAndroid, applyUpdate]
  );

  useEffect(() => {
    if (!nativeAndroid) return;
    void refresh("mount");

    let handle: { remove: () => Promise<void> } | null = null;
    void CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) {
        void refresh("resume");
      }
    }).then((h) => {
      handle = h;
    });

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refresh("resume");
      }
    };
    const onFocus = () => {
      void refresh("resume");
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearDismissTimer();
      if (handle) void handle.remove();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [nativeAndroid, refresh, clearDismissTimer]);

  const allowNotifications = useCallback(async () => {
    if (!nativeAndroid) return;
    setHintMessage(null);
    pendingIntentRef.current = "notifications";
    if (prevPermsRef.current?.notifications === "denied") {
      await openNativeNotificationSettings();
      return;
    }
    const res = await requestNativeAlarmPermissions();
    if (res) {
      applyUpdate(res, "action");
    }
  }, [nativeAndroid, applyUpdate]);

  const allowExactAlarms = useCallback(async () => {
    if (!nativeAndroid) return;
    setHintMessage(null);
    pendingIntentRef.current = "exactAlarm";
    await openNativeExactAlarmSettings();
  }, [nativeAndroid]);

  const allowFullScreenIntent = useCallback(async () => {
    if (!nativeAndroid) return;
    setHintMessage(null);
    pendingIntentRef.current = "fullScreenIntent";
    await openNativeFullScreenIntentSettings();
  }, [nativeAndroid]);

  const revokeNotifications = useCallback(async () => {
    if (!nativeAndroid) return;
    pendingIntentRef.current = "revoke-notifications";
    await openNativeNotificationSettings();
  }, [nativeAndroid]);

  const revokeExactAlarms = useCallback(async () => {
    if (!nativeAndroid) return;
    pendingIntentRef.current = "revoke-exactAlarm";
    await openNativeExactAlarmSettings();
  }, [nativeAndroid]);

  const revokeFullScreenIntent = useCallback(async () => {
    if (!nativeAndroid) return;
    pendingIntentRef.current = "revoke-fullScreenIntent";
    await openNativeFullScreenIntentSettings();
  }, [nativeAndroid]);

  return {
    nativeAndroid,
    perms,
    grantedFeedback,
    hintMessage,
    dismissGrantedFeedback,
    refresh,
    allowNotifications,
    allowExactAlarms,
    allowFullScreenIntent,
    revokeNotifications,
    revokeExactAlarms,
    revokeFullScreenIntent,
  };
}
