# Spec: a page menu, starting with navigation

Status: built (December 2026), in seven steps, and checked by the user on their Android phone.
What turned out differently is under "As built", at the end. Decisions marked **Decided** were settled with the user. Those marked
**Proposed** are Claude's, for the user to confirm or change as they come up. Written for an
agent picking this up without the conversation that produced it. Read `CLAUDE.md` first: its
rules on working style (plan in numbered steps, one step at a time, wait for the go-ahead; never
commit or push), the scrollytelling design decisions and the testing checklist all apply.

## Goal

Readers need to find their way around longer lessons, mostly on phones. A small "bars" button in
the bottom-right corner, in reach of a thumb, opens a page menu. The menu will later hold a
search box, related pages and other things. This spec builds the button, the menu and its first
block: a tree of the page's sections that shows where the reader is and jumps to any of them.

A reader who comes back to a lesson must be able to jump to where they left off straight from
the title page, without scrolling first.

## Background, measured

- **Pandoc can write the tree.** With `--toc --toc-depth=3`, `$table-of-contents$` in the
  template is a nested `<ul>` of links to the sections, for Heading 1 and 2 (levels 2 and 3 in
  the page, because of `--shift-heading-level-by=1`). Repeated headings get distinct IDs, the
  docx Title isn't in it, and footnote marks are left out.
- **It copies what is in the headings,** including `data-word-style` spans, links and images
  with `data-svg-inline`. See "Entries are plain text".
- **Jumps within a loaded page land exactly.** Following a link to every section of
  `the-story-so-far`, `pin-demo` and `animate-demo`, at 390×844 and 1440×900, put the section's
  top at 0px, except a last section too short for the page to scroll that far
  (`animate-demo`'s `plain-text-6`).
- **Opening a page at a section lands in the wrong place** on a page with drop zones. The browser
  jumps before the pins close up their places, so every section after a pin is reached too
  early:

  | Link opened | 390×844 | 1440×900 |
  |---|---|---|
  | `the-story-so-far.html#animated-images` | 286px short | 206px short |
  | `the-story-so-far.html#animated-elements-section` | 696px short | 720px short |
  | `the-story-so-far.html#the-end` | 1,106px short | 1,234px short |
  | `pin-demo.html#after-the-scene` | 250px short | 402px short |
  | `animate-demo.html#plain-text-2`, and all after it | 147px short | 91px short |

  This bug is already there. The menu makes it matter, by putting section links in the address,
  where they are reloaded and shared.

## Decided

### The button

- **On every page, always,** the home page and title pages included. No rule about how many
  sections a page has, and no appearing or disappearing as the reader scrolls.
- **Bottom right,** a small "bars" icon, fixed to the screen. It mirrors the message console's
  pill in the bottom left.
- **It covers the corner of a pin held at the bottom of the screen,** for readers as well as
  authors. The user knows. Keep it small and slightly see-through, but clear enough to notice
  and big enough to tap (at least 44×44 CSS pixels, even if it looks smaller).
- **The scroll chevron moves to the bottom centre** of the title page to make room, on lessons
  and the home page. The user doesn't think it is an effective hint as it stands; improving it is
  a separate job.

### The menu

- **It rises from the bottom on phones,** and is a card in the bottom-right corner on wider
  screens, like the message console's panel (same breakpoint, 40rem). A long tree scrolls inside
  the menu, without scrolling the page behind it.
- **It closes** on choosing a section, on Escape, on tapping outside it, and on pressing the
  button again.
- **Only one of the menu and the message console is open at a time.** Opening either closes the
  other.
  - **Proposed:** opening the menu counts as the author closing the console, so a later runtime
    error updates the console's count but doesn't take the screen from the menu.
- **Built from separate blocks,** so search and related pages can be added above and below the
  tree later. No empty placeholders now.

### The tree

- **Heading 1 and Heading 2,** including Word styles based on them, with each Heading 2 indented
  under its parent. Always fully shown; no folding yet.
- **The title page isn't in it.** The page's title is above it instead, as the way back to the
  start (added after the first build; see "As built").
- **Choosing an entry jumps at once,** with no smooth scrolling, which would race through every
  animation in between.
- **The address gets the section,** as with any link, so the Back button returns the reader to
  where they were. The query stays (`?pagedebug`, `?scrolldebug`).
- **The home page's tree** has one entry, "Lessons", for its list of pages.
- **A page with no headings** still has the button and menu. **Proposed:** the menu says "No
  sections".

### Where the reader is

- **The current section** is the last one in the page whose **section** top has reached the
  middle of the screen, Heading 2 sections included. Use the section's top, not the heading's:
  in a full-screen section with centred content the heading sits below the middle (506px down an
  844px screen in `the-story-so-far`), so the previous section would be marked just after
  jumping there.
- **At the bottom of the page,** it is the last section, which may never reach the middle.
- **On the title page,** before any section, nothing is marked.
- **After choosing an entry,** that entry stays marked until the reader scrolls. Otherwise,
  choosing one of several short sections at the end of a page would mark the last one.
- **Marked in the tree** with `aria-current="location"`, and its Heading 1 parent more lightly.
  When the menu opens, a long tree is scrolled so that the current entry shows.
- The button itself doesn't show it.

### Links to a section must land on it

Opening a page with a section in its address must land with the section's top where a jump
within the page puts it, on pages with pins too. Do it in `scroll.js`, which knows when pins have
closed up their places, by going to the section again once the first measurement is done.

- **Don't move a reader who has already scrolled,** and don't fight the browser when it puts
  back a scroll position (a reload, or Back and Forward from another page). Only a fresh visit
  should go to the section.
- The page's fonts can also change its layout after the browser jumps. Check whether that needs
  handling, on pages with and without a script.
- Time-driven animations above the landing point must end up finished, as they do now for a page
  loaded below their start.

## Building it

- **The tree comes from Pandoc,** through `--toc` and `--toc-depth=3` in `build.mjs` and
  `$table-of-contents$` in the template: structure in the template, no build code to make a
  list. The home page's one entry is written in `home.html`, whose list of lessons needs an ID.
- **One template partial** holds the button and the menu, included by `template.html` and
  `home.html`, as `head.html` is.
- **Outside `<main>`,** so nothing in the lesson moves. It takes no space and causes no sideways
  scrolling.
- **Entries are plain text.** Headings can hold character styles, links and pictures, and the
  tree copies them. Tested: a "Key Term" span in a heading appears in the tree with its
  `data-word-style`, and a heading's SVG with `data-svg-inline`. Left alone:
  - `Page.Element("Key Term")` would find the copy in the menu as well as the real one,
    because the runtime searches the whole document;
  - `svg.mjs` would inline the picture twice and number every later SVG differently;
  - a link inside a heading must not end up nested inside the entry's own link (Pandoc already
    removes it).

  Keep simple emphasis, superscripts, subscripts and maths, which carry meaning ("H₂O"). Take out
  the rest, and choose where: the Lua filter can't reach Pandoc's own list, so compare the ways
  open to you and propose one. **Also limit the runtime's lookups to `<main>`,** so nothing the
  site adds around a lesson can ever be found by its script. Check what else in `scroll.js`
  searches the whole document.
