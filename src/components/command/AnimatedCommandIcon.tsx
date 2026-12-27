"use client";

import { motion, AnimatePresence } from "framer-motion";
import type { CommandOrbState } from "@/lib/ai/types";
import { cn } from "@/lib/utils";

interface AnimatedCommandIconProps {
  state?: CommandOrbState;
  size?: number;
  variant?: "fab" | "surface";
  className?: string;
}

export function AnimatedCommandIcon({
  state = "idle",
  size = 26,
  variant = "surface",
  className,
}: AnimatedCommandIconProps) {
  const isFab = variant === "fab";
  const primaryColor = isFab ? "#FFFFFF" : "#580CF1";
  const secondaryColor = isFab ? "rgba(255,255,255,0.72)" : "#9B1BFB";
  const successColor = isFab ? "#FFFFFF" : "#12B76A";
  const warningColor = isFab ? "#FEF3C7" : "#F59E0B";
  const dangerColor = isFab ? "#FFE4E6" : "#E11D48";

  const activeStroke =
    state === "done"
      ? successColor
      : state === "offline"
      ? warningColor
      : state === "error"
      ? dangerColor
      : primaryColor;

  return (
    <span
      className={cn("relative inline-flex items-center justify-center shrink-0", className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {/* Ambient pulse ring for listening / thinking / acting */}
      <AnimatePresence>
        {(state === "listening" || state === "thinking" || state === "acting") && (
          <motion.span
            key={`ring-${state}`}
            initial={{ scale: 0.85, opacity: 0.55 }}
            animate={{
              scale: state === "listening" ? [0.95, 1.48] : [0.92, 1.32],
              opacity: state === "listening" ? [0.5, 0] : [0.35, 0],
            }}
            exit={{ opacity: 0 }}
            transition={{
              duration: state === "listening" ? 1.15 : 0.9,
              repeat: Infinity,
              ease: "easeOut",
            }}
            className="absolute inset-0 rounded-full"
            style={{
              border: `2px solid ${activeStroke}`,
            }}
          />
        )}
      </AnimatePresence>

      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        animate={
          state === "acting"
            ? { scale: [1, 1.16, 0.95, 1] }
            : state === "error"
            ? { x: [0, -2.5, 2.5, -2, 0] }
            : state === "idle"
            ? { scale: [1, 1.03, 1] }
            : { scale: 1 }
        }
        transition={
          state === "idle"
            ? { duration: 3.2, repeat: Infinity, ease: "easeInOut" }
            : { duration: 0.38, ease: "easeOut" }
        }
      >
        {/* Outer rotating orbital ring when thinking */}
        {state === "thinking" && (
          <motion.circle
            cx="16"
            cy="16"
            r="13"
            stroke={secondaryColor}
            strokeWidth="1.75"
            strokeDasharray="16 10 5 10"
            strokeLinecap="round"
            animate={{ rotate: 360 }}
            transition={{ duration: 1.15, repeat: Infinity, ease: "linear" }}
            style={{ transformOrigin: "16px 16px" }}
          />
        )}

        {/* Pebble squircle frame */}
        <motion.rect
          x="5.5"
          y="5.5"
          width="21"
          height="21"
          rx="7.5"
          stroke={activeStroke}
          strokeWidth="1.8"
          fill={isFab ? "rgba(255,255,255,0.12)" : "rgba(88,12,241,0.06)"}
          animate={
            state === "thinking"
              ? { rotate: [0, 90], scale: [0.92, 0.86, 0.92] }
              : { rotate: 0, scale: 1 }
          }
          transition={
            state === "thinking"
              ? { duration: 1.6, repeat: Infinity, ease: "easeInOut" }
              : { duration: 0.25 }
          }
          style={{ transformOrigin: "16px 16px" }}
        />

        {/* Center morphing glyph by state */}
        {state === "listening" ? (
          <g>
            {[
              { x: 11.2, heights: [6, 13, 7] },
              { x: 16, heights: [12, 6, 14] },
              { x: 20.8, heights: [7, 12, 6] },
            ].map((bar, idx) => (
              <motion.line
                key={bar.x}
                x1={bar.x}
                x2={bar.x}
                y1={16}
                y2={16}
                stroke={activeStroke}
                strokeWidth="2.3"
                strokeLinecap="round"
                animate={{
                  y1: bar.heights.map((h) => 16 - h / 2),
                  y2: bar.heights.map((h) => 16 + h / 2),
                }}
                transition={{
                  duration: 0.72,
                  delay: idx * 0.12,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
              />
            ))}
          </g>
        ) : state === "done" ? (
          <motion.path
            d="M11.2 16.4L14.5 19.6L21 12.6"
            stroke={successColor}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0.4 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.26, ease: "easeOut" }}
          />
        ) : state === "offline" ? (
          <path
            d="M11 16H21"
            stroke={warningColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray="2 3"
          />
        ) : (
          /* Core 4-point tactile spark inside pebble frame */
          <motion.path
            d="M16 10.2C16.5 13.4 18.6 15.5 21.8 16C18.6 16.5 16.5 18.6 16 21.8C15.5 18.6 13.4 16.5 10.2 16C13.4 15.5 15.5 13.4 16 10.2Z"
            fill={activeStroke}
            animate={
              state === "thinking"
                ? { scale: [0.85, 1.12, 0.85], rotate: [0, 45, 90] }
                : state === "acting"
                ? { scale: [1, 1.25, 1] }
                : { scale: [1, 1.06, 1] }
            }
            transition={{
              duration: state === "thinking" ? 1 : 2.6,
              repeat: Infinity,
              ease: "easeInOut",
            }}
            style={{ transformOrigin: "16px 16px" }}
          />
        )}

        {/* Peeled pebble corner accent dot */}
        <motion.circle
          cx="23.5"
          cy="8.5"
          r="2"
          fill={state === "done" ? successColor : secondaryColor}
          animate={
            state === "idle"
              ? { opacity: [0.55, 1, 0.55], scale: [0.9, 1.1, 0.9] }
              : { opacity: 1, scale: 1 }
          }
          transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          style={{ transformOrigin: "23.5px 8.5px" }}
        />
      </motion.svg>
    </span>
  );
}
