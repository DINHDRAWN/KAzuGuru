# KAzuGuru specification

Version of 16 December 2026, with the data model changes agreed for milestones 2, 4, 5 and 6 and Gemini as a second AI provider. The app name is KAzuGuru; in code and addresses it is `kazuguru`.

## Summary

KAzuGuru (“Von K.A. zu Guru”) turns the slides, notes and old exams of any university class into explanations, exercises and mock exams. It runs in the browser, installs on phone and laptop, and keeps working without internet once a course is downloaded.

**The first release includes**

- Courses with uploaded material
- Questions answered from that material, with a link to the source page
- Exercises and mock exams with grading
- Repetition of weak topics
- Full offline use of everything already downloaded

**The first release leaves out**

- Store apps for iOS and Android, which follow later from the same code
- Sharing courses with other people
- Running submitted code; code answers are graded by reading them
- AI that runs on the device itself

## Exams and decisions

The app works for any university course and starts empty. The first release is for one user. The courses below are only used for testing.

| Course | Exam style | Exercise types that matter most |
|---|---|---|
| Ethics in computer science | Theory | Definitions, multiple choice, cases that need an argued position |
| Introduction to LLMs | Theory and practical exercises | Explanations, calculations, reading and writing code |
| Networks (not decided yet) | Theory | Definitions, multiple choice, comparisons |

A course can be added at any time, so the networks decision does not affect the build.

### Still open

| Decision | Default used here | What changes otherwise |
|---|---|---|
| Exam dates | Not set; all milestones are built in order | An early date would move sync behind exercises |
| Mini PC hardware and system | Linux, at least 4 GB of memory, always on | Windows or less memory needs a different setup |
| Backup location | An external drive or cloud storage, not chosen yet | Without one, a broken disk loses the uploads |
| Language | Interface in English; exercises in the language of the course material | A German interface needs a second set of interface texts |
| AI provider | Claude API or Gemini API (chosen on the mini PC), behind a layer that allows others | Another provider needs its own adapter and a new quality check |

## Features

Each requirement has an ID so that code, tests and bug reports can refer to it.

### Courses and material

| ID | Requirement |
|---|---|
| C1 | Create, rename, archive and delete a course, with an optional exam date |
| C2 | Upload PDFs, images and text files, and label each as script, slides, exercise sheet, old exam or notes, and assign it to topics or the whole course, and add a new topic there |
| C3 | Show processing progress per file, and allow a retry when a file fails |
| C4 | Let the user add, rename, reorder and delete topics; after deleting one, offer Undo for 10 seconds; the AI never creates topics |
| C5 | Open any source page inside the app |
| C6 | Give each course one of 10 icons and one of 7 colours, when adding or editing it; a new course starts with the book icon and the first colour that no other course uses. Both sync like the name |

### Ask

| ID | Requirement |
|---|---|
| A1 | Answer questions using only the files ticked for this question |
| A2 | Put a numbered source after every statement, and list file, page and quoted passage under each answer |
| A3 | Open the source page with the quoted passage highlighted |
| A4 | Check on the server that each quote really appears on its page, and remove any statement without a valid source |
| A5 | Say so when the files do not answer the question, show which files were searched, and add no outside knowledge |
| A6 | Understand follow-up questions in the same conversation |
| A7 | Save answers with their sources, readable offline |
| A8 | Turn an answer into an exercise with one tap |
| A9 | Open Ask as a panel from a bar at the bottom of the course screen, without leaving the course; closing and reopening it in the same visit keeps the conversation, and a new visit to the course starts a new one. "Ask about this page" opens the same panel |

### Summaries and export

| ID | Requirement |
|---|---|
| S1 | Recognise in Ask when the user wants a written summary of the ticked files instead of an answer, for example all terms and definitions, a summary of a topic or a cheat sheet. Ideas to start include "All terms and definitions in <file>" |
| S2 | Read every page of the ticked files for a summary, in batches; show which pages are being read; the server keeps working when the app is closed; "Stop" keeps the finished part |
| S3 | Give every entry a numbered source with a quote, checked on the server as in A4; remove any entry without a valid source |
| S4 | Combine the batches without AI: the same term appears once with all its sources, sections keep the order of the files and pages |
| S5 | Show a summary as a card in the conversation and as its own page; save it automatically, readable offline, listed with the saved answers |
| S6 | If a batch fails, keep the finished entries, say which pages are missing and offer to read only those again |
| S7 | Turn the terms of a summary into flashcards with one tap, without AI |
| X1 | Export any answer or summary as a PDF through the system's print or share dialog, with the sources as numbered notes at the end |
| X2 | Export any answer or summary as a Markdown file |
| X3 | Export the terms of a summary as a CSV file for Anki or Quizlet, with term, definition and source |
| X4 | Copy any answer or summary as plain text, with the sources as notes |
| X5 | Make every export on the device, so it works offline and sends nothing to the server |

