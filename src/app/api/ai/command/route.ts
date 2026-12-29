import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { RRule } from "rrule";
import { createClient } from "@/lib/supabase/server";
import {
  CommandApiResponseSchema,
  CommandRequestSchema,
  ParsedActionSchema,
  type CommandRequest,
  type ParsedAction,
} from "@/lib/ai/types";

const STATIC_ALLOWED_ORIGINS = new Set([
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
]);

function getCorsHeaders(request: Request): Record<string, string> {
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

async function resolveAuthenticatedUserId(request: Request): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (data?.claims?.sub) return data.claims.sub;
  } catch {
    // Fallback to bearer verification below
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

const PEBBLE_TOOLS = [
  {
    functionDeclarations: [
      {
        name: "add_default_note",
        description:
          "Append a note to the user's default 'Notebook' ('Page 1') whenever the user asks to add, save, or jot down a note WITHOUT specifying a particular note or notebook name. Never overwrites existing content.",
        parameters: {
          type: "OBJECT",
          properties: {
            lines: {
              type: "ARRAY",
              items: { type: "STRING" },
              description: "Note content lines to append cleanly without losing detail.",
            },
            suggestedTodoTitle: {
              type: "STRING",
              description:
                "Concise actionable To-Do title (3-7 words) summarizing this note if the user might add it as a To-Do.",
            },
            suggestedTodoDueDateYmd: {
              type: "STRING",
              description: "Optional YYYY-MM-DD if a target date is mentioned.",
            },
            suggestedTodoDueTimeHm: {
              type: "STRING",
              description: "Optional 24h HH:mm if a target time is mentioned.",
            },
            suggestedTodoPriority: {
              type: "INTEGER",
              description: "Optional 0=none, 1=low, 2=medium, 3=high if urgency is implied.",
            },
          },
          required: ["lines", "suggestedTodoTitle"],
        },
      },
      {
        name: "create_note",
        description:
          "Create a brand-new note ONLY when the user explicitly names a new note or notebook title (e.g. 'create a note called Project Alpha'). If no target note name is specified, call add_default_note instead.",
        parameters: {
          type: "OBJECT",
          properties: {
            title: { type: "STRING" },
            pageTitle: { type: "STRING" },
            bodyLines: {
              type: "ARRAY",
              items: { type: "STRING" },
              description: "Note lines. Prefix '- ' for bullets or '- [ ] ' for checklist items.",
            },
            isPinned: { type: "BOOLEAN" },
            explicitTitle: {
              type: "BOOLEAN",
              description: "true ONLY if the user explicitly asked to create a note with this specific title.",
            },
            suggestedTodoTitle: {
              type: "STRING",
              description: "Concise 3-7 word To-Do title if the note contains an actionable item.",
            },
            suggestedTodoDueDateYmd: { type: "STRING" },
            suggestedTodoPriority: { type: "INTEGER" },
          },
          required: ["title", "explicitTitle"],
        },
      },
      {
        name: "append_note_page",
        description: "Append lines or checklist items to an existing matched note.",
        parameters: {
          type: "OBJECT",
          properties: {
            targetRef: { type: "STRING", description: "Ref like n1 or m1" },
            lines: { type: "ARRAY", items: { type: "STRING" } },
            suggestedTodoTitle: {
              type: "STRING",
              description: "Concise 3-7 word To-Do title if the appended content is actionable.",
            },
            suggestedTodoDueDateYmd: { type: "STRING" },
            suggestedTodoPriority: { type: "INTEGER" },
          },
          required: ["targetRef", "lines"],
        },
      },
      {
        name: "create_todo",
        description: "Create a new task in Pebble To-Do.",
        parameters: {
          type: "OBJECT",
          properties: {
            title: { type: "STRING" },
            dueDateYmd: { type: "STRING", description: "YYYY-MM-DD if a due date is specified" },
            dueTimeHm: { type: "STRING", description: "24h HH:mm if a specific time is given" },
            priority: { type: "INTEGER", description: "0=none, 1=low, 2=medium, 3=high" },
            details: { type: "STRING" },
            rrule: { type: "STRING", description: "Optional iCalendar RRULE without RRULE: prefix" },
            reminderType: { type: "STRING", enum: ["none", "push", "alarm"] },
            reminderOffsetMins: { type: "INTEGER" },
            groupId: { type: "STRING" },
          },
          required: ["title"],
        },
      },
      {
        name: "update_todo",
        description: "Update an existing to-do item.",
        parameters: {
          type: "OBJECT",
          properties: {
            targetRef: { type: "STRING", description: "Ref like t1 or m1" },
            title: { type: "STRING" },
            dueDateYmd: { type: "STRING" },
            dueTimeHm: { type: "STRING" },
            priority: { type: "INTEGER" },
            details: { type: "STRING" },
            rrule: { type: "STRING" },
            reminderType: { type: "STRING", enum: ["none", "push", "alarm"] },
            isCompleted: { type: "BOOLEAN" },
          },
          required: ["targetRef"],
        },
      },
      {
        name: "toggle_todo",
        description: "Mark a to-do completed or incomplete.",
        parameters: {
          type: "OBJECT",
          properties: {
            targetRef: { type: "STRING" },
            isCompleted: { type: "BOOLEAN" },
          },
          required: ["targetRef"],
        },
      },
      {
        name: "create_event",
        description:
          "Create a single-date calendar event. Calendar events do not support recurring rrule; for recurring requests create only the next upcoming date.",
        parameters: {
          type: "OBJECT",
          properties: {
            title: { type: "STRING", description: "Concise event title" },
            startDateYmd: { type: "STRING", description: "YYYY-MM-DD" },
            startTimeHm: { type: "STRING", description: "24h HH:mm when timed, omit if allDay=true" },
            endTimeHm: { type: "STRING", description: "24h HH:mm end time if provided" },
            allDay: { type: "BOOLEAN", description: "false when startTimeHm is provided, true otherwise" },
            description: { type: "STRING" },
            rrule: { type: "STRING", description: "Only if user asked for recurring, so client notes single-date limit" },
            reminderType: { type: "STRING", enum: ["none", "push", "alarm"] },
            reminderOffsetMins: { type: "INTEGER" },
          },
          required: ["title", "startDateYmd", "allDay"],
        },
      },
      {
        name: "update_event",
        description: "Update an existing calendar event (date, time, title, description, or reminder).",
        parameters: {
          type: "OBJECT",
          properties: {
            targetRef: { type: "STRING", description: "Ref like e1 or m1" },
            title: { type: "STRING" },
            startDateYmd: { type: "STRING", description: "YYYY-MM-DD" },
            startTimeHm: { type: "STRING", description: "24h HH:mm" },
            endTimeHm: { type: "STRING", description: "24h HH:mm" },
            allDay: { type: "BOOLEAN" },
            description: { type: "STRING" },
            reminderType: { type: "STRING", enum: ["none", "push", "alarm"] },
            reminderOffsetMins: { type: "INTEGER", description: "Minutes before event (e.g. 15)" },
          },
          required: ["targetRef"],
        },
      },
      {
        name: "create_alarm",
        description: "Create a time-of-day alarm or recurring routine reminder.",
        parameters: {
          type: "OBJECT",
          properties: {
            title: { type: "STRING" },
            timeOfDayHm: { type: "STRING", description: "24h HH:mm" },
            oneTimeDateYmd: { type: "STRING", description: "YYYY-MM-DD if one-time" },
            rrule: { type: "STRING", description: "iCalendar RRULE without prefix, e.g. FREQ=WEEKLY;BYDAY=MO,TH" },
            soundPreset: { type: "STRING", enum: ["fresh", "soft", "chime", "pulse", "bell", "vibrate"] },
          },
          required: ["title", "timeOfDayHm"],
        },
      },
      {
        name: "update_alarm",
        description: "Update an existing alarm.",
        parameters: {
          type: "OBJECT",
          properties: {
            targetRef: { type: "STRING" },
            title: { type: "STRING" },
            timeOfDayHm: { type: "STRING" },
            oneTimeDateYmd: { type: "STRING" },
            rrule: { type: "STRING" },
            isActive: { type: "BOOLEAN" },
          },
          required: ["targetRef"],
        },
      },
      {
        name: "toggle_alarm",
        description: "Enable or pause an alarm.",
        parameters: {
          type: "OBJECT",
          properties: {
            targetRef: { type: "STRING" },
            isActive: { type: "BOOLEAN" },
          },
          required: ["targetRef"],
        },
      },
      {
        name: "delete_item",
        description: "Request deletion confirmation for a note, to-do, event, or alarm.",
        parameters: {
          type: "OBJECT",
          properties: {
            targetRef: { type: "STRING" },
            reason: { type: "STRING" },
          },
          required: ["targetRef"],
        },
      },
      {
        name: "query_local",
        description: "Search or list user's notes, to-dos, events, or alarms.",
        parameters: {
          type: "OBJECT",
          properties: {
            scope: { type: "STRING", enum: ["all", "notes", "todos", "events", "alarms"] },
            dateFilter: { type: "STRING", enum: ["all", "today", "tomorrow", "week", "overdue"] },
            searchTerms: { type: "ARRAY", items: { type: "STRING" } },
          },
          required: ["scope", "dateFilter"],
        },
      },
    ],
  },
];

function getToolsForRequest(hasAudio: boolean) {
  if (!hasAudio) return PEBBLE_TOOLS;
  return PEBBLE_TOOLS.map((group) => ({
    ...group,
    functionDeclarations: group.functionDeclarations.map((decl) => ({
      ...decl,
      parameters: {
        ...decl.parameters,
        properties: {
          ...decl.parameters.properties,
          spokenTranscript: {
            type: "STRING",
            description:
              "Exact clean transcript of what the user said in the audio (cleaned/translated if Tanglish).",
          },
        },
        required: Array.from(
          new Set([...(decl.parameters.required || []), "spokenTranscript"])
        ),
      },
    })),
  }));
}

function computeCalendarContext(todayYmd: string) {
  try {
    const [y, m, d] = todayYmd.split("-").map((n) => Number.parseInt(n, 10));
    const todayUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const tomorrowUtc = new Date(Date.UTC(y, m - 1, d + 1, 12, 0, 0));
    const fmtDay = (dt: Date) =>
      dt.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
    const tomorrowYmd = `${tomorrowUtc.getUTCFullYear()}-${String(tomorrowUtc.getUTCMonth() + 1).padStart(2, "0")}-${String(tomorrowUtc.getUTCDate()).padStart(2, "0")}`;
    return {
      todayLabel: `${fmtDay(todayUtc)}, ${todayYmd}`,
      tomorrowYmd,
      tomorrowLabel: `${fmtDay(tomorrowUtc)}, ${tomorrowYmd}`,
    };
  } catch {
    return {
      todayLabel: todayYmd,
      tomorrowYmd: todayYmd,
      tomorrowLabel: todayYmd,
    };
  }
}

function buildSystemInstruction(req: CommandRequest): string {
  const cal = computeCalendarContext(req.todayYmd);
  const groupsText =
    req.todoGroups.length > 0
      ? req.todoGroups.map((g) => `${g.id}:${g.name}`).join(", ")
      : "none";

  const workingSetText =
    req.lastItems.length > 0
      ? JSON.stringify(
          req.lastItems.map((i) => ({
            ref: i.ref,
            type: i.type,
            title: i.title,
            subtitle: i.subtitle,
            isCompleted: i.isCompleted,
            isActive: i.isActive,
            priority: i.priority,
          }))
        )
      : "[]";

  const candidatesText =
    req.candidates.length > 0
      ? JSON.stringify(
          req.candidates.map((i) => ({
            ref: i.ref,
            type: i.type,
            title: i.title,
            subtitle: i.subtitle,
            isCompleted: i.isCompleted,
            isActive: i.isActive,
          }))
        )
      : "[]";

  const wsLabel = req.workspaceName
    ? `"${req.workspaceName}" (${req.workspaceType || "personal"})`
    : "the active workspace";
  const otherWsText =
    req.otherWorkspaces && req.otherWorkspaces.length > 0
      ? req.otherWorkspaces.map((w) => `"${w.name}" (${w.type})`).join(", ")
      : "none";

  return [
    "You are Pebble's built-in command parser. Never use or invent a persona name.",
    `Active workspace: ${wsLabel}. Other workspaces on this account: ${otherWsText}.`,
    `Today is ${cal.todayLabel}. Tomorrow is ${cal.tomorrowLabel}. nowIso=${req.nowIso}, timezone=${req.timezone}.`,
    `Todo groups (id:name): ${groupsText}.`,
    `Recent thread items (use targetRef for follow-ups like 'it', 'that'): ${workingSetText}.`,
    `Matched workspace items (use targetRef for existing items): ${candidatesText}.`,
    "Rules:",
    "1. Call the appropriate Pebble tool(s) immediately whenever the user asks to create, update, toggle, delete, or query notes, to-dos, events, or alarms in the active workspace.",
    "2. All tools operate STRICTLY on the active workspace. If the user explicitly asks to act on or view a different workspace by name/type (e.g. switching to Work or adding to Personal when currently in Work), do NOT call any tools; reply in one short sentence asking them to switch to that workspace first.",
    "3. Understand English and Tanglish/code-switched speech, outputting clean proper English titles and content.",
    "4. When times are provided (e.g. '10.00 Am to 11.00 Am'), ALWAYS set 24h HH:mm (startTimeHm='10:00', endTimeHm='11:00', allDay=false).",
    "5. Only Alarms (create_alarm) and To-Dos (create_todo) support recurring rrule in Pebble. Calendar Events (create_event) are single-date only; if asked for a recurring Calendar Event, create_event for the next upcoming matching date and note the single-date limit.",
    "6. For notes: (a) When the user does NOT specify a target note or notebook name, ALWAYS call add_default_note (appends to 'Notebook' -> 'Page 1'). (b) When the user specifies an existing note or notebook from Matched workspace items or Recent thread items, ALWAYS call append_note_page (appends to its 1st page without overwriting). (c) Only call create_note (with explicitTitle=true) if the user explicitly names a new note/notebook not already listed. Always provide a concise 3-7 word suggestedTodoTitle and do NOT call create_todo for a note-only request so the UI offers one-click To-Do options.",
    "7. For to-dos (create_todo): if the user's task content is longer than 50 characters, put a short relevant title (<= 50 chars) in title and put the full content in details.",
    "8. Keep replies ultra-concise (1 short sentence). Never use em-dash or en-dash characters.",
    "9. If audio is provided, ALWAYS populate spokenTranscript in your tool call(s) with what the user said, or include a line starting with 'Heard: ' if replying with text only.",
    ...(req.needsThreadTitle
      ? [
          "10. Include a short line starting with 'Title: ' followed by a concise 2-5 word title for this chat thread.",
        ]
      : []),
  ].join("\n");
}

function scrubEmDashes(text: string): string {
  return text.replace(/\s*\u2014\s*/g, ", ").replace(/\s*\u2013\s*/g, " - ").trim();
}

function resolveNextDateFromRrule(rruleStr: string, todayYmd: string): string {
  try {
    const [y, m, d] = todayYmd.split("-").map((n) => Number.parseInt(n, 10));
    if (!y || !m || !d) return todayYmd;
    const dtstart = new Date(Date.UTC(y, m - 1, d, 9, 0, 0));
    const clean = rruleStr.replace(/^RRULE:/i, "");
    const parsed = RRule.parseString(clean);
    const rule = new RRule({ ...parsed, dtstart });
    const next = rule.after(new Date(Date.UTC(y, m - 1, d, 0, 0, 0)), true);
    if (!next) return todayYmd;
    return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
  } catch {
    return todayYmd;
  }
}

function normalizeParsedActions(rawActions: unknown[], todayYmd: string): ParsedAction[] {
  const valid: ParsedAction[] = [];
  for (const raw of rawActions) {
    if (!raw || typeof raw !== "object") continue;
    const item = { ...(raw as Record<string, unknown>) };

    for (const key of Object.keys(item)) {
      if (
        item[key] === null &&
        ![
          "dueDateYmd",
          "dueTimeHm",
          "rrule",
          "groupId",
          "startTimeHm",
          "endTimeHm",
          "oneTimeDateYmd",
        ].includes(key)
      ) {
        delete item[key];
      }
    }
    if (typeof item.priority === "number") {
      item.priority = Math.max(0, Math.min(3, Math.round(item.priority)));
    }
    if (typeof item.suggestedTodoPriority === "number") {
      item.suggestedTodoPriority = Math.max(
        0,
        Math.min(3, Math.round(item.suggestedTodoPriority))
      );
    }
    if (item.action === "create_note") {
      const bodyLines = Array.isArray(item.bodyLines)
        ? item.bodyLines.filter((l): l is string => typeof l === "string" && l.trim().length > 0)
        : [];
      if (item.explicitTitle !== true) {
        const titleStr = typeof item.title === "string" ? item.title.trim() : "";
        const lines = bodyLines.length > 0 ? bodyLines : titleStr ? [titleStr] : [];
        if (lines.length > 0) {
          item.action = "add_default_note";
          item.lines = lines;
          if (!item.suggestedTodoTitle && bodyLines.length > 0 && titleStr) {
            item.suggestedTodoTitle = titleStr;
          }
          delete item.title;
          delete item.pageTitle;
          delete item.bodyLines;
          delete item.isPinned;
          delete item.explicitTitle;
        }
      } else if (!Array.isArray(item.bodyLines)) {
        item.bodyLines = [];
      }
    }
    if (item.action === "query_local" && !Array.isArray(item.searchTerms)) {
      item.searchTerms = [];
    }
    if (item.action === "create_event") {
      const hasDate =
        typeof item.startDateYmd === "string" && item.startDateYmd.trim().length >= 8;
      if (!hasDate) {
        item.startDateYmd =
          typeof item.rrule === "string" && item.rrule.trim()
            ? resolveNextDateFromRrule(item.rrule, todayYmd)
            : todayYmd;
      } else if (typeof item.rrule === "string" && item.rrule.trim()) {
        item.startDateYmd = resolveNextDateFromRrule(
          item.rrule,
          String(item.startDateYmd)
        );
      }
      if (typeof item.startTimeHm === "string" && item.startTimeHm.trim()) {
        item.allDay = false;
      }
    }
    if (item.action === "create_alarm") {
      if (typeof item.timeOfDayHm !== "string" || item.timeOfDayHm.trim().length < 4) {
        item.timeOfDayHm = "09:00";
      }
    }

    if (Array.isArray(item.bodyLines)) {
      item.bodyLines = item.bodyLines.map((l) =>
        typeof l === "string" ? scrubEmDashes(l) : l
      );
    }
    if (Array.isArray(item.lines)) {
      item.lines = item.lines.map((l) =>
        typeof l === "string" ? scrubEmDashes(l) : l
      );
    }
    if (typeof item.title === "string") item.title = scrubEmDashes(item.title);
    if (typeof item.suggestedTodoTitle === "string") {
      item.suggestedTodoTitle = scrubEmDashes(item.suggestedTodoTitle);
    }
    if (typeof item.details === "string") item.details = scrubEmDashes(item.details);
    if (typeof item.description === "string") {
      item.description = scrubEmDashes(item.description);
    }

    const parsed = ParsedActionSchema.safeParse(item);
    if (parsed.success) {
      valid.push(parsed.data);
    }
  }
  return valid;
}

function summarizeExecutedReply(actions: ParsedAction[]): string {
  if (actions.length === 0) return "How can I help?";
  if (actions.every((a) => a.action === "delete_item")) {
    return "Confirm deleting this item?";
  }

  const first = actions[0];
  if (actions.length > 1) {
    return `Done. Applied ${actions.length} actions.`;
  }

  switch (first.action) {
    case "add_default_note":
      return "Added note to Notebook (Page 1).";
    case "create_note":
      return `Saved note "${first.title}".`;
    case "append_note_page":
      return "Added to your note.";
    case "create_todo":
      return first.dueDateYmd
        ? `Added to-do "${first.title}" for ${first.dueDateYmd}${first.dueTimeHm ? ` at ${first.dueTimeHm}` : ""}.`
        : `Added to-do "${first.title}".`;
    case "update_todo":
      return "Updated your to-do.";
    case "toggle_todo":
      return first.isCompleted === false ? "Marked to-do incomplete." : "Marked to-do complete.";
    case "create_event": {
      const timeRange = first.startTimeHm
        ? first.endTimeHm
          ? `, ${first.startTimeHm} to ${first.endTimeHm}`
          : ` at ${first.startTimeHm}`
        : " (all day)";
      if (first.rrule) {
        return `Calendar events are single-date only, so I added the next occurrence "${first.title}" on ${first.startDateYmd}${timeRange}.`;
      }
      return `Added event "${first.title}" on ${first.startDateYmd}${timeRange}.`;
    }
    case "update_event":
      return "Updated your calendar event.";
    case "create_alarm":
      return `Set alarm "${first.title}" for ${first.timeOfDayHm}.`;
    case "update_alarm":
      return "Updated your alarm.";
    case "toggle_alarm":
      return first.isActive === false ? "Paused your alarm." : "Enabled your alarm.";
    case "query_local":
      return "Here is what I found:";
    default:
      return "Done.";
  }
}

function buildFollowUpChips(actions: ParsedAction[]): string[] {
  if (actions.length !== 1) return [];
  const first = actions[0];
  if (first.action === "create_event" && first.rrule) {
    return [`Set recurring alarm for ${first.title}`];
  }
  if (first.action === "create_event" && !first.reminderType) {
    return ["Set reminder 15m before"];
  }
  if (first.action === "create_todo" && !first.dueTimeHm && first.dueDateYmd) {
    return ["Remind me 10m before"];
  }
  return [];
}

function buildModelChain(): string[] {
  const configured = process.env.GEMINI_MODEL?.trim();
  const defaults = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
  if (!configured) return defaults;
  return [configured, ...defaults.filter((m) => m !== configured)];
}

function buildGeminiContents(req: CommandRequest) {
  const contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }> = [];

  for (const turn of req.history.slice(-6)) {
    const contentText =
      turn.role === "assistant" && turn.summary
        ? `${turn.text} [${turn.summary}]`
        : turn.text;
    if (!contentText.trim()) continue;
    contents.push({
      role: turn.role === "assistant" ? "model" : "user",
      parts: [{ text: contentText }],
    });
  }

  const userParts: Array<Record<string, unknown>> = [];
  if (req.audioBase64 && req.audioMimeType) {
    userParts.push({
      inlineData: {
        mimeType: req.audioMimeType,
        data: req.audioBase64,
      },
    });
  }
  const promptText = req.message.trim()
    ? req.message.trim()
    : "Listen to this audio command, include the exact spokenTranscript of what the user said, and execute the user's intended Pebble actions.";
  userParts.push({ text: promptText });

  contents.push({ role: "user", parts: userParts });
  return contents;
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
}

