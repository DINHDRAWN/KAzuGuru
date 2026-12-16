# KAzuGuru

*Von K.A. zu Guru.*

A private study app that answers questions from your own course files and creates exercises from them.

`docs/SPEC.md` says what is built, `docs/DESIGN.md` and `design/` how it looks. Work goes milestone by milestone (see the end of the spec).

## Status

| Milestone | State |
|---|---|
| 1. Offline shell | Done: installable app with icon, dark theme, Home, Courses and Settings, local database, courses and topics |
| 2. Account and sync | Built and tested on this laptop: server and database in Docker, login, automatic sync, activity log, nightly backup, export, account deletion. **Still open:** the mini PC (Debian 12) with Tailscale, and the check on a real phone |
| 3. Material | Built and tested: upload that resumes, page text with Poppler, the AI reads pages with little text and matches pages to your topics, source page view, AI provider layer, monthly limit and the AI spending screen. Real AI use needs an API key (below) |
| 4–7 | Not started. Their buttons are visible and say that they are not available yet. |

## Needs

- Node.js 24 or newer, npm 11 or newer
- Docker Desktop (Windows, Mac) or Docker Engine with Compose (Linux)
- For the browser tests: Chromium for Playwright (`npx playwright install chromium`, once)

## Run KAzuGuru on this computer

All commands run in this folder.

1. **Settings, once:** copy `.env.example` to `.env` and fill in `POSTGRES_PASSWORD`, `SESSION_SECRET` and `BACKUP_PASSWORD` with long random values, for example from `openssl rand -hex 32`. Never commit `.env`. Keep `BACKUP_PASSWORD` somewhere safe as well: without it the backups cannot be read.
2. **Start:** `docker compose up -d --build`. The server and its database start, and start again by themselves after a restart of the computer.
3. **Backup repository, once:** `docker compose exec server npm run backup -- init`
4. **Open** http://localhost:3000 in Chrome or Edge. As long as no account exists, the screen offers **Create account**: choose a login name and a password (at least 8 characters). After that, the screen only logs in. Do this right after starting the server, so nobody else creates the account first. (Alternatively: `docker compose exec server npm run account`.)
5. **Install** the app with the icon in the address bar.

| What | Command |
|---|---|
| Update after a code change | `docker compose up -d --build` |
| Stop (data stays) | `docker compose down` |
| Server log | `docker compose logs -f server` |
| Set a new password | `docker compose exec server npm run account`. Every device then asks for it the next time it reaches the server. |
| Back up now | `docker compose exec server npm run backup -- run` (also runs every night at 03:00) |
| Restore into an empty database | `docker compose exec server npm run backup -- restore --database NAME` (add `--files` for uploaded files) |

Backups are encrypted with restic and kept as 7 daily, 4 weekly and 12 monthly copies in `BACKUP_DIR` (default `backups/`). Every backup, and every failed one, appears under Settings › Activity. Backups and restores take turns; a backup interrupted by a power cut does not block the next one. Use only the commands above on the backup repository: a backup clears every restic lock it finds, so a restic command run by hand at the same moment could be disturbed.

A phone cannot use this yet: it needs HTTPS, which Tailscale Serve on the mini PC provides (next step of milestone 2).

### The AI

Without an API key, files are still uploaded and split into pages, but reading pages with little text and matching pages to topics stop with "The AI is not set up yet".

1. Get an API key in the Anthropic console, and set a monthly spending limit there too, as a second safety net.
2. Put it into `.env` as `AI_API_KEY=...`. The models are set there as well: `AI_MODEL_LABELS` (default `claude-haiku-5-5`, for reading and matching pages) and `AI_MODEL_MAIN` (default `claude-opus-5-5`, for exercises and grading from milestone 5).
3. `docker compose up -d` to start the server with it. Files that stopped can be tried again from the course's Material tab.

The key stays on the server; the app never sees it. Every AI call first reserves the most it can cost and is not made if that would pass the monthly limit (default €10, changed under Settings › AI spending). Costs are counted with 1 US dollar = 1 euro unless `AI_USD_TO_EUR` says otherwise, so they are a little overstated. Before a job estimated above €0.50, or above what is left of the limit, the file waits with its estimate and a Start button.

