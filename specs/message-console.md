# Spec: a message console for build and runtime messages

Status: built (December 2026), in five steps: build messages, the collector, the view, the
browser test, the documentation. Awaiting the user's check on their Android phone. Decisions
marked **Decided** were settled with the user, or proposed and not objected to. Written for an
agent picking this up without the conversation that produced it. Read `CLAUDE.md` first: its
rules on working style (plan in numbered steps, one step at a time, wait for the go-ahead; never
commit or push), the scrollytelling design decisions and the testing checklist all apply.

## Background

Authors make mistakes in two places, and today they are reported in two places:

- **The build** prints warnings to the terminal through `build/report.mjs`: Pandoc's and the Lua
  filter's warnings, Sass's `@warn` and `@debug`, SVGs not inlined (`warning: <docx>:
  media/imageN.svg not inlined: <reason>`), images without alt text, notes, a missing date.
  Errors that stop the build (`ContentError`, Sass errors) produce no page.
- **The `Page` runtime** (`build/site/scroll.js`) sends every message through one object,
  `console_` (about line 169), as `console.error` or `console.warn` with a `[Page]` prefix, or
  `console.log` for `Log()`. The user's rule (fail loudly): nothing a lesson script gives is
  dropped without a message, and these were always meant to be collected into an on-page
  display. Errors thrown by the lesson script itself (a typo such as `Page.Elemnt(…)` throws a
  `TypeError`) appear only in the browser's console.

The two are often linked. For example, an SVG the build refused stays an `<img>`, so a later
`Part()` on it is a runtime error ("an SVG the build couldn't inline; see the build's
warnings"). The author, checking a lesson on a phone, can see neither.

## Goal

One message console on the page that shows the page's build messages and its runtime messages
together. It opens by itself when there is an error, and is otherwise one button press away. It
is for authors, never readers.

## Decided

### Who sees it

- **On by default on a local preview:** `localhost`, `127.0.0.1`, `[::1]` and `file:`. The user
  previews with VS Code's local server. (Found in step 2: Chrome runs no module scripts on a
  `file:` page, so neither `scroll.js` nor `console.js` runs there; `file:` stays on the list
  harmlessly. Note it in the README.)
- **Anywhere with `?pagedebug`** in the address, so the user can check a published lesson on a
  phone. `?scrolldebug` turns it on too, since anyone looking at range markers wants the
  messages.
- **`?pagedebug=off`** turns it off even on a local preview, so a page can be seen as a reader
  sees it. The tests use this too (see Testing).
- **Off on the published site otherwise:** a reader sees nothing, and nothing changes on the
  page.

The rest of this spec calls these conditions "on" and "off".

### What it shows

- **The console UI** is a panel separate from the content, with a button to open and close it.
  When on, the button is always there, showing the counts, such as "2 errors · 1 warning", or
  nothing to report.
- **It opens by itself** when there is an error, whether at load or later, as the reader
  scrolls. Warnings only change the button's counts.
  - **Decided:** build warnings count as warnings, not errors.
    The build has no errors in the page, since a build error stops the build. A refused SVG is a
    build warning, but a `Part()` on it is a runtime error, which opens the console.
- **Once the author closes it,** it stays closed for the rest of that page load: a new error
  updates the counts but doesn't reopen it. A reload starts again.
