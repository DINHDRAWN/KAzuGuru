# Design

The look comes from a corrected German exam: lined paper, blue ink, and points in a red margin on the right. The app is dark only.

## Colours

| Token | Value | Use |
| --- | --- | --- |
| `background` | `#000000` | Page |
| `surface` | `#0D0F14` | Lists, inputs, secondary buttons, bottom bar |
| `ink` | `#E6EBF5` | Text |
| `muted` | `#A3AAB8` | Secondary text, points a question is worth |
| `line` | `#22262F` | Borders between rows, empty part of progress bars |
| `control-border` | `#6F7685` | Borders of inputs and secondary buttons |
| `primary` | `#2F55D9` | Fill of main buttons and progress bars, with white text |
| `on-primary` | `#FFFFFF` | Text and icons on `primary` |
| `primary-text` | `#A3B8FF` | Links, text buttons, active tab, focus ring |
| `selected` | `#1A2340` | Background of selected items and messages |
| `selected-border` | `#7E99F5` | Border of selected items, line above the active tab |
| `selected-text` | `#CBD7FF` | Numbers and buttons on a blue background |
| `correction` | `#FF9E8A` | See the rule below |
| `margin-rule` | `#B9604D` | The red margin line |
| `paper-line` | `#181B22` | Lines in text answers, every 28 px |
| `terminal` | `#000000` | Background of Activity |
| `highlight` | `#FFE88F` | Quoted passage on a source page, with `#131B2E` text |
| `page` | `#FFFFFF` | Background of an uploaded page shown as text |
| `page-ink` | `#131B2E` | Text on `page` and on `highlight` |
| `scrim` | `rgb(5 8 16 / 0.72)` | Darkens the screen behind a sheet such as "Hand in now?" |
| `pressed` | `rgb(255 255 255 / 0.08)` | Laid over a button, row, chip or tab while it is pressed |

- Define every colour once as a CSS variable with these names and never write a colour value in a component. A light theme may follow later.
- Set `color-scheme: dark`, so date pickers, lists and scroll bars are dark too. Ignore the light or dark setting of the device.
- `correction` marks only lost points, scores below 50, the topic that lost the most points in a mock exam, errors and permanent deletion. A total such as 6/8 is in `ink`; only a total of 0 uses `correction`. What a question is worth is in `muted`.
- Uploaded pages are shown on white in their original colours. Never invert or dim them.

## Type

- Text: Schibsted Grotesk, weights 400 to 800
- Numbers, points and timers: Spline Sans Mono, 500 and 600
- Bundle both fonts with the app, because it has to work offline. The images in `design/screens` use fallback fonts in places; this table is right.
- Sizes: page title 34/40, subpage title 28/34, section 18/24, body 16/22, secondary 14/20

## Layout

- Designed at 390 × 844. Side padding 20 px, radius 8 px, gaps 8, 12 and 20 px.
- Touch targets are at least 44 px high, main buttons 48 px.
- Home, Courses and Settings have the bottom bar. All other screens have a back or close button.
- Scores and points sit to the right of the red margin line, in the mono font. Home shows the days left until an exam in the same place.
- Activity is a plain terminal window in the mono font, 13/20, on `terminal`: time in `muted`, device in `primary-text`, text in `ink`, problems in `correction`.
- No permanent offline label and no emoji. Icons are 2 px line icons.
- A laptop layout is not designed yet. Until then, centre the phone layout with a maximum width.

## Patterns

