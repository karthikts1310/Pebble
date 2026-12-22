"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Palette } from "lucide-react";
import { NOTE_COLOR_PRESETS, NOTE_ICON_PRESETS } from "@/lib/notes";
import { cn } from "@/lib/utils";

interface NoteStylePickerProps {
  icon: string | null;
  color: string;
  onChange: (patch: { icon?: string | null; color?: string }) => void;
}

export function NoteStylePicker({ icon, color, onChange }: NoteStylePickerProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    if (open) document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const accent = color || "#580CF1";

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Choose note icon and color"
        title="Choose note icon & color"
        className="group relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-hairline transition-all hover:border-border-strong hover:scale-[1.03] cursor-pointer"
        style={{ backgroundColor: `${accent}14`, color: accent }}
      >
        {icon ? (
          <span className="text-[22px] leading-none">{icon}</span>
        ) : (
          <FileText className="h-5 w-5" />
        )}
        <span
          aria-hidden="true"
          className="absolute -bottom-1 -right-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-hairline bg-white text-ink-secondary shadow-xs group-hover:text-brand"
        >
          <Palette className="h-2.5 w-2.5" />
        </span>
      </button>

      {open && (
        <div className="absolute left-0 top-[calc(100%+10px)] z-40 w-[268px] rounded-[16px] border border-hairline bg-surface p-3.5 shadow-pebble space-y-3.5">
          <div>
            <p className="font-heading text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-2">
              Note Color
            </p>
            <div className="flex items-center justify-between gap-1.5">
              {NOTE_COLOR_PRESETS.map((c) => {
                const selected = accent.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={c.name}
                    title={c.name}
                    onClick={() => onChange({ color: c.hex })}
                    className={cn(
                      "h-7 w-7 rounded-full transition-transform cursor-pointer hover:scale-110",
                      selected && "ring-2 ring-offset-2 ring-ink/35 scale-105"
                    )}
                    style={{ backgroundColor: c.hex }}
                  />
                );
              })}
            </div>
          </div>

          <div className="border-t border-hairline pt-3">
            <p className="font-heading text-[11px] font-bold uppercase tracking-wider text-ink-muted mb-2">
              Note Icon
            </p>
            <div className="grid grid-cols-6 gap-1.5">
              {NOTE_ICON_PRESETS.map((preset) => {
                const active = (icon || "") === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    title={preset.label}
                    aria-label={preset.label}
                    onClick={() => {
                      onChange({ icon: preset.value || null });
                      setOpen(false);
                    }}
                    className={cn(
                      "inline-flex h-8 w-8 items-center justify-center rounded-[8px] border text-[16px] transition-colors cursor-pointer",
                      active
                        ? "border-brand-tint-mid bg-selected"
                        : "border-transparent hover:bg-subtle"
                    )}
                  >
                    {preset.value ? (
                      preset.value
                    ) : (
                      <FileText className="h-4 w-4 text-ink-secondary" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
