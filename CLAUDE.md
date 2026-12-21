# CLAUDE.md

MixedJames is a personal medical-education site of short-form lessons. Lessons are written in
Word, converted by Pandoc into static HTML in `output/`, and published by GitHub Pages from
`mixedjames/mixedjames.github.io` (<https://mixedjames.github.io>).

Read [project-description.md](project-description.md) for the spec and [README.md](README.md)
for how the build is used. Keep both up to date when behaviour changes.

## How the user works

- Plan first, as numbered steps. Do one step at a time and wait for the go-ahead before each.
- The user manages git and drives every commit and push. Never commit or push. Reminders
  are welcome, for example uncommitted output after a build.
- Test against real files and report with evidence (measurements, screenshots), not
  assumptions.
- The user owns the visual design. Propose and show options; don't decide them silently.
- Keep the build readable to humans. Prefer structure in the template and CSS over clever
  build code.
- Everything we write or generate stays human-readable: no minification, and JSON written with
  indentation and a fixed key order. Vendored third-party libraries (`build/site/vendor/`) may
  be minified black boxes.

## Commands

```sh
npm ci          # installs the pinned dependencies (once, and after package-lock.json changes)
npm run build   # copies build/site/ to output/site/ and rebuilds every page
npm test        # every tests/*/check.mjs; pixel and browser tests too when TEST_TOOLS is set
```

Requires Pandoc 3.x (tested with 3.8.2.1) and Node 20 or later. The npm dependencies are
`sass` and `@xmldom/xmldom`, each pinned to an exact version. Never add another without asking
(see the page stylesheets and SVG images decisions). `.npmrc` leaves out optional dependencies, such as Sass's native file
watcher. Repeat builds must give byte-identical output.

## Map

| Path | Role |
|---|---|
| `build/build.mjs` | Finds each `content/**/index.json`, reads each page's `style` (compiling `.scss` with Sass, loaded only when needed, with `build/sass/` on the load path, while checking, so Sass errors stop the build before anything is written), runs Pandoc per page, inlines the page's SVG images with `build/svg.mjs` (loading `@xmldom/xmldom` only when a page has one), copies each page's `assets` beside it, copies `build/site/` to `output/site/`, passes the `siteroot` variable (such as `../`) to the template. After Pandoc, in one read and write: SVG inlining, then the page's build messages into `head.html`'s empty element unless `index.json` has `"buildMessages": false` (`withBuildMessages()`, every `<` as `\u003c`), then the lesson script's tag marked with `data-first-line` (`withLessonScriptLine()`), last because the steps before change the page's lines. Tells `report.mjs` which page it is on (`startPage()`) at the top of each pass |
| `build/word.lua` | Pandoc filter, in passes: `Styles` (Word styles become classes, plus the exact style name in `data-word-style` for page scripts and the Sass mixins; SVG images get the private mark `data-svg-inline` for `svg.mjs`), `Notes` (counts notes and warns; they stay Pandoc's plain end-of-page notes), `Blocks` (caption numbers, scroll wrappers, `image-alone` on an image alone in its paragraph, for centring), `TitlePage` (moves the intro into the `titlepage` metadata field), `SectionTree` (the page menu's tree, in the `sectiontree` metadata field, with `pandoc.structure.table_of_contents()`; strips entries to plain text and drops their IDs; also the title, made plain, in `menutitle`). Keep `SectionTree` after `TitlePage`, so title page headings stay out |
| `build/report.mjs` | The build's messages, used by `build.mjs` and `svg.mjs`: `warning(where, message)` as `warning: <where>: <message>`, Sass's `debug()`, `error()`, and Pandoc's and the Lua filter's `[WARNING]` lines turned into the same form, naming the page (continuation lines joined, anything unrecognised still reported). Yellow warnings and bold red errors only when standard error is a terminal and `NO_COLOR` is unset or empty; plain text when piped. Ends with a count of warnings (December 2026). Keeps every warning and `debug()` as a record `{ page, kind, where, message }` under the page `build.mjs` names with `startPage()`, by its `index.json` path, not worked out from `where` (a page's messages can name its `index.json`, its docx or a Sass partial); `messagesFor(page)` returns them |
| `build/svg.mjs` | Inlines a page's SVG images after Pandoc has written it: finds each marked `<img>` in the exact form Pandoc writes, translates simple `<style>` rules into presentation attributes (`translateStyles()`, a small strict parser with a value grammar per property), checks the result against an allow-list (refusing, not cleaning, with one warning line), prefixes its IDs (`svg1-`, `svg2-`… by place on the page) and rewrites every reference, keeps each author ID in `data-svg-part`, adds `class="svg-image"` (plus the `<img>`'s classes), `role="img"` and the alt text as `aria-label`, and deletes media files whose every use was inlined |
| `build/sass/_page.scss` | Sass mixins for page stylesheets (`@use "page" as *;`): `section()` and `element()` by Word style name, `state()` for `Class()` states, `full-screen`, `centred-vertically`, `centred-horizontally`, `centred`, `text-band`, `image-height()`, `image-panel()`. The only place page stylesheets' knowledge of Pandoc's markup lives. Build-time only |
| `build/docx.lua` | Helpers shared by both Lua files for reading parts of the docx that Pandoc doesn't pass on (Tags, style names) |
| `build/summary.lua` | Pandoc custom writer, run once more per page: title and subtitle as HTML and plain text, plus keywords from the docx Tags property via `pandoc.zip` |
| `build/template.html` | Page structure, including the title page and scroll cue |
| `build/home.html` | Home page structure: the same title page, then the list of pages from the `pages` variable |
| `build/menu.html` | Pandoc partial holding the page menu's button and the menu, included by both templates as `$menu()$`, just before `<main>` so the keyboard reaches the button first. The home page's one entry (`#lessons`) is here too, under `$if(pages)$`, because a partial can't take different contents from each template. No final newline |
| `build/head.html` | Pandoc partial holding the whole `<head>`, included by both templates as `$head()$`. Loads `site/console.js` on every page, before any other script, and, with the `buildmessages` variable, holds the empty `<script type="application/json" data-build-messages>` that `build.mjs` fills |
| `content/index.json`, `content/home.docx` | The home page. `home.docx` is a placeholder until the user writes it |
| `build/site/` | Shared files: `site.css` (including the image panel and the reset that makes inlined SVGs start as standalone ones), `search.js` and self-hosted `fonts/` |
| `build/site/search.js` | Home page search: fetches `search.json` on first keystroke, toggles `main.searching`, fills results from the `#search-result` template, keeps the query in `?q=` |
| `build/site/menu.js` | The page menu's script, loaded on every page from `head.html`: closes the menu when a section is chosen, marks the current section (`aria-current="location"`) and its parent (`.page-menu-parent`), scrolls a long tree to it, and sets `data-more` for the fade. Works only while the menu is open. Independent of `scroll.js` and GSAP; nothing on `window` |
| `build/site/scroll.js` | The `Page` runtime for lesson scripts: `Page.Element(name)` and `Page.Section(name)` find parts of a lesson by exact Word style name and return collections (never null) with chainable actions. Unstyled parts are reached from styled ones: `SectionAfter()`, `SectionBefore()`, `Page.FirstSection()`, `Page.LastSection()`, and `Element({ type, index })` for tables, images, lists, paragraphs and table rows (`TYPES`). `Page.Trigger({ start, end })` makes a trigger whose ends are anchored on single elements. `Pin()` holds an element, either for a trigger or until it lands in a drop zone. `Animate()` moves properties from fixed lists (`PROPERTIES` for backgrounds and `ELEMENT_PROPERTIES` for other elements of the lesson, `DRAWING_PROPERTIES` for parts) through a range, or plays them over time (`playOverTime()`); each call adds layers to the member's motion: one `Motion` class holds the layer rules, with `PartMotion` writing parts' `transform` attributes and `ElementMotion` writing inline styles. The runtime's moves are lifted while ScrollTrigger measures (`liftMoves()`, `restoreMoves()`). `Class()` gives members a named state in `data-page-state` while a range is active. `Part(name)` finds parts of inlined SVG images by author ID (`data-svg-part`). An ES module, loaded only on pages with a `script` (`pagescript` template variable), just before the page script, which is also a module. Everything but `Page` and collection methods is private, GSAP included. `console_.warn` and `console_.error` also hand each message (and an element or `Error` given with it) to the message console, through the reporter it claims from `console.js`; `Log()` doesn't |
| `build/site/console.js` | The message console's collector, loaded on every page from `head.html` before `scroll.js` and the lesson script (modules run in page order). Decides on or off (`localhost`, `127.0.0.1`, `[::1]`, `file:`, `?pagedebug`, `?scrolldebug`; `?pagedebug=off` wins); off, it does nothing at all. On, it reads the inlined build messages, collects the runtime's through `claimReporter()` (given once, to `scroll.js`, so a lesson script importing it gets `null`), uncaught errors (with lines in the lesson's own file, from `data-lesson-script` and `data-first-line`), unhandled rejections, and `broken` messages (a `<script>` that failed to load, caught on the window while capturing; an uncaught `SyntaxError`), dropping uncaught errors after a broken one. Counts repeats. Imports `console-view.js` only when on. Nothing on `window` |
| `build/site/console-view.js` | The message console's view, imported by `console.js` only when on: an `<aside class="message-console">` at the end of `<body>`, outside `<main>`, with a button (counts, or `Script didn't run`) and a panel listing messages most severe first. Opens by itself on an error or broken message until the author closes it. Text set as text, never HTML. Redraws once per microtask batch. Styled in `site.css` (Message console) |
| `build/site/vendor/fuse-7.5.0/` | Fuse.js 7.5.0 (`fuse.min.mjs`, Apache 2.0 `LICENSE`), from the npm package. To upgrade, add a new versioned folder and change the import in `search.js` |
| `build/site/vendor/gsap-3.15.1/` | GSAP 3.15.1 with ScrollTrigger: the five ES modules ScrollTrigger needs, copied unchanged from the npm package, plus `LICENSE.md` (GSAP's no-charge licence, terms at gsap.com). Imported only by `scroll.js`; never exposed to lesson scripts, because any public GSAP call becomes a compatibility burden. Use the ES modules, not `dist/`, whose builds put `gsap` and about 30 more names on `window`. To upgrade, add a new versioned folder and change the imports in `scroll.js` |
| `content/test/` | Feature test page: formatting, styles, tables, images, notes |
| `content/non-inferiority-trials/` | A real lesson |
| `content/pin-demo/` | Temporary demo of `Pin()` with a drop zone, for checking on a phone. `?middle` holds the pin in the middle of the screen instead of at the bottom, to show the open issue with middle pins |
| `content/animate-demo/` | Temporary demo of `Animate()` moving section backgrounds, for checking on a phone. Six scenes, each with its own Word heading style based on Heading 1 (`Gotcha Heading`, `Gentle Heading`, `Stronger Heading`, `Pan Heading`, `Texture Heading`, `Panel Heading`), styled with the Sass `section()` mixin and moved by `Animate()`: `cover` (the gotcha), the `auto 120%` and `auto 140%` recipes, a `cover` pan, a `px` texture and a column-width panel. A `Pinned Note` paragraph is held at the bottom of the screen and dropped after the Gentle scene. The style names were added to the docx's XML directly |
| `content/the-story-so-far/` | An experiment: a plain lesson the user extends one feature at a time, to find where the features fall short. Its source is `content.docx`. A full-screen section (`Full Screen Section Marker`, styled in `the-story-so-far.scss`, with a debug outline for now). Its background is `parallax-markers.svg`, a test picture whose start, 50% and end markers show by eye whether the parallax (`auto 120%`, `backgroundY` from `100%` to `0%`) starts and ends on the section's edges, with the text on a full-screen-width `text-band`, then a plain Heading 1 section whose Table Grid table its script pins at the bottom of the screen and drops after the section, found with `SectionAfter()` and `Element({ type: "table", index: 0 })`. Its rows 1 and 2 are highlighted in turn with `Class("highlight", …)`, from when the top of the section's paragraph 1, then 2, reaches the middle of the screen, until the next one does or the section's bottom does (`state("highlight")` in the `.scss`). Then an `Animated Images Section Marker` section ("Animated images!"): an SVG drawing (`followMe1`, `arrow1` with an arrowhead marker, `animateMe1`; the author's Inkscape original is `drawing.svg`, not an asset), inlined by the build, with no panel (`image-panel(none)` on its section, since its lines are white), which the script pins at the bottom of the screen and drops after the section's last paragraph. When it is first held (the pin's start), `arrow1` draws `followMe1`: over 2s, linear, `followMe1` is drawn while `arrow1` follows its end (`startOnPath`, `orient`), both from one shared set of options so they keep in step (measured: 0.00px apart every frame). When paragraph 2's top reaches the middle of the screen, `animateMe1` makes a full turn over 1.5s. Then an `Animated elements section marker` section: an Office apple icon, pinned at the bottom of the screen and dropped after the section's last paragraph. As it is first held, it fades in (its whole block, with the pin's paper) and its picture slides in from `-150%`, over 0.8s; from paragraph 1's top reaching the middle of the screen to paragraph 2's, it turns 20° and grows 1.3×; when paragraph 2's top reaches the middle, it settles back over 0.8s, so it lands at rest. The user coloured the apple in Word with a theme colour, so its SVG has a `<style>`, which the build translates; it is inlined, with the panel, and its sequence is exactly as when it was an `<img>` (every state compared in 5px steps at all six widths). The user later added "Some more icons:" and a row of three Office icons (a bandage; an angel face and a badge, theme-coloured and translated too) after the section's paragraph 0, so the apple's paragraphs 1 and 2 are now that line and the icons row (a paragraph holding several images counts as a paragraph), and its turn runs over about 30px of scrolling; the script's comments still name "Mauris" and "Duis". Then a final section in `End of Content Section Marker` ("The end"), full-screen and centred, so the pins have somewhere to land |
| `tests/` | Persistent automated tests (December 2026), never built or published. `run.mjs` (`npm test`) runs each folder's `check.mjs` (Node and Pandoc only), then each `pixels.mjs` (headless Chromium, skipped unless `TEST_TOOLS` names a folder outside the repo holding Playwright, pixelmatch and pngjs). `lib/scratch-build.mjs` runs the real build on a test lesson written as Markdown, in a temporary copy of the repo, so tests never touch `content/` or `output/` (`KEEP=1` keeps the copy); `scratchCopy()`, `addLesson()` (with `index` fields to add or replace) and `buildCopy()` let a test add several lessons and build more than once. `browser.mjs` files are browser tests that compare no pixels, run after `pixels.mjs` with the same `TEST_TOOLS`. One folder per spec; `README.md` explains setup |
| `tests/svg-style-rules/` | `cases.mjs`: 56 SVGs with their expected result (inlined, or the exact warning); `check.mjs` builds and checks them; `pixels.mjs` compares every translated case and every real SVG with a `<style>` in the repo's docx files against its original as an `<img>`, with deleting the `<style>` as a control |
| `tests/message-console/` | `check.mjs`: build messages in pages (records, escaping, a page that opts out unchanged, a bad value, repeat builds), about 2 seconds. `browser.mjs`: the console against the browser's console, opening and closing, the three broken cases, on and off by host and option, and layout on every page at six widths, about 13 seconds |
| `tests/page-menu/` | `check.mjs`: the tree of sections, plain entries, unique IDs, repeat builds, about 2 seconds. `browser.mjs`: the button, menu, marks, console, section links, lookups inside `<main>` and the home page, about 25 seconds |
| `tests/svg-inlining-invisible/` | `pixels.mjs`: the standing comparison of every inlined SVG on every page against its original as an `<img>` (see Testing) |
| `output/` | Generated and committed. Never edit by hand |

- The `master` branch holds the old 2019 Jekyll site. Never delete it.
- `content/site/` is reserved because `output/site/` holds the shared files. The build rejects it.
- `content/index.json` is reserved for the home page (`type: "home"`, `output: "index.html"`).
- `index.json` is validated in full before anything is written. Content mistakes throw
  `ContentError`, printed as one line; anything else is a bug and keeps its stack trace.
- Preview needs a local server (the user uses VS Code's), because the home page fetches
  `search.json`.

## Design decisions

These are agreed with the user:

- **Purpose:** short lessons, read mostly on phones. The design is Tufte-adjacent, not Tufte. It
  favours vertical space and a sense of separate pages over long, dense prose.
- **Colour:** dark only. Every colour is a token on `:root`. A light set under
  `:root[data-theme="light"]` is passive provision; nothing switches it on yet.
- **Fonts:** EB Garamond is the primary font. Open Sans is the paired sans-serif, used only for
  the subtitle so far. Both are self-hosted WOFF2 files in Latin, extended Latin and Greek
  subsets.
- **Size:** the base size is 22px (`137.5%`), because Garamond's lower-case letters are small.
  The text column is 33rem.
- **Title page:** the title, the subtitle and everything before the first Heading 1.
  - It fills at least one screen (`min-height: 100svh`, with `100vh` as the fallback).
  - Its content block is centred vertically, and the title and subtitle text is centred.
  - A static chevron sits at the bottom centre, only when content follows. It moved from the
    bottom-right corner to make room for the page menu's button (December 2026). The user doesn't
    think it is an effective hint; improving it is a separate job.
  - Only the title page is a separate screen for now. A marker Heading 1 style for later page
    breaks is under consideration.
- **Width:** `<main>` and the top-level sections in it (one per Heading 1) are full width, so a
  page's stylesheet can give a section a background that fills the screen. The column is the
  section's side padding, `max(gutter, (100% - measure) / 2)`, not a limit on its children,
  so children keep their own side margins. Anything else directly in `<main>` (such as a drop
  zone between sections) is limited to the column itself. A page wanting a column-width
  section overrides `max-width`, `margin-inline` and `padding-inline` in its own stylesheet,
  with a selector at least as specific as the site's `main > section:not(.title-page)`: the
  Sass `section()` mixin or `main section.name`. Plain `section.name` loses (measured:
  the panel stayed 1440px wide).
  Nested sections stay in the column. Adopted December 2026; every page's layout was
  unchanged at all six widths (element positions identical).
- **Column:** centred at every width, on every page.
- **Tables:** fill the column by default (`width: 100%`, December 2026). A table too wide for
  the column grows past it and scrolls sideways in its wrapper. There is no expected table
  size: tables often work poorly on phones, so sizing always needs caution. For example, at
  360px even a three-column table scrolls, because each cell's `5rem` minimum adds up to more
  than the column.
- **Footnotes and endnotes:** unsupported for now. Sidenotes were removed because reserving
  the margin pushed the column off centre. Pandoc's plain end-of-page notes remain, and the
  build warns. The old sidenote filter and CSS are in commit `36eacb8`.
- **Home page:**
  - The title page holds the title, subtitle, description and a rounded search box with
    centred text. The box has a fill slightly lighter than the paper (`--field`).
  - The lessons list: up to 48em, entries are centred with short centred rules between them.
    Above 48em, entries are left-aligned between full-width rules.
  - Each entry shows an upright title, a muted Open Sans subtitle, and the date in small caps.
  - Typing switches to the search view: the title shrinks, and the description, scroll cue
    and list are hidden.
- **Scrollytelling:** driven by each page's own script, through the `Page` runtime.
  - **No structure in the public API:** scripts find things only by exact Word style name, or
    by kinds and positions an author sees in Word (below), never by CSS selector, class or
    Pandoc's markup. Collection members are the runtime's own objects, not DOM nodes.
  - **Lookups:** `Page.Element(name)` and `Page.Section(name)`, also chained from a collection.
    They return collections, jQuery-style: possibly empty, never null. Only empty lookups from
    `Page` warn.
  - **Typed lookups and neighbouring sections (agreed and built December 2026):** so fewer
    parts need a Word style. Some sections will always need naming; the rest are reached
    from them.
    - `SectionAfter()` and `SectionBefore()` on a collection: the next or previous sibling
      section at the same level, inside the same parent, styled or not. They never climb out
      to the parent's neighbour, and skip the title page and Pandoc's notes section. Members
      that aren't sections are a `console.error` and give nothing. Not on `Page`.
    - `Page.FirstSection()` and `Page.LastSection()`: the first and last Heading 1 sections.
      Not on collections until a lesson needs them.
    - `Element({ type, index })`, on `Page` and collections: `type` is `table`, `image`,
      `list`, `paragraph` or `row`, which name what an author sees in Word, not markup. `index` counts from 0, as the
      user wrote it, within each member separately; negative counts from the end. Without
      `index`, every one. Past the end gives nothing, quietly. From `Page`, it counts over the
      whole lesson, title page included, and warns with the page's count when empty. Bad input
      (unknown key or type, missing type, non-integer index) is a `console.error` and gives
      nothing. `{ name, type }` together is out of scope.
    - **Paragraphs and rows (agreed and built December 2026, spec in
      `specs/table-row-highlighting.md`):**
      - A `paragraph` is body text, styled or not: not in the title page, a list item, a
        table (captions included) or a figure, and not a paragraph that is only an image (an
        `image`) or only a display equation (Claude's call, accepted). Its node is the
        outermost block holding only it (`outerBlock()`), so a styled paragraph is its
        `<div>`, keeps its style label and counts once. Pandoc gives every styled paragraph its
        own `<div>`, even adjacent ones in one style.
      - A `row` is a `<tr>` of a top-level table, **counted as in Word: the header row is
        index 0**. Rows of a nested table aren't found. From a section, rows count across all
        its tables; chain through the table for each table's own. Rows can't be pinned.
      - Columns and cells are out of scope until a lesson needs them.
    - These take no arguments yet (a warning, ignored). Skipping several sections
      (`SectionAfter(2)`) is deferred until a lesson needs it.
    - **Labels:** unstyled members say how they were reached: `section after Kidney Scene #1`,
      `first section`, `last section`, `table #2 in Kidney Scene #1`, `row #2 in table #1 in
      first section`, or `table #2` from `Page`. Positions in labels count from 1, like `Key Point #2`, so index 0 reads `#1`.
      Anything with a style keeps its style label however it was found.
  - **Methods are capitalised** (`Element`, `Section`, `Log`, `Pin`, `Class`), as the user
    sketched them.
  - **Triggers:** scrolling behaviour hangs on a trigger, a range with a start and an end, each
    anchored on its own element: `Page.Trigger({ start: { anchor, edges }, end: { anchor,
    edges } })`. The name is `Trigger`, not `ScrollTrigger`, which is GSAP's.
    - **Edges:** `"etop vbottom"`. `e` is an anchor edge and `v` a viewport line, in either
      order: `top`, `center`, `bottom` or a percentage. The default is `etop vcenter` to
      `ebottom vcenter`. Bad edges are an error, and the default is used.
    - **Anchors** must be a lookup that found exactly one element. Anything else, or a missing
      anchor, is a `console.error`, and the trigger is inert: it accepts every action and
      never fires, so the script runs on. Null-free, but loud.
    - **Collection actions** take the same `{ start, end }` shape, with the anchor optional
      and defaulting to each member, so each member gets its own trigger. A string end is
      short for `{ edges }`.
    - **Distances** (such as "500px after the start") are deferred until a lesson needs them.
  - **Engine:** GSAP with ScrollTrigger, private to `scroll.js`. Never expose GSAP, because
    every public GSAP call becomes a compatibility burden.
  - **Pinning:** GSAP's own pinning for now. The user finds `position: sticky` unreliable. If
    GSAP's pinning ever jitters, the user's proven technique is: wrap the original in a
    wrapper that always keeps its place in the flow; move the element out at the start and
    end of the pinned range and hide it in between; show a clone, positioned in an overlay
    layer, during the range. Other animations then have to allow for the clone.
  - **Pins sit over the page.** No general-purpose pushing content down.
    - With a trigger or `{ start, end }`, the pin keeps its own place and scrolls on over the
      page when its range ends. This suits pins held at the top that then scroll off.
    - With `{ start, drop }`, the pin lands in a **drop zone**, so it never covers the content
      after it. The script names the drop zone, `{ before | after: lookup }`, so authors pick
      content from the same story rather than depend on unrelated content. `drop` replaces
      `end`, since the range ends as the drop zone reaches the pin.
    - **Layout is fixed at load:** a pin with a drop zone is closed up in its own place once,
      at load, and takes space only in its drop zone. Nothing moves as the reader scrolls.
      Lookups still find it in its original place. Animations are never changed after load.
    - **Every pin has 0.75rem of padding above and below** (December 2026), in its paper
      background, so a pin held against the top or bottom of the screen doesn't touch the
      edge, and the text passing under it stops short of its own edge, such as a table's top
      rule. The first child's top margin and the last child's bottom margin are trimmed, three
      levels down, so the space is even. Both are in `site.css`; the drop zone copies the
      padded height, so landing is unchanged.
    - **Top and bottom pins only, for now.** Before its start, a dropped pin covers the
      content that follows it. A bottom start (`"ebottom vbottom"`) hides nothing, because
      that content is still below the screen. Middle pins hide text before they start, and
      the user found them odd in use. From a UX point of view, only top and bottom pins are
      likely to be needed, so middle pins are an open issue, not a fix to make now.
    - Later: other animations will need to run on the same range as a pin. Whether pins with
      `end` should also close up their place is undecided.
  - Never put `overflow: hidden` (or `auto`, or `scroll`) on an ancestor of content: each makes
    a scroll container, which breaks sticky and pinning. `overflow: clip` is allowed, because
    it makes none. `<main>` has `overflow-x: clip` (December 2026), so content a script moves
    past the screen's edges can't make the page scroll sideways; a held pin, fixed to the
    screen, isn't clipped. Adding it changed no element's position on any page at any of the
    six widths (357 scroll steps compared), and no screenshot changed except 3 anti-aliased
    pixels on the corners of `the-story-so-far`'s held drawing at 390px.
  - **States (agreed and built December 2026, spec in `specs/table-row-highlighting.md`):**
    `Class(name, trigger | { start, end })` says which state goes on which member over which
    range; the page's stylesheet says what it looks like.
    - **Range semantics:** the member has the state while its range is active, and not before
      or after, following scrolling both ways and jumps, through `watch()`. Not separate "add"
      and "remove" actions, which go wrong on scrolling back. A `Page.Trigger()` may be
      shared by every member (unlike `Pin()`).
    - **An attribute, not a class:** names go in `data-page-state`, space-separated, removed
      when empty, so they can't clash with the site's or Pandoc's classes. The user cares only
      that stylesheets can style a state tersely. The method keeps the name `Class`.
    - **Names** are one CSS identifier (`/^-?[A-Za-z_][A-Za-z0-9_-]*$/`), or a
      `console.error` and nothing changes.
    - **Overlap counts:** ranges with the same name on one node are counted, and the name
      comes off when none is active.
    - **Sass `state(name)`:** `main [data-page-state~=name]` at the top level, which beats the
      site's table and pin rules (`th`, `td` have no background; a pin's paper is on its
      wrapper; measured from screenshot pixels, held and in place). Nested in `section()` or
      `element()`, it is that element in the state (`&[…]`, like `&:hover`), so it outranks
      the rule it is in. Plain CSS writes `main [data-page-state~="name"]`.
  - **Animation (agreed and built December 2026):** one general verb, `Animate`, for every
    animated property. Backgrounds are its first use, then transforms, colour and so on.
    - **CSS owns the look, the script owns the motion.** The page stylesheet sets the
      background (such as `@include section("Kidney Scene") { background: url(kidney.jpg)
      … }`); the script only moves it through a range. No runtime-added layers.
    - **Shape:** `Page.Section("Kidney Scene").Animate({ start, end, backgroundY: ["0%",
      "100%"] })`. Range keys (`start`, `end`, `trigger`, `duration`, `ease`) are reserved and no
      property may use them. Flat object versus a separate trigger argument is provisional:
      decide after real use.
    - **Values are explicit `[from, to]` pairs**, never "from whatever the CSS says". `%` and
      `px` are both allowed, as in CSS.
    - **Scrubbed and linear,** or **time-driven** (December 2026): with `end`, values follow
      scroll progress evenly, and `ease` is an error. With `duration`, the animation plays over
      time once its start is crossed (see Animating drawings). Both work for backgrounds and
      parts alike: every animation is one or the other, except pinning.
    - **Property names are ours** (`backgroundX`, `backgroundY` and the rest), and the runtime
      writes the values itself, not GSAP, which only measures ranges and times plays. Only names
      on a fixed list are accepted; anything else is a `console.error`, is ignored,
      and the rest runs. GSAP is an implementation detail, not a contract: never pass page
      values or options through to GSAP unchecked, and never return or expose tweens,
      timelines or ScrollTriggers.
    - **Don't use `cover` for parallax; document this for authors.** `%` positions can't move a
      `cover` background along an axis where the image fits the box exactly, and which axis
      that is depends on the screen's shape. Measured in `animate-demo` with a 3:2 picture
      and the user's phone confirmed: on a phone, vertical movement does nothing and a
      horizontal pan races (80px per 100px scrolled); at 1440px it is the reverse. The
      recipe is `background-size: auto 120%` with `backgroundY` from `100%` to `0%`: the
      background moves at about 0.9 of the text's speed, so it seems further away (`auto 140%`
      gives about 0.8). The other way, `0%` to `100%`, gives about 1.1: until December 2026
      the docs and `animate-demo` wrongly gave that direction for 0.9, and the user chose 0.9.
      The speed is `1 ± (size − 100%) × H / (V + H)` for a section of height H and screen
      height V, so exactly 0.9 only for a one-screen section. It leaves a repeating seam if a section is wider than about 1.9 times its
      height (for a 3:2 picture). Tiling textures can move by `px` at any size. On a phone,
      only about a sixth of a landscape picture's width shows, whatever the recipe.
    - **Performance is acceptable:** animating `background-position` repaints the element
      every frame, but on the user's Android phone it was as smooth as a transformed layer
      and as no animation (December 2026). So `Animate()` moves `background-position`
      directly; no private layer. Headless Chromium can't judge this (raster threads).
    - **Assets:** files a page's CSS or script uses (such as background images) are listed in
      an `assets` field in `index.json`, checked before writing and copied beside the page.
      The build never reads CSS to find them. The folder can't be `media/`, which the build
      deletes for Pandoc.
    - **Reduced motion: deferred** (December 2026). Effects still run, since they're low-key
      by design. A note for readers who set `prefers-reduced-motion` was prototyped in
      `animate-demo` (`?note=a|b|c`) and judged not worth adding yet.
    - **Later, out of scope:** several background layers; a 3D "crawl" (perspective) effect.
      Animating parts of SVG drawings is built: see Animating drawings.
