/**
 * GitHub Releases direct APK download configuration for Pebble Android.
 * Wire NEXT_PUBLIC_ANDROID_APK_URL (or set ANDROID_APK_DOWNLOAD_URL directly)
 * once the release APK asset is uploaded to GitHub Releases.
 */
export const ANDROID_APK_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_ANDROID_APK_URL?.trim() || "";

export const ANDROID_APP_META = {
  platform: "Android",
  format: "APK",
  distribution: "GitHub Releases",
} as const;