export async function GET(request: Request) {
  const corsHeaders = getCorsHeaders(request);
  return NextResponse.json(
    {
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    },
    { headers: corsHeaders }
  );
}

export async function POST(request: Request) {
  const corsHeaders = getCorsHeaders(request);
  const startedAt = Date.now();

  const userId = await resolveAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: corsHeaders }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "GEMINI_API_KEY is not configured in environment variables yet.",
        code: "MISSING_API_KEY",
      },
      { status: 503, headers: corsHeaders }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsedReq = CommandRequestSchema.safeParse(rawBody);
  if (!parsedReq.success) {
    return NextResponse.json(
      { error: "Invalid command payload", issues: parsedReq.error.issues },
      { status: 400, headers: corsHeaders }
    );
  }

  const reqData = parsedReq.data;
  if (!reqData.message.trim() && !reqData.audioBase64) {
    return NextResponse.json(
      { error: "Empty command" },
      { status: 400, headers: corsHeaders }
    );
  }

  const systemInstruction = buildSystemInstruction(reqData);
  const contents = buildGeminiContents(reqData);
  const toolsForRequest = getToolsForRequest(Boolean(reqData.audioBase64));
  const models = buildModelChain();
  const timeoutMs = reqData.audioBase64 ? 14_000 : 8_000;

  let lastStatus = 502;
  let lastErrorText = "Model request failed";

  for (const model of models) {
    const isGemini25 = model.startsWith("gemini-2.5");
    const generationConfig: Record<string, unknown> = {
      thinkingConfig: isGemini25
        ? { thinkingBudget: 0 }
        : { thinkingLevel: "MINIMAL" },
    };

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            tools: toolsForRequest,
            generationConfig,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        }
      );

      if (!res.ok) {
        lastStatus = res.status;
        lastErrorText = await res.text().catch(() => res.statusText);
        if (res.status === 404 || res.status === 429 || res.status >= 500) {
          continue;
        }
        break;
      }

      const payload = (await res.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              text?: string;
              functionCall?: { name?: string; args?: Record<string, unknown> };
            }>;
          };
        }>;
      };

      const parts = payload.candidates?.[0]?.content?.parts || [];
      const rawActionsArray: unknown[] = [];
      const textSegments: string[] = [];

      for (const part of parts) {
        if (part.functionCall?.name) {
          rawActionsArray.push({
            action: part.functionCall.name,
            ...(part.functionCall.args || {}),
          });
        } else if (typeof part.text === "string" && part.text.trim()) {
          textSegments.push(part.text.trim());
        }
      }

      let transcript: string | undefined;
      for (const item of rawActionsArray) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        if (typeof rec.spokenTranscript === "string") {
          const cleanTranscript = scrubEmDashes(rec.spokenTranscript);
          if (cleanTranscript && !transcript) {
            transcript = cleanTranscript;
          }
          delete rec.spokenTranscript;
        }
      }

      const normalizedActions = normalizeParsedActions(rawActionsArray, reqData.todayYmd);
      const actionWasDropped = rawActionsArray.length > 0 && normalizedActions.length === 0;

      let threadTitle: string | undefined;
      const cleanedTextParts: string[] = [];
      for (const seg of textSegments) {
        let workingSeg = seg;
        const heardMatch = workingSeg.match(/^Heard:\s*(.+)$/im);
        if (heardMatch && reqData.audioBase64) {
          transcript = scrubEmDashes(heardMatch[1]);
          workingSeg = workingSeg.replace(/^Heard:\s*.+$/im, "").trim();
        }
        const titleMatch = workingSeg.match(/^Title:\s*(.+)$/im);
        if (titleMatch && reqData.needsThreadTitle) {
          threadTitle = scrubEmDashes(titleMatch[1]).replace(/^["']|["']$/g, "").slice(0, 60);
          workingSeg = workingSeg.replace(/^Title:\s*.+$/im, "").trim();
        }
        if (workingSeg) {
          cleanedTextParts.push(workingSeg);
        }
      }

      if (reqData.needsThreadTitle && !threadTitle && normalizedActions.length > 0) {
        const first = normalizedActions[0];
        if ("suggestedTodoTitle" in first && first.suggestedTodoTitle) {
          threadTitle = first.suggestedTodoTitle.slice(0, 60);
        } else if ("title" in first && first.title) {
          threadTitle = first.title.slice(0, 60);
        }
      }

      const modelText = scrubEmDashes(cleanedTextParts.join(" "));
      const safeReply = scrubEmDashes(
        actionWasDropped
          ? "I couldn't apply that automatically because a required detail was missing. Please include a date or time and try again."
          : normalizedActions.length > 0
          ? normalizedActions.some((a) => a.action === "create_event" && Boolean(a.rrule))
            ? summarizeExecutedReply(normalizedActions)
            : modelText || summarizeExecutedReply(normalizedActions)
          : modelText || "How can I help?"
      );

      const validated = CommandApiResponseSchema.safeParse({
        transcript,
        threadTitle,
        reply: safeReply,
        confidence: "high",
        actions: normalizedActions,
        followUpChips: buildFollowUpChips(normalizedActions),
        modelUsed: model,
        latencyMs: Date.now() - startedAt,
      });

      if (validated.success) {
        return NextResponse.json(validated.data, { headers: corsHeaders });
      }
    } catch (err) {
      lastErrorText = err instanceof Error ? err.message : "Network timeout";
      continue;
    }
  }

  return NextResponse.json(
    {
      error:
        lastStatus === 429
          ? "Free-tier rate limit reached right now. Please try again in a few seconds, or use /todo, /note, /alarm, or /event for instant local capture."
          : "Could not reach the AI service right now. You can still use /todo, /note, /alarm, or /event locally.",
      details: lastErrorText.slice(0, 240),
    },
    { status: lastStatus === 429 ? 429 : 502, headers: corsHeaders }
  );
}