### Exercises and grading

| ID | Requirement |
|---|---|
| E1 | Generate a set by topic, files, type, difficulty and number of exercises; the AI reads only the ticked files |
| E2 | Support multiple choice, numeric, open text, code and flashcard exercises; open text includes cases that need an argued position. A flashcard shows a term, then its definition and source; the user grades it: "Knew it" counts as 100%, "Not yet" as 0% |
| E3 | Store a model solution, a points scheme and source pages with every exercise |
| E4 | Grade multiple choice and numeric answers on the device, with a tolerance for numbers |
| E5 | Grade open text and code with AI against the points scheme, showing points and what is missing |
| E6 | Accept a photo of a handwritten answer |
| E7 | Removed on 17 December 2026 at the user's request (it was: report an exercise as wrong) |
| E8 | Removed on 17 December 2026 at the user's request (it was: override any grade by hand) |
| E9 | Show how many exercises are ready while a set or a mock exam is being created; the server keeps working when the app is closed; “Stop” keeps the exercises that are finished |
| E10 | If creation fails, keep the finished exercises, say why it failed, and offer to create only the missing ones |
| E11 | List every exercise set of a course with its title; practise any set again at any time; rename a set, and delete it with its exercises after a warning |

### Mock exams

| ID | Requirement |
|---|---|
| M1 | Build an exam from chosen topics and files, a duration and a total number of points |
| M2 | Follow the structure and style of uploaded old exams without copying their questions |
| M3 | Run a timer that shows only the time left and stays correct when the app is closed and reopened |
| M4 | Hide solutions until the exam is handed in, then show the result by topic |
| M5 | Ask before handing in, and name the questions that are still open or marked for review |
| M6 | Rename a mock exam, and delete it after a warning; its questions and results go with it, also from the topic scores and repetition |
| M7 | Show all results of a mock exam, each with when it was taken, the time used and the points |

### Repetition

| ID | Requirement |
|---|---|
| R1 | Show the due exercises of all courses on Home, and the number due per course in the course list |
| R2 | Repeat after 1, 3, 7, 14 and 30 days; a score below 50% restarts at 1 day, 50–79% repeats the same interval, 80% or more moves up |
| R3 | Never schedule a repetition after the course's exam date |
| R4 | Rank topics by average score over the last 10 attempts |

- An exercise becomes due only after its first attempt. The first repetition is after 1 day; each attempt with 80% or more moves one step up the intervals.
- An answer that still waits for its grade counts like 50–79% until the grade arrives.
- A repetition that would come after the exam is moved to the day before it. On and after the exam date, nothing of that course is due until a new date is set.

### Login

| ID | Requirement |
|---|---|
| G1 | Log in with a login name and a password on one screen. While no account exists, the same screen offers to create the single account, once; a command on the mini PC can also create it and sets a new password |
| G2 | Stay logged in until the user logs out or sets a new password; the login does not expire |
| G3 | After a new password is set, show the same login screen on every device; changes waiting there are kept and sent after logging in |
| G4 | Do not limit the number of tries; the server can only be reached through the private network |
| G5 | Logging out removes the app's data from the device; if changes have not been sent yet, warn first |

### Activity log

| ID | Requirement |
|---|---|
| L1 | Keep one log for all devices on the server; every entry shows the event, the device or server, and the time |
| L2 | Record logins, wrong passwords, failed syncs, the result of every backup, deleted courses and files, and data exports |
| L3 | Keep entries on the device while the server cannot be reached, and send them with the next sync |
| L4 | Name each device automatically from its type, for example “iPhone”; the user is not asked |
| L5 | Never record answers, file contents, questions to the AI or passwords; the name of a deleted course or file may appear |
| L6 | Delete entries after 90 days |
| L7 | Show the log under Settings as plain text in a terminal window: one line per entry, newest at the bottom, problems in red; new entries appear while the window is open, and it scrolls along unless the user has scrolled up |

