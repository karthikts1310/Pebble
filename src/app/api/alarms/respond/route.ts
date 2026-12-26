import { NextResponse } from "next/server";
import {
  buildAlarmResolutionUpdate,
  getAdminSupabase,
  verifyAlarmActionToken,
} from "@/lib/alarm-server";
import { createClient } from "@/lib/supabase/server";
import type { Alarm } from "@/types/database";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    action?: "snooze" | "dismiss";
    token?: string;
    alarmId?: string;
    snoozeMinutes?: number;
  } | null;

  if (!body || (body.action !== "snooze" && body.action !== "dismiss")) {
    return NextResponse.json({ error: "Invalid alarm action" }, { status: 400 });
  }

  let resolvedAlarmId = body.alarmId ?? null;
  let resolvedUserId: string | null = null;

  if (body.token) {
    const verified = verifyAlarmActionToken(body.token);
    if (!verified) {
      return NextResponse.json({ error: "Invalid or expired action token" }, { status: 401 });
    }
    resolvedAlarmId = verified.alarmId;
    resolvedUserId = verified.userId;
  } else {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    resolvedUserId = user.id;
  }

  if (!resolvedAlarmId || !resolvedUserId) {
    return NextResponse.json({ error: "Missing alarm identifier" }, { status: 400 });
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is not configured." },
      { status: 503 }
    );
  }

  const { data: alarm, error: fetchErr } = await admin
    .from("alarms")
    .select("*")
    .eq("id", resolvedAlarmId)
    .eq("user_id", resolvedUserId)
    .is("deleted_at", null)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }
  if (!alarm) {
    return NextResponse.json({ error: "Alarm not found" }, { status: 404 });
  }
  if (!alarm.is_active) {
    return NextResponse.json({ ok: true, ignored: "alarm_paused" });
  }

  const patch = buildAlarmResolutionUpdate(
    alarm as Alarm,
    body.action,
    new Date(),
    body.snoozeMinutes
  );

  const { error: updateErr } = await admin
    .from("alarms")
    .update(patch)
    .eq("id", resolvedAlarmId)
    .eq("user_id", resolvedUserId);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, action: body.action, ...patch });
}
