"use client";

import { isNativeAndroid } from "@/lib/native-alarms";
import { apiUrl } from "@/lib/routes";

export type NotificationPermState = NotificationPermission | "unsupported";

export function getNotificationPermissionState(): NotificationPermState {
  if (isNativeAndroid()) return "unsupported";
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function requestPushPermissionAndSubscribe(
  deviceLabel?: string
): Promise<{
  permission: NotificationPermState;
  subscribed: boolean;
}> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return { permission: "unsupported", subscribed: false };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === "default") {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }

  if (permission !== "granted") {
    return { permission, subscribed: false };
  }

  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidKey || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return { permission, subscribed: false };
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
    }
    const json = subscription.toJSON();
    if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
      const res = await fetch(apiUrl("/api/push/subscribe"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
          device_label:
            deviceLabel ||
            (typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 60) : "Web Device"),
        }),
      });
      return { permission, subscribed: res.ok };
    }
  } catch {
    // Non-fatal: local ServiceWorker showNotification still works
  }

  return { permission, subscribed: false };
}

export async function showLocalNotification(opts: {
  title: string;
  body: string;
  url?: string;
  requireInteraction?: boolean;
  tag?: string;
}) {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  const notificationOptions: NotificationOptions & { vibrate?: number[] } = {
    body: opts.body,
    icon: "/icons/icon-192x192.png",
    badge: "/icons/icon-192x192.png",
    tag: opts.tag,
    requireInteraction: Boolean(opts.requireInteraction),
    vibrate: opts.requireInteraction ? [260, 120, 260, 120, 260] : [180, 90, 180],
    data: { url: opts.url || "/todos" },
  };

  if ("serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(opts.title, notificationOptions);
      return true;
    } catch {
      // fallback to Notification constructor
    }
  }

  try {
    const n = new Notification(opts.title, {
      body: opts.body,
      icon: "/icons/icon-192x192.png",
      tag: opts.tag,
      requireInteraction: Boolean(opts.requireInteraction),
    });
    n.onclick = () => {
      window.focus();
      if (opts.url) window.location.assign(opts.url);
    };
    return true;
  } catch {
    return false;
  }
}

export async function hasActiveWebPushSubscription(): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    isNativeAndroid() ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    return false;
  }
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    return Boolean(subscription);
  } catch {
    return false;
  }
}

export async function revokeWebPushSubscription(): Promise<{ revoked: boolean }> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    return { revoked: false };
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      return { revoked: false };
    }
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe().catch(() => false);
    if (endpoint) {
      await fetch(apiUrl("/api/push/subscribe"), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      }).catch(() => {});
    }
    return { revoked: true };
  } catch {
    return { revoked: false };
  }
}

export async function closeTaskNotification(todoId: string) {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const notifications = await reg.getNotifications({ tag: `pebble-todo-${todoId}` });
    for (const n of notifications) {
      n.close();
    }
  } catch {
    // ignore unsupported getNotifications
  }
}

export async function closeAlarmNotification(alarmId: string) {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const notifications = await reg.getNotifications({ tag: `pebble-alarm-${alarmId}` });
    for (const n of notifications) {
      n.close();
    }
  } catch {
    // ignore unsupported getNotifications
  }
}