- Every button, link, row, chip and tab shows `pressed` over its colour from the moment it is touched, so a tap is seen at once. It never changes the size or place of anything.
- Deleting a topic shows "Topic 2 deleted" with Undo above the main button for 10 seconds.
- "Hand in" sits at the top of a mock exam, away from "Next question", and always opens the question "Hand in now?". "Keep working" is the main button there.
- A graded number looks like a graded multiple choice answer: the points at the top right, the correct result in blue, a wrong one in `correction`, each with a label. Graded code looks like a graded text answer.
- The row of characters above the keyboard in a code answer inserts the character at the cursor. Tab inserts four spaces.
- Ask is a panel, not a page. The course screen has an Ask bar at the bottom: chat icon, "Ask about this course" and a send button. It floats there without the band and line of screen `17`: the course scrolls under it and fades into `background` just above it. Tapping it opens a sheet over the course with a grab handle, the course still visible above it, and the keyboard open. Dragging the sheet up or scrolling the conversation fills the screen; the chevron, a swipe down or Back closes it. Screens `22`–`25` and `36` show what the panel holds.
- In a summary, each source number sits to the right of the red margin line, in `primary-text` and the mono font, and opens the source page. Terms are bold, their texts in `ink`.
- A summary being written shows as a card in Ask with a progress bar, "Reading pages 41–80 of 112" and Stop. A finished one shows as a card that opens the summary page.
- Export opens a sheet with PDF, Markdown, Flashcards (only when a summary has terms) and Copy text. Answers get an export button beside "Make exercise" and "Save answer".
- The PDF is printed on white with `page-ink`, never in the dark theme: title, course, files and date, sections, source numbers as small raised numbers, and a "Sources" list at the end with file, page and quote. A4 and US Letter both work. Use a print style sheet and the browser's print dialog, which also saves PDFs on phones.
- A flashcard shows the term on lined paper, then "Turn card" shows the definition and its source. "Not yet" and "Knew it" are the only grades.

## App icon

`design/icons` holds the icon as SVG and as PNG in 32, 180 (iPhone), 192 and 512 px. The icons have square corners, because phones round them. The K stays inside the safe area, so the 192 and 512 px versions can also be used as `maskable`.

## Accessibility

- Real buttons, links and labelled inputs; visible focus ring
- Text contrast of at least 4.5:1; never use colour as the only signal
- Respect the system setting for reduced motion

## Screens

Names, numbers, dates and course content in the images are sample data. `design/source` holds the markup of each screen as a reference for exact values. It does not run on its own and is not production code.

| Image | Screen |
| --- | --- |
| `01-Main.png` | Home, first start |
| `02-Courses.png` | Courses, empty |
| `03-Settings.png` | Settings |
| `04-AiSpending.png` | AI spending |
| `05-Activity.png` | Activity |
| `06-Login.png` | Log in |
| `07-LoginWrong.png` | Log in, wrong password |
| `08-AppIcon.png` | App icon |
| `09-HomeFilled.png` | Home, in use |
| `10-HomeWaiting.png` | Home, changes waiting |
| `11-HomeOffline.png` | Server not reachable |
| `12-NewCourse.png` | Add course |
| `13-CourseEmpty.png` | New course, empty |
| `14-AddTopics.png` | Topics |
| `15-TopicDeleted.png` | Topic deleted, with undo |
| `16-AddMaterial.png` | Add material |
| `17-Course.png` | Course, in use |
| `18-Generate.png` | Create exercises or a mock exam |
| `19-Creating.png` | Creating exercises |
| `20-CreateFailed.png` | Creating exercises, problem |
| `21-CoursesFilled.png` | Courses, in use |
| `22-AskStart.png` | Ask, choose files |
| `23-Ask.png` | Ask, answer with sources |
| `24-AskPage.png` | Source, exact passage |
| `25-AskNone.png` | Ask, not in your files |
| `26-Practice.png` | Practice, case question |
| `27-PracticeResult.png` | Practice, graded |
| `28-PracticeChoice.png` | Practice, multiple choice |
| `29-PracticeChoiceResult.png` | Practice, multiple choice graded |
| `30-PracticeNumber.png` | Practice, number |
| `31-PracticeCode.png` | Practice, code |
| `32-SourcePage.png` | Source page |
| `33-MockExam.png` | Mock exam, offline |
| `34-MockHandIn.png` | Mock exam, hand in |
| `35-MockResults.png` | Mock exam, results |
| `36-AskSummary.png` | Ask, summary being written |
| `37-Summary.png` | Summary |
| `38-SummaryExport.png` | Summary, export |
| `39-SummaryPrint.png` | Summary as PDF |
| `40-Flashcard.png` | Flashcards, term |
| `41-FlashcardBack.png` | Flashcards, definition |
| `42-AskPanel.png` | Ask panel over the course |

In "Ask, choose files", files are listed by name only.
