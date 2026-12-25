import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.trexasoft.pebble",
  appName: "Pebble",
  webDir: "out",
  server: {
    androidScheme: "https",
  },
  android: {
    backgroundColor: "#F8F7FC",
    allowMixedContent: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: "native",
      initialViewportFitValueHint: "contain",
      style: "LIGHT",
    },
  },
};

export default config;
