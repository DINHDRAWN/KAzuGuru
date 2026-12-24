# KAzuGuru

*Von K.A. zu Guru.*

A private study app that answers questions from your own course files and creates exercises from them.

`docs/SPEC.md` says what is built, `docs/DESIGN.md` and `design/` how it looks. Work goes milestone by milestone (see the end of the spec).

## Status

| Milestone | State |
|---|---|
| 1. Offline shell | Done: installable app with icon, dark theme, Home, Courses and Settings, local database, courses and topics |
| 2. Account and sync | Done, with this laptop as the server: server and database in Docker, login, automatic sync, activity log, nightly backup, export, account deletion. Works on a real iPhone through Tailscale Serve (December 2026). The server runs on this laptop by decision (December 2026); the mini PC is put off |
| 3. Material | Done: upload that resumes, page text with Poppler, the AI reads pages with little text and matches pages to your topics, source page view, AI provider layer, monthly limit and the AI spending screen. Real AI use needs an API key (below) |
| 4. Ask | Done: answers only from the ticked files, a numbered source after every statement, quotes checked on the server, "Your files do not answer this", follow-up questions, saved answers readable offline. The check with the real AI passed on 17 December 2026: 25 of 25 with Gemini (`gemini-3.5-flash-lite` for answers) |
| 5. Exercises | Done: creating sets (written by the AI, rejected if incomplete, checked by a second call), Stop and "create the missing", practice of all four types with continuing where you stopped, grading on the device and by the AI, photos of handwritten answers, Make exercise from an answer, Download for offline. The 30-exercise quality check passed on 17 December 2026: 30 of 30 (Gemini, `gemini-3.5-flash-lite`, slides of the ethics and LLM courses), and again 30 of 30 after the prompt change that makes tasks state the scenario or claim they refer to |
| 6. Mock exams | Done: planning an exam to minutes and points (following ticked old exams for style, never copying them), the timer that survives closing the app, autosave, mark for review, "Hand in now?" naming open and marked questions, handing in by itself when the time is up, results by topic, all answers, grading open answers yourself, Practise weak topics |
| 7. Repetition | Done: due exercises worked out from attempts (1, 3, 7, 14, 30 days; never after the exam date), Home with the exercises due and the weakest topics, Start practice across courses, the number due per course, topic scores out of 100 |
| 8. Store apps | Android app built (Capacitor, in the repository `kazuguru-android`): a server address on the login screen and login by token in this project. Waits for the check on your Android phone. The iPhone app needs a Mac and is put off |
| 9. Summaries and export | Built: Ask as a panel over the course, summaries in Ask (read in batches on the server, Stop and Continue, missing pages read again), the summary page, export of answers and summaries as PDF, Markdown, text and a flashcard CSV, flashcards practised offline. The check with the real AI passed on 22 December 2026 on a 108-page deck (two LLM lectures): 79 terms from all parts, all 83 quotes on their pages (Gemini, `gemini-3.5-flash-lite`). Waits for the checks by hand: the PDF on the iPhone and the Android phone, the CSV in Anki |
| 10. Look and customisation | Built: fields as rows on an exam sheet, icons in two tones, the floating bottom bar with its gliding highlight, the round Ask bar, an icon and a colour for each course (courses from before got the book and different colours, decided once on the server), Appearance with app colour, background and text size (kept on each device only), and flashcards that turn over. The check runs all 16 choices of colour, background and text size on 11 screens at 360 px: every text passes 4.5:1 and nothing is cut off |

**Open:**
- KAzuGuru runs on this laptop (decided December 2026); the mini PC and a second place for backups are put off. Backups are on the same disk for now, so a broken disk would lose them too. Moving to another machine later is a backup here and a restore there.
- Milestone 9: the checks by hand (see "Summaries, export and flashcards"): the PDF on the iPhone and the Android phone, the CSV imported into Anki.
- Milestone 8: the check on your Android phone. The iPhone app is put off: it needs a Mac with Xcode (and for more than 7 days on the phone, an Apple developer account).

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