- **Messages, most severe first** (**Decided** in step 3, replacing "build first, then
  runtime"): broken, errors, warnings, then Sass debug notes; within each kind, build messages
  first, then the runtime's in the order they happened. An error that opens the console is then
  at the top, not below the fold under build warnings. Each says where it came from (build or page) and its kind (error, warning, or Sass
  debug note for the build's `@debug`, or broken), in the existing wording, without the
  `[Page]` prefix. **Decided:** Sass debug notes are listed but not counted on the button, as
  in the terminal; a starting point, to revisit after use.
- **Repeats:** an identical message (same source, kind and text) is shown once, with a count
  ("×3"). Some warnings repeat on every remeasurement, such as after each resize.
- **`Log()` is left out.** It is deliberate tracing and would bury the problems; it stays in the
  browser's console.
- **Everything still goes to the browser's console** as now, whether the console UI is on or
  off.

### What is collected at runtime

- Every `console_.error` and `console_.warn` in `scroll.js`.
- Errors nothing caught: the window's `error` event (including a syntax error in the lesson
  script, which a module script reports there) and `unhandledrejection`.
- A module script that fails to load fires `error` on its `<script>` element, not on the
  window. Catch it with a capturing listener on the document and report which file failed. The
  lesson script itself is inline in the page (`build.mjs` writes it there), so it can't fail to
  load; what can is `site/scroll.js`, or a file the lesson script imports, which fires `error`
  on the lesson's inline `<script>`.
- Messages from before the page finished loading must not be lost, so the collector starts
  before `scroll.js` and the lesson script run.
- **Broken pages are a class of their own** (see "Broken: the page's script didn't run").
- Keep the element each message is about, where `console_` is given one (some calls already
  pass it, as `Part()` does), with the message. Pointing at it is a later step (see Out of
  scope).

### Broken: the page's script didn't run

**Decided.** Most messages are about mistakes the page survives, more or less: an image that
wasn't inlined, a lookup that found nothing. A page whose script didn't run at all is a
different class, and is reported as one.

- **A third kind, "broken",** above an error, for:
  - `site/scroll.js` failing to load (it defines `Page`, so nothing in the lesson script can
    work);
  - a file the lesson script imports failing to load (the lesson script then doesn't run);
  - a syntax error in the lesson script (none of it runs). A mistake that throws partway
    through, such as `Page.Elemnt(…)`, stays an ordinary error, because what came before it
    ran.
- **The message names the cause,** such as the file that failed to load, as its URL appears in
  the page (`../site/scroll.js`), or the lesson's file (`the-story-so-far.js`).
  - **Found in step 2:** the browser reports a failure anywhere in a script's imports as an
    error on the script's own element, without naming the file. So the message says "`<file>`,
    or a file it imports, couldn't be loaded, so it didn't run", adds "and nor did the page's
    script, which needs it" for `scroll.js`, and points to the browser's console for the file.
    A failed import of the home page's `search.js` is reported the same way.
  - **Known gap, accepted:** any uncaught `SyntaxError` counts as broken, including a
    `JSON.parse()` failure at run time. Rare; the message still carries the browser's text.
- **Knock-on errors are left out of the console.** Once `scroll.js` has failed, the lesson
  script throws `ReferenceError: Page is not defined`, which is true but misleading. The console
  drops uncaught errors that follow a broken message, so the author sees one cause, not its
  symptoms. The browser's console still shows them all, as now.
- **The console opens and shows broken messages first,** and the button names the problem
  instead of counting, such as "Script didn't run". Wording and look are the user's (see The
  look is the user's).
- **The limit:** if `console.js` itself fails to load, nothing can report anything. Accepted: it
  is one small file with no imports, shared by every page, so its loss shows at once.

### Lines in the lesson's own file

**Decided (step 2).** The lesson script is inline in the page, so the browser counts an error's
line from the top of the page, which means nothing to an author. The build marks the lesson
script's tag with its file and the page line its first line is on
(`<script type="module" data-lesson-script="the-story-so-far.js" data-first-line="200">`), as
the last step after Pandoc, on every page with a script, whatever `buildMessages` says. The
console reports `TypeError: Page.Elemnt is not a function (the-story-so-far.js line 8)`; an
error in another file names it (`site/scroll.js line 1234`). A `//# sourceURL=` comment was
tried and rejected: it fixes runtime errors but not syntax errors.

### Build messages

- **Changed after review (December 2026): on by default.** The user's reasoning is that build
  messages are logged because they help explain runtime errors, so they must be there when one
  happens. Every page now carries them unless its `index.json` has `"buildMessages": false`,
  and the button on such a page says "No page problems", not "No problems". This replaces the
  opt-in rule below, and "with the option on" elsewhere in this spec now means "by default".
- **Originally: off unless the page asked for it:** a page's `index.json` takes an optional
  `"buildMessages": true` (lesson pages and the home page alike). Without it, or with `false`,
  the build captures nothing for the page and the page's HTML is exactly as now. It is a narrow
  debug switch: it governs only build messages in the page, not the console, which still shows
  runtime messages wherever it is on. Any value but `true` or `false` is a `ContentError`.
  - **Claude's call, for the user to confirm:** when the console is on but the page doesn't
    capture build messages, the console says so in one quiet line ("Build messages aren't
    included: add \"buildMessages\": true to index.json"), so an empty list isn't mistaken for
    a clean build.
- **Inlined in the page** (**Decided**, the user's choice over a separate file): a
  `<script type="application/json">` block holding the records, which the browser neither runs
  nor renders. With the option on, it is written on every page, as `[]` when there are none, so
  the console can tell "no build messages" from "not captured". Advantages: no request, no
  missing-file case, it works on `file:` (where `fetch()` doesn't), and the messages are there
  before any script runs.
  - Escaped so no message can end the element early (`<` written as `\u003c`).
  - Written after SVG inlining, since that is where refused SVGs are reported; `build.mjs`
    already rewrites the page then.
  - Its cost, accepted: with the option on, the build's warnings, repository paths included,
    are in the published page's source for anyone who looks. Turn it off before publishing if
    that matters.
- **Each message is a record with the page as its own datum** (**Decided**):
  `{ "page": …, "kind": …, "where": …, "message": … }`, keys in that order. `page` is the page
  `build.mjs` is working on when the message is made, given to `report.mjs` by the build, not
  worked out from `where`: a page's messages come from three passes (`readConfig`, such as the
  missing date, naming `index.json`; `readStyle`, whose Sass warnings may name
  `build/sass/_page.scss`; and `buildPage`, Pandoc's and `svg.mjs`'s, naming the docx), so
  `where` doesn't reliably say which page a message belongs to. `kind` is `warning` or `debug`.
- **Names exactly as the build printed them** (**Decided**): `where` and `message` are what the
  terminal shows, word for word, so the console on a phone reads the same as the terminal,
  and an author or agent can find what to fix. Repeat builds stay byte-identical.
- **Every build message belongs to a page.** Checked against the code: the only line naming no
  page is the closing count (`report.summary()`), which isn't a message.
- **The terminal output doesn't change.**
- **Linked messages:** where the runtime reports a problem the build caused, it names the same
  thing the build's message names, in the same form, so the author can match them by eye. In
  particular, the `Part()` error for a refused SVG names its file (`media/image4.svg`, from the
  `<img>`'s `src`), as the build warning does.
- **Incremental builds** (roadmap item 2) must count `buildMessages` among a page's inputs, and
  replay a cached page's messages to the terminal and into the page. Note it in the roadmap.

### Loading

- **The collector is a separate module, `build/site/console.js`,** loaded on every page from
  the templates, before `scroll.js`, because a page without a lesson script can still have
  build messages. `scroll.js` imports it and hands it every message from `console_`, the one
  place to hook in.
- **When off,** readers download at most this one small module, which only collects runtime
  messages (they still go to the console), and the page is unchanged. Build the UI, read the
  inlined build messages and add anything to the page only when on. Splitting the UI into its own
  module, imported only when on, is your call.
- **No public API:** lesson scripts can't read, add or clear messages, and nothing new goes on
  `window`. `console.js`'s one export, `claimReporter()`, gives its reporter once, to `scroll.js`,
  which runs before the lesson script, so a lesson script importing `console.js` gets `null`.
- **Off means off:** `console.js` installs no listener and keeps nothing.

### Layout ground rules

- The console sits outside `<main>`. Lookups (`Page.Element()` and the rest) and the Sass mixins
  never find it.
- It takes no space in the flow. It is `position: fixed` above the page, and causes no sideways
  scrolling and no scroll container around content.
- With the console off, every page renders as now: the standing comparison
  (`tests/svg-inlining-invisible/pixels.mjs`) and screenshots are unchanged.
- The button must not hide anything an author needs to check. Held pins sit at the top or the
  bottom of the screen, and the title page's scroll cue is bottom right. Propose a place.
- Its colours are tokens on `:root` in `site.css`, like everything else.

### The look is the user's

**Decided (step 3):** placement A, a pill in the bottom-left corner (`left: var(--gutter)`,
`bottom: 1.25rem`), mirroring the scroll cue. Chosen over a top-right pill and a narrow tab in
the left gutter, knowing that on a phone it covers the bottom-left corner of a pin held at the
bottom of the screen (seen: "Row heading 2" of `the-story-so-far`'s table). The panel rises
from the bottom on phones, up to 60% of the screen, and is a card in the bottom-left corner
from 40rem; its header repeats the counts. Interface text is Open Sans at 0.6rem.

Build one plain version in the site's style, then show the user screenshots of the button
closed, with no messages and with some, and the console open, with a long list, at 390 and
1440px. Offer two or three options for where the button sits and how it looks, and let the user
choose before finishing the documentation.

## The lessons

No lesson changes. `test` already has a runtime warning (a range the page is too short to
finish), and `the-story-so-far` has build warnings (images without alt text). Both are real
cases to show.

## Out of scope

- **Pointing at the element** a message is about (tapping a message scrolls to its element and
  outlines it). Keep the element with each message now, so this is cheap later.
- Build errors that stop the build. They produce no page, so the terminal remains their place.
- Reporting a failure of `console.js` itself.
- Showing the console to readers.
- `Log()` in the console.

## Testing

Add `tests/message-console/` (see `tests/README.md`), with a `check.mjs` for the build side and a
`pixels.mjs` (or a browser test by another name, using the same `TEST_TOOLS`) for the page side.
Use a scratch lesson through the real build (`lib/scratch-build.mjs`) with deliberate mistakes:

- **Build side:** a refused SVG, an image without alt text, a Sass `@warn` and `@debug`, and a
  missing date. With `"buildMessages": true`, each page's inlined block holds exactly the page's
  messages, matching the terminal's lines word for word, `page` set right for each pass
  (including a Sass warning naming a partial). A clean page gets `[]`. Without the option, or
  with `false`, the page is byte-identical to a build without this feature. A bad value is a
  `ContentError`. The terminal output is unchanged. Repeat builds are byte-identical.
- **Page side,** with the console on:
  - a lookup that finds nothing, an unknown option, a `Part()` on the refused SVG (naming the
    same file as the build warning), a typo that throws, and a rejected promise;
  - broken pages, one each: `scroll.js` missing, a lesson import missing, a syntax error in the
    lesson script. Each shows exactly one broken message naming its cause, and no knock-on
    errors, while the browser's console still has them;
  - a page without `buildMessages` shows the "not included" line and no build messages;
  - the button's counts and the console's list match the browser's console exactly, repeats
    counted;
  - it opens by itself on an error at load and on one that happens while scrolling, stays
    closed after the author closes it, and doesn't open for warnings only;
  - no sideways scroll at all six widths, and nothing in `<main>` moves (compare element boxes
    with the console on and off).
- **Off:** on a published-looking host (serve under a name other than `localhost`) without the
  option, and with `?pagedebug=off` on `localhost`, the page has no console, makes no extra
  request beyond `console.js`, and every page's screenshots are unchanged.
- **Existing tests:** found in step 4: the pixel tests serve the site as `http://site.test/`, a
  published host, so the console is already off there; they need no change, and the browser
  test checks that `site.test` is off. `npm test` passes.
- **Built (step 4):** `tests/message-console/browser.mjs`, a browser test that isn't a pixel
  comparison, so `tests/run.mjs` now runs `browser.mjs` files too. About 13 seconds. Being
  `position: fixed`, the console can't make the page scroll sideways (a 120vw button left
  `scrollWidth` unchanged), so the test also checks that no part of it reaches past the
  screen's sides, closed and open, and that Close can be clicked for real. Proved to fail on
  ten sabotages: knock-on errors kept, no opening by itself, reopening after closing, no
  counting of repeats, always on, a button and a panel wider than the screen, the console
  inside `<main>`, no ordering, and line numbers off by one.
- Prove each check can fail.

## Documentation

- `README.md`: how authors see messages (a local preview, `?pagedebug`, `?pagedebug=off`), what
  is in the console, broken pages, and `"buildMessages"` in `index.json` (including that its
  messages are public on a published page).
- `CLAUDE.md`: the map entries for `console.js`, `report.mjs` and `build.mjs`; a design decision
  for the console; the roadmap item updated and incremental builds noted (`buildMessages` as an
  input, messages replayed).
- Remind the user at the end that their changes are uncommitted.
