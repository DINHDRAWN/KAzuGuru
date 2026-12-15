# KAzuGuru

*Von K.A. zu Guru.*

A private study app that answers questions from your own course files and creates exercises from them.

`docs/SPEC.md` says what is built, `docs/DESIGN.md` and `design/` how it looks. Work goes milestone by milestone (see the end of the spec).

## Status

| Milestone | State |
|---|---|
| 1. Offline shell | Built: installable app with icon, dark theme, Home, Courses and Settings, local database, courses and topics |
| 2–7 | Not started. Their buttons are visible and say that they are not available yet. |

## Needs

- Node.js 24 or newer, npm 11 or newer
- For the end-to-end tests: Chromium for Playwright (`npx playwright install chromium`, once)

## Commands

All commands run in this folder.

| What | Command |
|---|---|
| Install | `npm install` |
| Run while developing | `npm run dev`, then open http://localhost:5173 |
| Build the installable app | `npm run build` (output in `app/dist`) |
| Run the built app | `npm run preview`, then open http://localhost:4173 |
| Type check | `npm run typecheck` |
| Unit tests (Vitest) | `npm test` |
| End-to-end tests (Playwright) | `npm run test:e2e`; the report is in `playwright-report/` |
| Everything | `npm run test:all` |

The development server does not register the offline service worker. To try offline use, use `npm run build` and `npm run preview`.

## Open the app on your laptop

1. `npm run build`, then `npm run preview`.
2. Open http://localhost:4173 in Chrome or Edge.
3. Click the install icon at the right of the address bar (or menu › Install KAzuGuru). The app opens in its own window and appears in the Start menu.
4. From now on it also opens without internet, and without `npm run preview` running. Your courses are stored in the browser on this laptop.

A phone needs HTTPS to install the app. That comes with Tailscale in milestone 2.

### New versions

After `npm run build`, the app picks up the new version by itself: straight away when you open it, or at your next change of screen if you are already using it, so nothing you are typing is lost. An open app looks for a new version whenever it comes back to the foreground.

## Tests for milestone 1

- `e2e/m1-done-when.spec.ts` is the "Done when" check: the app is installed once, then its server is shut down and the browser is offline; the app opens, a course with topics is created, the browser is closed and started again, and the course and its topics are still there.
- `e2e/app-update.spec.ts` checks that a new version is picked up by itself, without losing typed text.
- `e2e/m1-screens.spec.ts` covers the screens, C1 (courses), C4 (topics with Undo), the notes on later features, the dark theme and the install manifest.
- `app/src/**/*.test.ts` and `shared/src/**/*.test.ts` cover the local database, the outbox, dates and the design rules (no colour values outside `app/src/styles/tokens.css`, icons equal to `design/icons`).

## Structure

- `app/`: the web app (React, TypeScript, Vite, vite-plugin-pwa, Dexie)
- `shared/`: record types and validation used by app and, from milestone 2, the server
- `server/`: from milestone 2
- `e2e/`: Playwright tests
- `docs/`, `design/`: specification and design

The app icons in `app/public/icons` are copies of `design/icons`; a test checks that they stay the same.

## Needed later

- Milestone 2: a mini PC with Docker and Tailscale, and a place for backups
- Milestone 3: an API key from the AI provider, with a spending limit set in its console

Copy `.env.example` to `.env` for these values. Never commit `.env`.

## Deploy

Until milestone 2 there is nothing to deploy: the app runs from `npm run preview` on the laptop. Milestone 2 adds the Docker setup for the mini PC.

## Known

- `npm audit` reports moderate issues in `glob` and `minimatch` inside `workbox-build`. They only run while building and never reach the app. The suggested fix is a downgrade of vite-plugin-pwa, so it is not applied.