**On the phone** (through Tailscale, which gives the private HTTPS address the app needs to install and work offline):

1. Install Tailscale on this computer and on the phone, with the same account. In the Tailscale admin console, switch on MagicDNS and HTTPS Certificates.
2. On this computer: `tailscale serve --bg 3000`. It prints the address, for example `https://<computer>.<tailnet>.ts.net`. The setting stays across restarts.
3. On the phone, with Tailscale on: open that address (on iPhone in Safari), log in, and add it to the Home Screen. Open KAzuGuru from its icon from then on.

The phone syncs while this computer is on, awake and running Docker and Tailscale; in between it works offline. At home, Tailscale connects the phone directly through the Wi-Fi.

### The AI

Without an API key, files are still uploaded and split into pages, but reading pages with little text and matching pages to topics stop with "The AI is not set up yet".

Two providers work, set with `AI_PROVIDER` in `.env`:

| `AI_PROVIDER` | Key from | Default models (`AI_MODEL_LABELS` / `AI_MODEL_MAIN`) | Cost |
|---|---|---|---|
| `anthropic` (default) | Anthropic console (Claude API) | `claude-haiku-5-5` / `claude-opus-5-5` | Paid; matching a 100-page script costs about €0.01–0.03 |
| `gemini` | Google AI Studio (Gemini API) | `gemini-3.5-flash-lite` / `gemini-3.8-flash` | Free tier with rate limits, or paid |

1. Get an API key from the provider. For a paid account, also set a monthly spending limit in its console, as a second safety net.
2. Put both into `.env`, for example `AI_PROVIDER=gemini` and `AI_API_KEY=...`. Leave `AI_MODEL_LABELS` (reading and matching pages) and `AI_MODEL_MAIN` (exercises and grading, from milestone 5) empty for the defaults above.
3. `docker compose up -d` to start the server with it. Files that stopped can be tried again from the course's Material tab.

**Gemini's free tier:** the free daily quota of `gemini-3.8-flash` is small (it ran out after about 15 calls in testing); `AI_MODEL_MAIN=gemini-3.5-flash-lite` gets more and passed the answer check. A question that would have to wait long for the quota gets an answer saying so, with Try again. When the rate limit or daily quota is reached for files, the work waits (at least a minute, as long as Google asks) and continues by itself; the file stays "processing". Google's terms for free use say that Google may use what is sent to improve its products and that people may read it. In the EU, Switzerland and the UK, the terms have said that the paid-service data protection applies to free use too; check the current terms before uploading material you do not want shared. The app counts Gemini costs at Google's paid prices even on the free tier, so the AI spending screen shows what the work would cost, not what is charged.

### The Android app

The Android app is in its own repository, `kazuguru-android`, next to this folder. It is this web app with Capacitor: its screens inside, so it opens offline from the start. This project has what the app needs from the app and server: the server address on the login screen and the login by token, both only in the app (`app/src/lib/client.ts`), and the server allowing calls from the app's own origins (`APP_ORIGINS`, by default the Android and iOS apps). The server must be up to date for the app (`docker compose up -d --build`). Update the server before installing a new app version: since milestone 10 the app sends a course's icon and colour, and an older server refuses new courses with them.

### Ask

**Ask** on a course answers questions only from the files ticked for them. The question is saved on the device and synced; the server finds the pages (Postgres full-text search in English and German, plus the topics of the pages; if the ticked files have at most 40,000 characters together, they are given whole), the main model writes the answer with a source for every statement, and the server keeps only sources whose quote is word for word on its page. Without a checked source, the answer is "Your files do not answer this". Asking needs the server; saved answers and their pages can be read offline.

