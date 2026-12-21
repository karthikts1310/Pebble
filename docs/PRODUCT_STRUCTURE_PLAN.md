# Pebble — Product Structure & Functional Planning Document

**Repository:** `C:\TSK\TSK DigitalWorks\Pebble\pebble_repo`  
**Brand:** Pebble by TrexaSoft  
**Theme Policy:** Strictly Light Theme Only (`#F8F7FC` canvas, `#FFFFFF` paper surfaces, `#580CF1` / `#9B1BFB` / `#4107E3` violet-indigo brand palette)  
**Target Stack:** Next.js (App Router, TypeScript), Tailwind CSS v4, Radix UI, Framer Motion, Dexie.js (IndexedDB), Zustand, `@supabase/ssr` + `@supabase/supabase-js`  
**Backend Project:** Supabase (`mzrrizcizygjaslvdixg`, Postgres 17)

---

## 0. Overall Application Journey & Route Architecture

```
App Opened
  │
  ├─► Authenticated Session? (Server proxy via supabase.auth.getClaims() + local IndexedDB check)
  │     │
  │     ├─ YES ──► Redirect / Render `/home` directly (Returning users never see Landing Page)
  │     │
  │     └─ NO  ──► Public Landing Page (`/`)
  │                  │
  │                  ├─► "Get Started" ──► Sign Up (`/signup`)
  │                  │                       └─► Success ──► Email OTP (`/verify-email`)
  │                  │                                         └─► 6-digit OTP Verified
  │                  │                                               └─► `/home` + Welcome Toast
  │                  │
  │                  └─► "Sign In" ──────► Sign In (`/signin`)
  │                                          ├─► Success ──► `/home`
  │                                          └─► "Forgot password?" ──► `/forgot-password` ──► `/reset-password`
```

### Route Inventory & Access Rules

| Route | Access | Purpose | Redirect Behavior |
| :--- | :--- | :--- | :--- |
| `/` | Public | Public Landing Page | If authenticated → redirect to `/home` |
| `/signin` | Public | Email + Password Sign In | If authenticated → redirect to `/home` |
| `/signup` | Public | Account Registration | If authenticated → redirect to `/home` |
| `/verify-email` | Public | 6-Digit Email OTP Verification | If authenticated → redirect to `/home` |
| `/forgot-password` | Public | Request Password Reset | If authenticated → redirect to `/home` |
| `/reset-password` | Recovery Session | Set New Password | Requires valid recovery/auth session |
| `/auth/confirm` | Public Handler | Server PKCE / token_hash exchange | Exchanges token & redirects to `next` or `/signin` |
| `/auth/signout` | POST Handler | Server Sign Out | Clears session cookies & redirects to `/` |
| `/privacy`, `/terms` | Public | Legal & Privacy pages | Always accessible |
| `/home` | Protected | **Home / Today Dashboard** (PWA `start_url`) | If unauthenticated → `/signin?next=/home` |
| `/notes`, `/notes/[id]` | Protected | Notes & Pages module | If unauthenticated → `/signin?next=...` |
| `/todos` | Protected | To-Do management module | If unauthenticated → `/signin?next=/todos` |
| `/calendar` | Protected | Monthly Calendar module | If unauthenticated → `/signin?next=/calendar` |
| `/alarms` | Protected | Alarms & Recurring Reminders | If unauthenticated → `/signin?next=/alarms` |
| `/settings` | Protected | Profile & Settings | If unauthenticated → `/signin?next=/settings` |

---

## 1. Public Website & Landing Page (`/`)

**Design Philosophy:** Calm, fast, approachable personal productivity — zero corporate SaaS bloat. Crisp white cards on `#F8F7FC` alabaster canvas, `Plus Jakarta Sans` headings, `Inter` body text.

### 1.1 Header / Navigation (`LandingHeader`)
- **Container:** Sticky `68px` top bar (`bg-[#F8F7FC]/85 backdrop-blur-md border-b border-[#E4DFF2]`), `max-w-6xl mx-auto px-4 sm:px-6`.
- **Desktop (`>= 768px`):** Pebble logo + `Pebble` wordmark, `Features` (`#features`), `About` (`#why-pebble`), `Sign In` (secondary button), `Get Started` (primary `#580CF1` CTA).
- **Mobile (`< 768px`):** Pebble logo + `Pebble` on left; compact `Get Started` CTA + Menu toggle (`44x44px` tap target) on right.

### 1.2 Hero Section (`HeroSection`)
- H1: `"Your thoughts. Your plans. One peaceful space."`
- Supporting copy: `"Capture ideas instantly, organize your notes, manage everyday tasks and stay on top of your schedule — all in one simple workspace."`
- CTAs: `Get Started` (primary → `/signup`), `Sign In` (secondary → `/signin`).
- Floating product preview composition showing Notes interface, sample To-Do items, and mini Calendar + Reminder preview (right side on desktop, below copy on mobile).

