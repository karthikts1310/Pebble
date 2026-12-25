import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Inter, JetBrains_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-plus-jakarta-sans",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Pebble — Your thoughts. Your plans. One peaceful space.",
    template: "%s · Pebble",
  },
  description:
    "Capture ideas instantly, organize your notes, manage everyday tasks and stay on top of your schedule — all in one simple workspace by TrexaSoft.",
  applicationName: "Pebble",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon.png", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Pebble",
  },
};

export const viewport: Viewport = {
  themeColor: "#580CF1",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
  ...(process.env.NEXT_PUBLIC_CAPACITOR === "1" ? {} : { viewportFit: "cover" as const }),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const isCapacitor = process.env.NEXT_PUBLIC_CAPACITOR === "1";

  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      data-native-insets={isCapacitor ? "true" : undefined}
      className={`${plusJakartaSans.variable} ${inter.variable} ${jetbrainsMono.variable}`}
      style={{ colorScheme: "light" }}
    >
      <body className="min-h-dvh bg-canvas text-ink antialiased selection:bg-[#DDCDFB] selection:text-[#14121F]">
        {children}
        <Toaster
          position="bottom-right"
          richColors={false}
          toastOptions={{
            style: {
              background: "#FFFFFF",
              border: "1px solid #E4DFF2",
              color: "#14121F",
              borderRadius: "12px",
              boxShadow: "0 10px 30px -10px rgba(88, 12, 241, 0.14)",
            },
          }}
        />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
