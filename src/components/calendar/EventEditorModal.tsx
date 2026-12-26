"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Clock, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { ReminderControl } from "@/components/todos/ReminderControl";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EVENT_COLOR_OPTIONS } from "@/lib/calendar";
import { extractDateAndTimeInputs, getDateInputOffset } from "@/lib/todos";
import { buildDateTimeIso, cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/workspace";
import type { CalendarEvent, ReminderType } from "@/types/database";

export interface EventEditorModalProps {
  open: boolean;
  onClose: () => void;
  event?: CalendarEvent | null;
  initialDate?: string;
}

export function EventEditorModal({
  open,
  onClose,
  event = null,
  initialDate,
}: EventEditorModalProps) {
  if (!open) return null;
  return (
    <EventEditorDialog
      key={event?.id ?? `new:${initialDate ?? "today"}`}
      event={event}
      initialDate={initialDate}
      onClose={onClose}
    />
  );
}

function addOneHour(timeStr: string): string {
  const [hhRaw, mmRaw] = timeStr.split(":");
  const hh = Number.parseInt(hhRaw ?? "9", 10) || 0;
  const mm = Number.parseInt(mmRaw ?? "0", 10) || 0;
  const nextH = Math.min(23, hh + 1);
  return `${String(nextH).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function EventEditorDialog({
  event,
  initialDate,
  onClose,
}: {
  event: CalendarEvent | null;
  initialDate?: string;
  onClose: () => void;
}) {
  const profile = useWorkspaceStore((s) => s.profile);
  const createEvent = useWorkspaceStore((s) => s.createEvent);
  const updateEvent = useWorkspaceStore((s) => s.updateEvent);
  const deleteEvent = useWorkspaceStore((s) => s.deleteEvent);

  const tz = profile?.timezone || undefined;
  const todayStr = getDateInputOffset(0, tz);

  const initialDates = useMemo(() => {
    if (event) {
      const start = extractDateAndTimeInputs(event.start_at, !event.all_day, tz);
      const end = event.end_at
        ? extractDateAndTimeInputs(event.end_at, !event.all_day, tz)
        : { date: "", time: "" };
      return {
        startDate: start.date || todayStr,
        startTime: start.time || "09:00",
        hasEnd: Boolean(event.end_at),
        endDate: end.date || start.date || todayStr,
        endTime: end.time || addOneHour(start.time || "09:00"),
      };
    }
    const baseDate = initialDate || todayStr;
    return {
      startDate: baseDate,
      startTime: "09:00",
      hasEnd: false,
      endDate: baseDate,
      endTime: "10:00",
    };
  }, [event, initialDate, todayStr, tz]);

  const [title, setTitle] = useState(event ? event.title : "");
  const [description, setDescription] = useState(event ? event.description : "");
  const [allDay, setAllDay] = useState(event ? event.all_day : false);
  const [startDate, setStartDate] = useState(initialDates.startDate);
  const [startTime, setStartTime] = useState(initialDates.startTime);
  const [hasEnd, setHasEnd] = useState(initialDates.hasEnd);
  const [endDate, setEndDate] = useState(initialDates.endDate);
  const [endTime, setEndTime] = useState(initialDates.endTime);
  const [color, setColor] = useState(event?.color || "#0EA5E9");
  const [reminderType, setReminderType] = useState<ReminderType>(
    event ? ((event.reminder_type as ReminderType) || "none") : "none"
  );
  const [offsetMins, setOffsetMins] = useState(
    event ? event.reminder_offset_mins ?? 0 : 10
  );
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const titleRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 640) {
      titleRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !confirmDeleteOpen) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, confirmDeleteOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;

    const effectiveStartDate = startDate || todayStr;
    const startAt = buildDateTimeIso(
      effectiveStartDate,
      allDay ? "09:00" : startTime || "09:00"
    );

    let endAt: string | null = null;
    if (hasEnd) {
      const effectiveEndDate =
        endDate && endDate >= effectiveStartDate ? endDate : effectiveStartDate;
      const effectiveEndTime = allDay
        ? "18:00"
        : endTime || addOneHour(startTime || "09:00");
      const candidate = buildDateTimeIso(effectiveEndDate, effectiveEndTime);
      if (candidate >= startAt) {
        endAt = candidate;
      }
    }

    const resolvedReminder: ReminderType = reminderType;
    const resolvedOffset = resolvedReminder === "none" ? 0 : offsetMins;

    if (event) {
      updateEvent(event.id, {
        title: clean,
        description: description.trim(),
        start_at: startAt,
        end_at: endAt,
        all_day: allDay,
        color,
        reminder_type: resolvedReminder,
        reminder_offset_mins: resolvedOffset,
      });
      toast.success("Event updated");
      onClose();
      return;
    }

    createEvent({
      title: clean,
      description: description.trim(),
      startAt,
      endAt,
      allDay,
      color,
      reminderType: resolvedReminder,
      reminderOffsetMins: resolvedOffset,
    });
    toast.success("Event added to calendar");
    onClose();
  };

  const handleConfirmDelete = () => {
    if (!event) return;
    deleteEvent(event.id);
    setConfirmDeleteOpen(false);
    onClose();
    toast.success(`Deleted "${event.title}"`);
  };

  const heading = event ? "Edit Event" : "New Event";

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#14121F]/35 backdrop-blur-[2px] pt-[var(--pebble-safe-top)] sm:p-4"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={heading}
      >
        <div
          className="w-full sm:max-w-[500px] max-h-[90dvh] flex flex-col rounded-t-[22px] sm:rounded-[20px] border border-hairline bg-surface shadow-pebble overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6 border-b border-hairline/70 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
                style={{ backgroundColor: `${color}1A`, color }}
              >
                <CalendarDays className="h-4 w-4" />
              </span>
              <h2 className="font-heading text-[17px] font-bold text-ink leading-tight">
                {heading}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 space-y-4">
              {/* Title */}
              <input
                ref={titleRef}
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Event title..."
                className="h-11 w-full rounded-[10px] border border-hairline bg-canvas px-3.5 text-[14.5px] font-medium text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
              />

              {/* Details (optional) */}
              <div className="space-y-1">
                <label className="block text-[11.5px] font-semibold text-ink-secondary">
                  Details (optional)
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Add location, checklist notes, or context..."
                  className="w-full resize-y min-h-[76px] max-h-[220px] rounded-[10px] border border-hairline bg-canvas px-3.5 py-2.5 text-[13.5px] text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
              </div>

              {/* All-day toggle */}
              <div className="flex items-center justify-between rounded-[12px] border border-hairline bg-canvas px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-ink-secondary" />
                  <span className="font-heading text-[13px] font-semibold text-ink">
                    All-day event
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={allDay}
                  aria-label="All-day event"
                  onClick={() => setAllDay((v) => !v)}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer",
                    allDay ? "bg-brand" : "bg-[#D9D4E8]"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform mt-0.5",
                      allDay ? "translate-x-[22px]" : "translate-x-0.5"
                    )}
                  />
                </button>
              </div>

              {/* Start Date & Time */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1 min-w-0">
                  <label className="block text-[11.5px] font-semibold text-ink-secondary">
                    {hasEnd ? "Start date" : "Date"}
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      setStartDate(next);
                      if (endDate < next) setEndDate(next);
                    }}
                    className="h-10 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                {!allDay && (
                  <div className="space-y-1 min-w-0">
                    <label className="block text-[11.5px] font-semibold text-ink-secondary">
                      Start time
                    </label>
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => {
                        const next = e.target.value;
                        setStartTime(next);
                        if (!hasEnd) setEndTime(addOneHour(next));
                      }}
                      className="h-10 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Optional End Date & Time */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-ink-secondary">
                    End {allDay ? "date" : "time"} (optional)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setHasEnd((prev) => {
                        const next = !prev;
                        if (next) {
                          if (!endDate || endDate < startDate) setEndDate(startDate);
                          if (!endTime) setEndTime(addOneHour(startTime));
                        }
                        return next;
                      });
                    }}
                    className="text-[12px] font-semibold text-brand hover:underline cursor-pointer"
                  >
                    {hasEnd ? "Remove end" : "+ Add end"}
                  </button>
                </div>

                {hasEnd && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <label className="block text-[11.5px] font-semibold text-ink-secondary">
                        End date
                      </label>
                      <input
                        type="date"
                        min={startDate}
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="h-10 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                      />
                    </div>
                    {!allDay && (
                      <div className="space-y-1 min-w-0">
                        <label className="block text-[11.5px] font-semibold text-ink-secondary">
                          End time
                        </label>
                        <input
                          type="time"
                          value={endTime}
                          onChange={(e) => setEndTime(e.target.value)}
                          className="h-10 w-full min-w-0 rounded-[10px] border border-hairline bg-surface px-3 text-[13.5px] text-ink focus:border-brand focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Color Swatches */}
              <div className="space-y-1.5">
                <span className="block text-[11.5px] font-semibold text-ink-secondary">
                  Color tag
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {EVENT_COLOR_OPTIONS.map((opt) => {
                    const selected = color.toUpperCase() === opt.hex.toUpperCase();
                    return (
                      <button
                        key={opt.hex}
                        type="button"
                        onClick={() => setColor(opt.hex)}
                        title={opt.label}
                        aria-label={`Color ${opt.label}`}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-all cursor-pointer",
                          selected
                            ? "shadow-xs ring-2 ring-offset-1"
                            : "border-hairline bg-canvas text-ink-secondary hover:text-ink"
                        )}
                        style={
                          selected
                            ? {
                                backgroundColor: opt.bg,
                                color: opt.text,
                                borderColor: opt.border,
                              }
                            : undefined
                        }
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: opt.hex }}
                        />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reminder */}
              <ReminderControl
                reminderType={reminderType}
                offsetMins={offsetMins}
                dateStr={startDate}
                timeStr={allDay ? "" : startTime}
                context="event"
                onChangeType={setReminderType}
                onChangeOffset={setOffsetMins}
              />
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-2 px-5 py-3.5 sm:px-6 border-t border-hairline bg-surface shrink-0 pb-[max(0.875rem,var(--pebble-safe-bottom))]">
              <div>
                {event && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="text-[#E11D48] hover:bg-[#FFF1F2] hover:text-[#E11D48]"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!title.trim()}>
                  {event ? "Save Changes" : "Save Event"}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete this event?"
        description={
          event
            ? `"${event.title}" will be removed from your Pebble calendar.`
            : ""
        }
        confirmLabel="Delete event"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
