# Spec: neighbouring sections, typed lookups, and pinning the table in `the-story-so-far`

Status: ready to plan (December 2026). Written for an agent picking this up without the
conversation that produced it. Read `CLAUDE.md` first: its rules on working style (plan in
numbered steps, one step at a time, wait for the go-ahead; never commit or push), the
scrollytelling design decisions and the testing checklist all apply here.

## Background

`content/the-story-so-far/` is an experiment: a plain lesson the user extends one feature at a
time, to find out where the current features fall short. It already has a full-screen section
(`Full Screen Section Marker`, styled in `the-story-so-far.scss`).

The next feature is a section with a small table that is held at the bottom of the screen while
the section's text scrolls past, then lands at the end of the section. Trying to write that
script showed two gaps:

1. **Nothing can be found without a custom Word style.** The table is in Word's built-in
   `Table Grid` style and its section heading is plain `Heading 1`. `build/word.lua` treats
   both as noise (its `noise` list), so neither gets `data-word-style`, and `Page.Element()`
   and `Page.Section()` can't find them. To pin one table, an author would have to invent two
   styles in Word, one of them only so the drop zone has something to point at.
2. **A drop zone at the very end of the page is fragile.** The table's section is currently the
   last one, so a drop zone after it sits at the end of the page. A bottom-held pin would land at
   exactly the furthest scroll position, with nothing to spare.

The user accepts that some sections will always need naming, and has asked for two additions to
the `Page` runtime (`build/site/scroll.js`) to reduce how many. The user will deal with gap 2 in
Word by adding a final, non-animated section after the table section.

## Goal

The page's script can pin the table without any new Word styles:

```js
// The section after the full-screen one: the table section, which has no style of its own.
const tableSection = Page.Section("Full Screen Section Marker").SectionAfter();

tableSection.Element({ type: "table", index: 0 }).Pin({
  start: "ebottom vbottom",
  drop: { after: tableSection },
});
```

The exact form depends on the decisions below. The behaviour wanted: the table is held at the
bottom of the screen from when its bottom first reaches the bottom of the screen, and lands in
a drop zone after its section, before the new final section.

## Part 1: `SectionAfter()` and `SectionBefore()`

Methods on a collection, capitalised like the others:

```js
Page.Section("Kidney Scene").SectionAfter()
Page.Section("Kidney Scene").SectionBefore()
```

Proposed behaviour (confirm with the user where marked **Decide**):

- For each member that is a section, the **next (or previous) sibling section at the same
  level**, inside the same parent. The last Heading 2 section in a Heading 1 section has no
  section after it. It doesn't climb out to the parent's sibling.
- The sections it finds **need no Word style**. This is the whole point: a plain Heading 1
  section next to a named one can be reached.
- The title page (`section.title-page`) is not a lesson section and is never returned. The
  first Heading 1 section has no section before it.
- Returns a collection: possibly empty, never null. These are chained lookups, so, following
  the existing rule, **an empty result doesn't warn**. Using an empty result where exactly one
  is needed, such as a drop zone, already errors loudly.
- Members keep the collection's order, and each member contributes at most one section.
- **Decide:** members that aren't sections (elements). Proposed: a `console.error` naming
  them, and they contribute nothing. Alternative: "the section after the one containing this
  element". Not wanted now unless the user asks.
- **Decide:** whether these also exist on `Page` itself. Proposed: no, because there's nothing
  to be next to.
- They take no arguments for now. Skipping several sections (`SectionAfter(2)`) is deferred
  until a lesson needs it.

## Part 2: `Element()` by type and position

`Element()` on a collection gains an object form, alongside the existing name form:

```js
Page.Section("Kidney Scene").Element("Key Point")              // unchanged
Page.Section("Kidney Scene").Element({ type: "table", index: 0 })
```

Proposed behaviour:

- `type` is one of `"table"`, `"image"` or `"list"`. Each means what a reader sees as one
  thing, **whether or not it has a Word style**:
  - `table`: a table. **Decide/check:** which node is the member, the `<table>` or the
    `.table-scroll` wrapper `word.lua` puts around it (`overflow-x: auto`). Pinning has never
    actually been tried on a table (`CLAUDE.md` notes the "inside the pin" drop zone check is
    untested for that reason), and the wrapper's overflow may matter. Test both, measure, and
    report before choosing.
  - `image`: an image as a block, with its caption if it has one. Read what Pandoc emits for
    captioned and uncaptioned images (see `content/test/`) and pick the outermost block that
    is only that image. Images inline in a line of text are not included.
  - `list`: a list that isn't inside another list. Nested lists belong to their parent.
