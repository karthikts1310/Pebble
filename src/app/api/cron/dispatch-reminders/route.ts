import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  buildAlarmResolutionUpdate,
  configureWebPush,
  getAdminSupabase,
  sendWebPushToTargets,
  signAlarmActionToken,
} from "@/lib/alarm-server";
import { MAX_ALARM_RETRIES } from "@/lib/alarms";
import { describeRrule, formatTimeByPref, formatTimeOfDay, getLocalDateKey } from "@/lib/utils";
import type {
  Alarm,
  CalendarEvent,
  PushSubscriptionRow,
  TimeFormatOption,
  Todo,
} from "@/types/database";

const STALE_PUSH_WINDOW_MS = 2 * 60 * 60 * 1000;

function isAuthorizedCronRequest(request: Request, cronSecret: string): boolean {
  const auth = request.headers.get("authorization") || "";
  const expected = `Bearer ${cronSecret}`;
  const a = Buffer.from(auth);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function handleDispatch(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured on the server." },
      { status: 503 }
    );
  }

  if (!isAuthorizedCronRequest(request, cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = getAdminSupabase();
  if (!admin) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is not configured." },
      { status: 503 }
    );
  }

  const vapidCheck = configureWebPush();
  if (!vapidCheck.ok) {
    return NextResponse.json({ error: vapidCheck.error }, { status: 503 });
  }

  const nowDate = new Date();
  const nowIso = nowDate.toISOString();
  const nowMs = nowDate.getTime();

  const [
    { data: dueAlarms, error: alarmsErr },
    { data: dueTodos, error: todosErr },
    { data: dueEvents, error: eventsErr },
  ] = await Promise.all([
    admin
      .from("alarms")
      .select("*")
      .eq("is_active", true)
      .is("deleted_at", null)
      .not("next_trigger_at", "is", null)
      .lte("next_trigger_at", nowIso)
      .limit(100),
    admin
      .from("todos")
      .select("*")
      .eq("is_completed", false)
      .is("deleted_at", null)
      .neq("reminder_type", "none")
      .is("notified_at", null)
      .not("next_notify_at", "is", null)
      .lte("next_notify_at", nowIso)
      .limit(100),
    admin
      .from("calendar_events")
      .select("*")
      .is("deleted_at", null)
      .neq("reminder_type", "none")
      .is("notified_at", null)
      .not("next_notify_at", "is", null)
      .lte("next_notify_at", nowIso)
      .limit(100),
  ]);

  if (alarmsErr) {
    return NextResponse.json({ error: alarmsErr.message }, { status: 500 });
  }
  if (todosErr) {
    return NextResponse.json({ error: todosErr.message }, { status: 500 });
  }
  if (eventsErr) {
    return NextResponse.json({ error: eventsErr.message }, { status: 500 });
  }

  const alarmRows = (dueAlarms ?? []) as Alarm[];
  const todoRows = (dueTodos ?? []) as Todo[];
  const eventRows = (dueEvents ?? []) as CalendarEvent[];

  if (alarmRows.length === 0 && todoRows.length === 0 && eventRows.length === 0) {
    return NextResponse.json({
      ok: true,
      alarmsProcessed: 0,
      todosProcessed: 0,
      eventsProcessed: 0,
      sent: 0,
    });
  }

  const userIds = Array.from(
    new Set([
      ...alarmRows.map((a) => a.user_id),
      ...todoRows.map((t) => t.user_id),
      ...eventRows.map((e) => e.user_id),
    ])
  );

  const [{ data: subs }, { data: profiles }, { data: workspaceRows }] = await Promise.all([
    admin.from("push_subscriptions").select("*").in("user_id", userIds),
    admin.from("profiles").select("id, time_format, timezone").in("id", userIds),
    admin
      .from("workspaces")
      .select("id, name, deleted_at")
      .in("user_id", userIds),
  ]);

  const workspaceMap = new Map<string, { name: string; deletedAt: string | null }>();
  for (const ws of workspaceRows ?? []) {
    workspaceMap.set(ws.id, { name: ws.name, deletedAt: ws.deleted_at });
  }

  const subsByUser = new Map<string, PushSubscriptionRow[]>();
  for (const sub of (subs ?? []) as PushSubscriptionRow[]) {
    const arr = subsByUser.get(sub.user_id) ?? [];
    arr.push(sub);
    subsByUser.set(sub.user_id, arr);
  }

  const prefByUser = new Map<
    string,
    { timeFormat: TimeFormatOption; timezone: string }
  >();
  for (const p of profiles ?? []) {
    prefByUser.set(p.id, {
      timeFormat: (p.time_format as TimeFormatOption) || "12h",
      timezone: p.timezone || "UTC",
    });
  }

  let totalSent = 0;
  let totalRemoved = 0;
  let alarmsProcessed = 0;
  let todosProcessed = 0;
  let eventsProcessed = 0;

  // 1. Dispatch due alarms & advance/retry state
  for (const alarm of alarmRows) {
    const wsInfo = workspaceMap.get(alarm.workspace_id);
    if (wsInfo?.deletedAt) continue;

    const triggerMs = alarm.next_trigger_at
      ? new Date(alarm.next_trigger_at).getTime()
      : nowMs;
    const isStale = Number.isNaN(triggerMs) || nowMs - triggerMs > STALE_PUSH_WINDOW_MS;

    if (!isStale) {
      const targets = subsByUser.get(alarm.user_id) ?? [];
      if (targets.length > 0) {
        const pref = prefByUser.get(alarm.user_id);
        const timeFormat = pref?.timeFormat ?? "12h";
        const clock = formatTimeOfDay(alarm.time_of_day, timeFormat);
        const retryCount = alarm.retry_count ?? 0;
        const actionToken = signAlarmActionToken(alarm.id, alarm.user_id);

        const pushRes = await sendWebPushToTargets(admin, targets, {
          kind: "alarm",
          alarmId: alarm.id,
          title:
            retryCount > 0
              ? `Missed Alarm (${retryCount}/${MAX_ALARM_RETRIES}): ${alarm.title}`
              : `Alarm: ${alarm.title}`,
          body: `${wsInfo?.name ? `${wsInfo.name} · ` : ""}${clock} · ${describeRrule(alarm.rrule)}`,
          url: `/alarms?workspaceId=${encodeURIComponent(alarm.workspace_id)}&alarmId=${encodeURIComponent(alarm.id)}`,
          tag: `pebble-alarm-${alarm.id}`,
          renotify: true,
          requireInteraction: true,
          actionToken,
          actions: actionToken
            ? [
                { action: "snooze", title: `Snooze ${alarm.snooze_minutes}m` },
                { action: "dismiss", title: "Dismiss" },
              ]
            : undefined,
        });
        totalSent += pushRes.sent;
        totalRemoved += pushRes.removed;
      }
    }

    // Advance alarm: retry after repeat_interval_mins if unacknowledged, else settle
    const repeatMins = alarm.repeat_interval_mins ?? 0;
    const currentRetry = alarm.retry_count ?? 0;

    if (!isStale && repeatMins > 0 && currentRetry < MAX_ALARM_RETRIES) {
      await admin
        .from("alarms")
        .update({
          last_triggered_at: nowIso,
          retry_count: currentRetry + 1,
          next_trigger_at: new Date(nowMs + repeatMins * 60_000).toISOString(),
        })
        .eq("id", alarm.id);
    } else {
      const settled = buildAlarmResolutionUpdate(alarm, "dismiss", nowDate);
      await admin.from("alarms").update(settled).eq("id", alarm.id);
    }
    alarmsProcessed++;
  }

  // 2. Dispatch due To-Do reminders & mark notified_at
  for (const todo of todoRows) {
    const wsInfo = workspaceMap.get(todo.workspace_id);
    if (wsInfo?.deletedAt) continue;

    const notifyMs = todo.next_notify_at
      ? new Date(todo.next_notify_at).getTime()
      : nowMs;
    const isStale = Number.isNaN(notifyMs) || nowMs - notifyMs > STALE_PUSH_WINDOW_MS;

    if (!isStale) {
      const targets = subsByUser.get(todo.user_id) ?? [];
      if (targets.length > 0) {
        const pref = prefByUser.get(todo.user_id);
        const timeFormat = pref?.timeFormat ?? "12h";
        const tz = pref?.timezone;
        const dueClock =
          todo.due_at && todo.has_time
            ? `Due at ${formatTimeByPref(todo.due_at, timeFormat, tz)}`
            : "Scheduled reminder";

        const pushRes = await sendWebPushToTargets(admin, targets, {
          kind: "todo",
          todoId: todo.id,
          title:
            todo.reminder_type === "alarm" ? `Task Alarm: ${todo.title}` : todo.title,
          body: `${wsInfo?.name ? `${wsInfo.name} · ` : ""}${todo.details ? `${dueClock} · ${todo.details}` : dueClock}`,
          url: `/todos?workspaceId=${encodeURIComponent(todo.workspace_id)}&todoId=${encodeURIComponent(todo.id)}`,
          tag: `pebble-todo-${todo.id}`,
          renotify: todo.reminder_type === "alarm",
          requireInteraction: todo.reminder_type === "alarm",
        });
        totalSent += pushRes.sent;
        totalRemoved += pushRes.removed;
      }
    }

    await admin.from("todos").update({ notified_at: nowIso }).eq("id", todo.id);
    todosProcessed++;
  }

  // 3. Dispatch due Calendar Event reminders & mark notified_at
  for (const evt of eventRows) {
    const wsInfo = workspaceMap.get(evt.workspace_id);
    if (wsInfo?.deletedAt) continue;

    const notifyMs = evt.next_notify_at
      ? new Date(evt.next_notify_at).getTime()
      : nowMs;
    const isStale = Number.isNaN(notifyMs) || nowMs - notifyMs > STALE_PUSH_WINDOW_MS;

    if (!isStale) {
      const targets = subsByUser.get(evt.user_id) ?? [];
      if (targets.length > 0) {
        const pref = prefByUser.get(evt.user_id);
        const timeFormat = pref?.timeFormat ?? "12h";
        const tz = pref?.timezone;
        const startClock = evt.all_day
          ? "All-day event"
          : `Starts at ${formatTimeByPref(evt.start_at, timeFormat, tz)}`;
        const dateKey = getLocalDateKey(new Date(evt.start_at), tz);

        const pushRes = await sendWebPushToTargets(admin, targets, {
          kind: "todo",
          todoId: evt.id,
          title:
            evt.reminder_type === "alarm" ? `Event Alarm: ${evt.title}` : evt.title,
          body: `${wsInfo?.name ? `${wsInfo.name} · ` : ""}${evt.description ? `${startClock} · ${evt.description}` : startClock}`,
          url: `/calendar?workspaceId=${encodeURIComponent(evt.workspace_id)}&date=${dateKey}&eventId=${encodeURIComponent(evt.id)}`,
          tag: `pebble-event-${evt.id}`,
          renotify: evt.reminder_type === "alarm",
          requireInteraction: evt.reminder_type === "alarm",
        });
        totalSent += pushRes.sent;
        totalRemoved += pushRes.removed;
      }
    }

    await admin.from("calendar_events").update({ notified_at: nowIso }).eq("id", evt.id);
    eventsProcessed++;
  }

  return NextResponse.json({
    ok: true,
    alarmsProcessed,
    todosProcessed,
    eventsProcessed,
    sent: totalSent,
    removedExpiredSubscriptions: totalRemoved,
  });
}

export async function POST(request: Request) {
  return handleDispatch(request);
}

export async function GET(request: Request) {
  return handleDispatch(request);
}
