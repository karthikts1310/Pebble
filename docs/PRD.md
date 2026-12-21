# Product Requirements Document (PRD): Pebble

**Product Name:** Pebble  
**Parent Brand:** TrexaSoft  
**Document Version:** 1.1 (Updated with Public Landing, OTP Auth, Workspace Shell, Home Dashboard & Settings)  
**Last Updated:** December 21, 2026  
**Target Platforms:** Desktop Web & Mobile PWA (Android-first, responsive across all screen sizes)  
**Theme Policy:** **Strictly Light Theme Only** (No dark mode)  
**Backend:** Supabase Free Tier (`https://mzrrizcizygjaslvdixg.supabase.co`)  
**Hosting:** Vercel Free Tier (Hobby)  

---

## 1. Executive Summary & Product Vision

**Pebble** by **TrexaSoft** is a high-craft, zero-lag personal productivity application combining **a calm Home/Today overview**, **instant structured note-taking**, **smart to-dos**, **flexible recurring alarms/reminders**, and a **clean monthly calendar**.

Most productivity apps feel sluggish because every click waits on a remote server, or cluttered because they try to be enterprise project tools. Pebble is built around one core promise: **instant capture and effortless clarity**. Opening the app, switching tabs, flipping between note pages, checking off to-dos, or inspecting a calendar date must feel instantaneous (`<10ms` UI response), wrapped in a calm, tactile, logo-matched light interface.

### Brand Assets
Source brand files located in `../Assets/` (packaged into `public/` inside `pebble_repo`):
- `Pebble logo.png` — Primary brand mark (tilted rounded-pebble note sheet with violet-to-indigo gradient and peeled lavender corner)
- `Pebble Mobile icon 512X512 px.png` — PWA Home Screen & Install Icon (`512x512`)
- `Pebble favicon.ico` & `Pebble favicon.png` — Browser tab favicons

---

## 2. Goals & Non-Goals

### 2.1 Primary Goals
1. **Zero-Lag UX:** Sub-10ms tab, note, and page transitions using a local-first IndexedDB cache + optimistic background sync to Supabase.
2. **Calm Entry & Home Dashboard:** Crisp public landing experience for new visitors; returning authenticated users enter `/home` immediately for instant Quick Capture and daily clarity.
3. **Instant Structured Notes:** Hierarchical `Note → Page/Section → Rich Content (points, lists, inline to-dos)` with keystroke-level local auto-save.
4. **Actionable To-Dos:** Standalone and note-linked to-dos with due date, due time, and selectable notification style (`None`, `Push Notification`, or `Alarm`).
5. **Full Recurrence Alarm Engine:** Dedicated alarms/reminders supporting every common and custom recurrence pattern (daily, weekly, specific weekdays, monthly dates, yearly, intervals).
6. **Clean Monthly Calendar:** Sunday–Saturday grid with visual day indicators and an interactive Date Modal showing all events, to-dos, and alarms for any clicked date.
7. **Desktop + Mobile PWA Parity:** Seamless experience on wide desktop monitors and Android Chrome installed PWAs, deployed 100% free on Vercel + Supabase.

### 2.2 Explicit Non-Goals (v1.0)
- **No Dark Mode:** Strictly light theme across the entire app (including system preference overrides disabled via `color-scheme: light`).
- **No Team Collaboration / Multiplayer:** Single-user personal workspace per authenticated account (keeps sync fast, clean, and within Supabase free tier).
- **No Paid Notification Gateways:** Zero reliance on paid services like OneSignal Pro, Twilio, or Firebase paid plans; uses standard Web Push (VAPID).

---

## 3. Visual Design System (Logo-Matched, Light-Only)

Pebble's aesthetic is **"Tactile Violet & Paper"** — crisp white paper surfaces resting on an airy lavender-tinted alabaster canvas, paired with electric violet-indigo accents sampled directly from `Pebble logo.png`.

### 3.1 Color Tokens (Light Mode Only)

