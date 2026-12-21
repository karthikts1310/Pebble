"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "gradient" | "secondary" | "ghost" | "danger" | "soft";
  size?: "sm" | "md" | "lg" | "icon";
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      loading = false,
      disabled,
      children,
      type = "button",
      ...props
    },
    ref
  ) => {
    const variantStyles: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary:
        "bg-brand text-white hover:bg-brand-hover active:bg-brand-hover border border-transparent shadow-[0_1px_2px_rgba(65,7,227,0.18)]",
      gradient:
        "bg-brand-gradient text-white hover:opacity-[0.94] active:opacity-[0.9] border border-transparent shadow-pebble",
      secondary:
        "bg-surface text-ink hover:bg-subtle active:bg-selected border border-hairline hover:border-border-strong",
      soft:
        "bg-selected text-brand hover:bg-[#E1D4FD] active:bg-[#D5C3FC] border border-transparent",
      ghost:
        "bg-transparent text-ink-secondary hover:bg-subtle hover:text-ink border border-transparent",
      danger:
        "bg-[#E11D48] text-white hover:bg-[#BE123C] border border-transparent",
    };

    const sizeStyles: Record<NonNullable<ButtonProps["size"]>, string> = {
      sm: "h-9 px-3.5 text-[13px] rounded-[9px] gap-1.5",
      md: "h-10 px-4 text-[14px] rounded-[10px] gap-2",
      lg: "h-11 px-6 text-[15px] rounded-[11px] gap-2",
      icon: "h-10 w-10 rounded-[10px] p-0 justify-center",
    };

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={cn(
          "inline-flex items-center justify-center font-heading font-semibold transition-all duration-150 cursor-pointer select-none whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus-visible:ring-offset-1 disabled:opacity-55 disabled:cursor-not-allowed",
          variantStyles[variant],
          sizeStyles[size],
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
