"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  hasError?: boolean;
  shakeKey?: number;
}

const LENGTH = 6;

export function OtpInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  shakeKey = 0,
}: OtpInputProps) {
  const refs = React.useRef<Array<HTMLInputElement | null>>([]);
  const digits = React.useMemo(() => {
    const clean = value.replace(/\D/g, "").slice(0, LENGTH);
    return Array.from({ length: LENGTH }, (_, i) => clean[i] ?? "");
  }, [value]);

  const updateValue = (nextDigits: string[]) => {
    const joined = nextDigits.join("").slice(0, LENGTH);
    onChange(joined);
    if (joined.length === LENGTH && onComplete) {
      onComplete(joined);
    }
  };

  const handleChange = (index: number, raw: string) => {
    const numeric = raw.replace(/\D/g, "");
    if (!numeric) {
      const next = [...digits];
      next[index] = "";
      updateValue(next);
      return;
    }

    // Handle autofill / multi-char input inside a single box
    if (numeric.length > 1) {
      const next = [...digits];
      for (let i = 0; i < numeric.length && index + i < LENGTH; i++) {
        next[index + i] = numeric[i];
      }
      updateValue(next);
      const focusIdx = Math.min(index + numeric.length, LENGTH - 1);
      refs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = numeric;
    updateValue(next);
    if (index < LENGTH - 1) {
      refs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (digits[index]) {
        const next = [...digits];
        next[index] = "";
        updateValue(next);
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = "";
        updateValue(next);
        refs.current[index - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === "ArrowLeft" && index > 0) {
      refs.current[index - 1]?.focus();
      e.preventDefault();
    } else if (e.key === "ArrowRight" && index < LENGTH - 1) {
      refs.current[index + 1]?.focus();
      e.preventDefault();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, LENGTH);
    if (!pasted) return;
    const next = Array.from({ length: LENGTH }, (_, i) => pasted[i] ?? "");
    updateValue(next);
    const focusIdx = Math.min(pasted.length, LENGTH - 1);
    refs.current[focusIdx]?.focus();
  };

  return (
    <div
      key={shakeKey}
      className={cn(
        "flex items-center justify-between gap-2 sm:gap-3",
        hasError && shakeKey > 0 && "animate-otp-shake"
      )}
      role="group"
      aria-label="6-digit verification code"
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            refs.current[index] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          autoComplete={index === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${index + 1} of ${LENGTH}`}
          value={digit}
          disabled={disabled}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.target.select()}
          className={cn(
            "h-13 sm:h-14 w-full min-w-0 rounded-[12px] border text-center font-mono text-[22px] font-bold tabular-nums transition-all focus:outline-none focus:ring-2 disabled:opacity-55",
            hasError
              ? "border-[#E11D48] bg-[#FFF1F2]/40 text-[#E11D48] focus:border-[#E11D48] focus:ring-[#E11D48]/15"
              : digit
              ? "border-brand bg-selected/45 text-ink focus:border-brand focus:ring-brand/20"
              : "border-hairline bg-surface text-ink focus:border-brand focus:ring-brand/20"
          )}
        />
      ))}
    </div>
  );
}