- **Animating drawings (agreed and built December 2026, spec in `specs/svg-animation.md`):**
  - **Properties for parts only** (`DRAWING_PROPERTIES`): `draw`, `opacity`, `x`, `y`,
    `rotation`, `scale`, `follow`, `pointAt`. Other elements have backgrounds and their own
    `opacity`, `x`, `y`, `rotation`, `scale` (see Animating page elements); the wrong kind is a
    `console.error` for that property, saying why, and the rest runs. Values are plain
    numbers in the drawing's units (its viewBox); strings are an error that says so. `draw`
    and `opacity` must be from 0 to 1.
  - **Serial calls, not keyframes.** Each call adds one **layer** per property to the member's
    motion, in call order. Backgrounds stack too, as absolute layers (December 2026): the
    once-per-property rule is gone.
  - **Relative and absolute:** `x`, `y`, `rotation`, `scale` add to their quantity (scales
    multiply). `follow`, `pointAt`, `opacity`, `draw` set it: a quantity comes from the most
    recently made absolute layer that has started, plus the relative layers made after it;
    relative layers made before it stop counting once it starts. Before any has started:
    the part as drawn plus every relative layer, except that `opacity`, `draw` and backgrounds
    take their first layer's `from` at load (`HELD_FROM_LOAD`), and a `follow` with `startOnPath` places (and, with
    `orient`, turns) the part from load. Overlapping absolute layers: the later call wins once
    started, the author's choice. "Started" is progress above 0, so scrolling back undoes
    everything exactly.
  - **Order of application,** written in the `transform` attribute in front of the author's own
    transform, never a CSS transform (which would replace the attribute in SVG 2): move, then
    rotate and scale about the part's centre at its new place, then the author's transform.
  - **Centre** is the middle of the part's box (`getBBox()`, no stroke or markers), measured
    once as drawn, through its author's transform. `x`/`y` move in drawing units through the
    **authors'** transforms of the groups around the part (`fromDrawing`), so animating a group
    never changes its children's units.
  - **Live geometry for follow and pointAt:** path points, a target's centre and which way the
    part faces are measured as they are now, from screen matrices relative to the drawing (the
    pin cancels out), so a follower stays on a path whose group moves. Rotation inside a
    rotated, uniformly scaled group is exact; skewed, unevenly scaled or mirrored (negative scale) groups aren't
    supported (documented).
  - **`follow`:** `path` (one part of the same drawing with a length, not itself), `along`
    (fractions of length, default `[0, 1]`, jumping gaps between subpaths), `orient` (`true` or
    degrees; forward is +x as drawn), `startOnPath` (first `follow` of a part only, otherwise an
    error and dropped). A `follow` without `startOnPath` jumps onto its path when it starts,
    by decision. A path that is being drawn is followed as drawn in full.
  - **`pointAt`:** a lookup of one part (not itself, not in another drawing, not a group
    holding it or a part inside it, since each turn would move the target), `[x, y]`, or
    `{ target, offset }`. Over its range it turns from the rotation the earlier layers give,
    the shorter way round, then **keeps tracking** until a later absolute rotation layer
    starts.
  - **No work when idle:** parts are redrawn in a microtask batch, only when a layer's progress
    changes, or when something they depend on moved (`moved()`: their target or path, or a
    group holding either or themselves). Attributes are written only when their text changes.
    A redraw that throws is a `console.error` and the other parts still draw.
  - **`draw`** uses an inline `stroke-dasharray` (dash the drawn length, gap longer than the
    rest; `pathLength` respected) and hides the stroke with `stroke-opacity: 0` at 0, because a
    dash of no length still shows its caps. A group, or a part with its own dasharray
    (computed style), is an error. A `marker-end` shows at its place from the start; checked by
    eye and left alone (documented for authors).
  - **Time-driven:** `{ start | trigger, duration, ease }`. `duration` is `s` or `ms` as a
    string, above zero; with `end` it is an error and nothing is animated. Eases are ours,
    `linear`, `in`, `out`, `in-out` (default), mapped to GSAP's `power2` family (cubic). A
    trigger's start only is used. One paused GSAP tween of a plain number per member per call
    drives all its layers, with `play()` and `reverse()`, so turning round carries on from where
    it is.
  - **Hysteresis:** a `watch()` range from the start line moved 10% of the screen lower
    (`+=10%`, so ScrollTrigger measures it like `v` lines) to the start line: after it, play
    forward; before it, play back; inside it, nothing.
  - **Finishing at once:** on the first measurement after load (a page loaded below the line),
    when the reader is more than a screen past the line as it is crossed, or when what it
    changes is wholly off screen (for a part, its whole drawing, since a part may sit outside
    the viewBox on purpose; for anything else, the element). The user asked for the off-screen
    condition after a reverse played off screen at 768×1024. It is judged by where the element
    sits without the runtime's moves (`restingBox()`, December 2026), so an element sliding in
    from off screen, as it is by design, still plays.
  - **Ranges on a held drawing:** anchor on the text scrolling past (the open issue below).
    The pin's own start (`"ebottom vbottom"` on the drawing) is safe, since it is the pin's
    start exactly; `the-story-so-far`'s drawing step uses it, because from 768px up its first
    paragraph reached the middle 30–42px before the drawing was held.
  - **Out of scope:** following a moving path; eases on scrubbed animations; reduced motion
    (deferred, as for backgrounds).