### 1.3 Features Section (`#features`)
- Four uniform cards:
  1. **Notes:** `"Capture thoughts, organize notes into pages and write without interruptions."`
  2. **To-Do:** `"Manage everyday tasks, priorities and deadlines."`
  3. **Calendar:** `"Keep track of events, tasks and important dates."`
  4. **Alarms & Reminders:** `"Set reminders and recurring alarms for important activities."`

### 1.4 Why Pebble? Section (`#why-pebble`)
- Instant note-taking, Simple organization, Everything in one workspace, Personal productivity without unnecessary complexity.

### 1.5 Footer (`LandingFooter`)
- Pebble logo, `"Pebble by TrexaSoft"`, `Privacy Policy` (`/privacy`), `Terms of Service` (`/terms`), and `© 2026 TrexaSoft. All rights reserved.`

---

## 2. Authentication & Onboarding

### 2.1 Sign Up (`/signup`)
- Fields: Full Name (required), Email Address (required, validated), Password (required + visibility toggle + live requirements checklist), Confirm Password (required + visibility toggle + must match), Terms & Privacy acknowledgement checkbox.
- Actions: `Create Account`, `"Already have an account? Sign In"`.
- Calls `supabase.auth.signUp({ email, password, options: { data: { full_name } } })` and redirects to `/verify-email`.

### 2.2 Email OTP Verification (`/verify-email`)
- Heading: `"Verify your email"`; Description: `"We've sent a verification code to your email address. Enter the code below to verify your account."`
- Masked email display + `Change email` / `Back to Sign Up`.
- Six individual digit boxes supporting auto-advance, `Backspace` step-back, `Arrow` navigation, full 6-digit paste, `one-time-code` autofill, and auto-submit.
- Calls `supabase.auth.verifyOtp({ email, token, type: 'email' })`.
- 60-second cooldown before `Resend OTP` (`supabase.auth.resend({ type: 'signup', email })`).
- Post-verify: redirects to `/home` with toast `"Welcome to Pebble! Your workspace is ready."`

### 2.3 Sign In (`/signin`) & Password Reset (`/forgot-password`, `/reset-password`)
- Sign In with Email + Password, unconfirmed-email resend helper, and `Forgot password?` link.
- Password Reset supporting both PKCE recovery link (`/auth/confirm?type=recovery&next=/reset-password`) and 6-digit recovery OTP, followed by `supabase.auth.updateUser({ password })`.

---

## 3. Workspace Shell

- **Desktop (`>= 1024px`):** Collapsible left sidebar (`260px`/`72px`) with Pebble logo, Primary Nav (`Home`, `Notes`, `To-Do`, `Calendar`, `Alarms`), expandable Notes shortcut area (`Pinned Notes`, `Recent Notes`, `+`), bottom `Settings`, `Help / About`, User Profile menu; top header with Breadcrumb/Page Title, Global Search (`Ctrl/Cmd + K`), Quick Add (`+`), Sync Status, Profile Avatar.
- **Tablet (`768px–1023px`):** Slide-over sidebar drawer + compact top bar.
- **Mobile PWA (`< 768px`):** Top bar (logo, title, search, sync dot, profile avatar), fixed safe-area Bottom Navigation (`Home`, `Notes`, `To-Do`, `Calendar`, `Alarms`), floating gradient `+` Quick Capture FAB.

---

## 4. Home / Today Dashboard (`/home`)

- **Greeting Section:** Time-aware greeting (`Good morning/afternoon/evening, <FirstName>!`), `"Here's what's happening with your day."`, formatted current date and weekday.
- **One-Time Welcome Card:** `"Welcome to Pebble!"` / `"Your personal space for notes, tasks and everyday planning."` / `"Start Exploring"` (persisted via `profiles.welcome_dismissed`).
- **Quick Capture:** `"What would you like to remember?"` with `+ Note`, `+ To-Do`, `+ Event`, `+ Reminder` instant local-first creation.
- **Today's Overview:** 4 compact stat cards (`Tasks`, `Completed`, `Events`, `Reminders`) linking to filtered views.
- **Today's Tasks:** Up to 5 pending tasks (checkbox, priority, due time, linked note indicator, reschedule/edit, collapsible completed today, `View All`, `Add Task`).
- **Upcoming Schedule:** Combined chronological timeline of `calendar_events`, timed `todos`, and active `alarms` with `View Calendar`.
- **Recent Notes:** Compact note cards with icon, title, snippet, modified date, pin toggle, `+ New Note`.
- **Upcoming Reminders:** Next reminders with scheduled time, recurrence label, and active switch.
- **First-Time Empty States:** Dedicated calm empty states with direct CTAs (no seeded fake demo records).

---

## 5. Profile & Settings (`/settings`)

- **Account:** Full name, verified email display, change password.
- **Appearance:** Strictly light theme (`Light · Pebble Tactile`).
- **Preferences:** Timezone (IANA), start of week (`Sunday`/`Monday`), date format, time format (`12h`/`24h`).
- **Notifications:** Push permission status, sound toggle, vibration toggle.
- **Data & Sync:** Sync status, last synced timestamp, manual Sync Now trigger.
- **Application:** About Pebble, version, Privacy Policy, Terms of Service.
- **Account Management:** Sign out (safe local-cache cleanup), Delete account.