| Token Name | Hex Value | Source / Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#F8F7FC` | Main app background (ultra-soft cool alabaster) |
| `--bg-surface` | `#FFFFFF` | Cards, note editor sheet, modals, calendar cells |
| `--bg-subtle` | `#F1EEFA` | Sidebar rail, hover pills, input backgrounds |
| `--bg-selected` | `#ECE5FE` | Active nav item, selected page/date tint |
| `--border-hairline` | `#E4DFF2` | Subtle `1px` dividers and card borders |
| `--border-strong` | `#CFC6EA` | Focused inputs and active containers |
| `--brand-primary` | `#580CF1` | **Logo Core Indigo-Violet** — primary buttons, active indicators, links |
| `--brand-hover` | `#4107E3` | **Logo Deep Indigo** — hover/pressed state for primary actions |
| `--brand-bright` | `#9B1BFB` | **Logo Top-Left Violet** — gradient start, highlight accents |
| `--brand-tint` | `#DDCDFB` | **Logo Peeled Corner Lavender** — badges, tags, Today highlight ring |
| `--brand-tint-mid` | `#CEBAFC` | **Logo Peeled Corner Mid** — soft accent borders & pills |
| `--brand-gradient` | `linear-gradient(135deg, #9B1BFB 0%, #580CF1 55%, #4107E3 100%)` | Quick-Capture FAB, brand mark accents, primary onboarding CTA |
| `--text-primary` | `#14121F` | Headings, note body, primary labels |
| `--text-secondary` | `#5B5675` | Subtitles, metadata, calendar weekday headers |
| `--text-muted` | `#8E88A8` | Placeholders, timestamps, out-of-month dates |
| `--status-success` | `#12B76A` | Completed to-dos, synced indicator (bg: `#ECFDF3`) |
| `--status-warning` | `#F59E0B` | Upcoming / due-soon indicator (bg: `#FFFBEB`) |
| `--status-danger` | `#E11D48` | Overdue / active ringing alarm / delete actions (bg: `#FFF1F2`) |
| `--status-info` | `#0EA5E9` | Calendar event tag accent (bg: `#F0F9FF`) |

### 3.2 Typography & Spatial Craft
- **UI & Headings:** `Plus Jakarta Sans`
- **Body / Long-Form Notes:** `Inter` (`15px–16px`, `1.65` line-height)
- **Times, Dates & Shortcuts:** `JetBrains Mono` / tabular numerals (`font-variant-numeric: tabular-nums`)
- **Border Radius:** `10px` (inputs/buttons), `14px` (cards), `18px–22px` (modals & bottom sheets)
- **Elevation:** `1px solid var(--border-hairline)` + soft lavender shadows (`0 10px 30px -10px rgba(88, 12, 241, 0.12)`)

### 3.3 Responsive Layout Architecture

| Viewport | Navigation Shell | Key Interaction Patterns |
| :--- | :--- | :--- |
| **Desktop (`>= 1024px`)** | Collapsible Left Rail (`260px`) with Pebble logo, Primary Views (`Home`, `Notes`, `To-Do`, `Calendar`, `Alarms`), expandable Notes shortcuts, Settings/Profile, and Top Header (`Ctrl/Cmd + K`, Quick Add `+`, Sync badge). | Split-pane Note + Page editing, keyboard shortcuts (`Ctrl/Cmd + K`), centered modals. |
| **Tablet (`768px–1023px`)** | Collapsible slide-over sidebar + compact top bar. | Touch-friendly targets (`>= 44px`), adaptive two-column layouts. |
| **Mobile PWA (`< 768px`)** | Compact Top Bar + Fixed safe-area Bottom Navigation Bar (`Home`, `Notes`, `To-Do`, `Calendar`, `Alarms`) + floating gradient Quick Capture `+` FAB. | Swipe-right to complete to-dos, Bottom Sheets, `100dvh` viewport locking with zero horizontal overflow. |

---

## 4. Detailed Functional Requirements

