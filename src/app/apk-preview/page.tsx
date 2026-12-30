import type { Metadata } from "next";
import { ApkPreviewClient } from "@/components/landing/ApkPreviewClient";

export const metadata: Metadata = {
  title: "Android APK Preview — Pebble",
  description:
    "Interactive smartphone preview of Pebble's Android APK experience, starting from the APK welcome screen.",
};

export default function ApkPreviewPage() {
  return <ApkPreviewClient />;
}
