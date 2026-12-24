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
| `raised` | `#14171E` | Bars that float over the page: the bottom bar and the Ask bar |
| `scrim` | `rgb(5 8 16 / 0.72)` | Darkens the screen behind a sheet such as "Hand in now?" |
| `pressed` | `rgb(255 255 255 / 0.08)` | Laid over a button, row, chip or tab while it is pressed |

Course colours. Each has a light tone for the icon and a dark tone for the tile behind it:

| Token | Value | Use |
| --- | --- | --- |
| `course-blue` | `#A3B8FF` | Icon |
| `course-blue-tile` | `#1A2340` | Tile |
| `course-teal` | `#6FD3C4` | Icon |
| `course-teal-tile` | `#0E2E2A` | Tile |
| `course-green` | `#9BD186` | Icon |
| `course-green-tile` | `#1A2E14` | Tile |
| `course-yellow` | `#E6CB62` | Icon |
| `course-yellow-tile` | `#312A0C` | Tile |
| `course-violet` | `#CDB4FF` | Icon |
| `course-violet-tile` | `#2A1E47` | Tile |
| `course-pink` | `#F5A8D3` | Icon |
| `course-pink-tile` | `#3A1A2E` | Tile |
| `course-grey` | `#C3CAD8` | Icon |
| `course-grey-tile` | `#22262F` | Tile |

The app colour replaces these tokens. Blue is the default and has the values above:

| App colour | `primary` | `primary-text` | `selected` | `selected-border` | `selected-text` |
| --- | --- | --- | --- | --- | --- |
| Teal | `#0F766E` | `#7FD8CB` | `#0E2E2A` | `#4DB5A7` | `#BDEDE5` |
| Violet | `#7440D6` | `#CDB4FF` | `#2A1E47` | `#A888EE` | `#E4D7FF` |
| Grey | `#566074` | `#C9D1E0` | `#22262F` | `#96A0B5` | `#E1E6F0` |

The dark blue background replaces `background` with `#0E1424`, `surface` with `#182036`, `raised` with `#1E2742`, `line` with `#2E3A5A`, `control-border` with `#7482A6` and `paper-line` with `#26314F`. Black is the default. Set the choices as attributes on the root element and keep these values in `tokens.css` too.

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

- Designed at 390 × 844. Side padding 20 px, radius 8 px, gaps 8, 12 and 20 px. Bars that float over the page are fully round; everything that lies on the page keeps the 8 px radius.
- The large text size multiplies every text size and line height by 1.19 (body text 19/27). Rows and buttons grow with their text.
- Touch targets are at least 44 px high, main buttons 48 px.
- Home, Courses and Settings have the bottom bar. All other screens have a back or close button.
- Scores and points sit to the right of the red margin line, in the mono font. Home shows the days left until an exam in the same place.
- Activity is a plain terminal window in the mono font, 13/20, on `terminal`: time in `muted`, device in `primary-text`, text in `ink`, problems in `correction`.
- No permanent offline label and no emoji. Icons are 2 px line icons in two tones: the main shape in the text colour, one detail in `selected-border`, for example the door of the house or the lines on a page. Arrows, plus, close and tick have one tone. An icon on a filled button has one tone.
- A laptop layout is not designed yet. Until then, centre the phone layout with a maximum width.

## Patterns

- **Fields are rows on an exam sheet** (screens `45` and `48`). Fields that belong together share one `surface` sheet with a `control-border` outline and lines between the rows. Each row has its label on top (14/20, `muted`), the value below (18/26, 600) and, right of the red margin line (64 px wide), one mark: the icon of the field, the chevron of a list, the eye of a password or the unit of a number. The whole row is the touch target and opens the date picker, list or keyboard.
  - Selected: `selected` behind the row, a 3 px `primary-text` line at its left edge, and the label in `primary-text`. This replaces the focus ring inside a sheet.
  - Error: a 3 px `correction` line at the left edge and the message with its icon under the value, linked with `aria-describedby`.
  - Cannot be changed: value in `muted` and a lock in the margin.
  - A long answer is one sheet with lined paper; its points stand at the top of the margin. A code answer keeps its own layout.
  - A hint under a field appears only if the label cannot say it. "Any module at your university" and "You can add or change it later" go.
- **The bottom bar floats** (screens `43` and `44`): 20 px from the sides and 24 px from the bottom, or 12 px above the safe area if that is more; 64 px high, fully round, `raised` with a `control-border` outline and a soft shadow. The page scrolls under it and fades into `background`; the page ends with enough space that its last row can be scrolled clear of the bar.
  - The current tab has a round `selected` highlight, with its icon and label in `selected-text`. When another tab is tapped, the highlight glides there in 320 ms with a slight overshoot, `cubic-bezier(.3, 1.25, .4, 1)`, and the new page fades in over 200 ms. The bar must stay mounted while the page changes, or the highlight cannot glide.
  - With reduced motion, both change at once.
- The Ask bar on the course screen has the same round shape on `raised`, 60 px high, with a round 44 px send button (screen `47`). The field inside the Ask panel follows it.
- A course shows its icon on a coloured tile wherever its name is a row title or page title: Courses, exams on Home, the course screen. The colour is never the only sign, because the icon and the name are always there.
- Turning a flashcard flips it around its vertical axis in 400 ms, like paper. The definition is on the back, so it cannot be read or reached by a screen reader before. With reduced motion, the card changes without the flip.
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
| `43-TabsFloat.png` | Home, with the floating bar |
| `44-CoursesLook.png` | Courses, with their own icons |
| `45-AddCourseSheet.png` | Add course, exam sheet |
| `46-CourseLook.png` | Icon and colour of a course |
| `47-CourseFloat.png` | Course, with the round Ask bar |
| `48-FieldStates.png` | Fields, all kinds |
| `49-Appearance.png` | Settings, appearance |

Screens `43` to `49` are newer than the others. Where they differ in fields, icons, bars or colours, they are right.

In "Ask, choose files", files are listed by name only.
