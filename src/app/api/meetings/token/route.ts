import { NextResponse } from "next/server";
import { getMeetingCorsHeaders, resolveMeetingUserId } from "@/lib/meetings/server-auth";

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: getMeetingCorsHeaders(request),
  });
}

export async function GET(request: Request) {
  const corsHeaders = getMeetingCorsHeaders(request);
  return NextResponse.json(
    {
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    },
    { headers: corsHeaders }
  );
}

export async function POST(request: Request) {
  const corsHeaders = getMeetingCorsHeaders(request);
  const userId = await resolveMeetingUserId(request);
  if (!userId) {
    return NextResponse.json(
      { error: "Please sign in again." },
      { status: 401, headers: corsHeaders }
    );
  }

  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    return NextResponse.json(
      { error: "Gemini is not configured.", code: "MISSING_API_KEY" },
      { status: 503, headers: corsHeaders }
    );
  }

  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(Date.now() + 30 * 60_000).toISOString(),
        newSessionExpireTime: new Date(Date.now() + 60_000).toISOString(),
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      const status = res.status === 429 ? 429 : 502;
      const error =
        res.status === 429
          ? "Live transcription rate limit reached right now. Please try again shortly."
          : "Could not start live transcription. Check Gemini access and quota.";
      return NextResponse.json({ error }, { status, headers: corsHeaders });
    }

    const result = (await res.json()) as { name?: string };
    if (!result.name) throw new Error("Missing token");

    return NextResponse.json(
      { token: result.name },
      { headers: { ...corsHeaders, "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Live transcription is unavailable. Please try again." },
      { status: 502, headers: corsHeaders }
    );
  }
}