- **Animating page elements (agreed and built December 2026, spec in
  `specs/page-element-animation.md`):**
  - **Two use cases** (the user's framing): pinned objects are content (diagrams, graphs, tables
    being explained), with ranges anchored on the text scrolling past; unpinned objects are
    mostly decoration, often anchored on themselves, and the natural candidates to switch off
    for reduced motion when that is designed.
  - **Properties** (`ELEMENT_PROPERTIES`): `opacity` (0 to 1, absolute), `x` and `y` (relative,
    CSS lengths as strings: `px`, `rem`, or `%` of the element's own size; bare numbers are an
    error saying only parts take them; both values of one call in one unit, agreed), `rotation`
    (degrees) and `scale` (relative, about the centre). The same layer rules as parts, through
    the shared `Motion` class, not a copy. `follow`, `pointAt` and `draw` are errors saying what
    each is for.
  - **Written as CSS's separate `translate`, `rotate` and `scale`,** inline, which combine with
    any `transform` from the page's CSS or a pin instead of replacing it; mixed units with
    `calc()` (`%`, `rem`, `px` in that order). CSS applies translate, rotate, scale, then the
    page's `transform`, all about `transform-origin` (measured to 0.001px), so a page's
    `transform-origin: 0 0` turns and scales about the top-left corner (documented).
  - **At rest:** `translate`, `rotate` and `scale` are removed when they return to rest, since
    even a zero transform changes stacking and breaks fixed (pinned) descendants. `opacity`
    keeps the author's value and is never removed, so a fade never snaps back to the
    stylesheet's value (the user: behaviour matters, no pinging back to a wrong value).
  - **What moves:** an image's picture (`<img>` or `svg.svg-image`), not its block, so a held
    pin's paper stays put; **fading an image fades its whole block** (picture, caption, pin
    paper), as the user expects. Backgrounds act on the member's node. A table moves as its
    wrapper; anything else as its own node.
  - **Exclusions,** each a `console.error` giving the reason, with `opacity` still allowed:
    sections (fights the layout and background), table rows (unreliable across browsers) and
    character styles (would change line wrapping). An image's root `<svg>` found with `Part()`
    refuses drawing properties: it is the whole drawing, so animate the image (before this, it
    threw on every redraw).
  - **Moving anchors:** ScrollTrigger measures with `getBoundingClientRect()`, which includes
    transforms, so a moving anchor would shift its own range. The runtime lifts its moves (inline
    moves on elements, the `transform` attribute on parts) on ScrollTrigger's `refreshInit` and
    puts them back on `refresh`, both inside one synchronous refresh, so nothing paints in
    between. `revert` isn't used, because one refresh path skips it.
  - **Sideways scrolling:** `overflow-x: clip` on `<main>` (see the overflow rule below).
