"use client";

import { useState } from "react";
import { Repeat } from "lucide-react";
import {
  buildCustomRrule,
  parseRruleParts,
  RRULE_WEEKDAYS,
  type RecurrenceFreq,
} from "@/lib/todos";
import { cn, describeRrule } from "@/lib/utils";

interface RecurrenceControlProps {
  value: string | null;
  onChange: (rrule: string | null) => void;
  ariaLabel?: string;
}

const PRESETS: Array<{ key: string; label: string; rrule: string | null }> = [
  { key: "none", label: "Does not repeat", rrule: null },
  { key: "daily", label: "Daily", rrule: "FREQ=DAILY" },
  { key: "weekdays", label: "Weekdays (Mon–Fri)", rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR" },
  { key: "weekly", label: "Weekly", rrule: "FREQ=WEEKLY" },
  { key: "monthly", label: "Monthly", rrule: "FREQ=MONTHLY" },
  { key: "yearly", label: "Yearly", rrule: "FREQ=YEARLY" },
  { key: "custom", label: "Custom frequency…", rrule: "__CUSTOM__" },
];

function detectPresetKey(value: string | null): string {
  if (!value) return "none";
  const upper = value.toUpperCase().replace(/^RRULE:/, "");
  const match = PRESETS.find((p) => p.rrule && p.rrule === upper);
  return match ? match.key : "custom";
}

export function RecurrenceControl({
  value,
  onChange,
  ariaLabel = "Recurrence schedule",
}: RecurrenceControlProps) {
  const [customExpanded, setCustomExpanded] = useState(
    () => detectPresetKey(value) === "custom"
  );
  const presetKey = customExpanded ? "custom" : detectPresetKey(value);
  const parts = parseRruleParts(value);

  const handlePresetChange = (nextKey: string) => {
    if (nextKey === "custom") {
      setCustomExpanded(true);
      if (!value) {
        onChange(buildCustomRrule({ freq: "DAILY", interval: 2 }));
      }
      return;
    }
    setCustomExpanded(false);
    const found = PRESETS.find((p) => p.key === nextKey);
    onChange(found?.rrule ?? null);
  };

  const updateCustom = (patch: Partial<{ freq: RecurrenceFreq; interval: number; weekdays: string[] }>) => {
    const nextFreq = patch.freq ?? parts.freq;
    const nextInterval = patch.interval ?? parts.interval;
    const nextWeekdays =
      nextFreq === "WEEKLY"
        ? patch.weekdays ?? (parts.weekdays.length ? parts.weekdays : ["MO"])
        : [];
    onChange(
      buildCustomRrule({
        freq: nextFreq,
        interval: nextInterval,
        weekdays: nextWeekdays,
      })
    );
  };

  const toggleWeekday = (code: string) => {
    const exists = parts.weekdays.includes(code);
    const next = exists
      ? parts.weekdays.filter((w) => w !== code)
      : [...parts.weekdays, code];
    updateCustom({ weekdays: next.length > 0 ? next : [code] });
  };

  return (
    <div className="space-y-2 rounded-[12px] border border-hairline bg-canvas p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-heading text-[12px] font-semibold text-ink-secondary">
          <Repeat className="h-3.5 w-3.5 text-brand" />
          Repeat
        </span>
        {value && (
          <span className="text-[11px] font-medium text-brand truncate max-w-[200px]">
            {describeRrule(value)}
          </span>
        )}
      </div>

      <select
        value={presetKey}
        onChange={(e) => handlePresetChange(e.target.value)}
        aria-label={ariaLabel}
        className="h-9 w-full rounded-[9px] border border-hairline bg-surface px-3 text-[13px] text-ink focus:border-brand focus:outline-none"
      >
        {PRESETS.map((p) => (
          <option key={p.key} value={p.key}>
            {p.label}
          </option>
        ))}
      </select>

      {presetKey === "custom" && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-medium text-ink-secondary shrink-0">
              Every
            </span>
            <input
              type="number"
              min={1}
              max={365}
              value={parts.interval}
              onChange={(e) =>
                updateCustom({
                  interval: Math.max(1, Number.parseInt(e.target.value || "1", 10)),
                })
              }
              aria-label="Recurrence interval"
              className="h-9 w-20 rounded-[9px] border border-hairline bg-surface px-2.5 text-center font-mono text-[13px] text-ink focus:border-brand focus:outline-none"
            />
            <select
              value={parts.freq}
              onChange={(e) => updateCustom({ freq: e.target.value as RecurrenceFreq })}
              aria-label="Recurrence unit"
              className="h-9 flex-1 min-w-0 rounded-[9px] border border-hairline bg-surface px-2.5 text-[13px] text-ink focus:border-brand focus:outline-none"
            >
              <option value="DAILY">{parts.interval === 1 ? "day" : "days"}</option>
              <option value="WEEKLY">{parts.interval === 1 ? "week" : "weeks"}</option>
              <option value="MONTHLY">{parts.interval === 1 ? "month" : "months"}</option>
              <option value="YEARLY">{parts.interval === 1 ? "year" : "years"}</option>
            </select>
          </div>

          {parts.freq === "WEEKLY" && (
            <div className="flex flex-wrap items-center gap-1">
              {RRULE_WEEKDAYS.map((wd) => {
                const active = parts.weekdays.includes(wd.code);
                return (
                  <button
                    key={wd.code}
                    type="button"
                    onClick={() => toggleWeekday(wd.code)}
                    title={wd.full}
                    className={cn(
                      "inline-flex h-8 w-8 items-center justify-center rounded-full border font-heading text-[11.5px] font-semibold transition-colors cursor-pointer",
                      active
                        ? "border-brand bg-brand text-white"
                        : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
                    )}
                  >
                    {wd.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
