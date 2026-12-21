"use client";

import { useState } from "react";
import { Check, Eye, EyeOff } from "lucide-react";
import { checkPasswordRequirements, cn } from "@/lib/utils";

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  error?: string;
  showRequirements?: boolean;
  disabled?: boolean;
}

export function PasswordField({
  id,
  label,
  value,
  onChange,
  placeholder = "Enter password",
  autoComplete = "current-password",
  error,
  showRequirements = false,
  disabled = false,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const reqs = checkPasswordRequirements(value);

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block font-heading text-[13px] font-semibold text-ink"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          className={cn(
            "h-11 w-full rounded-[10px] border bg-surface px-3.5 pr-11 text-[14.5px] text-ink placeholder:text-ink-muted transition-colors focus:outline-none focus:ring-2 disabled:opacity-60",
            error
              ? "border-[#E11D48] focus:border-[#E11D48] focus:ring-[#E11D48]/15"
              : "border-hairline focus:border-brand focus:ring-brand/15"
          )}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted hover:bg-subtle hover:text-ink transition-colors"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {error && <p className="text-[12.5px] font-medium text-[#E11D48]">{error}</p>}

      {showRequirements && (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1" aria-label="Password requirements">
          {[
            { ok: reqs.minLength, label: "8+ characters" },
            { ok: reqs.uppercase, label: "1 uppercase letter" },
            { ok: reqs.lowercase, label: "1 lowercase letter" },
            { ok: reqs.number, label: "1 number" },
          ].map((item) => (
            <li
              key={item.label}
              className={cn(
                "flex items-center gap-1.5 text-[12px] transition-colors",
                item.ok ? "text-[#12B76A] font-medium" : "text-ink-muted"
              )}
            >
              <span
                className={cn(
                  "inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border transition-colors",
                  item.ok
                    ? "border-[#12B76A] bg-[#12B76A] text-white"
                    : "border-border-strong bg-surface"
                )}
              >
                {item.ok && <Check className="h-2.5 w-2.5 stroke-[3]" />}
              </span>
              {item.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
