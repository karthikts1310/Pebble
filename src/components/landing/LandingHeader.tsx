"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";

export function LandingHeader() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-canvas/85 backdrop-blur-md pt-[var(--pebble-safe-top)]">
      <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between px-4 sm:px-6">
        <PebbleLogo size={32} href="/" />

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          <a
            href="#features"
            className="text-[14px] font-medium text-ink-secondary hover:text-ink transition-colors"
          >
            Features
          </a>
          <a
            href="#mobile-app"
            className="text-[14px] font-medium text-ink-secondary hover:text-ink transition-colors"
          >
            Android App
          </a>
          <a
            href="#why-pebble"
            className="text-[14px] font-medium text-ink-secondary hover:text-ink transition-colors"
          >
            About
          </a>
        </nav>

        <div className="hidden md:flex items-center gap-2.5">
          <Link
            href="/signin"
            className="inline-flex h-9 items-center justify-center rounded-[10px] border border-hairline bg-surface px-4 font-heading text-[13.5px] font-semibold text-ink transition-colors hover:border-border-strong hover:bg-subtle"
          >
            Sign In
          </Link>
          <Link
            href="/signup"
            className="inline-flex h-9 items-center justify-center rounded-[10px] bg-brand px-4 font-heading text-[13.5px] font-semibold text-white shadow-[0_2px_8px_-2px_rgba(88,12,241,0.4)] transition-colors hover:bg-brand-hover"
          >
            Get Started
          </Link>
        </div>

        {/* Mobile Controls */}
        <div className="flex md:hidden items-center gap-2">
          <Link
            href="/signup"
            className="inline-flex h-9 items-center justify-center rounded-[10px] bg-brand px-3.5 font-heading text-[13px] font-semibold text-white transition-colors hover:bg-brand-hover"
          >
            Get Started
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-hairline bg-surface text-ink hover:bg-subtle transition-colors"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown */}
      {menuOpen && (
        <div className="md:hidden border-t border-hairline bg-surface px-4 py-4 shadow-soft">
          <div className="flex flex-col gap-1">
            <a
              href="#features"
              onClick={() => setMenuOpen(false)}
              className="flex h-11 items-center rounded-[10px] px-3 text-[15px] font-medium text-ink hover:bg-subtle"
            >
              Features
            </a>
            <a
              href="#mobile-app"
              onClick={() => setMenuOpen(false)}
              className="flex h-11 items-center rounded-[10px] px-3 text-[15px] font-medium text-ink hover:bg-subtle"
            >
              Android App
            </a>
            <a
              href="#why-pebble"
              onClick={() => setMenuOpen(false)}
              className="flex h-11 items-center rounded-[10px] px-3 text-[15px] font-medium text-ink hover:bg-subtle"
            >
              About
            </a>
            <div className="my-2 border-t border-hairline" />
            <Link
              href="/signin"
              onClick={() => setMenuOpen(false)}
              className="flex h-11 items-center justify-center rounded-[10px] border border-hairline bg-surface font-heading text-[14px] font-semibold text-ink hover:bg-subtle"
            >
              Sign In
            </Link>
            <Link
              href="/signup"
              onClick={() => setMenuOpen(false)}
              className="mt-1.5 flex h-11 items-center justify-center rounded-[10px] bg-brand font-heading text-[14px] font-semibold text-white hover:bg-brand-hover"
            >
              Get Started
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