- `index` picks one of them by position, in document order, **within each member of the
  collection separately**. So "the first table in each of these sections", not "the first
  table across all of them".
  - **Decide:** counting from 0 (as JavaScript arrays do, and as the user wrote it) or from 1
    (as the runtime's labels such as `Key Point #2` already do). Mention the clash to the user.
  - **Decide:** whether a negative index counts from the end (`-1` for the last). Proposed:
    yes, since "the last table" is a likely need.
  - Omitting `index` gives every element of that type in each member.
  - An index past the end gives nothing for that member, quietly, as other chained lookups do.
- Search covers everything inside the member, including nested sections, as `Element(name)`
  already does.
- Bad input (unknown keys, an unknown type, a non-integer index, missing `type`) is a
  `console.error` that says what was expected, and gives an empty collection. Never throw.
- **Decide:** whether `Page.Element({ type, index })` is allowed too (counting over the whole
  lesson). Proposed: yes, for consistency. Like other `Page` lookups, it would warn when it
  finds nothing.
- Combining a style name with a type (`{ name, type }`) is out of scope.

This doesn't break the rule that scripts never see structure: `type` names something an author
sees in Word, not a CSS selector. How a type maps to markup stays private to `scroll.js`.
Record this as an extension of that design decision in `CLAUDE.md`.

## Part 3: members without a style name

`Member` (in `scroll.js`) currently takes its `name` from `data-word-style` and its label
(`"Key Point #2"`) from that name and its position among same-styled nodes. Members found by
the new lookups may have no style. They still need labels, because labels appear in every
console message, in `?scrolldebug` markers and in GSAP's pin class names (no spaces there).

- Propose a label scheme to the user before building it. One option: say how it was reached,
  such as `table 1 in Kidney Scene #1`, and for an unnamed section, the section after
  `Full Screen Section Marker #1`. Another: an unnamed section's heading text, shortened.
- A styled element found by type keeps its usual label, so it reads the same however it was
  found.
- Check every place that reads `member.name`, `member.number` or `member.label`, including
  Pin's checks (section and character style), `dropProblem`, Animate's once-per-property
  `WeakMap`, and warning de-duplication. Make sure unnamed members work as pin targets,
  trigger anchors, drop zone lookups and `Animate()` targets.

## Part 4: the lesson

- **Wait for the user** to add the final, non-animated section after the table section in
  `content.docx`. Don't edit the docx's XML. The user is editing it in Word.
- Add `content/the-story-so-far/the-story-so-far.js` with the script from the Goal, and
  `"script": "the-story-so-far.js"` in `index.json`.
- The full-screen section's styles, including the 3rem padding and the debug background and
  outline, stay as they are.

## Testing

As in `CLAUDE.md`'s Testing section (Playwright in the session scratchpad, headless Chromium,
widths 360, 390, 768, 1100, 1152 and 1440). In particular:

- **New lookups:** use a scratch page, not a lesson, built through the real template and
  filter (Markdown to docx with Pandoc, as `CLAUDE.md` describes). Cover:
  - `SectionAfter`/`SectionBefore`: first and last sections, nested levels, and the title page;
  - every type, with and without captions and Word styles;
  - index 0, the last index, past the end and (if agreed) negative;
  - collections with several members;
  - every new error message, with each one collected from the console.
- **The pin:**
  - At all six widths, measure that the table is held at the bottom of the screen and lands
    exactly in its drop zone, to the pixel, as the drop zones were checked before.
  - Check that nothing scrolls sideways, including while pinned (the table wrapper's
    overflow).
  - Collect the console messages and check the sequence scrolling down and up in small steps,
    and jumping top to bottom and back.
  - Take screenshots before, during and after the pin, and review them by eye.
- **Repeat builds** give byte-identical output. Other pages' output doesn't change, except
  `output/site/scroll.js`.
- Ask the user to check the pin on their Android phone.

## Documentation

- `README.md`: the new lookups in the API table and the "Naming things in Word" section, with
  the example from the Goal.
- `CLAUDE.md`:
  - the design decision (typed lookups and neighbouring sections, and the labels chosen);
  - the map entry for `content/the-story-so-far/`, which isn't there yet;
  - the roadmap.
- `scroll.js`'s header comment.

## Notes

- `heading1-marker-1` on the test page is not a bug. `content/test/test.docx` has a custom
  paragraph style literally named `heading1-marker-1`, based on Heading 1, and
  `content/test/test.js` looks it up by that name. It was probably made by editing the XML.
  No action needed. If the user later renames it in Word, update `test.js` to match.
- The 3rem padding on the full-screen section is an explicit choice for this page only. If
  other full-screen sections need it, it moves into the `full-screen` mixin.
- Remind the user at the end that `output/` and the new files are uncommitted.
