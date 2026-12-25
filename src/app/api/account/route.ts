import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const STATIC_ALLOWED_ORIGINS = new Set([
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
]);

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  const siteOrigin = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  const allowed =
    origin && (STATIC_ALLOWED_ORIGINS.has(origin) || (siteOrigin && origin === siteOrigin))
      ? origin
      : null;

  if (!allowed) return {};
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
  };
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
}

export async function DELETE(request: Request) {
  const corsHeaders = getCorsHeaders(request);
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  let userId = data?.claims?.sub ?? null;

  // Allow Capacitor APK clients authenticating via Authorization Bearer token
  if (!userId && serviceRoleKey && supabaseUrl) {
    const authHeader = request.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : "";
    if (token) {
      const verifier = createAdminClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: userRes } = await verifier.auth.getUser(token);
      userId = userRes.user?.id ?? null;
    }
  }

  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: corsHeaders }
    );
  }

  if (!serviceRoleKey || !supabaseUrl) {
    return NextResponse.json(
      {
        error:
          "Account deletion requires SUPABASE_SERVICE_ROLE_KEY on the server. Please configure it before enabling self-service deletion.",
      },
      { status: 501, headers: corsHeaders }
    );
  }

  const admin = createAdminClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500, headers: corsHeaders }
    );
  }

  await supabase.auth.signOut();
  return NextResponse.json({ success: true }, { headers: corsHeaders });
}