## Develop

| What | Command |
|---|---|
| Install | `npm install` |
| App with hot reload | `npm run dev`, then http://localhost:5173 (needs the server from Docker on port 3000) |
| Type check | `npm run typecheck` |
| Unit tests (app and shared) | `npm test` |
| Server tests (real Postgres in Docker) | `npm run test:server` |
| Browser tests (Playwright, Docker test stack) | `npm run test:e2e`; the report is in `playwright-report/` |
| Everything | `npm run test:all` |

The server and browser tests start their own Docker stack, `kazuguru-test` (`compose.test.yaml`, settings in `e2e/test.env`), on ports 3100 and 5433. It has its own database volume and backup folder (`data/test-backups`), so tests never touch your data. Remove it with `docker compose -p kazuguru-test down -v`.

The development server does not register the offline service worker. To try offline use, use the app from http://localhost:3000.

## Tests

- **Milestone 1, "Done when":** `e2e/m1-done-when.spec.ts`. The app is installed and logged in once, then its server is shut down and the browser is offline. The app opens, a course with topics is created, the browser is closed and started again, and everything is still there.
- **Milestone 2, "Done when":** `e2e/m2-done-when.spec.ts`. A phone and a laptop browser on one account:
  - A course created offline on the phone appears on the laptop after reconnecting, exactly once, with nothing pressed on the laptop.
  - Of two edits to the same name, the newest wins, in both orders.
  - A failed sync and a failed backup appear in red in Activity.
  - A backup restores into an empty database and matches the original.
- **Milestone 3, "Done when":** `e2e/m3-done-when.spec.ts`, with the fake AI (`AI_PROVIDER=fake`, test stack only):
  - A 100-page PDF is processed. Its pages without text are read by the AI, every page is matched only to the course's own topics, and the source page view moves between pages.
  - An upload interrupted by a lost connection and by closing the app continues where it stopped. The server receives the file once, identical.
  - With a small limit, the file first waits with its estimate. After Start, the work stops at the limit, studying offline still works, and a higher limit lets it finish.
- `server/src/materials.test.ts`: uploads in pieces, matching only to the user's topics, continuing after a restart, topics added later, deleting, the limit with calls at the same time, page text kept from acting as instructions.
- `e2e/m2-setup.spec.ts`: creating the account on the login screen, only once, on a fresh server.
- `e2e/m2-account.spec.ts`: wrong password, staying logged in, a new password set while offline, logging out with waiting changes, the live activity log, export, account deletion.
- `e2e/m1-screens.spec.ts`, `e2e/app-update.spec.ts`: the screens of milestone 1, the dark theme, the manifest, and updates to a new app version.
- `server/src/app.test.ts`:
  - login, sessions and device names
  - every route needs a login
  - the sync rules, including duplicates and a device clock in the future
  - the 90-day log cleanup
  - nothing private in the server log
- `shared/src/*.test.ts`, `app/src/**/*.test.ts`: merging, the outbox, the local database, dates, and the design rules.

## Structure

- `app/`: the web app (React, TypeScript, Vite, vite-plugin-pwa, Dexie)
  - `src/sync/`: sends the outbox, fetches changes, retries, live updates
- `server/`: Node.js and TypeScript (run directly by Node), Fastify, Postgres; `Dockerfile` with restic and pg_dump
  - `src/cli/`: the commands for the account and backups
- `shared/`: record types, sync rules and request checks used by app and server
- `compose.yaml`: server and database; `compose.test.yaml`: the test stack
- `e2e/`: Playwright tests
- `docs/`, `design/`: specification and design

The app icons in `app/public/icons` are copies of `design/icons`; a test checks that they stay the same.

## Needed later

- The rest of milestone 2: the mini PC with Debian 12, Docker and Tailscale, and a backup drive or cloud store. `docs/SETUP.md` follows with that step.
- Real AI use: an API key from Anthropic, with a spending limit set in its console (see "The AI").