To check answers with the real AI (milestone 4 "Done when"): put `AI_PROVIDER` and `AI_API_KEY` into `.env`, start Docker, and run `npm run check:ask`. It starts the test stack with that provider, asks 20 questions that an invented 24-page statistics script answers and 5 that it does not (`e2e/ask-course.ts`), prints each result, and switches the test stack back to the fake AI. Only the invented script is sent to the provider. It takes a few minutes; with Claude Opus 5.5 it costs about €1–2, on Gemini's free tier nothing.

### Summaries, export and flashcards

**Ask** opens as a panel from the bar at the bottom of a course; closing and opening it again keeps the conversation until you leave the course. The first, cheap call of every question also decides whether you want an answer or a **summary** (all terms and definitions, a summary of a topic, a cheat sheet). A summary reads every page of the ticked files on the server, about 24,000 characters per batch and one batch at a time, so answers are not held up and the app can be closed. Every entry keeps a source whose quote the server finds on its page; entries without one are dropped, and the batches are merged in plain code (the same term once, with all its sources; sections in the order of the pages). **Stop** keeps what is finished, **Continue** reads the rest; a batch that fails twice is listed as missing pages, with "Read these pages again". The cost counts as "Summaries" on the AI spending screen. Summaries are saved by themselves and listed with the saved answers, readable offline.

**Export** (answers and summaries) works on the device and offline, and sends nothing to the server: PDF through the print dialog (white page, A4 or US Letter; "Save as PDF" on phones), Markdown, Copy text, and for a summary with terms a **flashcard CSV** for Anki or Quizlet (term, definition, "file, page"; every field quoted, no header row). In the Android app, the PDF goes through Android's print service and files through the share sheet.

**Practise N cards** on a summary turns its terms into flashcards on the device, without AI and also offline. "Knew it" counts as 100%, "Not yet" as 0%, and the cards come back like every exercise (R2): "Not yet" tomorrow.

To check a summary with the real AI (milestone 9 "Done when"): put the key into `.env`, start Docker, and run `npm run check:summary -- "path/to/a slide deck.pdf"`. It starts the test stack with that provider, uploads the deck into a test account, asks for all terms and definitions, and checks that the summary reads every page, has terms from each third of the deck, and that every quote is on its page. The deck is sent to the provider, so use a file you may send there.

**Milestone 9 by hand** (what an automated test cannot do):
1. On the iPhone (web app) and on the Android phone (app): open a summary, tap Export › PDF, and save or share the PDF. It opens in Files (iPhone) or in a PDF viewer (Android), white, with the terms and the numbered sources at the end.
2. Export › Flashcards, save the CSV, and import it into Anki (File › Import, comma as separator, "Allow HTML" off). Every term becomes one card with its definition and source; quotes and special characters come through unchanged.

### Exercises

**Create** on a course makes a set of exercises from the ticked files: the main model writes them in a fixed form, the server rejects incomplete ones and those with unknown source pages, and a second call solves every multiple choice and numeric exercise without seeing the solution (and checks the model solution and points scheme of open ones); disagreement removes the exercise. The set is made on the server, so the app can be closed meanwhile. **Practise** works offline: multiple choice and numbers are graded on the device; open text, code and photos of handwritten answers are graded by the AI when the server is reachable, and can be graded by hand meanwhile. **Download** saves the original page images on the device.

### Mock exams

**Create › Mock exam** plans an exam to the minutes and points you choose, from the ticked files: the AI first plans its questions (types, points, topics), then writes and checks each one like an exercise. Ticked files of the kind "old exam" show the structure and style of the real exam; questions copied from them (eight words or more in a row) are rejected. The exam runs offline: the time is counted from the start, every answer is saved on the device as it is written, and when the time is up the exam is handed in by itself. Solutions show only after handing in. The questions of an exam join practice once it has been taken.

