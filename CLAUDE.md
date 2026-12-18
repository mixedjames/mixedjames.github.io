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
```

Requires Pandoc 3.x (tested with 3.8.2.1) and Node 20 or later. The only npm dependency is
`sass`, pinned to an exact version. Never add another without asking (see the page
stylesheets decision). `.npmrc` leaves out optional dependencies, such as Sass's native file
watcher. Repeat builds must give byte-identical output.

## Map

| Path | Role |
|---|---|
| `build/build.mjs` | Finds each `content/**/index.json`, reads each page's `style` (compiling `.scss` with Sass, loaded only when needed, with `build/sass/` on the load path, while checking, so Sass errors stop the build before anything is written), runs Pandoc per page, copies each page's `assets` beside it, copies `build/site/` to `output/site/`, passes the `siteroot` variable (such as `../`) to the template |
| `build/word.lua` | Pandoc filter, in passes: `Styles` (Word styles become classes, plus the exact style name in `data-word-style` for page scripts and the Sass mixins), `Notes` (counts notes and warns; they stay Pandoc's plain end-of-page notes), `Blocks` (caption numbers, scroll wrappers), `TitlePage` (moves the intro into the `titlepage` metadata field) |
| `build/sass/_page.scss` | Sass mixins for page stylesheets (`@use "page" as *;`): `section()` and `element()` by Word style name, `state()` for `Class()` states, `full-screen`, `centred-vertically`, `centred-horizontally`, `centred`, `text-band`. The only place page stylesheets' knowledge of Pandoc's markup lives. Build-time only |
| `build/docx.lua` | Helpers shared by both Lua files for reading parts of the docx that Pandoc doesn't pass on (Tags, style names) |
| `build/summary.lua` | Pandoc custom writer, run once more per page: title and subtitle as HTML and plain text, plus keywords from the docx Tags property via `pandoc.zip` |
| `build/template.html` | Page structure, including the title page and scroll cue |
| `build/home.html` | Home page structure: the same title page, then the list of pages from the `pages` variable |
| `build/head.html` | Pandoc partial holding the whole `<head>`, included by both templates as `$head()$` |
| `content/index.json`, `content/home.docx` | The home page. `home.docx` is a placeholder until the user writes it |
| `build/site/` | Shared files: `site.css`, `search.js` and self-hosted `fonts/` |
| `build/site/search.js` | Home page search: fetches `search.json` on first keystroke, toggles `main.searching`, fills results from the `#search-result` template, keeps the query in `?q=` |
| `build/site/scroll.js` | The `Page` runtime for lesson scripts: `Page.Element(name)` and `Page.Section(name)` find parts of a lesson by exact Word style name and return collections (never null) with chainable actions. Unstyled parts are reached from styled ones: `SectionAfter()`, `SectionBefore()`, `Page.FirstSection()`, `Page.LastSection()`, and `Element({ type, index })` for tables, images, lists, paragraphs and table rows (`TYPES`). `Page.Trigger({ start, end })` makes a trigger whose ends are anchored on single elements. `Pin()` holds an element, either for a trigger or until it lands in a drop zone. `Animate()` moves properties from a fixed list (`PROPERTIES`) through a range. `Class()` gives members a named state in `data-page-state` while a range is active. An ES module, loaded only on pages with a `script` (`pagescript` template variable), just before the page script, which is also a module. Everything but `Page` and collection methods is private, GSAP included |
| `build/site/vendor/fuse-7.5.0/` | Fuse.js 7.5.0 (`fuse.min.mjs`, Apache 2.0 `LICENSE`), from the npm package. To upgrade, add a new versioned folder and change the import in `search.js` |
| `build/site/vendor/gsap-3.15.1/` | GSAP 3.15.1 with ScrollTrigger: the five ES modules ScrollTrigger needs, copied unchanged from the npm package, plus `LICENSE.md` (GSAP's no-charge licence, terms at gsap.com). Imported only by `scroll.js`; never exposed to lesson scripts, because any public GSAP call becomes a compatibility burden. Use the ES modules, not `dist/`, whose builds put `gsap` and about 30 more names on `window`. To upgrade, add a new versioned folder and change the imports in `scroll.js` |
| `content/test/` | Feature test page: formatting, styles, tables, images, notes |
| `content/non-inferiority-trials/` | A real lesson |
| `content/pin-demo/` | Temporary demo of `Pin()` with a drop zone, for checking on a phone. `?middle` holds the pin in the middle of the screen instead of at the bottom, to show the open issue with middle pins |
| `content/animate-demo/` | Temporary demo of `Animate()` moving section backgrounds, for checking on a phone. Six scenes, each with its own Word heading style based on Heading 1 (`Gotcha Heading`, `Gentle Heading`, `Stronger Heading`, `Pan Heading`, `Texture Heading`, `Panel Heading`), styled with the Sass `section()` mixin and moved by `Animate()`: `cover` (the gotcha), the `auto 120%` and `auto 140%` recipes, a `cover` pan, a `px` texture and a column-width panel. A `Pinned Note` paragraph is held at the bottom of the screen and dropped after the Gentle scene. The style names were added to the docx's XML directly |
| `content/the-story-so-far/` | An experiment: a plain lesson the user extends one feature at a time, to find where the features fall short. Its source is `content.docx`. A full-screen section (`Full Screen Section Marker`, styled in `the-story-so-far.scss`, with a debug outline for now). Its background is `parallax-markers.svg`, a test picture whose start, 50% and end markers show by eye whether the parallax (`auto 120%`, `backgroundY` from `100%` to `0%`) starts and ends on the section's edges, with the text on a full-screen-width `text-band`, then a plain Heading 1 section whose Table Grid table its script pins at the bottom of the screen and drops after the section, found with `SectionAfter()` and `Element({ type: "table", index: 0 })`. Its rows 1 and 2 are highlighted in turn with `Class("highlight", …)`, from when the top of the section's paragraph 1, then 2, reaches the middle of the screen, until the next one does or the section's bottom does (`state("highlight")` in the `.scss`). Then a final plain section, "The end", so the pin has somewhere to land |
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
  - A static chevron sits in the bottom-right corner, only when content follows.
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
  - Never put `overflow: hidden` on an ancestor of content, because it breaks sticky and
    pinning.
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
      "100%"] })`. Range keys (`start`, `end`, `trigger`, and later `ease`) are reserved and no
      property may use them. Flat object versus a separate trigger argument is provisional:
      decide after real use.
    - **Values are explicit `[from, to]` pairs**, never "from whatever the CSS says". `%` and
      `px` are both allowed, as in CSS.
    - **Scrubbed and linear:** values follow scroll progress. `ease` and time-based "play when
      entered" animations are passive provision only.
    - **Property names are ours** (`backgroundX`, `backgroundY`), mapped privately to GSAP.
      Only names on a fixed list are accepted; anything else is a `console.error`, is ignored,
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
    - **Later, out of scope:** several background layers; a 3D "crawl" (perspective) effect;
      animating parts inside an SVG. That last one needs the build to intercept Pandoc's
      `<img>` for SVGs, and anything inlined must be sanitised so no script reaches the page.
      How to embed and name SVG parts is undecided. Parked (December 2026) with these options:
      - Inline at build time: page CSS can style parts and output stays readable, but it needs
        an allow-list sanitiser (script hides in `<script>`, `on*`, `javascript:` links,
        `<foreignObject>`, `<animate>` setting `href`, external references), an XML parser
        (hand-written, or an npm package if the user agrees to one), and care with IDs and `<style>` that
        clash between SVGs sharing one document. Refusing any SVG with something outside the
        allow-list, rather than cleaning it, keeps the sanitiser small.
      - Same-origin `<object>`: IDs and styles stay isolated and the runtime can reach parts,
        but scripts inside would run (so still sanitise) and page CSS can't style it.
      - Fetched and inlined by the runtime: no build change, but sanitising moves to the
        browser and parts appear only after a fetch.
- **Page stylesheets (agreed and built December 2026):** a page's `style` may be plain
  CSS or Sass, so stylesheets can name parts of a lesson by Word style name, as scripts do,
  without depending on Pandoc's markup.
  - **One field, by extension:** `style` stays a single field. `.css` is inlined unchanged and
    `.scss` is compiled. Plain CSS stays fully supported.
  - **Sass** comes from the `sass` npm package, pinned to an exact version. It is the
    project's first npm dependency, agreed as a major library. The "no npm dependencies" rule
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
      doesn't centre.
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
      - `centred-horizontally` centres each line of text, captions included, and images and
        tables narrower than the column. Table cells stay left-aligned. Top-level lists are
        centred as a block (`fit-content`) with left-aligned items, so markers line up;
        sublists keep their usual indent. Markers inside centred lines were tried and
        rejected: each item's text is a `<p>`, so the marker sat on a line of its own.
      - `centred` does both, written out in full so the section's rule appears once.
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
    watching the next box that takes up space. `flow-root` keeps the negative margin from
    merging with the next margin.
    An earlier version that opened and closed the place as the pin moved made text jump and
    the browser's scroll anchoring move the page, so it was dropped.
  - Pinned elements contain their children's margins (`site.css`), because GSAP fixes their
    height.
- **Animate internals:** each member's animation is a paused GSAP `fromTo` tween, moved by
  `watch()`'s progress, so jumps, warnings and `?scrolldebug` work as for `Log` and `Pin`.
  `fromTo` applies the first values at once, so they hold before the range. `autoRound:
  false` stops GSAP rounding `px` values to whole pixels, which made slow backgrounds step.
  Values are rebuilt from parsed numbers before reaching GSAP. Which properties a node has
  animated is kept in a `WeakMap`, for the once-per-property rule.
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

## Testing

- Install Playwright in the session scratchpad, never in the repo, and use headless Chromium.
- Check widths 360, 390, 768 (the home list's 48em breakpoint), 1100, 1152 and 1440px.
- On every page, check:
  - the page doesn't scroll sideways (`scrollWidth` equals the viewport width);
  - the fonts loaded (`document.fonts`) rather than the fallbacks;
  - the screenshots look right when reviewed by eye.
- For edge cases, write Markdown, convert it to docx with Pandoc, then run it through the real
  template and filter with the same options as `build.mjs`.
- For `Page` scripts, collect the console messages and check each member's sequence:
  scrolling down and up in small steps, and jumping from the top to the bottom and back.
- Headless Chromium can't show how `100svh` behaves on an iPhone, or how text renders on a real
  screen. Ask the user to check on a device.

## Roadmap

1. **Home page (in progress):** `home.docx` title page with a search box, then every page
   newest first. Search is Fuse.js over title, subtitle and keywords (the docx Tags property),
   using a separate `output/search.json`. Typing, not focus, switches to the search view.
2. **Incremental builds:**
   - Rebuild a page only when the hash of its inputs changes: the docx, CSS or Sass, JS,
     `index.json`, the template, the filter and the Pandoc version. For a `.scss` page, also
     the Sass version, `build/sass/` and any partials it uses (Sass's `loadedUrls` lists
     them). `build/site/` is copied, not
     hashed per page.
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
   - Later: several background layers, a 3D crawl, and animating parts inside SVGs.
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