### 4.1 Public Landing, Authentication & Onboarding (`AUTH-01` – `AUTH-08`)
- **AUTH-01:** Public landing page (`/`) for unauthenticated users (Header, Hero with preview, 4 Features, Why Pebble, Footer by TrexaSoft). Returning authenticated users bypass Landing and open directly into `/home`.
- **AUTH-02:** Email and password registration (`/signup`: Full Name, Email, Password with live rules & toggle, Confirm Password, Terms/Privacy consent).
- **AUTH-03:** Six-digit email OTP verification (`/verify-email`) with 6-box input, auto-advance, backspace step-back, paste handling, and `verifyOtp()`.
- **AUTH-04:** OTP 60s resend cooldown (`resend({ type: 'signup' })`) and expiry/invalid error feedback.
- **AUTH-05:** Email and password sign-in (`/signin`) including unconfirmed email recovery path.
- **AUTH-06:** Password reset flow (`/forgot-password` & `/reset-password`) supporting recovery link exchange and password update.
- **AUTH-07:** Persistent cookie + local-first authentication sessions (`@supabase/ssr`).
- **AUTH-08:** Protected workspace routes (`/home`, `/notes`, `/todos`, `/calendar`, `/alarms`, `/settings`) enforced via Next.js `proxy.ts` using `getClaims()`.

### 4.2 Home Dashboard & Navigation (`HOME-01` – `HOME-09`, `UI-01` – `UI-03`)
- **HOME-01:** Dedicated Home / Today dashboard (`/home`) as the default post-authentication destination.
- **HOME-02:** Personalized time-of-day greeting (`Good morning/afternoon/evening`) and formatted current date/weekday.
- **HOME-03:** Signature **Quick Capture** input (`"What would you like to remember?"`) creating Notes, To-Dos, Events, or Reminders instantaneously without leaving Home.
- **HOME-04:** Daily activity overview cards (`Tasks`, `Completed`, `Events`, `Reminders`) clickable to filtered module views.
- **HOME-05:** Today's task preview (up to 5 pending tasks, checkboxes, priority indicators, due time, reschedule/edit, collapsible completed tasks).
- **HOME-06:** Upcoming schedule chronological preview combining Events, timed To-Dos, and scheduled Alarms.
- **HOME-07:** Recent notes preview cards with snippet, last modified date, and Pin/Unpin action.
- **HOME-08:** Upcoming reminders preview with time, recurrence badge, and active toggle.
- **HOME-09:** Calm first-time empty states across all widgets plus one-time dismissible Welcome Card (`welcome_dismissed`).
- **UI-01:** Responsive Desktop, Tablet, and Mobile PWA layouts.
- **UI-02:** Consistent navigation across all workspace modules.
- **UI-03:** Profile & Settings (`/settings`) managing Account, Light Theme notice, Timezone/Date/Time/Week-Start preferences, Notifications, Data & Sync status, Application info, Sign Out, and Delete Account.

### 4.3 Instant Notes (`Note → Page/Section → Content`)
- Hierarchical Notes → Pages/Sections → Tiptap Rich Editor (`H1-H3`, bullets, numbered lists, interactive checklists, slash commands `/`, inline to-do promotion), `<10ms` local IndexedDB saves + debounced Supabase sync.

### 4.4 To-Do System
- Smart filters (`Today`, `Upcoming`, `Anytime`, `Overdue`, `Completed`), due date/time, priority (`0–3`), linked note page, notification mode (`none | push | alarm`), swipe/checkbox completion, quick reschedule.

### 4.5 Standalone Alarms & Custom Recurring Reminders
- `rrule`-powered recurrence builder (One-time, Daily, Weekly weekdays, Monthly dates/weekdays, Yearly, Custom intervals), foreground Alarm Ringing Modal + Web Audio chime + `navigator.vibrate`, background Web Push (`requireInteraction: true`).