- **Images (agreed and built December 2026):** every image (`img`, `.svg-image`) fits the
  column and is at most half the screen's height (`max-height: 50svh`, `50vh` fallback),
  scaled in proportion (`width: auto` is what lets an inline `<svg>` narrow; without it the
  `<svg>` keeps the column's width and its drawing shrinks inside it). Images narrower than
  the column are centred: a figure's by `margin-inline: auto`; an image alone in its paragraph
  by `text-align: center` on `p:has(> .image-alone)`, so the paragraph keeps its height. A page
  overrides the cap with the Sass `image-height($max)` mixin (a length or `none`) inside
  `section()` or `element()`. Measured at all six widths; on phones the column is the tighter
  limit, so nothing changed there.
  - **The panel (December 2026, spec in `specs/svg-inlining-invisible.md`):** every image,
    `<img>` or inlined SVG, has the white panel (`--image-panel`, 2px radius) behind it by
    default, because Word images are often dark artwork on a transparent background. A page
    turns it off or recolours it with the Sass `image-panel($panel)` mixin inside `section()`
    or `element()`, so the build never decides how a picture looks. Measured: a background and
    `border-radius` on an outer `<svg>` paint and clip the drawing exactly as on an `<img>`
    (identical pixels, also with a 40px radius and a red panel).
- **SVG images (agreed and built December 2026, spec in `specs/svg-inlining-and-parts.md`):**
  - **Inlining is invisible to readers (December 2026, spec in
    `specs/svg-inlining-invisible.md`):** an inlined SVG renders the same as the same file shown
    as an `<img>`, at the same place and size. The only differences allowed are those a page's
    own stylesheet or script makes on purpose (styling parts or states, animating). So which
    SVGs the build inlines can change without restyling lessons already written. Checked by
    the standing comparison in Testing.
  - **Inlined at build time,** every SVG image, since the build can't know which ones a script
    uses. Not fetched at runtime (lookups would turn asynchronous and the page would shift).
    The `<svg>` replaces the `<img>` in place, so figures, captions and `imageBlock()` work as
    before. Serialised in its own form, not reformatted.
  - **Refuse, or translate when nothing is lost** (the principle since December 2026; it was
    "refuse, don't clean"): parts of an SVG are never removed to make it pass. Translating is
    allowed only where the result renders identically; so far only simple `<style>` rules
    (below).
  - **Refusing:** an SVG failing the allow-list stays an `<img>` and the build warns
    with the first reason (`warning: <docx>: media/imageN.svg not inlined: <reason>`); the
    build doesn't fail. Allowed elements: `svg`, `g`, `defs`, `symbol`, `use`, `title`, `desc`,
    shapes, `text`, `tspan`, `marker`, gradients, `stop`, `pattern`, `clipPath`, `mask`.
    Refused besides: `on…` and `data-` attributes; namespaces other than SVG and XLink
    (`xml:space`/`xml:lang` allowed, `xml:base` refused), so Inkscape's own format is refused;
    prefixed SVG elements; links and `url(…)` not naming an ID in the same SVG (rewritten
    `aria-labelledby`/`aria-describedby` too); `javascript:`, `vbscript:` and `data:` anywhere,
    ignoring spaces and control characters; `image-set()`, `image()`, `src()`, `cross-fade()`,
    `element()`, `expression()`; `@` and backslashes in `style`; DOCTYPEs, processing
    instructions other than the XML declaration; duplicate IDs; over 1 MiB; anything xmldom
    reports. Comments and CDATA are kept. No `<style>` element reaches the page, since its
    rules would reach the whole page and clash between SVGs.
  - **Simple `<style>` rules (agreed and built December 2026, spec in
    `specs/svg-style-rules.md`):** Office writes one when an author recolours an icon with a
    theme colour. `translateStyles()` copies each rule onto the elements it matches as
    presentation attributes and removes the `<style>`, before `refusal()`, so translated values
    (`url(#…)`) pass the same checks and ID prefixing as the author's own. Not a scoped
    `<style>`: attributes can't clash, need no selector parsing beyond the trivial, and lose to
    any page CSS, so page stylesheets can still restyle parts.
    - **The subset:** `<style>` with no attribute but `type="text/css"`, holding only text or
      CDATA (an XML comment inside is refused); CSS comments; selectors that are one class or a
      comma list of them (`-?[A-Za-z_][A-Za-z0-9_-]*`); lower-case properties from a fixed list
      (`fill`, `stroke`, their opacities, `fill-rule`, `stroke-width`, `-linecap`, `-linejoin`,
      `-miterlimit`, `-dasharray`, `-dashoffset`, `opacity`, `color`, `stop-color`,
      `stop-opacity`, `visibility`; real files use only `fill` and `stroke`). Refused outright:
      `@`, `!`, quotes, backslashes, empty rules or values, anything unreadable.
    - **Values follow a grammar per property** (`STYLE_PROPERTIES`), because a browser drops a
      value it can't read from a stylesheet, keeping the element's attribute, but ignores it in
      an attribute, losing the attribute it replaced. Colours: hex (3, 4, 6, 8 digits),
      comma-form `rgb()`/`rgba()`, CSS Color 4 names, `currentColor`; paints add `none` and
      `url(#name)` alone; numbers without exponents, lengths bare or `px` only, with lower
      limits (widths and dashes 0, miter limit 1); fixed keyword lists, lower case; opacities as
      numbers, not percentages (uneven support in attributes). CSS-wide keywords (`inherit`…)
      are refused: SVG 2 doesn't allow them in attributes. Values are written trimmed, not
      normalised.
    - **Precedence:** a rule replaces the element's attribute; the later rule wins (across
      `<style>` elements in document order, and within a rule); a property set in the
      element's `style` attribute is left alone, but only if that value passes the grammar
      too, or the SVG is refused, since a browser would drop it and apply the rule. Rules
      reach children by inheritance as before. `class` attributes are kept; rules matching
      nothing go silently with the `<style>`. Nothing is written until every element passes.
    - **Real files** (December 2026): the lesson's apple, angel face and badge. Each rule
      repeats the element's own attribute exactly, so translation changes no value; it only
      removes the `<style>`.
  - **`@xmldom/xmldom`** (MIT, no dependencies), the second npm dependency, agreed for this.
    DOMPurify was rejected: it needs a DOM, so `jsdom`. Checked: its only `require`s are its own
    files, and it never expands or fetches entities ("entity not found").
  - **IDs** are prefixed `svgN-` by the image's place among the page's marked images, and every
    reference rewritten, so drawings can't clash. An SVG whose prefixed ID would equal an ID
    already on the page (a heading slug) is refused. The prefix is private.
  - **`data-svg-part`** holds each author ID exactly: the naming hook for the runtime now and
    a Sass mixin later. Every ID is a part, including editor-made ones (`svg1`, `layer1`).
  - **The panel** is the same as on any image (see the Images decision). Until December 2026
    inlined SVGs had none, so `test`'s Firefox logo and `the-story-so-far`'s bandage icon, both
    black on transparency, barely showed; they have it again.
  - **The reset:** an `<img>` renders its SVG as a separate document, which inherits nothing,
    but an inline `<svg>` would inherit the page's colour, fonts, spacing and the rest
    (`currentColor` turning light, `<text>` turning into Garamond). So `site.css` puts the
    inherited properties that can change how an SVG looks back to a standalone document's
    values on the root `<svg>`: one `:where(.svg-image)` rule for the 32 with no presentation
    attribute, and one `:where(.svg-image:not([attr]))` rule each for the 37 that have one
    (36 measured in Chromium, plus `white-space`, an attribute in SVG 2), because an attribute
    on the root loses to any stylesheet rule and must be kept. A `style` attribute on the root
    beats the reset anyway, and `:where()` lets page stylesheets override it without a
    specificity contest. `color` is `black`, since `initial` under the inherited
    `color-scheme: dark` is light; `font-family: initial` gives the browser's default font
    (Times), as a standalone SVG uses. The list was measured, not copied: Chromium inherits
    118 properties; those that can't change an SVG's look (text alignment, tables, lists, ruby,
    maths, print, interaction) are left out, as is `-webkit-text-size-adjust` (the page's 100%
    stops iOS enlarging text, as it never does in an `<img>`). Kept in CSS rather than the
    build writing default attributes, since the list stayed readable.
  - **Still different, and left alone (interaction, not appearance):** inline `<text>` can be
    selected and copied, and each part is its own target for the pointer, whereas an `<img>`
    is one box that can be dragged or saved as a file. The page's `lang` reaches the SVG,
    because it is an attribute, not a style; it only affects hyphenation and font fallback.
    Change these only if the user asks.
  - **The extracted file** is deleted once every use of it is inlined (and an empty `media/`
    too), since nothing refers to it; a refused SVG keeps its file.
  - **`Part(name)`, only on collections,** never `Page`, since part names belong to a drawing.
    Members must be images (found by type, or by a style on the image's paragraph or figure)
    or parts (`Part()` on a part searches inside it, so nested groups work). Other members, a
    PNG ("is a PNG, not an SVG") and a refused SVG ("an SVG the build couldn't inline; see the
    build's warnings") are `console.error`s. **Empty results warn,** listing up to 12 of the
    image's names, unlike other chained lookups, because part names are easy to mistype.
    Labels: `part followMe1 in image #1 in Animated Images Section Marker #1`. `Log()`,
    `Class()`, `Animate()` (see Animating drawings) and triggers anchored on parts work;
    `Pin()` and a drop zone next to a part are errors.
- **Message console (agreed and built December 2026, spec in `specs/message-console.md`):** the
  page's build messages and the runtime's, together on the page, for authors checking a lesson
  (often on a phone). Never for readers.
  - **On** on a local preview (`localhost`, `127.0.0.1`, `[::1]`, `file:`) and anywhere with
    `?pagedebug` or `?scrolldebug`; `?pagedebug=off` turns it off anywhere. Off, readers
    download only `console.js`, which does nothing, and the page is unchanged. Chrome runs no
    module scripts on `file:` pages, so `file:` is on the list harmlessly.
  - **The look (the user's choice):** a pill in the bottom-left corner (`left: var(--gutter)`,
    `bottom: 1.25rem`), mirroring the page menu's button; at 360px, its longest usual text
    covers half the scroll cue (accepted, since only authors see it). Chosen over top-right and a left-edge tab,
    knowing it covers the bottom-left corner of a pin held at the bottom on a phone. A panel up
    to 60% of the screen from the bottom on phones, a card in the bottom-left corner from 40rem,
    its header repeating the counts. Open Sans at 0.6rem, never hyphenated. Colours are
    the `--panel-…` tokens, shared with the page menu, and `--console-…` for its messages.
  - **Behaviour:** opens by itself on a runtime error or a broken page, at load or while
    scrolling, because those should be fixed before publishing and the browser is where they are
    debugged. Warnings and build messages only change the counts: they help explain runtime
    errors, but don't open the console without one (the user's reasoning, to revisit after use). Once closed by the author, it stays closed for that load.
    Most severe first: broken, errors, warnings, Sass debug notes (listed, not counted); within
    a kind, build messages first, then the runtime's in arrival order. Identical messages
    (source, kind, where, text) are one item with ×count. `Log()` is left out. Everything still
    reaches the browser's console.
  - **Broken, a kind above error:** the page's script couldn't run at all: `scroll.js` or a file
    the lesson imports failing to load, or a syntax error in the lesson. Reported as the one
    cause; uncaught errors after it (`Page is not defined`) are left out of the console. The
    browser reports any failure in a script's imports on the script's element without naming
    the file, so the message says "`<file>`, or a file it imports" and points to the browser's
    console. Accepted gaps: a `JSON.parse()` failure at run time also counts as broken; a missing
    `console.js` reports nothing.
  - **Build messages are in every page by default** (the user's choice, December 2026), so they
    are there when a runtime error needs explaining and the button counts both kinds;
    `"buildMessages": false` in `index.json` leaves them out. At first they were opt-in, which
    left the button reading "No problems" on pages with build warnings. They are inlined in the page as indented JSON (not a separate file, the user's choice; it
    also works where `fetch()` can't). A clean page gets `[]`, so the
    console can say "not included" for a page that opts out, whose button says "No page
    problems" rather than "No problems". They are public in a published page's
    source; documented for authors. `where` and `message` are word for word as the terminal
    printed them.
  - **Lines in the lesson's own file:** the lesson script is inline, so the build marks its tag
    with `data-lesson-script` and `data-first-line` on every page with a script, whatever
    `buildMessages` says. `//# sourceURL=` was rejected: it fixes runtime errors but not syntax
    errors.
  - **Linked messages:** the `Part()` error for a refused SVG names its file
    (`media/image4.svg`), as the build's warning does.
  - **Out of scope:** pointing at the element a message is about (kept with each message, so
    it is cheap later); build errors that stop the build; readers; `Log()`.
- **Page menu (agreed and built December 2026, spec in `specs/page-menu.md`):** a button on every
  page, bottom right, opening a menu whose first block is a tree of the page's sections. Search
  and related pages will join it as separate blocks.
  - **The look (the user's choice):** a 44px circle at 0.85 opacity (over a smaller circle and
    bare bars); the menu rises from the bottom on phones and is a corner card from 40rem;
    entries muted, the current one bright with a bar, its Heading 1 parent only bright (bold and
    a band were also liked); a fade at the bottom while there is more below. The button covers
    the corner of a pin held at the bottom, knowingly.
  - **The tree:** Heading 1 and 2, always unfolded, title page left out (the user's choice).
    Made in `word.lua`, not by `--toc`, so entries are cleaned before
    `data-word-style` or `data-svg-inline` can reach the page. Entries have no IDs. A heading
    with no text is "Untitled section", with a build warning.
  - **Back to the start (December 2026):** the page's title, above the tree in a block of its own
    with a rule under it, on every page; "Back to the start" if a page has no title. Agreed while
    scoping, then lost from the spec by mistake. It links to `#`, always the top, whatever the
    headings are called. `word.lua` cleans it like an entry (the `menutitle` field). It is never
    marked, since on the title page the reader is in no section. During a search on the home
    page it clears the search, like "Lessons".
  - **`popover`** does the opening, Escape, tapping outside and focus. The open menu covers the
    button, so its own close button sits in exactly the same place. Without support (Safari
    before 17), neither shows. Without JavaScript, the menu opens and its links work.
  - **`id="Page-Menu"`** can't clash: heading IDs have no capitals, Word bookmarks no hyphens.
  - **Current section:** the last whose section top (not its heading's) has reached the middle
    of the screen; the last section at the bottom of the page; none on the title page; the
    entry just chosen until the reader scrolls.
  - **With the console:** opening either closes the other, all in `console-view.js`, so the menu
    knows nothing of it. Opening the menu counts as the author closing the console, for that load.
  - **Home page:** "Lessons" during a search clears it and adds one history entry, so Back
    returns to the search (`search.js`). A search's address never holds `#lessons`.
  - **Lookups search only `<main>`,** so a lesson's script can't find anything the site adds.
  - **Links to a section** (`landOnSection()` in `scroll.js`): on a fresh visit, the page goes
    to the section again after each measurement until it has loaded, unless the reader scrolls,
    taps or presses a key. Reloads and Back are left alone. Still needed after the closer fix
    (see Drop zones) when fonts are slow: without it, up to 28px out in Chromium and 797px in
    Firefox. Pages without a script are the browser's own, up to 2px out. If a reader scrolls
    before the scripts arrive, Chromium jumps to the section anyway; left alone.
- **Page stylesheets (agreed and built December 2026):** a page's `style` may be plain
  CSS or Sass, so stylesheets can name parts of a lesson by Word style name, as scripts do,
  without depending on Pandoc's markup.
  - **One field, by extension:** `style` stays a single field. `.css` is inlined unchanged and
    `.scss` is compiled. Plain CSS stays fully supported.
  - **Sass** comes from the `sass` npm package, pinned to an exact version. It is the
    project's first npm dependency, agreed as a major library (the second is `@xmldom/xmldom`,
    for SVG images). The "no npm dependencies" rule
    exists to prevent dependency soup, so never add another package without asking.
  - **Mixins** live in a build-time library (`build/sass/`) that isn't copied to `output/`:
    - `section(name)` takes a block of rules for every section whose heading has that Word
      style, at any level, like `Page.Section()`. It gives
      `main section[data-word-style="…"]`, whose specificity equals the site's own section
      rule, so a page can override the column padding.
    - `element(name)` takes a block of rules for every paragraph, character or table style,
      or heading, with that Word style, like `Page.Element()`. It gives
      `main :not(section)[data-word-style="…"]`, so a heading style's name matches the
      heading but not its section.
    - `full-screen` makes a section at least one screen tall, and taller if its content
      needs it, using the title page's rules (`border-box`, `100vh`, then `100svh`). It
      doesn't centre. `full-screen($screens)` (December 2026) makes it at least that many
      screens tall, for parallax sections that need more scrolling; a Sass error for anything
      but a positive unitless number, a warning above 4. Pictures stay sized to the section
      (the user's choice), so the recipe and the marker picture's checks still hold at any
      height: speed `1 − 0.2·H/(V + H)` is 0.90, 0.88 and 0.87 at 1, 1.5 and 2 screens, but the
      phone slice narrows and pictures must be larger (figures in the README). Sizing to the
      screen instead was rejected: the picture couldn't cover a taller section, and
      `background-attachment: fixed` fails on phones.
    - `text-band(colour, padding: 1.5rem)` puts a solid band behind a section's content, the
      full width of the screen, to keep text readable over a moving picture (December 2026,
      tried in `the-story-so-far`). Each child gets a filling `border-image` outset to
      `100vw` sideways and `padding` up and down: ink overflow, so it takes no space and the
      page doesn't scroll sideways. Pieces overlap across gaps up to twice `padding`; larger
      gaps show the picture through. It reaches the screen's edges even in a column-width
      section. Measured solid at all six widths.
    - Centring is separate from `full-screen`, in three mixins:
      - `centred-vertically` centres the content within the section's height, using
        `align-content: center` on the ordinary block (Baseline 2024), not flexbox, which
        would stop margins collapsing and change the spacing. It trims the top margin of the
        first child and the bottom margin of the last, three levels down, because the
        section now contains its children's margins (a list's last item has a paragraph
        with its own margin). Measured exact to 0.1px at all six widths.
      - `centred-horizontally` centres each line of text, captions included, and tables
        narrower than the column (images are centred site-wide). Table cells stay left-aligned. Top-level lists are
        centred as a block (`fit-content`) with left-aligned items, so markers line up;
        sublists keep their usual indent. Markers inside centred lines were tried and
        rejected: each item's text is a `<p>`, so the marker sat on a line of its own.
      - `centred` does both, written out in full so the section's rule appears once.
    - `image-height($max)` sets the image height cap (see the Images decision). Inside
      `section()` or `element()` only, since images have no Word style; an `svh` value gets a
      `vh` fallback.
    - `image-panel($panel)` sets the panel behind images (see the Images decision): `none`
      (no background, no radius), a colour, or an unquoted `var(…)` such as `var(--field)`, so a
      panel can follow the site's tokens (the user's choice); a coloured panel keeps the 2px
      radius. Inside `section()` or `element()` only, like `image-height()`; anything else is a
      Sass error naming what it takes.
    - Sass prints a one-word name without quotes (`[data-word-style=Diagram]`), which matches
      the same elements. Quotes and backslashes in names are escaped correctly.
  - **`data-word-style`** becomes the shared naming hook for the runtime and the mixins, no
    longer private to the runtime. Authors still never write it; they use Word names. The
    filter writes it, so if Pandoc changes, only the filter and site code change.

These are still provisional, carried over from an earlier session and not yet reviewed with the
user:

- heading sizes and italics;
- captions;
- table rules;
- the white panel behind images;
- hyphenation below 30em.

Open issues:

- At 360px, "Acid–base balance" breaks after the en dash.
- Hyphenation is frequent on phones.
- A highlighted table row's band (`the-story-so-far`, December 2026) starts exactly at the
  left edge of the row's text, because cells have no left padding, so the text has no inset
  inside the band. Undecided: leave it; indent the cells of a highlighted row (the text would
  shift as the highlight arrives, not advised); or extend the band about 0.5rem past both
  sides of the column with a box-shadow, so the text stays put.
- **Ranges on parts of a held drawing** (December 2026): ScrollTrigger measures
  anchors with pins put back, so a range anchored on a part of a pinned image runs where the
  part would be unheld, not where it is on screen. Seen in `the-story-so-far`: `followMe1`'s
  "middle of the screen" range ran while it sat below the middle. Spec 2 chose to anchor on
  the text scrolling past (documented for authors); making the runtime allow for the pin is
  still open.
- **A marker on a path being drawn** shows at the path's end from the start (checked
  December 2026 by giving `followMe1` the drawing's arrowhead in the browser: it sat by
  `arrow1`'s head, like a doubled arrow). Documented; not fixed. A simple remedy would hide
  the marker until `draw` reaches 1.
- **The lesson's arrow is tiny:** `arrow1` is 4.5 units in a 132-unit drawing, about 12px on
  a phone. The user's drawing; left alone.
- **A part's box is its geometry** (`getBoundingClientRect()`), without stroke or markers, so
  a horizontal line (`arrow1`) has no height and a default range on it is a single point.
- **Linked rather than embedded images** (December 2026, idea, untested): Word rewrites an
  embedded SVG and loses things (Inkscape's `fill:context-stroke` arrowheads turn black).
  Linking the original file might avoid that, but Word on a Mac may store absolute
  `file:///` paths, Pandoc's handling of linked pictures is unknown, and Inkscape's own
  format would be refused, so the build would need to strip a known list of editor metadata
  (an exception to refuse-don't-clean) or authors save as Plain SVG. Embedded must keep
  working. Try one linked SVG in a scratch docx first; then its own small spec.
- Safari's sizing of inline `<svg>` with `width: auto; height: auto` is unchecked (Chromium
  keeps the `viewBox` ratio); the user has no iPhone.

## Gotchas

- **Heading levels:** in the Lua filter, Word's Heading 1 is still level 1.
  `--shift-heading-level-by=1` is applied only when the HTML is written, which makes it `<h2>`.
  The docx Title is the only `<h1>`.
- **No Open Sans italic:** only upright Open Sans is hosted. Italic Open Sans would be a slanted
  fake.
- **Pandoc and Word:**
  - Pandoc drops explicit run colours, so authors use named styles instead.
  - It drops Word's "Figure 1" and "Table 1" labels, which is why the filter regenerates them.
  - Footnotes and endnotes arrive identical.
  - Title and Subtitle go to metadata.
  - Word's SVG wins over its PNG fallback.
- **`summary.lua` loads `word.lua`** and uses the first filter it returns as the `Styles`
  pass, so styled titles match the page. Keep `Styles` first in `word.lua`'s return list. It
  strips `data-word-style`, which only page scripts and stylesheets need. It splits Word's Tags on spaces,
  commas and semicolons.
- **Style names:** `data-word-style` holds the exact Word style name. Only site code reads it:
  the scroll runtime and the Sass mixins in `build/sass/`. Lessons never write it; they use
  Word names. Pandoc passes paragraph and character style
  names exactly, but gives a custom heading style as a class with spaces turned into hyphens,
  so `word.lua` reads the real name from `word/styles.xml`. Heading styles differing only by
  spaces and hyphens can't be told apart; they get no name and the build warns. Pandoc gives
  a table style by its ID (`Table Grid` arrives as `TableGrid`, `Drug & Dose` as `DrugDose`),
  so `word.lua` looks the name up in `word/styles.xml` too (fixed December 2026).
  `--section-divs` copies a heading's style name onto its `<section>`. Word bookmarks can't
  name things: Pandoc's docx reader drops any bookmark nothing links to.
- **Home page list:** `build.mjs` passes it with `--variable-json=pages:…`, not
  `--metadata-file`, which would run every title through the Markdown reader. Template
  variables are inserted unescaped, so the build escapes `href` itself.
- **Sticky elements can't hide behind a later one:** a `position: sticky; bottom` element stays
  above its line even at the end of the scroll, so the page menu's fade is switched by script.
- **Template whitespace:** `$endfor$` swallows its newline only when alone on a line, and a
  partial's final newline is kept. That is why `head.html` holds `<head>` and `</head>` and has
  no final newline. Comment templates with `$--`, which leaves nothing in the output.
- **Search matching:** Fuse can't match one query's words across different fields, so
  `search.js` searches each word separately, keeps pages every word matched, and ranks by the
  average score. The weights, `ignoreFieldNorm`, `threshold` 0.4 and `cutoff` 0.5 were tuned on
  sample titles; retune them against real lessons. Test with `fuse.min.mjs` imported in Node.
- **Search history:** the address, not the search box, holds the query, because
  `autocomplete="off"` stops browsers restoring the box after Back. Starting a search pushes
  one entry, marked `startedHere`, and typing replaces it. Clearing calls `history.back()` for
  such an entry, so Back doesn't show the home view twice. A search that arrived by link is
  cleared with `replaceState` instead, because going back would leave the site.
- **Scroll ranges:** `scroll.js` turns edges such as `"etop vbottom"` into ScrollTrigger's
  `"top bottom"`, with the start anchor as `trigger` and the end anchor as `endTrigger`. Each
  action watches its trigger with its own ScrollTrigger, so `?scrolldebug` shows a trigger's
  markers once per action; warnings are kept once per trigger. It works out enter, progress and leave itself from `onUpdate`, rather than
  from ScrollTrigger's own enter/leave callbacks, which fire after `onUpdate`. That's what
  keeps the order right when a jump skips a whole range. ScrollTrigger turns a backwards range
  into a single point by setting its end 0.01px past its start, so the test is
  `end - start < 1` (plus the lead below).
  - **Ranges include their start and exclude their end**, so where one range ends and the
    next begins, exactly one is active. ScrollTrigger rounds ends to whole pixels, counts its
    start pixel as before the range (progress 0), and calls `onUpdate` only when progress
    changes. So, except for pins, `watch()` starts ScrollTrigger's range a pixel early
    (`"top center+=1"`). Before this (December 2026), a highlight handed from one table row to
    the next left one scroll position with neither highlighted. Pins keep their exact start.
  - Ranges near the end of a page may never start or finish, because the page can't scroll
    far enough; the runtime warns. Test sequences on a page long enough for every range to
    finish.
  - Ends on elements less than a screen apart can run backwards on a phone but not on a
    desktop, so check edges at both.
- **Address bar on phones:** ScrollTrigger measures the viewport from a hidden `100vh` element
  (the tall viewport, with the bar hidden). On touch devices it ignores resizes caused by the
  bar (`ignoreMobileResize`), unless the height changes by more than 25%. So `v` lines sit
  lower than the visible area while the bar shows: `vtop` exact, `vcenter` about half a bar
  low, `vbottom` about a bar low. In `?scrolldebug`, the fixed viewport markers move as the
  bar shows and hides, but the element markers don't. Triggers still fire where the markers
  meet. The user chose this default for stability (November 2026). Re-measuring on each bar
  change would make pinned content jump, and `normalizeScroll` changes how scrolling feels.
- **Drop zones:**
  - GSAP's `pin-spacer` wrapper is a whole number of pixels tall (the pin's `offsetHeight`),
    which moves everything below by up to half a pixel after measuring. So the drop zone's
    height is `offsetHeight` too, and the range's distance is the drop zone's top minus the
    pin's bottom, plus `offsetHeight`. Measuring with `getBoundingClientRect` alone landed the
    pin 1px out.
  - The end is a function returning `"+=distance"`, evaluated by GSAP after the start, so the
    end follows the drop zone wherever the pin is held.
  - Drop zones and closers are sized on ScrollTrigger's `revert` event, which fires during each
    refresh after pins are unwrapped and before ranges are measured.
  - The closer is an empty `flow-root` block after the pin with a negative `margin-top`: the
    pin's `offsetHeight` plus the space its margins add, so what follows sits where it would
    without the pin (a pinned table's wrapper has 1.5rem margins, which left a visible gap).
    It measures that space on each `revert` by hiding the pin and itself for a moment and
    watching the next box that takes up space. It measures from the top of the page
    (`topInPage()`), not the screen: on a page opened or reloaded partway down, the browser's
    scroll anchoring moves the page as the pin is hidden, so on the screen nothing seemed to
    move, and a gap as tall as the pin was left (a bug fixed December 2026). `flow-root` keeps the negative margin from
    merging with the next margin.
    An earlier version that opened and closed the place as the pin moved made text jump and
    the browser's scroll anchoring move the page, so it was dropped.
  - Pinned elements contain their children's margins (`site.css`), because GSAP fixes their
    height.
- **Animate internals:** each call gives each member one `watch()` (scrubbed) or
  `playOverTime()` (timed), whose progress moves that call's layers through
  `Motion.advance()`, so jumps, warnings and `?scrolldebug` work as for `Log` and `Pin`.
  Motions are redrawn in a microtask batch and write only what changed. Values are rebuilt from
  parsed numbers. Until December 2026, backgrounds used a GSAP `fromTo` tween each, once per
  property; replacing it changed no written value (817 compared at all six widths).
- **GSAP's pinning writes `translate: none; rotate: none; scale: none`** inline on the pinned
  element. Harmless so far: a table that is both pinned and moved holds, lands and moves
  exactly (tested against the same pins without moves, every element's box identical).
- **Moving an element down past the end of the page makes the page longer** (scrollable
  overflow; `overflow-x: clip` stops only sideways scrolling). Measured: a 2000px move added
  1,890px. Documented for authors; related to the end-of-page open issue.
- **Word's theme colours add a `<style>`** to an SVG (classes such as
  `.MsftOfcThm_Text2_…_Fill_v2`, duplicating the path's own `fill` and `stroke` attributes).
  The build translates it (see Simple `<style>` rules). A `<style>` beyond the subset is still
  refused, and the SVG stays an `<img>`.
- **SVG's older types:** `getScreenCTM()` returns an `SVGMatrix` and `getPointAtLength()` an
  `SVGPoint`; neither takes a `DOMMatrix` (`multiply()` and `matrixTransform()` throw "not of
  type 'SVGMatrix'"). `scroll.js` converts with `DOMMatrix.fromMatrix()` and
  `DOMPoint.fromPoint()` first.
- **Path directions are approximate:** Chrome's `getPointAtLength()` limits a curve's
  direction to about 0.1°, and smaller steps stop helping (at a cubic's start: 0.14° at a step
  of 0.1, 0.11° at 0.016, 0.22° at 0.001). `pathAt()` uses a step of `min(0.05, length /
  10000)`, one-sided at the ends.
- **Time-driven ranges:** `playOverTime()` gives `watch()` a start with `below: "10%"`, written
  as `"top center+=10%"` without the usual lead pixel. `watch()` passes ScrollTrigger's own
  object to `enter`/`leave` (for `start`, `end`, `scroll()`) and calls an optional
  `refreshed()` after each measurement; the first one marks the page as loaded. Its warnings
  are reworded to "the page ends before its start, so it never plays at this size".
- **A full turn looks like none:** `rotation: [0, 360]` ends at the drawn angle, so tests read
  the turn from the `transform` attribute (`rotate(360)`), not the angle on screen.
- **GSAP's leftover globals:** ScrollTrigger tweens the window's scroll position, which leaves
  `gsapVersions`, `_gsap` (a GSAP cache object, not `gsap`), `_scrollTop` and `_scrollLeft`
  on `window`, on every page with the runtime, before and after `Animate()`. `gsap` and
  `ScrollTrigger` themselves never appear. They can't be removed without breaking GSAP.
- **Tables are their wrappers in the runtime:** a member found as a `<table>`, by style name or
  otherwise, uses its `.table-scroll` wrapper as its node (`partNode()` in `scroll.js`) and
  keeps the table's label. Pinning the `<table>` itself changed its width at load, stopped it
  scrolling sideways, and let the wrapper's overflow clip it out of sight whenever it wasn't
  held (measured December 2026). The Sass `element()` mixin still styles the `<table>`.
- **Ranges that meet:** when one range ends exactly where the next begins (as with
  `the-story-so-far`'s rows), there is one whole-pixel scroll position where neither is
  active, because ScrollTrigger works in whole pixels and an anchor's fractional top falls
  between them. Never one where both are. Tests comparing states with anchor positions should
  skip positions within 1px of an anchor.
- **Positioned elements in scroll wrappers:** an absolutely positioned element inside an
  `overflow-x: auto` wrapper escapes it unless the wrapper is positioned.
- **Word temporary files:** `~$*` and `~WRL*.tmp` are git-ignored and must never trigger builds.
- **Pandoc's `<img>`:** attributes come in a fixed order, `src`, `title`, `class`, then
  key-values (`data-svg-inline=""`), then `alt`. `svg.mjs` matches exactly that and stops the
  build if a marked image doesn't match. The same media file is shared by every use of one
  picture in a docx.
- **Lua filters:** changes to an element are kept only if the function returns it; returning
  `nil` keeps the original (why `Blocks.Para` returns the paragraph after marking an image).
- **xmldom** reports undefined entities and malformed XML, but parses a DOCTYPE and processing
  instructions silently, so `svg.mjs` checks the document's nodes itself.
- **Fixed elements never make a page scroll sideways:** a `position: fixed` button 120vw wide
  left `scrollWidth` unchanged, so a `scrollWidth` check can't catch a console running off the
  screen. `tests/message-console/browser.mjs` checks every part of it lies within the screen.
- **A script's failed imports are reported on the script:** a module whose import fails to load
  fires a plain `error` event on its own `<script>` element (reaching the window only while
  capturing), without naming the file. An inline module's syntax error goes to the window's
  `error` event, with its line counted from the top of the page.
- **Every page already has an inline `<svg>`:** the scroll-cue chevron. Select inlined images
  by `.svg-image`, never bare `svg`.
- **Inline and `<img>` SVGs rasterise slightly differently** in Chromium when scaled to a
  fractional size: up to about 350 pixels along edges and small text for `pin-demo`'s nephron
  at 346px, and about 220 for `test`'s Firefox logo, even on a blank page with no site CSS. At
  natural size they match exactly. The comparison allows for it with a blank-page control.
- **`xml:space` and `white-space` are inert on an SVG root in Chromium:** `xml:space` applies
  only on the element that carries it, even in a standalone file, and the page's `white-space`
  doesn't reach SVG text at all. The reset's `white-space` rule (guarded by `[*|space]`, which
  is how an `xml:space` attribute is matched in CSS) is for other browsers.
- **Pandoc's implicit figures drop custom styles:** a captioned image in a
  `::: {custom-style="…"}` div becomes a figure with Word's figure style. For test lessons
  whose images need a paragraph style, convert with `-f markdown-implicit_figures`.
- **Word drops `fill:context-stroke`** from SVG markers, turning Inkscape's arrowheads black
  (in Word too). Authors give markers an explicit fill.

## Testing

- **Persistent tests live in `tests/`** (December 2026; before then every test was a
  throwaway script in a scratchpad, so earlier specs' tests are gone). Run `npm test` after
  changing the build, and with `TEST_TOOLS` set before reporting a feature done. When a spec's
  tests can be automated, add a folder named after the spec, with a `check.mjs` that needs
  only Node and Pandoc wherever possible; one-off investigation still belongs in the
  scratchpad. Prove each new test can fail.
- Install Playwright in the session scratchpad, never in the repo, and use headless Chromium.
  For `tests/`, point `TEST_TOOLS` at that install (its folder holds `node_modules`).
- Check widths 360, 390, 768 (the home list's 48em breakpoint), 1100, 1152 and 1440px.
- On every page, check:
  - the page doesn't scroll sideways (`scrollWidth` equals the viewport width);
  - the fonts loaded (`document.fonts`) rather than the fallbacks;
  - the screenshots look right when reviewed by eye.
- For edge cases, write Markdown, convert it to docx with Pandoc, then run it through the real
  template and filter with the same options as `build.mjs`.
- For `Page` scripts, collect the console messages and check each member's sequence:
  scrolling down and up in small steps, and jumping from the top to the bottom and back.
- For animated drawings, compare with values worked out independently (path points from
  `getPointAtLength()` mapped by `svg.getScreenCTM().inverse() × part.getScreenCTM()`, angles
  from the same matrix), within a band of ±1.5px of scroll progress, since ScrollTrigger
  rounds range ends to whole pixels. Watch idle work with a `MutationObserver` on the drawing.
- For time-driven animations, wait at each step until the state has stayed the same for three
  frames, track which start lines have played (going up, only past the 10% margin), and skip
  comparing down and up states inside a margin, where they differ by design. Measure timing
  frame by frame in the page, recording from before the scroll, or an in-out ease's slow start
  makes its start look late.
- **Inlined SVGs against `<img>`** (December 2026, `specs/svg-inlining-invisible.md`),
  automated as `tests/svg-inlining-invisible/pixels.mjs` (about 20 seconds; run it after any
  change to the build, `site.css` or a page's images): for
  every `.svg-image` on every page, at all six widths, screenshot its box plus 8px as built,
  then swap the `<svg>` for an `<img>` of the original file (extracted from the docx; served by
  request routing, never written to `output/`) with the same classes and inline style, shoot
  again, and put the `<svg>` back. Do it with lesson scripts blocked (no pins or animation,
  image centred), and with scripts running (centred, and for pinned images held mid-range and
  just after landing). Compare with pixelmatch (threshold 0.1) against a control: the same
  file inline and as an `<img>`, same size and fractional offset, on a blank page without site
  CSS (see the rasterising gotcha). A case passes within the control plus max(10 pixels, 10%)
  and an identical box. A live failure whose static case passes is the script's own work
  (`the-story-so-far`'s moved arrow): look at its diff image. Prove a new check can fail, for
  example by building once without the reset (all six leak drawings then failed), or without
  the panel on `.svg-image` (72 of 120 comparisons then fail). Thresholds
  hide subtle colours (a `var(--field)` panel counted as 0), so check panels by pixel colour.
  The test matches each inlined SVG to its original by shape (element names and path data),
  finds held ranges by a coarse scan then halving, and runs six pages at a time. Console
  errors fail it; warnings (such as `test`'s range that the page is too short to finish) are
  reported as notes. The scratch lesson of six leak drawings and the panel colour check were
  not kept.
- Headless Chromium can't show how `100svh` behaves on an iPhone, or how text renders on a real
  screen. Ask the user to check on a device.

## Roadmap

1. **Home page (in progress):** `home.docx` title page with a search box, then every page
   newest first. Search is Fuse.js over title, subtitle and keywords (the docx Tags property),
   using a separate `output/search.json`. Typing, not focus, switches to the search view.
2. **Incremental builds:**
   - Rebuild a page only when the hash of its inputs changes: the docx, CSS or Sass, JS,
     `index.json`, the template and its partials (`head.html`, `menu.html`), the filter and the
     Pandoc version. For a `.scss` page, also
     the Sass version, `build/sass/` and any partials it uses (Sass's `loadedUrls` lists
     them). For a page with SVG images, also the `@xmldom/xmldom` version and `build/svg.mjs`. `build/site/` is copied, not
     hashed per page.
   - A skipped page must still report its build warnings: cache its `report.mjs` records,
     print them again, and write them into the page again unless
     `buildMessages` (part of `index.json`, so of the hash) is `false`.
   - Delete output from pages that have been removed or renamed, and assets removed from
     `assets`.
   - Keep the cache in `.build-cache/`.
3. **Footnotes and endnotes:** redesign sidenotes, or another treatment, without moving the
   column off centre.
4. **Watch mode:**
   - React only to `index.json` files and the files they name.
   - Debounce, because Word saves by replacing the file.
   - Ideally add a local server that reloads the page.
5. **Scrollytelling (in progress):**
   - Done: style names in the filter, the `Page` runtime, private GSAP, `Page.Trigger` with
     anchored ends, `Log()`, and `Pin()` with GSAP's pinning (`pinSpacing: false`), taking a
     trigger, `{ start, end }` or `{ start, drop }`. Drop zones checked at all six widths. The
     user checked landing on an Android phone before the place was closed up (December 2026);
     the closed-up version was checked with `the-story-so-far`'s table pin (December 2026).
   - Done (December 2026, spec in `specs/section-navigation-and-typed-lookups.md`):
     `SectionAfter()`, `SectionBefore()`, `Page.FirstSection()`, `Page.LastSection()` and
     `Element({ type, index })`, with labels for unstyled members; tables as their wrappers in
     the runtime; closers that close up the pin's margins too; padding on every pin; the table
     style name fix in `word.lua`. Tested in scratch pages and in `the-story-so-far`, whose
     table pin is held and lands exactly at all six widths. The user checked it on their
     Android phone and it looks good (December 2026).
   - Done (December 2026, spec in `specs/table-row-highlighting.md`): `Class()` with
     `data-page-state` and the Sass `state()` mixin; `paragraph` and `row` types; rows refused
     by `Pin()`; `the-story-so-far`'s row highlights. Tested in scratch pages (every error, index
     0, last, past the end and -1, exclusions, overlapping ranges, a shared trigger, rows in a
     held table) and in the lesson at all six widths (5px steps both ways and jumps: no wrong
     states, never both rows, exact landing, no sideways scroll; byte-identical rebuild). The
     user checked it on their Android phone and it looks good. At 768×1024 and 1440×900 the
     page can't scroll far enough for row 2's range to end, so it stays on at the bottom (see
     the end-of-page item below). The band's inset is an open issue.
   - Sections, character styles and table rows can't be pinned: a pinned section breaks the `main > section`
     column CSS through GSAP's `pin-spacer`.
   - `Animate()` with `backgroundX` and `backgroundY` (see the design decision). Done:
     `assets` in `index.json`; the `animate-demo` prototype, checked on the user's phone;
     full-width top-level sections; the README (API, `cover` warning, `auto 120%` recipe
     with the `section()` mixin, `main section.name` in plain CSS, column-width panels); the
     runtime, tested in a scratch page at all six widths (accuracy, steps, jumps, every
     error message, alongside a dropped pin); `animate-demo` rewritten with `Animate()` and
     a dropped pin, checked at all six widths and on the user's phone (December 2026).
     Animations on the same range as a pin come through `Animate()` too: pass the same
     `{ start, end }` or trigger. Next for animation: more properties when a lesson needs
     them.
   - Done (December 2026, spec in `specs/svg-inlining-and-parts.md`): SVG images inlined at
     build time with refuse-don't-clean checks, prefixed IDs and `data-svg-part`; `Part()`;
     image lookups recognising inlined SVGs; the site-wide image height cap, centring and
     `image-height()`; `the-story-so-far`'s drawing pinned and dropped. Tested: 17 hostile SVGs
     through the real build and the browser (no requests left the page, no `on…`, no scripts),
     clashing IDs, every `Part()` message, states and triggers on parts at all six widths, the
     pin exact at all six widths, byte-identical rebuilds, `npm ci` from a clean copy.
   - Done (December 2026, spec in `specs/svg-animation.md`): animating parts of drawings
     (`draw`, `opacity`, `x`, `y`, `rotation`, `scale`, `follow`, `pointAt`) as stacking
     layers, and time-driven animations with hysteresis for parts and backgrounds;
     `the-story-so-far`'s drawing animated. Tested in scratch pages at all six widths
     (positions within 0.5px and angles within 1° against independent values, in 5px steps both
     ways with timed animations settled, jumps, composition, a moving target, a turning group,
     durations, eases, hovering inside the margin, turning round, loading by link, idle
     writes, every error message) and in the lesson (every step held, exact landing,
     byte-identical rebuild). The user checked it on their Android phone (December 2026).
   - Done (December 2026, spec in `specs/page-element-animation.md`): animating page elements
     (`opacity`, `x`, `y`, `rotation`, `scale`) and backgrounds as stacking layers through one
     shared `Motion`; `overflow-x: clip` on `<main>`; moving anchors lifted while measuring;
     off-screen judged at rest; `the-story-so-far`'s apple sequence. Tested in scratch lessons
     built through the real pipeline at all six widths: values and screen boxes against
     independent values (within 0.5px) for 12 kinds of target, units mixed, layers stacked,
     scrubbed and timed, every error, no sideways scroll, no idle writes, loading by link,
     moving anchors (1,122 failures before the fix, none after), off-screen plays, pins with
     moves against the same pins without (every box identical), every existing page unchanged,
     the drawing trace unchanged, byte-identical rebuilds. In the lesson: 5px steps both ways
     and jumps, held and landed exactly, at rest on landing. The user checked it on their
     Android phone (December 2026).
   - Done (December 2026, spec in `specs/svg-inlining-invisible.md`): inlining made invisible
     to readers. The panel on every image and `image-panel()` (`none`, a colour or `var(…)`);
     the reset of inherited styles on inlined SVGs; `the-story-so-far`'s drawing panel turned
     off; the standing comparison in Testing. Tested: 120 comparisons on the real pages at all
     six widths (no failures; the 18 differences are the drawing's moved arrow), a scratch
     lesson through the real pipeline with six drawings under a hostile paragraph style
     (`currentColor`, text with and without its own fonts, root attributes and `style`, groups
     and parts: all pixel-identical to their `<img>`, and all failing without the reset),
     computed styles (82 inherited properties equal to a standalone SVG's, 36 root attributes
     and `style` values kept, a page rule winning), panels on both kinds of image, every Sass
     error through the build, every page's screenshots before and after (only the three
     images' panels changed), byte-identical rebuilds.
   - Done (December 2026, spec in `specs/svg-style-rules.md`): simple `<style>` rules
     translated into attributes, so theme-coloured Office icons are inlined; the principle is
     now "refuse, or translate when nothing is lost". Tested: 56 SVGs through the real
     pipeline (Markdown to docx with Pandoc, then the real build on a scratch copy), 21
     translated and 35 refused, each with its exact warning; the 21 and the lesson's three
     icons pixel-identical to their `<img>` (0 pixels, anti-aliasing counted, bare page),
     while deleting the `<style>` instead changed 19 of the 24; a translated `url(#…)`
     prefixed, and one naming no ID refused by the existing check. The build with and without
     the translation differs only in the three icons; rebuilds byte-identical. In the lesson:
     the standing comparison passes for the three icons; the apple's every state in 5px steps
     both ways, jumps and landing identical to the `<img>` version at all six widths; the
     reviewer's marks reproduced (half faded and slid at 0.4s, 10° and 1.15 halfway, landing
     22px below the last paragraph to the pin's paper); `Part("Icons_Apple")` gives the root.
   - Done (December 2026, spec in `specs/message-console.md`): the message console, showing
     build and runtime messages on the page (see the design decision). Tested by
     `tests/message-console/` (both proved to fail: two build sabotages, ten browser ones), the
     pixel tests unchanged, byte-identical rebuilds. The user checked it on their Android
     phone (December 2026). Later: pointing at the element a message is about.
   - Done (December 2026, spec in `specs/page-menu.md`): the page menu, landing on section links,
     and the closer fix. Tested by `tests/page-menu/`, each check proved to fail; section links
     also sampled, and the home page's cases run, in Firefox and WebKit; no element of any
     lesson moved, except the chevron. The user checked it on their Android phone and it all
     works well (December 2026). Next for the menu: a search box and related pages; perhaps folding.
   - Then: experiment with the lesson's drawing now the framework is in place.
   - Later: several background layers and a 3D crawl.
   - Open: middle pins (`"ecenter vcenter"`) work poorly with drop zones, since they hide the
     text beneath them before they start (see the design decision); whether pins with `end`
     should close up their place too; jitter on phones, if it
     appears; the "inside the pin" drop zone check is untested, since nothing produces it
     yet (a table is found as its wrapper, so a drop zone by a pinned table is "next to the
     pin itself" instead); a pin with a fractional height (such as text in a smaller font) is
     held about 1px too low with a bottom start, so its bottom edge is just off screen,
     because GSAP gives the held element a height rounded up but its placeholder one rounded
     to the nearest pixel. It still lands exactly. Seen in `animate-demo` (147.19px tall with
     padding, held 1.3px low) and `the-story-so-far` (held 0.4–0.9px low); `pin-demo`'s
     diagram is held 0.1px off.
   - Checked on Android: ranges stay put as the address bar shows and hides (see the gotcha).
     iPhone is unchecked, because the user has no iPhone. It is expected to behave the same.
   - Open, still unfixed: held pins move on phones as the address bar shows and hides. Seen
     again with `the-story-so-far`'s table pin (December 2026), and left out of scope there.
     It is related to the address bar gotcha, where the user chose stable ranges over
     re-measuring.
   - Open: ranges near the end of a page may never finish. The user's likely direction
     (December 2026) is a mix of two things, not yet designed:
     - forced extra space at the end of every page;
     - a guideline that lessons end with a full-screen, non-animated section, which suits a
       summary or conclusion anyway.
6. **Later:** contents pages.