**Quality check** (milestone 5 "Done when", SPEC, Quality check): put the PDFs of two courses into `slides/ethics` and `slides/intro2llm` (never committed: `slides/` is ignored), start Docker, and run `npm run check:exercises`. It starts the test stack with the AI from `.env`, creates 15 exercises from each course, and writes a review page into `data/quality-check/`. Open it in the browser and tick, for every exercise, whether it is correct, answerable from the slides and linked to the right page; it passes at 27 of 30. Reading all pages takes a while on the first run. Afterwards the test stack goes back to the fake AI and its copy of the slides is removed.

A model the app has no price for is never called (`server/src/ai/prices.ts` lists the known ones). A wrong key, or an account without credit, makes the file fail with "The AI provider refused the API key or the account".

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
| Answers with the real AI | `npm run check:ask` (needs a key in `.env`, see "Ask") |
| Exercise quality check | `npm run check:exercises` (needs a key and `slides/`, see "Exercises") |
| A summary with the real AI | `npm run check:summary -- "deck.pdf"` (needs a key in `.env`, see "Summaries") |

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
- `server/src/materials.test.ts`: uploads in pieces, matching only to the user's topics, continuing after a restart, topics added later, deleting, the limit with calls at the same time, page text kept from acting as instructions, waiting when the provider is busy, failing at once for a refused key.
- **Milestone 4, "Done when":** `e2e/m4-done-when.spec.ts`, with the fake AI, through the app's screens: the 25 questions of `e2e/ask-course.ts`. Each of the 20 answerable ones shows a source on the right page whose quote is word for word on that page; the 5 others show "Your files do not answer this". A source opens its page with the passage highlighted. With the real AI: `npm run check:ask`.
- **Milestone 5, "Done when" (offline half):** `e2e/m5-done-when.spec.ts`. A set of six is created, then the browser goes offline: multiple choice and numbers are graded on the device, an open answer is graded by hand, the app is closed and opened again in the middle, and once online the attempts reach the server and the AI grade follows.
- **Milestone 9, "Done when":** `e2e/m9-done-when.spec.ts`, with the fake AI: "All terms and definitions" on a 100-page deck is stopped while it reads and continued, has all 100 terms with every quote on its page, is exported offline (the CSV with one row per term, the PDF in A4 and Letter), and its flashcards are practised offline, the grades reaching the server afterwards. With the real AI: `npm run check:summary`. The PDF on the phones and the CSV in Anki are checked by hand (see "Summaries, export and flashcards").
- `e2e/m9-ask-panel.spec.ts`: Ask as a panel: the keyboard open, the conversation kept when it closes (chevron, Escape, Back) and opens again, back from a source, a new visit starting a new one, dragging up and down. `e2e/m9-summaries.spec.ts`: the summary card and page, sources, saved and offline, Stop and Continue, missing pages. `e2e/m9-export.spec.ts`: exporting an answer and a summary in flight mode, with no request to the server. `e2e/m9-flashcards.spec.ts`: flashcards made offline with one tap, both sides, the grades synced, a second tap not making them twice.
- `server/src/summary-job.test.ts`: the first call deciding, batches of about 24,000 characters one per run, terms from the whole deck merged, invented quotes dropped, answers unchanged, only ticked files, Stop and Continue, a failed batch tried twice then listed as missing and read again, waiting on a rate limit, the monthly limit. `server/src/summaries/merge.test.ts`: the merge and the quote check in plain code, and page text kept from acting as instructions. `server/src/summaries.test.ts`: summaries sync like messages; only flashcards can be made by a device. `app/src/lib/exportDoc.test.ts`: Markdown and text with AI text kept as text, the CSV and its formula guard.
- **Milestone 10, "Done when":** `e2e/m10-look.spec.ts`:
  - A course's icon and colour chosen on the phone (in the picker, from Add course) appear on the laptop with nothing pressed there, and a later change too.
  - Courses written the old way, without a look, get the book and different colours in the order they were made once migration 008 has run.
  - Every app colour with both backgrounds and both text sizes, on 11 screens at 360 px wide: every text against what lies behind it passes 4.5:1, nothing is cut off and nothing sticks out at the side.
  - The last row of Home, Courses and Settings scrolls clear of the floating bar, also above a 34 px safe area.