- **IDs:** Pandoc gives each entry an ID such as `toc-the-end`. Make sure none can equal a
  section's ID (a heading "Toc the end") or an inlined SVG's.
- **Try the browser's `popover` first** (**Proposed**). A `<button popovertarget>` and a
  `popover` element give opening, closing, Escape, tapping outside, focus and the expanded state
  with no script, above everything else on the page. It would keep the script to closing on a
  choice, marking the current section and working with the console. Check how widely it is
  supported and that it does all this spec asks. If it doesn't, say why and propose another
  way.
- **The script is its own small module,** `build/site/menu.js`, loaded on every page. It must
  work on pages without a lesson script, so it can't depend on `scroll.js` or GSAP. No public
  API, and nothing on `window`.
- **No work when idle.** Work out the current section at most once a frame while scrolling, and
  touch the page only when it changes. Measure positions live rather than keeping them, because
  pins, fonts and turning the phone all change them.
- **Without JavaScript,** the entries are still links. The button should either work or not show.
- **Colours are tokens** on `:root`. Share the message console's where they mean the same, and
  rename them if so, rather than making a second set.
- **Printing:** neither the button nor the menu prints.

### On the home page

Typing in the search box hides the list of lessons. Choosing "Lessons" from the menu must then
clear the search and show the list, not do nothing. Read the search history gotcha in `CLAUDE.md`
first: jumping to a section adds to the history that `search.js` manages, so check Back, Forward
and clearing with both used together.

## The look is the user's

Build one plain version in the site's style. Then show the user screenshots, at 390 and 1440px,
of:

- two or three versions of the button (such as different sizes, or with and without a
  background), each on a title page and over `the-story-so-far`'s table held at the bottom of the
  screen;
- the menu open, with a real lesson, with a long tree holding Heading 2s, and on the home page;
- how the current section and its parent are marked;
- the title page with the chevron in the centre, with the message console's button showing its
  longest usual text ("2 errors · 1 warning") at 360px. The two may touch. Only authors see the
  console, so report it rather than designing around it.

