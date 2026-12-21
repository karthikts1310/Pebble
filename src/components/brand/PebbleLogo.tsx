import Link from "next/link";
import { cn } from "@/lib/utils";

interface PebbleLogoProps {
  size?: number;
  showText?: boolean;
  href?: string | null;
  className?: string;
  textClassName?: string;
}

export function PebbleLogo({
  size = 32,
  showText = true,
  href = null,
  className,
  textClassName,
}: PebbleLogoProps) {
  const content = (
    <span className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/icons/pebble-logo.png"
        alt="Pebble"
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="shrink-0 object-contain"
      />
      {showText && (
        <span
          className={cn(
            "font-heading text-[18px] font-bold tracking-[-0.025em] text-ink",
            textClassName
          )}
        >
          Pebble
        </span>
      )}
    </span>
  );

  if (href) {
    return (
      <Link href={href} className="inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-lg">
        {content}
      </Link>
    );
  }
  return content;
}