### 4.6 Calendar Screen & Interactive Date Modal
- Sunday–Saturday monthly grid with today highlight, event/todo/alarm indicators, and Date Click Modal / Bottom Sheet with Quick-Add Event/To-Do.

---

## 5. Technical Architecture & Zero-Lag Engine

- **Frontend:** Next.js (App Router, TypeScript), React, Tailwind CSS v4, Radix UI, Framer Motion
- **Rich Text:** Tiptap
- **Local-First Store:** Dexie.js (IndexedDB) + Zustand
- **Recurrence:** `rrule`
- **Backend & Auth:** Supabase (`@supabase/supabase-js`, `@supabase/ssr`)
- **Push Engine:** `web-push` (VAPID)
- **Deployment:** Vercel Hobby Tier

---

## 6. Database Schema (Supabase PostgreSQL)

All tables enforce **Row-Level Security (RLS)** using `TO authenticated` and `(select auth.uid()) = user_id` (or `id` for `profiles`), with `updated_at` triggers for incremental delta sync.

1. **`profiles`:** `id` (PK/FK `auth.users`), `full_name`, `timezone`, `week_start`, `date_format`, `time_format`, `sound_enabled`, `vibration_enabled`, `welcome_dismissed`, `created_at`, `updated_at`
2. **`notes`:** `id`, `user_id`, `title`, `icon`, `color`, `is_pinned`, `sort_order`, `deleted_at`, `created_at`, `updated_at`
3. **`note_pages`:** `id`, `note_id`, `user_id`, `title`, `content_json`, `content_text`, `sort_order`, `deleted_at`, `created_at`, `updated_at`
4. **`todos`:** `id`, `user_id`, `note_page_id`, `title`, `details`, `is_completed`, `completed_at`, `due_at`, `has_time`, `priority`, `reminder_type`, `reminder_offset_mins`, `next_notify_at`, `notified_at`, `deleted_at`, `created_at`, `updated_at`
5. **`alarms`:** `id`, `user_id`, `title`, `time_of_day`, `timezone`, `rrule`, `next_trigger_at`, `is_active`, `sound_preset`, `snooze_minutes`, `last_triggered_at`, `deleted_at`, `created_at`, `updated_at`
6. **`calendar_events`:** `id`, `user_id`, `title`, `description`, `start_at`, `end_at`, `all_day`, `color`, `deleted_at`, `created_at`, `updated_at`
7. **`push_subscriptions`:** `id`, `user_id`, `endpoint`, `p256dh`, `auth`, `device_label`, `created_at`

---

## 7. Phased Delivery Roadmap

- **Phase A (Foundation, Entry, Auth, Shell, Home & Settings):**
  - A1: Next.js + Tailwind v4 Light Theme + PWA shell + brand assets
  - A2: Supabase schema (`profiles` + 6 core tables + RLS) + Dexie/Zustand sync foundation
  - A3: Public Landing Page (`/`, `/privacy`, `/terms`)
  - A4: Authentication & 6-Digit Email OTP (`/signup`, `/verify-email`, `/signin`, `/forgot-password`, `/reset-password`, `proxy.ts`)
  - A5: Responsive Workspace Shell (Sidebar, Top Bar, `Ctrl/Cmd+K` Global Search, Mobile Bottom Nav + FAB)
  - A6: Home / Today Dashboard (Greeting, Quick Capture, Overview Cards, Today's Tasks, Schedule, Recent Notes, Reminders, Empty States)
  - A7: Profile & Settings (`/settings`)
- **Phase B (Deep Productivity Modules & Deploy):**
  - B1: Notes & Pages (Tiptap rich editor, slash menu, inline to-do promotion)
  - B2: To-Do Management (Smart views, inline editors, reminder offsets)
  - B3: Monthly Calendar & Date Modal
  - B4: Alarms, `rrule` Recurrence & Web Push (`pg_cron` + `pg_net` 1-min dispatcher)
  - B5: QA, Lighthouse PWA = 100 & Vercel Production Deploy