- `e2e/m10-look.spec.ts` also: fields as rows (a tap anywhere selects one, dates in words, errors marked), the bar that stays while the page changes and its gliding highlight, the round Ask bar, Appearance set before the first screen is drawn and kept on the device only, the PDF keeping its size, and flashcards that turn over (reduced motion turns them at once). `server/src/courses.test.ts`: a course from an app made before milestone 10 is still taken and gets the book and the first free colour from the server; icon and colour sync like the name; migration 008 decides once. `app/src/lib/appearance.test.ts`: `public/appearance.js` and the app set the same attributes for every choice. `app/src/components/Icons.test.ts`: one detail of each icon in the second tone, names and sizes kept.
- **Milestone 8:** `e2e/m8-app.spec.ts` builds the web app in app mode and serves it from its own origin, like the Android app: it asks for the server address, logs in with a token (no cookie), sends a course across origins, gets a change from another device at once through the event stream, uploads a file and shows its page image with the token. `server/src/app-client.test.ts`: the token login, only the app's origins allowed, the browser login unchanged, no token in the log. The check on a real Android phone is by hand.
- **Milestone 7, "Done when":** `shared/src/repetition.test.ts` checks the rule day by day: 1, 3, 7, 14 and 30 days, back to 1 day below 50%, the same interval at 50–79%, the day before the exam, nothing on the exam day, month ends and late answers. `e2e/m7-done-when.spec.ts` moves the browser's clock forward: answered exercises come back after 1 and then 3 days, on Home, in the course list and on the course, Start practice takes them up, and nothing is due on the exam day.
- **Milestone 6, "Done when":** `e2e/m6-done-when.spec.ts`. An exam is created online, then everything happens offline: questions are answered, one is marked for review, the app is closed and opened again (answers and time are kept), "Hand in now?" names the open and the marked question, and the result shows by topic with the open answer waiting; back online, the AI grade follows. A second test fast-forwards the clock: the exam hands itself in when the time is up.
- `e2e/m6-exams.spec.ts`: exam questions stay out of practice until the exam is taken; all answers; Practise weak topics; the last result on the course.
- `server/src/exams.test.ts`: planning, the planned points, old exams as style only, only old exams ticked, Stop keeping the finished questions, a sitting's answers and hand-in, copied questions found.
- `shared/src/exams.test.ts`: the time left after closing the app, the result by topic.
- `e2e/m5-exercises.spec.ts`: a wrong answer, continuing an unfinished practice, a source leading back to its exercise, AI grading per criterion and from a photo, the code editor's key row, Make exercise from an answer, Download for offline.
- `server/src/exercises.test.ts`: every type with solution, points scheme and source pages; wrong exercises removed by the check; only ticked files read; Make exercise; Stop; a failure with "create the missing"; the monthly limit; grading per criterion with quotes; photos; what a device may change; nothing private in the log.
- `shared/src/grading.test.ts`: grading on the device, numbers as people type them, the score that counts.
- `e2e/m4-ask.spec.ts`: only the ticked files are searched, "Search all files", changing the files in a conversation, saving an answer offline and reading it with its source, "Ask about this page".
- `server/src/ask.test.ts`: numbered sources with checked quotes, an invented quote removed, only ticked files given to the AI, "not answered" with what is missing, follow-up questions, search in large files, a device cannot write or change an answer, the limit and a missing key, nothing private in the log.
- `shared/src/quotes.test.ts`: when a quote counts as found on its page.
- `server/src/ai/gemini.test.ts`: the Gemini adapter against a local stand-in for Google's API (no network): the key only in a header, the fixed answer form, blocked and cut-off answers, rate limits, refused keys, and choosing the provider in `.env`.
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
- Real AI use: an API key from Anthropic or Google AI Studio (see "The AI").
