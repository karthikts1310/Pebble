"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlarmClock, CalendarDays, CheckSquare, FileText, Mic, Search, X } from "lucide-react";
import { rowToMeeting } from "@/lib/meetings/types";
import { noteHref } from "@/lib/routes";
import { useWorkspaceStore } from "@/store/workspace";
import { cn, formatDateByPref, formatTimeOfDay, getLocalDateKey } from "@/lib/utils";
import type { DateFormatOption, TimeFormatOption } from "@/types/database";

interface SearchHit {
  id: string;
  group: "Notes" | "Tasks" | "Events" | "Reminders" | "Meetings";
  title: string;
  subtitle: string;
  href: string;
}

export function GlobalSearchModal() {
  const open = useWorkspaceStore((s) => s.searchOpen);
  if (!open) return null;
  return <GlobalSearchDialog />;
}

function GlobalSearchDialog() {
  const router = useRouter();
  const setOpen = useWorkspaceStore((s) => s.setSearchOpen);
  const notes = useWorkspaceStore((s) => s.notes);
  const notePages = useWorkspaceStore((s) => s.notePages);
  const todos = useWorkspaceStore((s) => s.todos);
  const calendarEvents = useWorkspaceStore((s) => s.calendarEvents);
  const alarms = useWorkspaceStore((s) => s.alarms);
  const meetings = useWorkspaceStore((s) => s.meetings);
  const profile = useWorkspaceStore((s) => s.profile);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId);
  const tz = profile?.timezone || undefined;
  const dateFormat = (profile?.date_format ?? "MMM D, YYYY") as DateFormatOption;
  const timeFormat = (profile?.time_format ?? "12h") as TimeFormatOption;

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const hits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    const results: SearchHit[] = [];

    for (const note of notes) {
      const pages = notePages.filter((p) => p.note_id === note.id);
      const matchedPage = q
        ? pages.find(
            (p) =>
              p.title.toLowerCase().includes(q) ||
              p.content_text.toLowerCase().includes(q)
          )
        : pages[0];
      if (!q || note.title.toLowerCase().includes(q) || matchedPage) {
        results.push({
          id: `note:${note.id}`,
          group: "Notes",
          title: note.title.trim() || "Untitled",
          subtitle: matchedPage?.content_text?.slice(0, 72) || matchedPage?.title || "Note",
          href: noteHref(note.id),
        });
      }
      if (results.length >= 24) break;
    }

    for (const todo of todos) {
      if (!q || todo.title.toLowerCase().includes(q) || todo.details.toLowerCase().includes(q)) {
        results.push({
          id: `todo:${todo.id}`,
          group: "Tasks",
          title: todo.title,
          subtitle: todo.is_completed ? "Completed task" : "Task",
          href: `/todos?todoId=${encodeURIComponent(todo.id)}`,
        });
      }
      if (results.length >= 34) break;
    }

    for (const evt of calendarEvents) {
      if (!q || evt.title.toLowerCase().includes(q) || evt.description.toLowerCase().includes(q)) {
        const evtKey = getLocalDateKey(new Date(evt.start_at), tz);
        results.push({
          id: `event:${evt.id}`,
          group: "Events",
          title: evt.title,
          subtitle: evt.all_day
            ? `All-day · ${formatDateByPref(evt.start_at, dateFormat, tz)}`
            : formatDateByPref(evt.start_at, dateFormat, tz),
          href: `/calendar?date=${evtKey}&eventId=${encodeURIComponent(evt.id)}`,
        });
      }
      if (results.length >= 42) break;
    }

    for (const alarm of alarms) {
      if (!q || alarm.title.toLowerCase().includes(q)) {
        results.push({
          id: `alarm:${alarm.id}`,
          group: "Reminders",
          title: alarm.title,
          subtitle: formatTimeOfDay(alarm.time_of_day, timeFormat),
          href: `/alarms?alarmId=${encodeURIComponent(alarm.id)}`,
        });
      }
      if (results.length >= 48) break;
    }

    for (const row of meetings) {
      const m = rowToMeeting(row);
      const matchedSeg = q ? m.segments.find((s) => s.text.toLowerCase().includes(q)) : m.segments[0];
      if (!q || m.title.toLowerCase().includes(q) || matchedSeg) {
        results.push({
          id: `meeting:${m.id}`,
          group: "Meetings",
          title: m.title,
          subtitle: matchedSeg?.text.slice(0, 72) || formatDateByPref(m.createdAt, dateFormat, tz),
          href: `/meetings?meetingId=${encodeURIComponent(m.id)}`,
        });
      }
      if (results.length >= 56) break;
    }

    return q ? results : results.slice(0, 8);
  }, [query, notes, notePages, todos, calendarEvents, alarms, meetings, timeFormat, dateFormat, tz]);

  const navigateHit = (hit: SearchHit) => {
    setOpen(false);
    router.push(hit.href);
  };

  const groupIcon = (group: SearchHit["group"]) => {
    if (group === "Notes") return <FileText className="h-4 w-4 text-brand" />;
    if (group === "Tasks") return <CheckSquare className="h-4 w-4 text-[#12B76A]" />;
    if (group === "Events") return <CalendarDays className="h-4 w-4 text-[#0EA5E9]" />;
    if (group === "Meetings") return <Mic className="h-4 w-4 text-brand" />;
    return <AlarmClock className="h-4 w-4 text-[#F59E0B]" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#14121F]/30 backdrop-blur-[2px] px-4 pt-[calc(12vh+var(--pebble-safe-top))]"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
    >
      <div
        className="w-full max-w-[560px] overflow-hidden rounded-[18px] border border-hairline bg-surface shadow-pebble"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-hairline px-4 py-3">
          <Search className="h-4 w-4 text-ink-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIndex((i) => Math.min(i + 1, Math.max(hits.length - 1, 0)));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter" && hits[selectedIndex]) {
                e.preventDefault();
                navigateHit(hits[selectedIndex]);
              }
            }}
            placeholder="Search notes, pages, tasks, events, and reminders..."
            className="w-full bg-transparent text-[14.5px] text-ink placeholder:text-ink-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close search"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[8px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-2">
          {hits.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-[14px] font-medium text-ink">
                {query ? "No matches found" : "Your workspace is quiet"}
              </p>
              <p className="mt-1 text-[13px] text-ink-muted">
                {query
                  ? "Try a different keyword across your notes, tasks, or schedule."
                  : "Create a note, task, event, or reminder to see it here."}
              </p>
            </div>
          ) : (
            <ul className="space-y-0.5">
              {hits.map((hit, idx) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => navigateHit(hit)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors cursor-pointer",
                      idx === selectedIndex ? "bg-selected" : "hover:bg-subtle"
                    )}
                  >
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-canvas border border-hairline">
                      {groupIcon(hit.group)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-heading text-[13.5px] font-semibold text-ink">
                        {hit.title}
                      </p>
                      <p className="truncate text-[12px] text-ink-muted">{hit.subtitle}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-subtle px-2 py-0.5 text-[10.5px] font-medium text-ink-secondary">
                      {hit.group}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-hairline bg-canvas/70 px-4 py-2 text-[11.5px] text-ink-muted">
          <span>
            {activeWorkspace ? `Searching ${activeWorkspace.name} · ` : ""}↑ ↓ to navigate · Enter to open
          </span>
          <span className="font-mono">Esc</span>
        </div>
      </div>
    </div>
  );
}
