"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    // On older Android WebViews (< 140), Capacitor SystemBars pads the native DecorView
    // and injects `--safe-area-inset-top: 0px`; detect that so CSS does not double-pad.
    // Also honor the desktop APK simulator iframe so previewed screens match APK insets.
    const root = document.documentElement;
    if (window.name === "pebble-apk-preview") {
      root.setAttribute("data-native-insets", "true");
    }

    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
      .Capacitor;
    let observer: MutationObserver | null = null;
    if (cap?.isNativePlatform?.()) {
      const syncNativeInsetFlag = () => {
        const topVal = root.style.getPropertyValue("--safe-area-inset-top").trim();
        if (topVal === "0px") {
          root.setAttribute("data-native-insets", "true");
        } else if (topVal) {
          root.removeAttribute("data-native-insets");
        }
      };
      syncNativeInsetFlag();
      observer = new MutationObserver(syncNativeInsetFlag);
      observer.observe(root, { attributes: true, attributeFilter: ["style"] });
    }

    if (process.env.NEXT_PUBLIC_CAPACITOR !== "1" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Non-fatal in dev or unsupported contexts
      });
    }

    return () => {
      observer?.disconnect();
    };
  }, []);

  return null;
}