Let the user choose before finishing the documentation.

## The lessons

No lesson changes. None has a Heading 2 yet, so test those in scratch lessons.

## Out of scope

- The menu's search box, related pages and anything else in it.
- Folding the tree; levels below Heading 2.
- Remembering where a reader left off between visits.
- A better scroll hint than the chevron.
- Held pins moving as a phone's address bar shows and hides (an open issue).

## Testing

Add `tests/page-menu/` (see `tests/README.md`): a `check.mjs` for the build side and a
`browser.mjs` for the rest. Run independent cases side by side, and keep each file to well under a
minute.

- **Build side,** with a scratch lesson:
  - the tree matches the headings, in order and nesting: Heading 1 and 2 in, Heading 3 out, a
    repeated heading, a Heading 2 before any Heading 1, and custom styles based on both levels;
  - a heading with emphasis, a subscript, maths, a character style, a link and an SVG gives a
    plain entry, and the SVG is inlined once with the same prefix as before;
  - no ID appears twice, including with a heading made to clash with an entry's ID;
  - a page with no headings; repeat builds byte-identical.
- **In the browser,** on every page at all six widths:
  - the button is there at load, on the title page and at the end, is at least 44px each way,
    and can really be clicked;
  - choosing each entry puts its section where a link does, closes the menu, updates the address
    and keeps the query; Back returns to the earlier position;
  - the marked entry matches one worked out independently from section positions, scrolling in
    small steps both ways and after jumps; the title page, the bottom of the page and the
    just-chosen rule each checked;
  - Escape, tapping outside and pressing the button again close it. The keyboard alone can open
    it, choose an entry and close it, and focus goes somewhere sensible after each;
  - a long tree scrolls inside the menu and shows the current entry, and the page behind stays
    still;
  - the menu and the console are never both open;
  - no sideways scrolling, every element in `<main>` where it was before this feature (except
    the chevron), and no changes to the page while nothing scrolls.
- **Links to a section:** open every section of every page directly, at 390 and 1440px, and
  compare with jumping to it in the page: within 1px. Then reload partway down, come Back from
  another page, and scroll before the page has finished loading. None may move the reader.
- **Lookups:** a character style used in a heading and in the text is found once per use, not in
  the menu.
- **Home page:** the entry works from both views, along with the search history cases above.
- **Existing tests pass.** The standing SVG comparison screenshots around images, so check that
  the button never falls inside a shot, or hide it there. The console's layout test compares
  pages with the console on and off, and should be unaffected.
- Prove each check can fail.
- **Ask the user to check on their Android phone:** reaching the button with a thumb, the button
  as the address bar shows and hides, and tapping outside to close.

## Documentation

- `README.md`: the menu, which headings appear in it, what an entry keeps from its heading, and
  links to a section.
- `project-description.md`: the menu, and what it is meant to hold later.
- `CLAUDE.md`: map entries (`menu.js`, the partial, the templates, `scroll.js`, the tests); a
  design decision for the menu; the chevron's new place in the title page and message console
  decisions; lookups limited to `<main>`; the roadmap (done, and what comes next for the menu).
  For incremental builds, note any new input to a page.
- `tests/README.md`: the new folder.
- Remind the user at the end that their changes are uncommitted.

## As built

- **The tree** is made in the Lua filter with `pandoc.structure.table_of_contents()`, not with
  `--toc`, so entries are cleaned before the HTML is written. They have no IDs.
- **A Heading 2 before the first Heading 1** is on the title page, so it isn't in the tree. A
  heading with no text is "Untitled section", and the build warns.
- **The home page's entry** is in `menu.html`, not `home.html`.
- **Pressing the button again:** the open menu covers the button, so a close button takes
  exactly its place. On a phone, the console's panel covers the menu button, so the author
  closes the console first.
- **Links landing short** were mostly not a matter of timing, as "Background" says. A pin's place
  wasn't closed up when a page was measured while scrolled, which left a gap in the lesson, on
  reloads too. That is fixed, and the page also goes to the section again as it loads.
- **The current section** is worked out only while the menu is open.
- **The look:** the full circle, the bar beside the current entry, and a fade at the bottom of a
  long tree while there is more below.
- **Back to the start,** added afterwards. The user had agreed to it, and this spec wrongly put it
  out of scope. The page's title, made plain like an entry, sits above the tree with a rule under
  it, and links to `#`. It is on every page, is never marked, and clears a search on the home
  page. A page with no title says "Back to the start".
