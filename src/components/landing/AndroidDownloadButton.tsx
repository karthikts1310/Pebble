"use client";

import { Download, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { ANDROID_APK_DOWNLOAD_URL } from "@/lib/app-release";
import { cn } from "@/lib/utils";

interface AndroidDownloadButtonProps {
  variant?: "primary" | "secondary" | "inline";
  label?: string;
  className?: string;
}

export function AndroidDownloadButton({
  variant = "primary",
  label = "Download for Android",
  className,
}: AndroidDownloadButtonProps) {
  const isWired = Boolean(ANDROID_APK_DOWNLOAD_URL);

  const styles =
    variant === "primary"
      ? "inline-flex h-12 items-center justify-center gap-2.5 rounded-[11px] bg-brand-gradient px-6 font-heading text-[15px] font-semibold text-white shadow-pebble transition-opacity hover:opacity-[0.94] cursor-pointer"
      : variant === "secondary"
        ? "inline-flex h-11 items-center justify-center gap-2 rounded-[11px] border border-hairline bg-surface px-5 font-heading text-[14px] font-semibold text-ink transition-colors hover:border-border-strong hover:bg-subtle cursor-pointer"
        : "inline-flex items-center gap-1.5 font-heading text-[13px] font-semibold text-brand hover:text-brand-hover transition-colors cursor-pointer";

  const icon =
    variant === "inline" ? (
      <Smartphone className="h-3.5 w-3.5 shrink-0" />
    ) : (
      <Download className="h-4 w-4 shrink-0" />
    );

  if (isWired) {
    return (
      <a
        href={ANDROID_APK_DOWNLOAD_URL}
        download="Pebble.apk"
        rel="noopener noreferrer"
        className={cn(styles, className)}
      >
        {icon}
        <span>{label}</span>
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={() =>
        toast.info("Android APK release link coming soon", {
          description:
            "The Android app package will be available to download from GitHub Releases shortly.",
        })
      }
      className={cn(styles, className)}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
