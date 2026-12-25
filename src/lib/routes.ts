export const isCapacitorBuild = process.env.NEXT_PUBLIC_CAPACITOR === "1";

export function noteHref(id: string): string {
  if (isCapacitorBuild) {
    if (id === "new") return "/notes/new";
    return `/notes/open?id=${encodeURIComponent(id)}`;
  }
  return `/notes/${id}`;
}

export function apiUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "");
  return `${base}${path}`;
}

export function getPublicSiteOrigin(): string {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  if (isCapacitorBuild && configured) {
    return configured;
  }
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return configured || "http://localhost:3000";
}
