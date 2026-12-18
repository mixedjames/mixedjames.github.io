# Spec: highlighting table rows on scroll in `the-story-so-far`

Status: ready to plan (December 2026). The user has settled the decisions marked
**Decided** below. Written for an agent picking this up without the
conversation that produced it. Read `CLAUDE.md` first: its rules on working style (plan in
numbered steps, one step at a time, wait for the go-ahead; never commit or push), the
scrollytelling design decisions and the testing checklist all apply. The previous spec in this
folder, `section-navigation-and-typed-lookups.md`, built the typed lookups this one extends.
Read it for context and conventions.

## Background

`content/the-story-so-far/` is an experiment: a plain lesson the user extends one feature at a
time, to find where the current features fall short. Its table section, "Some more content,
this time with tables", has no Word style of its own. It has, in order:

- a paragraph ("Tables are likely to be small…");
- a three-row table (a header row, then rows headed "Row heading 1" and "Row heading 2");
- three paragraphs: "Lorem ipsum…", "Mauris elementum…" and "Duis in elit…".

The table is already pinned. `the-story-so-far.js` holds it at the bottom of the screen and
drops it after its section, found through `Page.Section("Full Screen Section Marker").SectionAfter()`.

## The behaviour wanted

As the text scrolls up past the pinned table:

1. When the top of "Lorem ipsum…" (the section's second paragraph) reaches the middle of the
   screen, the row headed "Row heading 1" is highlighted.
2. When the top of "Mauris elementum…" (the third paragraph) reaches the middle of the
   screen, the highlight moves to the row headed "Row heading 2". The first range ends exactly
   where the second begins.
3. When the bottom of the whole section reaches the middle of the screen, the highlight on
   "Row heading 2" ends.

Scrolling back up reverses each step. The script says **which class** goes on **which row**
over **which range**. The page's stylesheet says what the class looks like. So the look stays in
the author's stylesheet, as "CSS owns the look, the script owns the motion" already
requires for `Animate()`.

## What exists already, and the gaps

- **Exists:** triggers anchored on single elements, with `"etop vcenter"` for "top edge
  reaches the middle of the screen". `watch()` in `scroll.js` already gives enter, progress
  and leave in both directions, including jumps that skip a whole range. `Log()` and `Pin()`
  are built on it.
- **Exists:** `SectionAfter()` and `Element({ type, index })` for tables, images and lists.
- **Gap 1, an action for classes.** There is no action that adds or removes a class. The only
  actions are `Log`, `Pin` and `Animate`, and `Animate`'s property list is `backgroundX` and
  `backgroundY`.
- **Gap 2, paragraphs by position.** Typed lookups cover only `table`, `image` and `list`. The
  paragraphs needed as anchors have no Word style, so nothing can find them.
- **Gap 3, table rows.** Nothing finds a table's rows, styled or not.

## Goal

The page's script can do this without new Word styles. Indicative only; the exact shapes
depend on the decisions below:

```js
const section = Page.Section("Full Screen Section Marker").SectionAfter();
const table = section.Element({ type: "table", index: 0 });

// The top of a paragraph reaching the middle of the screen.
const midline = (index) => ({
  anchor: section.Element({ type: "paragraph", index }),
  edges: "etop vcenter",
});

table.Pin({ start: "ebottom vbottom", drop: { after: section } }); // as now

table.Element({ type: "row", index: 1 }).Class("highlight", { start: midline(1), end: midline(2) });
table.Element({ type: "row", index: 2 }).Class("highlight", {
  start: midline(2),
  end: { anchor: section, edges: "ebottom vcenter" },
});
```

The page's stylesheet styles the state tersely, for example:

```scss
@include state("highlight") { background: var(--field); }
```

## Part 1: `Class()`, an action that sets a class over a range

- **Range semantics:** the member has the class while its range is active, and not before or
  after. It follows scrolling in both directions, as `Pin()` follows its range. This is safer
  than separate "add at a point" and "remove at a point" actions, which go wrong when the
  reader scrolls back or jumps.
- **Build it on `watch()`,** so jumps, the end-of-page warnings and `?scrolldebug` markers work
  as they do for `Log` and `Pin`. Each member gets its own trigger, as other collection
  actions do, and a `Page.Trigger()` is accepted as for `Pin()`.
- **Decided: the shape** is `Class(name, trigger)` and `Class(name, { start, end })`, matching
  `Pin()`.
- **Decided: the encoding is the runtime's choice;** the user cares only that the page
  stylesheet can style the state tersely. Use a runtime attribute, `data-page-state`, holding
  a space-separated list of names, with a Sass mixin `state(name)` in `build/sass/_page.scss`
  that gives `[data-page-state~="highlight"]`.
  - It can't clash with the site's or Pandoc's classes (`title-page`, `level2`,
    `table-scroll` and others), which a real class could.
  - It matches how `section()` and `element()` keep markup knowledge out of page stylesheets.
  - Plain-CSS pages write the attribute selector themselves. The README shows both.
  - Check the mixin's specificity against the site's table rules (`th`, `td` and pinned
    `[data-page-pin]` backgrounds), so `@include state("highlight") { background: … }` on a
    row actually shows. If it can't win without the author knowing about cells, say so and
    propose a fix, such as the mixin also applying to the row's cells.
