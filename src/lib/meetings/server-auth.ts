import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const STATIC_ALLOWED_ORIGINS = new Set([
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
]);

export function getMeetingCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  const siteOrigin = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  const allowed =
    origin &&
    (STATIC_ALLOWED_ORIGINS.has(origin) || (siteOrigin && origin === siteOrigin))
      ? origin
      : null;

  if (!allowed) return {};
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
  };
}

export async function resolveMeetingUserId(request: Request): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (data?.claims?.sub) return data.claims.sub;
  } catch {
    // Fallback to bearer token verification below
  }

  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (token && supabaseUrl && (serviceRoleKey || publishableKey)) {
    const verifier = createAdminClient(
      supabaseUrl,
      serviceRoleKey || publishableKey!,
      {
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );
    const { data: userRes } = await verifier.auth.getUser(token);
    if (userRes.user?.id) return userRes.user.id;
  }

  return null;
}