### Appearance

| ID | Requirement |
|---|---|
| V1 | Under Settings, choose the app colour (blue, teal, violet or grey), the background (black or dark blue) and the text size (normal or large), with a preview that changes at once |
| V2 | Save these choices on the device only, so phone and laptop can differ; apply them before the first screen is drawn, so nothing flashes |
| V3 | Red keeps its meaning with every choice: it is never offered as an app or course colour |

A study plan, reminders and store apps come after the first release.

## Offline use

The app always reads from and writes to the device first. The internet is only needed for AI work, uploads and sync.

| Action | Without internet |
|---|---|
| Open the app, browse downloaded courses, source pages and saved answers | Works |
| Practise saved exercises, take a saved mock exam | Works |
| Multiple choice and numeric grading | Works, with an instant result |
| Flashcards, and exporting answers and summaries | Work |
| Open text and code grading | Compare with the model solution and give yourself points, or queue it for AI grading |
| Repetition queue and topic statistics | Work |
| Ask a new question, write a summary, generate exercises, upload a file | Not available; the button explains why |

### Download for offline

- Each course has a **Download for offline** button that shows the size before it starts.
- A download contains the source pages, all saved exercises and all saved mock exams.
- The button offers to generate more first: 50 exercises and 2 mock exams by default.
- The course shows when it was last downloaded and whether newer material exists.

### Sync rules

1.  Every record gets its ID on the device, so it can be created without the server.
2.  Every change is saved locally together with an entry in an outbox.
3.  Every change is sent to the server immediately, and changes from other devices are fetched while the app is open. There is no Sync button. If the server cannot be reached, changes wait on the device and are sent when the app opens, returns to the foreground or regains the connection. When the user leaves the app, it makes one last quick try; nothing may depend on that try succeeding. This does not rely on background sync, which iPhones do not offer to web apps.
4.  Attempts are only ever added, never overwritten, so two devices cannot conflict.
5.  If the same item was edited on two devices, the newest change wins, field by field. The user is never asked. Results are not affected, because attempts are only added.
6.  An entry leaves the outbox only after the server confirms it. Sending it twice has no effect.

### Cases that must not lose work

- The app is closed in the middle of a mock exam: answers are saved after every change and the exam resumes.
- A new password is set while a device is offline: the app stays usable there and shows the login screen only when it reaches the server again.
- The device is short of space: the app warns before a download and never deletes attempts that have not been synced.
- An AI grade arrives after self-grading: the AI grade counts.

## Screens

The app is designed for the phone first and shows no courses until the user adds one. On phones, Home, Courses and Settings sit in a bottom bar.

| Screen | What it shows | Main action |
|---|---|---|
| Log in | Login and password | Log in |
| Home | Due exercises, exams with the days left and the nearest first, weakest topics; the number of waiting changes only while the server is away; before the first course only “Add your first course” and empty sections | Start practice |
| Server not reachable | Changes waiting on this device and when the server was last reached | Try again |
| Courses | All courses with the number of exercises due, or an empty page | Add course |
| New course | Name, optional exam date, language of the exercises, icon and colour | Add course |
| Icon and colour | 10 icons and 7 colours, with a preview of the course | Save |
| Topics | The user's own topic list | Add topic |
| Add material | Files, their type and the topics they cover | Add to course |
| Course | Practise and Create, topics with scores, material, exercise sets, mock exams, download; the Ask bar at the bottom | Practise |
| Create | Exercises or mock exam, topics, files, types, difficulty, number or minutes; then the progress, or what is missing after a failure | Create |
| Source page | The original page | Ask about this page |
| Ask | A panel over the course, opened from its Ask bar: file selection by name only, ideas to start, conversation with numbered sources and quotes, summary cards, saved answers and summaries | Send question |
| Summary | Sections with terms and short texts, each with a numbered source in the margin | Practise as flashcards |
| Export | PDF, Markdown, flashcards (CSV) and copy, for an answer or a summary | Choose a format |
| Practice | One exercise at a time: multiple choice, number, text, code or flashcard; then grade, solution and source | Check answer |
| Mock exam | Time left, question overview, answers, a question before handing in; then the results | Hand in |
| Settings | Links to Appearance, AI spending and Activity, server connection, storage, export, account | Open a section |
| Appearance | App colour, background, text size, with a preview | Choose |
| AI spending | Cost this month, split by purpose, and the monthly limit | Save limit |
| Activity | Running log of all devices and the server in a terminal window | None, only for reading |

