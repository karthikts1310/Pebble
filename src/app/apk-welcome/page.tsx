import type { Metadata } from "next";
import { MobileWelcome } from "@/components/landing/MobileWelcome";

export const metadata: Metadata = {
  title: "Welcome to Pebble — Android APK",
  description: "Pebble Android APK welcome screen.",
};

export default function ApkWelcomePage() {
  return <MobileWelcome />;
}
