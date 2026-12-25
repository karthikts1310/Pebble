import crypto from "node:crypto";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { sendNotification, setVapidDetails } from "web-push";
import { computeNextAlarmTriggerAt } from "@/lib/alarms";
import type { Alarm, Database } from "@/types/database";

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createAdminClient<Database>(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function getSigningSecret(): string | null {
  return (
    process.env.CRON_SECRET ||
    process.env.VAPID_PRIVATE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    null
  );
}

export interface AlarmActionTokenPayload {
  alarmId: string;
  userId: string;
  exp: number;
}

export function signAlarmActionToken(alarmId: string, userId: string): string | null {
  const secret = getSigningSecret();
  if (!secret) return null;
  const payload: AlarmActionTokenPayload = {
    alarmId,
    userId,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyAlarmActionToken(token: string): AlarmActionTokenPayload | null {
  const secret = getSigningSecret();
  if (!secret || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as AlarmActionTokenPayload;
    if (!parsed.alarmId || !parsed.userId || !parsed.exp) return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function configureWebPush(): { ok: true } | { ok: false; error: string } {
  const publicKey =
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    return {
      ok: false,
      error:
        "VAPID keys are not configured. Set NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.",
    };
  }
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://pebble.app";
  const subject = siteUrl.startsWith("mailto:")
    ? siteUrl
    : "mailto:notifications@trexasoft.com";
  setVapidDetails(subject, publicKey, privateKey);
  return { ok: true };
}

export interface PushTarget {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function sendWebPushToTargets(
  admin: NonNullable<ReturnType<typeof getAdminSupabase>>,
  targets: PushTarget[],
  payload: Record<string, unknown>
): Promise<{ sent: number; removed: number }> {
  let sent = 0;
  let removed = 0;
  const serialized = JSON.stringify(payload);

  await Promise.all(
    targets.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          serialized,
          { urgency: "high", TTL: 300 }
        );
        sent++;
      } catch (err) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
          removed++;
        }
      }
    })
  );

  return { sent, removed };
}

export function buildAlarmResolutionUpdate(
  alarm: Alarm,
  action: "snooze" | "dismiss",
  nowDate = new Date(),
  overrideSnoozeMins?: number
): {
  is_active: boolean;
  retry_count: number;
  last_triggered_at: string;
  next_trigger_at: string | null;
} {
  const nowIso = nowDate.toISOString();
  if (action === "snooze") {
    const mins = Math.max(
      1,
      Math.min(120, overrideSnoozeMins ?? alarm.snooze_minutes ?? 10)
    );
    return {
      is_active: true,
      retry_count: 0,
      last_triggered_at: nowIso,
      next_trigger_at: new Date(nowDate.getTime() + mins * 60_000).toISOString(),
    };
  }

  if (alarm.rrule) {
    return {
      is_active: true,
      retry_count: 0,
      last_triggered_at: nowIso,
      next_trigger_at: computeNextAlarmTriggerAt({
        timeOfDay: alarm.time_of_day,
        rrule: alarm.rrule,
        timezone: alarm.timezone,
        anchorIso: alarm.next_trigger_at || alarm.created_at,
        fromDate: nowDate,
      }),
    };
  }

  return {
    is_active: false,
    retry_count: 0,
    last_triggered_at: nowIso,
    next_trigger_at: null,
  };
}