No screen has a permanent offline label, including mock exams and their results. Home shows the number of waiting changes only while the server cannot be reached, and a button that needs internet explains why it is not available.

The app is dark for now and ignores the light or dark setting of the device; app colour, background and text size can be chosen (V1). All colours are named in one place, so a light theme can be added later. Uploaded pages keep their original colours.

## Architecture

The app is one web codebase with a small server. The screens never wait for the server, which is what makes offline use reliable.

![app architecture · device, server, AI provider](architecture.png)

| Part | Choice | Why |
|---|---|---|
| App | React, TypeScript, Vite | Large ecosystem, and the same code goes into the store apps later |
| Installable and offline | vite-plugin-pwa | Stores the app itself on the device |
| Local database | IndexedDB through Dexie | Holds structured data and files, and works in every current browser |
| Server | Node.js with TypeScript, in Docker on the mini PC | Small, and shares its data types with the app |
| Server database | Postgres, in a second container | Reliable, with good text search in German and English |
| Files | A folder on the mini PC | Simple to back up |
| Access | Tailscale Serve | Private network with HTTPS, which the app needs to install and work offline |
| Finding relevant pages | Postgres full-text search plus topic labels | No second AI service needed; add vector search only if the quality check fails |
| PDF reading | Poppler on the server | Keeps running while the phone is locked |
| Backup | restic, every night | Encrypted copies of the database and files in a second place |
| Tests | Vitest and Playwright | Playwright can switch the internet off during a test |
| Store apps, later | Capacitor | Packages the same web code for iOS and Android |

### Running it on the mini PC

