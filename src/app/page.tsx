import Link from "next/link";
import { AlarmClock, ArrowRight, CalendarDays, CheckSquare, FileText, Search, Smartphone, Sparkles, Mic, ListChecks, Layers } from "lucide-react";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingAuthGate } from "@/components/landing/LandingAuthGate";
import { LandingPreview } from "@/components/landing/LandingPreview";
import { AndroidDownloadButton } from "@/components/landing/AndroidDownloadButton";
import { PebbleLogo } from "@/components/brand/PebbleLogo";
import { MobileWelcome } from "@/components/landing/MobileWelcome";
import { ANDROID_APK_DOWNLOAD_URL } from "@/lib/app-release";
import "./landing.css";

const features = [
  { icon: Layers, title: "Personal & Work workspaces", text: "Create up to three workspaces for separate notes, tasks, events and reminders. Switch between them quickly from Home.", color: "violet" },
  { icon: FileText, title: "Notes & pages", text: "Write rich, multi-page notes with formatting and checklists. Turn a note item into a task.", color: "violet" },
  { icon: CheckSquare, title: "Smart to-dos", text: "Group tasks, set priorities and due dates, and repeat the things you do regularly.", color: "green" },
  { icon: CalendarDays, title: "Calendar", text: "See events, due tasks and alarms together in a monthly view and daily agenda.", color: "blue" },
  { icon: AlarmClock, title: "Alarms & reminders", text: "Set recurring alarms, choose reminder alerts and snooze when you need more time.", color: "amber" },
  { icon: Sparkles, title: "Pebble Command", text: "Get quick help creating notes, to-dos, events and alarms with optional voice or text commands.", color: "violet" },
  { icon: Search, title: "Instant search", text: "Find what you need across your workspace with quick search and the Ctrl+K shortcut.", color: "rose" },
];

export default function LandingPage() {
  if (process.env.NEXT_PUBLIC_CAPACITOR === "1") {
    return <LandingAuthGate><MobileWelcome /></LandingAuthGate>;
  }

  return (
    <LandingAuthGate>
      <div className="lp-root">
        <LandingHeader />
        <main>
          <section className="lp-hero">
            <div className="lp-container lp-hero-grid">
              <div className="lp-hero-copy">
                <h1 className="lp-brand-heading"><PebbleLogo size={76} textClassName="lp-brand-name" /></h1>
                <div className="lp-ai-label"><Sparkles size={17} /> Quick AI assistance</div>
                <p>Organize your notes, to-dos, events and reminders in one calm workspace. When you need a hand, Pebble’s AI offers quick assistance through voice or text.</p>
                <div className="lp-actions">
                  <Link className="lp-primary" href="/signup">Get started <ArrowRight size={19} /></Link>
                  <a className="lp-secondary" href="#mobile-app"><Smartphone size={19} /> Get the Android app</a>
                </div>

              </div>
              <LandingPreview />
            </div>
          </section>

          <section id="features" className="lp-section lp-features">
            <div className="lp-container">
              <div className="lp-section-head">
                <div><div className="lp-kicker">EXPLORE PEBBLE</div><h2>Everything in its right place.</h2></div>
                <p>From a quick thought to a scheduled reminder, use the tools that fit your day.</p>
              </div>
              <div className="lp-feature-grid">
                {features.map(({ icon: Icon, title, text, color }, index) => (
                  <article className="lp-feature" key={title}>
                    <div className="lp-feature-top"><span className={`lp-icon ${color}`}><Icon size={23} /></span><span className="lp-number">0{index + 1}</span></div>
                    <h3>{title}</h3><p>{text}</p>
                  </article>
                ))}
              </div>
            </div>
          </section>

          <section id="why-pebble" className="lp-section">
            <div className="lp-container lp-flow">
              <div><div className="lp-kicker">CONNECTED WORKFLOWS</div><h2>Capture it. Plan it. Do it.</h2><p>Choose a Personal or Work workspace, then capture and organize your ideas there. Pebble Command works with your active workspace.</p></div>
              <div className="lp-steps">
                <div><span className="lp-icon violet"><Mic size={21} /></span><strong>Capture</strong><p>Write a note or use a voice command.</p></div>
                <div><span className="lp-icon blue"><ListChecks size={21} /></span><strong>Organize</strong><p>Promote a note item to a task with a due date.</p></div>
                <div><span className="lp-icon amber"><AlarmClock size={21} /></span><strong>Follow through</strong><p>Set a reminder and see it on your calendar.</p></div>
              </div>
            </div>
          </section>

          <section id="mobile-app" className="lp-section lp-mobile-section">
            <div className="lp-container">
              <div className="lp-mobile-panel">
                <div>
                  <div className="lp-kicker">PEBBLE FOR ANDROID</div>
                  <h2>Your workspace, wherever you go.</h2>
                  <p>Keep capturing notes, checking tasks and managing reminders on Android. Work offline and sync changes when you reconnect.</p>
                  <AndroidDownloadButton variant="primary" label="Download Android APK" />
                  <span className="lp-download-note">{ANDROID_APK_DOWNLOAD_URL ? "Android · APK installation" : ""}</span>
                </div>
                <LandingPreview mobile />
              </div>
            </div>
          </section>

          <section className="lp-end lp-container">
            <div><div className="lp-kicker">GET STARTED</div><h2>Ready to organize your day?</h2></div>
            <Link className="lp-primary" href="/signup">Create your workspace <ArrowRight size={19} /></Link>
          </section>
        </main>
        <footer className="lp-footer"><div className="lp-container">
          <PebbleLogo size={30} href="/" />
          <span>Pebble by TrexaSoft</span>
          <div><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></div>
        </div></footer>
      </div>
    </LandingAuthGate>
  );
}
