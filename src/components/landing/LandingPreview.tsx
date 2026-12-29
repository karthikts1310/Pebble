"use client";

import { useEffect, useRef, useState } from "react";
import { AlarmClock, ArrowRight, CalendarDays, Check, CheckCircle2, CheckSquare, ChevronDown, FileText, Home, Plus, Search, Settings, Sparkles, Sun } from "lucide-react";
import { PebbleLogo } from "@/components/brand/PebbleLogo";

const navigation = [
  { label: "Home", icon: Home },
  { label: "Notes", icon: FileText },
  { label: "To-Do", icon: CheckSquare },
  { label: "Calendar", icon: CalendarDays },
  { label: "Alarms", icon: AlarmClock },
];
const stats = [
  { label: "Tasks", count: "03", icon: CheckSquare, color: "#580CF1", bg: "#ECE5FE" },
  { label: "Completed", count: "01", icon: CheckCircle2, color: "#12B76A", bg: "#ECFDF3" },
  { label: "Events", count: "02", icon: CalendarDays, color: "#0EA5E9", bg: "#F0F9FF" },
  { label: "Reminders", count: "01", icon: AlarmClock, color: "#F59E0B", bg: "#FFFBEB" },
];

function WorkspaceHome({ mobile }: { mobile: boolean }) {
  return (
    <div className="lp-ws">
      {!mobile && <aside className="lp-ws-sidebar">
        <PebbleLogo size={28} textClassName="text-[17px]" />
        <div className="lp-ws-nav">
          {navigation.map(({ label, icon: Icon }, i) => <div key={label} className={i === 0 ? "active" : ""}><Icon size={18} />{label}</div>)}
        </div>
        <div className="lp-ws-notes"><span><ChevronDown size={14} /> NOTES</span><p><i /> Project ideas</p></div>
        <div className="lp-ws-settings"><Settings size={16} /> Settings</div>
      </aside>}
      <div className="lp-ws-main">
        <div className="lp-ws-header">
          <div>{mobile && <PebbleLogo size={26} showText={false} />}<strong>Home</strong></div>
          <div>{mobile ? <Search size={18} /> : <><span className="lp-ws-search"><Search size={14} /> Search workspace...</span><Plus size={18} /></>}<span className="lp-ws-avatar">A</span></div>
        </div>
        <div className="lp-ws-content">
          <div className="lp-ws-greeting"><div><h3>Good morning, Alex!</h3><p>Here&apos;s what&apos;s happening with your day.</p></div>{!mobile && <span><Sun size={15} /> Monday, June 15</span>}</div>
          <div className="lp-ws-capture">
            <div className="lp-ws-input"><span><Sparkles size={17} /></span><p>What would you like to remember?</p></div>
            <div className="lp-ws-chips">
              {[{ label: "Note", icon: FileText }, { label: "To-Do", icon: CheckSquare }, { label: "Event", icon: CalendarDays }, { label: "Reminder", icon: AlarmClock }].map(({ label, icon: Icon }) => <span key={label}><Plus size={11} /><Icon size={13} />{label}</span>)}
            </div>
          </div>
          <div className="lp-ws-stats">
            {stats.map(({ label, count, icon: Icon, color, bg }) => <div key={label}><span>{label}<strong>{count}</strong></span><i style={{ color, background: bg }}><Icon size={20} /></i></div>)}
          </div>
          <div className="lp-ws-panels">
            <section><h4>Today&apos;s Tasks <span>+ Add</span></h4>
              {["Review project brief", "Send meeting notes", "Plan the week"].map((task, i) => <div className="lp-ws-task" key={task}><span className={i === 2 ? "complete" : ""}>{i === 2 && <Check size={12} />}</span>{task}</div>)}
            </section>
            <section><h4>Upcoming Schedule <ArrowRight size={15} /></h4>
              <div className="lp-ws-schedule"><small>10:30 AM</small><i /> Team check-in</div>
              <div className="lp-ws-schedule"><small>02:00 PM</small><i /> Focus time</div>
            </section>
            <section className="lp-ws-reminders"><h4>Reminders <ArrowRight size={15} /></h4><div className="lp-ws-schedule"><small>04:00 PM</small><i /> Review reminder</div></section>
            <section className="lp-ws-recent"><h4>Recent Notes <span>+ New</span></h4><div className="lp-ws-note"><FileText size={17} /> Project ideas</div></section>
          </div>
        </div>
        {mobile && <div className="lp-ws-bottom">{navigation.map(({ label, icon: Icon }, i) => <div key={label} className={i === 0 ? "active" : ""}><span><Icon size={18} /></span>{label}</div>)}</div>}
      </div>
    </div>
  );
}

export function LandingPreview({ mobile = false }: { mobile?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const width = mobile ? 390 : 900;
  const height = mobile ? 844 : 560;
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [width]);
  return (
    <div className={mobile ? "lp-device" : "lp-desktop-preview"} role="img" aria-label={mobile ? "Pebble Android home screen preview" : "Pebble workspace home screen preview"}>
      <div className="lp-screen" ref={host} style={{ aspectRatio: `${width} / ${height}` }}>
        <div className="lp-screen-inner" aria-hidden="true" style={{ width, height, transform: `scale(${scale})`, visibility: scale ? "visible" : "hidden" }}>
          <WorkspaceHome mobile={mobile} />
        </div>
      </div>
    </div>
  );
}