- The app and server share one private Tailscale address with a valid certificate. Nothing is open to the public internet ([Tailscale guide](https://tailscale.com/docs/solutions/host-private-server-docker)).
- Phone, laptop and mini PC each run Tailscale. It is only needed for the first install, sync and AI features.
- Phones allow one active VPN at a time ([Tailscale FAQ](https://tailscale.com/docs/reference/faq/other-vpns)). If the server cannot be reached, the app says so and offers to try again.
- Both containers start again by themselves after a restart or power cut. Unfinished jobs continue where they stopped.
- The mini PC can be off without losing work. Changes wait on the device until it is back.
- iPhones can delete website data when storage runs low. The app asks for [persistent storage](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) and recommends adding it to the Home Screen.
- Other users or a public store release would need a publicly reachable server. The same containers can move to a hosted one.

## Data model

Seventeen tables hold everything. All except accounts, devices, jobs and ai_usage also exist on the device. The device keeps a read-only copy of the activity log, so the Activity screen reads the local database like every other screen; its own entries wait there until they are sent. Each table has an id created where the record is created, a user_id, created_at, updated_at and deleted_at. Every table that is synced also has field_times, the time of the last change of each field, so the newest change can win field by field.

| Table | Holds | Important fields |
|---|---|---|
| courses | One class | name, language, exam_date, icon, color, archived |
| materials | One uploaded file | course_id, kind (script, slides, exercise_sheet, old_exam, notes), topic_ids, file_path, status |
| pages | One page of a file | material_id, page_number, text, image_path |
| topics | One topic in a course | course_id, name, position |
| page_topics | Which page covers which topic | page_id, topic_id |
| exercise_sets | A request for exercises or a mock exam, and its progress | course_id, kind (practice or exam), title, duration_minutes, total_points, topic_ids, material_ids, types, difficulty, count, from_message_id, from_summary_id, status, written, checked, ready, error |
| exercises | One exercise with its solution | course_id, set_id, topic_id, type, difficulty, prompt, options, solution, rubric, points, source_page_ids, status |
| exams | One mock exam | course_id, set_id, title, duration_minutes, total_points, exercise_ids |
| exam_runs | One sitting of a mock exam | exam_id, started_at, draft_answers (answers and questions marked for review), handed_in_at |
| attempts | One answer to one exercise | exercise_id, exam_run_id, answer, photo_path, self_score, ai_score, override_score, feedback (points per criterion), grading_status |
| summaries | A summary written in Ask | course_id, conversation_id, reply_to, title, material_ids, status (writing, ready, stopped, failed), pages_total, pages_read, missing_pages, sections (heading, entries with term, text and source numbers), sources (number, page_id, quote), saved, error |
| messages | Questions and answers in Ask | course_id, conversation_id, role, text, material_ids, page_id, reply_to, outcome, sources (number, page_id, quote), saved |
| accounts | The single account | login, password_hash, password_set_at |
| devices | One phone or laptop | name, kind, session_hash, last_seen_at |
| jobs | Server work in progress | kind, status, progress, error |
| ai_usage | Cost of each AI call | purpose, model, input_tokens, output_tokens, cost |
| activity | One event in the activity log | event, is_problem, device_id (empty for the server), device_name, detail, happened_at |

- In messages, conversation_id groups the questions and answers of one conversation, reply_to links an answer to its question, outcome is one of answered, not_answered or failed, and page_id is the page of "Ask about this page".
- A summary answers a question in Ask: its reply_to is the question, and that question gets no answer in messages. Flashcards made from a summary form a set with from_summary_id; they are created on the device, so they need neither the server nor AI.
- grading_status is one of graded_on_device, self_graded, waiting_for_ai or graded_by_ai. Flashcards are always self_graded.
- The questions of a mock exam are the exercises of its set. They join practice once that exam has been handed in, so their solutions are not seen before.
- During a mock exam, answers are saved in draft_answers and become attempts when the exam is handed in. The answer in an attempt is then fixed. Only the score, feedback and grading status can be added later.
- The score that counts is override_score, then ai_score, then the device or self score.
- The repetition queue is calculated from attempts, not stored, so it cannot get out of step.
- The outbox exists only on the device.
- A field's time is the device time of the change, followed by the device id to decide between two changes in the same millisecond. The server limits a time that lies in the future to its own time, so a device with a wrong clock cannot win every change.

## AI design

The AI has four jobs: reading pages, answering, writing exercises and grading. Wrong exercises are the biggest risk, so every exercise is checked before it is shown.

### From upload to exercise

1.  The server extracts the text of each page. Pages with little text are sent to the AI as images.
2.  The AI matches each page to the topics that the user created.
3.  For a question or a set, the server finds the matching pages. It searches in the language of the material, even if the question is in another language.
4.  The AI writes exercises in a fixed format, using only those pages.
5.  The server rejects any exercise with missing fields or a source page that does not exist.
6.  A second AI call solves each multiple choice and numeric exercise without seeing the solution. If the results differ, the exercise is discarded.
7.  For open text and code, the second call checks the model solution and points scheme against the source pages.

### Summaries

1.  The cheap first call of every question in Ask also decides whether the user wants an answer or a summary. For a summary it gives a short title and what each entry should hold, for example a term and its definition.
2.  The server gives the AI every page of the ticked files in batches of about 24,000 characters, one batch per job run, so other work is not held up.
3.  For each batch the AI returns entries: a section heading, an optional term, a short text in the language of the request, and a source with a quote, using the page refs of that batch only.
4.  The server checks each quote as in A4 and drops entries without a valid source.
5.  The server merges the batches: entries with the same term (ignoring case and spacing) become one entry that keeps all sources; sections follow the order of the first page they come from.
6.  The progress (pages read of pages total) is synced, so the card in Ask shows it. A failed batch is retried once; after that its pages are listed as missing.
7.  The cost is counted under a new purpose, "Summaries", on the AI spending screen, and stops at the monthly limit like every other AI job.

### Exercise format

```json
{
  "type": "numeric",
  "topic_id": "…",
  "prompt": "A program is 80% parallel. What is the maximum speedup on 4 cores?",
  "options": null,
  "solution": {
    "value": 2.5,
    "tolerance": 0.01,
    "unit": null,
    "explanation": "Amdahl: 1 / (0.2 + 0.8 / 4) = 2.5"
  },
  "rubric": [
    {
      "points": 1,
      "criterion": "Uses Amdahl's law"
    },
    {
      "points": 1,
      "criterion": "Correct result"
    }
  ],
  "points": 2,
  "source_page_ids": [
    "…"
  ]
}
```

### Grading rules

- The AI gives points per criterion and quotes the part of the answer that earned them.
- It accepts correct solutions that differ from the model solution. For ethics cases it grades the reasoning and the use of course concepts, never the opinion.
- It says when it is unsure or cannot read a photo, instead of guessing.
- Numeric and multiple choice grades are always calculated by code, never by AI.

### Provider layer

All AI calls go through one interface with two functions: generateText and generateStructured. Model names live in the configuration: a cheaper model for labelling pages, a stronger one for exercises and grading.

### Quality check

Before the first real use, review 30 generated exercises by hand, 15 each from the ethics and LLM courses. At least 27 must be correct, answerable from the slides and linked to the right page. Repeat the check after any change of model or prompt.

## Security, privacy and cost

The API key stays on the server, course material stays private, and AI spending has a hard monthly limit.

**Security**

- The app requires a login. There is no open sign-up: only while no account exists does the login screen offer to create the single account, so create it right after setting up the mini PC. A command on the mini PC can also create it and sets a new password. The password is stored only as a hash.
- The server checks the login on every request, even inside the private network. The API key is in a settings file on the mini PC, never in the code.
- Text inside uploaded files is treated as material, never as instructions to the AI.
- AI output is cleaned before it is displayed, so it cannot run code in the app.

**Privacy**

- Course material and results are stored on the mini PC, with its disk encrypted.
- Pages are sent to the AI provider to create answers and exercises. Check for each course whether the lecturer allows this, especially for old exams.
- Material is never public, and there is no sharing in the first release.
- Settings offers an export of all data and the deletion of the account.

**Cost**

- The default AI limit is €10 per month, set on the server. A warning appears at 80%.
- At 100%, AI features stop and everything offline keeps working.
- A second limit is set in the AI provider's own console as a safety net.
- Before a large job, the app shows an estimated cost.
- Page text and labels are stored, so no page is processed twice.

## Build milestones

The app answers questions from your files after milestone 4 and creates exercises after milestone 5. Each milestone ends with a check that must pass before the next one starts.

| Milestone | Builds | Done when |
|---|---|---|
| 1. Offline shell | Installable app with its icon, dark theme, navigation, empty screens, local database, courses and topics | With the internet off, the app opens, and a new course with topics survives a restart |
| 2. Account and sync | Mini PC setup with Docker and Tailscale, login, server database, outbox, automatic sync, backup, activity log | A course created offline on the phone appears on the laptop after reconnecting, exactly once and without pressing anything; of two edits to the same name, the newest wins; a backup restores into an empty database; a failed sync and a failed backup appear in Activity |
| 3. Material | Upload, page text, matching pages to topics, source page view, AI provider layer, spending limit and AI spending screen | A 100-page PDF is processed, an interrupted upload resumes, and AI calls stop at the limit |
| 4. Ask | Page search, answers with numbered sources, quote check, saved answers | 20 test questions show correct quotes from the right pages; 5 questions that the files do not answer are recognised as such |
| 5. Exercises | Generation, checks, practice, all grading types, course download | The 30-exercise quality check passes, and a saved set can be practised offline |
| 6. Mock exams | Exam builder, timer, results by topic | A full exam is taken in flight mode, including closing and reopening the app |
| 7. Repetition | Due exercises, weak topics, Home screen in use | Due dates follow rule R2 and never pass the exam date |
| 8. Store apps | Capacitor for iOS and Android | Offline and sync checks pass on a real iPhone and a real Android phone |
| 9. Summaries and export | Summaries in Ask, summary page, export of answers and summaries as PDF, Markdown, CSV and text, flashcards | "All terms and definitions" on a 100-page slide deck lists terms from all parts of the deck, and every quote is on its page; a summary can be stopped and resumed; the PDF opens on an iPhone and an Android phone; the CSV imports into Anki; flashcards work in flight mode |
| 10. Look and customisation | Exam sheet fields, two-tone icons, floating bottom bar, course icons and colours, Appearance, flashcards that turn over | A course icon and colour chosen on the phone appear on the laptop; courses from before the update get an icon and different colours; every app colour with both backgrounds and both text sizes passes the contrast check of 4.5:1 and cuts nothing off at 360 px width; the last row of Home can be scrolled clear of the bar |

Milestone 8 is not part of the first release.
