<p align="center">
  <img src="./public/icons/pebble-logo.png" alt="Pebble logo" width="84" height="84" />
</p>

<h1 align="center">Pebble</h1>

<p align="center">
  A calm workspace for notes, tasks, events and reminders.<br />
  Built by <strong>TrexaSoft</strong>.
</p>

## Overview

Pebble is a local-first productivity app for the web, installable PWA and Android. Organize everyday planning in Personal and Work workspaces, with up to three workspaces per account. Pebble Command provides optional quick AI assistance through voice or text.

## Features

- **Personal & Work workspaces** — Create and switch workspaces to keep notes, tasks, events and reminders organized separately.
- **Notes & pages** — Write rich-text, multi-page notes with checklists, formatting, pinning and customization. Promote note items to to-dos.
- **To-dos** — Organize tasks into groups with priorities, due dates, recurrence and reminder options.
- **Calendar** — View events, due tasks and alarms in a monthly calendar and daily agenda.
- **Alarms & reminders** — Schedule one-time or recurring reminders with sound and snooze options. Android includes native alarm support.
- **Home & quick capture** — Review daily activity, recent notes and upcoming schedules, and quickly add items.
- **Search** — Find workspace items using global search, including the Ctrl/Cmd + K shortcut on desktop.
- **Pebble Command** — Use optional voice or text assistance to create, update and find items in the active workspace.
- **Offline & sync** — Local storage with Dexie supports fast interactions and background synchronization with Supabase.
- **Web & Android** — Responsive web and PWA experience, plus a Capacitor Android app.
- **Accounts** — Email/password sign-up, email verification and password recovery.

## Technology

| Area | Technology |
| --- | --- |
| Application | Next.js, React, TypeScript |
| Styling | Tailwind CSS, Lucide |
| Editor | Tiptap |
| State and local data | Zustand, Dexie |
| Cloud data and accounts | Supabase |
| Android | Capacitor, Android |
| Recurrence | rrule |

## Getting started

1. Install Node.js and npm.
2. Install dependencies with `npm ci`.
3. Copy `.env.example` to `.env.local` and configure the application values for your Supabase project and local site URL.
4. Prepare the project database using the migrations in `supabase/migrations`.
5. Start the development server with `npm run dev` and open [http://localhost:3000](http://localhost:3000).

Optional integrations include Gemini-powered command processing, push notifications and an Android APK release link. See `.env.example` for available settings. The landing page uses `NEXT_PUBLIC_ANDROID_APK_URL` for the APK download link when configured.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build the production web app |
| `npm run start` | Run the production web build |
| `npm run build:apk` | Build the web assets for Capacitor Android |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Check TypeScript types |

For Android development, use the Capacitor project in `android/` and Android Studio. The hosted API origin can be configured with `NEXT_PUBLIC_API_BASE_URL` for the APK build.

## Project structure

- `src/app/` — Pages, layouts and application routes
- `src/components/` — Interface components
- `src/store/` — Application state
- `src/lib/` — Data, synchronization, commands and platform integrations
- `android/` — Capacitor Android project
- `public/` — Icons, manifest, service worker and assets
- `supabase/migrations/` — Database migrations
- `docs/` — Product and setup documentation

## Documentation

- [Product Requirements Document](./docs/PRD.md)
- [Product Structure Plan](./docs/PRODUCT_STRUCTURE_PLAN.md)
- [Supabase Email Templates](./docs/SUPABASE_EMAIL_TEMPLATES.md)

---

<p align="center">© 2026 <strong>TrexaSoft</strong> · Proprietary &amp; Confidential</p>
