"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, Smartphone, X } from "lucide-react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";

const links = [
  { href: "#features", label: "Features" },
  { href: "#why-pebble", label: "How it works" },
  { href: "#mobile-app", label: "Android app" },
];

export function LandingHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header className="lp-header">
      <div className="lp-container lp-header-inner">
        <PebbleLogo size={36} href="/" />
        <nav className="lp-desktop-nav" aria-label="Primary">
          {links.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}
        </nav>
        <div className="lp-header-actions">
          <Link className="lp-signin" href="/signin">Sign in</Link>
          <Link className="lp-header-cta" href="/signup">Get started</Link>
          <button type="button" className="lp-menu-toggle" aria-label={menuOpen ? "Close navigation" : "Open navigation"}
            aria-expanded={menuOpen} aria-controls="landing-menu" onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav id="landing-menu" className="lp-mobile-nav" aria-label="Mobile navigation">
          {links.map(link => <a key={link.href} href={link.href} onClick={() => setMenuOpen(false)}>
            {link.href === "#mobile-app" && <Smartphone size={17} />}{link.label}
          </a>)}
          <Link href="/signin" onClick={() => setMenuOpen(false)}>Sign in</Link>
        </nav>
      )}
    </header>
  );
}