- **Validate names:** one CSS identifier (no spaces, no leading digit), or a `console.error`,
  and the action does nothing. Never throw.
- **Overlap:**
  - Two `Class()` ranges with the same name on the same node must not remove each other's
    class while one is still active. Count active ranges per node and name, or refuse the
    second as `Animate()` refuses a second animation of a property.
  - Propose one approach; counting seems kinder.
- **Pins:** rows inside a pinned table must keep their classes while held and after landing.
  GSAP's pin wrapper moves the table but not its rows, so this should just work. Test it.
- **Never expose GSAP;** return the same collection for chaining, as other actions do.

## Part 2: paragraphs by position

- Add `"paragraph"` to the types in `Element({ type, index })`, with the same rules as the
  others: counted within each member separately, `-1` for the last, quiet past the end.
- **Decide/check** what counts as a paragraph. Proposed: a paragraph of body text a reader
  sees as one, styled or not, and not inside a list, table, figure, caption, note or the title
  page, and not a heading. Read what Pandoc emits (`content/test/` has lists, captions and
  notes). A paragraph in a custom paragraph style may be a `<div>` around a `<p>`, or a
  `<p>` with the style on it. Check both, and make sure each counts once.
- Labels as for other typed members: `paragraph #2 in section after Full Screen Section Marker
  #1`. A styled paragraph keeps its style's label.
- In the table section, index 0 is "Tables are likely…", 1 is "Lorem ipsum…" and 2 is
  "Mauris…".

## Part 3: table rows

- Add `"row"` as a type. It finds `<tr>` rows of a table. Chain it from a table
  (`table.Element({ type: "row", index: 1 })`), or from anything containing tables, which
  finds the rows of every table inside.
- **Decided: the header row counts,** as the author sees rows in Word, so the header is index 0
  and "Row heading 1" is index 1. The error messages and README must say so plainly.
- Rows of a table nested inside a cell belong to that inner table. Nested tables are unlikely
  from Word.
- Remember that a table member's node is its `.table-scroll` wrapper (`partNode()`), and
  `Member.contains()` is what scopes chained lookups. Rows are inside the wrapper, so this
  should work as it is.
- Rows can't be pinned: they're part of a table. Make `Pin()` refuse them with a clear
  message, as it refuses sections and character styles.
- Columns and cells are out of scope until a lesson needs them.

## Part 4: the lesson

- **Decided:** the "Row heading 2" highlight ends when the section's bottom reaches the middle
  of the screen (`{ anchor: section, edges: "ebottom vcenter" }`). Scrolling back up adds it
  again.
- Add the script to `the-story-so-far.js`, keeping the existing pin. Add the highlight style to
  `the-story-so-far.scss`: a subtle background, such as `var(--field)`, unless the user wants
  something else. The user owns the visual design, so show it with screenshots.
- Check that the highlight's background shows on the held table, whose own background is
  `var(--paper)` while pinned.

## Testing

As in `CLAUDE.md`'s Testing section: Playwright in the session scratchpad, headless Chromium,
and widths 360, 390, 768, 1100, 1152 and 1440. In particular:

- **New code:** on a scratch page built through the real template and filter, cover:
  - every new error message, with the console collected;
  - `paragraph` and `row` at index 0, the last index, past the end and `-1`;
  - paragraphs in lists, tables, captions and notes not being counted;
  - styled paragraphs counted once;
  - overlapping `Class()` ranges.
- **In the lesson:** at all six widths, record which row has the class at each step,
  scrolling down and up in small steps and jumping top to bottom and back. Check the class
  appears and moves where the anchors cross the middle of the screen, to the step, and is
  never on both rows at once.
  - Short screens: the paragraphs must reach the middle of the screen while the table is
    held and visible above it. That holds while the table is shorter than half the screen
    (242px tall at 390×844, 162px at 1152×720). Report any size where it isn't; don't fix it.
  - The page's end: the last range ends as the section's bottom reaches the middle of the
    screen, so the page must scroll that far. The final section, "The end", should give
    enough room. Report the console's end-of-page warnings at each size; don't fix them. The
    user plans a general fix (see "ranges near the end of a page" in the roadmap in `CLAUDE.md`).
- **The existing pin** still lands exactly, and nothing scrolls sideways.
- **Repeat builds** give byte-identical output.
- Ask the user to check on their Android phone.

## Documentation

- `README.md`: `Class()` (or whatever name is agreed), the new types, and how to style the
  state in Sass and plain CSS.
- `CLAUDE.md`: the design decisions (range semantics, class versus attribute, row counting),
  the map and the roadmap.
- `scroll.js`'s header comment, and `_page.scss` if a mixin is added.
- Remind the user at the end that their changes are uncommitted.
