# Spec: inlining SVG images and finding their parts

Status: built (December 2026). See `CLAUDE.md` (the SVG images and Images design decisions)
for what was built, including choices made along the way, and the README for authors. The
user settled the decisions marked **Decided** below. Written for an agent picking this up without the conversation that produced it. Read
`CLAUDE.md` first: its rules on working style (plan in numbered steps, one step at a time, wait
for the go-ahead; never commit or push), the scrollytelling design decisions and the testing
checklist all apply. The earlier specs in this folder, `section-navigation-and-typed-lookups.md`
and `table-row-highlighting.md`, built the lookups this one extends. Read them for conventions.

This is the first of two specs. The second, written after this one is done, adds SVG
animation to `Animate()`: drawing a stroke, following a path, turning, pointing at another
part, stacked layers, and time-driven playback. **Animating parts is out of scope here.** This
spec only gets the parts onto the page, safely, and lets scripts find them by name.

## Background

`content/the-story-so-far/` is an experiment: a plain lesson the user extends one feature at a
time, to find where the current features fall short. The user has added a section in a new
Word heading style, **`Animated Images Section Marker`** ("Animated images!"). It holds, in
order: an SVG image, alone in its paragraph and without a caption, then three paragraphs
("Lorem ipsum…", "Mauris elementum…", "Duis in elit…").

The SVG was drawn in an SVG editor and placed in Word. Word keeps a PNG fallback beside it, and
Pandoc picks the SVG (see "Word's SVG wins over its PNG fallback" in `CLAUDE.md`). Word rewrites
the file when it saves, but it kept the author's IDs. Pandoc extracts it as
`output/the-story-so-far/media/image2.svg` and writes `<p><img src="./media/image2.svg" /></p>`.
Its contents (1131 bytes, one line):

- `<svg width="500" height="500" viewBox="0 0 132.292 132.292" id="svg1" overflow="hidden">`,
  with the `svg` and `xlink` namespaces;
- `<defs id="defs1">` holding `<marker id="marker2">`, an arrowhead, holding `<path id="path2">`;
- `<g id="layer1">` holding three parts the author named:
  - `followMe1`: a path with two subpaths, a rounded rectangle with a gap in its top edge,
    white stroke, no fill;
  - `arrow1`: a short line with `marker-end="url(#marker2)"`, white stroke;
  - `animateMe1`: a rectangle with a dark green fill and white stroke.

The units are the SVG's own (`viewBox`), which the editor shows as millimetres here.

The image is invisible on the page today: every `img` gets the white image panel
(`--image-panel: #fff` in `site.css`), and its strokes are white.

## The eventual goal, for context only

Spec 2 will let the script pin the image, trace `followMe1`'s stroke, move `animateMe1` along it
and turn it to point at things. For all of that, the runtime must reach parts inside the SVG,
which it can't while the SVG is an `<img>`.

## Goal of this spec

```js
const section = Page.Section("Animated Images Section Marker");
const diagram = section.Element({ type: "image", index: 0 });

// Held at the bottom of the screen, then dropped after the section's last paragraph.
diagram.Pin({
  start: "ebottom vbottom",
  drop: { after: section.Element({ type: "paragraph", index: -1 }) },
});

const path = diagram.Part("followMe1"); // a collection of one member
path.Log(); // works, as on any collection
path.Class("lit", { start: …, end: … }); // works: data-page-state on the SVG element
```

## Part 1: inlining SVGs at build time

- **Decided: inline at build time,** not at runtime. Runtime fetching would make lookups
  asynchronous and shift the page as SVGs arrive. Inlined SVGs are readable in the output, and
  page stylesheets can style their parts later.
- **Decided: every SVG image is inlined,** because the build can't know which ones a script
  uses. An SVG that fails the checks in Part 2 is **left as an `<img>`** and the build warns,
  naming the page, the file and the first reason. The build doesn't fail: a lesson with an
  unusual SVG still builds, but its parts can't be found.
- **Decided: the dependency is `@xmldom/xmldom`** (MIT, no dependencies of its own; 0.9.12 when
  this was written), pinned to an exact version in `package.json`. The user agreed to an XML
  parser dependency. DOMPurify was considered and rejected: it needs a DOM, which in Node means
  `jsdom` and its many dependencies. **Add no other package.** Load it only when a page has an
  SVG image, as `build.mjs` loads Sass only when needed. Parse as `image/svg+xml`, and treat
  parser warnings and errors as a refusal, not something to recover from.
- **Where it happens:** Pandoc extracts the media while writing the page, so the SVG's bytes
  exist only after Pandoc runs. Propose the cleanest split, keeping Pandoc's markup knowledge
  in as few places as possible. One option: `word.lua` marks SVG images (it already sees every
  `Image`), and `build.mjs` replaces each marked image after Pandoc writes the page. Matching
  Pandoc's HTML with a regular expression in `build.mjs` is fragile: if you do, match only
  the exact form the filter produces, and fail the build loudly when a marked image isn't
  found.
- **What replaces the `<img>`:** the cleaned `<svg>` element, in the same place, so figures
  and captions, the "paragraph that is only an image" rule and `imageBlock()` work as before.
  - **Accessibility:** `role="img"`, with Pandoc's alt text as `aria-label` when it has some.
    The existing "no alt text" warning stays.
  - **Size:** the same rendered size as the `<img>` today at all six widths (measure before and
    after). The SVG's `width` and `height` are its natural size, and CSS limits it to the
    column, as for `img`. Check that `height: auto` keeps the `viewBox`'s aspect ratio in
    Chromium; WebKit can't be tested here, so ask the user to check on a device if in doubt.
  - **Decided: no image panel** for inlined SVGs. A drawing made for the site controls its own
    background. PNGs and refused SVGs keep the panel.
  - **Overflow:** keep the author's `overflow="hidden"` (or its absence) as it is: spec 2's
    moving parts will depend on it.
- **The extracted file:** whether `media/imageN.svg` is kept beside the page once inlined is
  your call. Keeping it is simpler; removing it keeps `output/` honest. Say which, and why.
- **Readability:** the output stays human-readable. Serialise the SVG in its own form (one line
  is fine, as Word wrote it), not reformatted, so diffs stay small. Repeat builds must be
  byte-identical.

## Part 2: the safety checks (refuse, don't clean)

The SVG ends up inside the page, so anything that can run script, load something from
elsewhere, or reach outside the SVG must be refused. **Decided: refuse, don't clean.** An
allow-list that either passes the whole SVG or refuses it is short enough to read and review.
Cleaning (removing the bad parts and keeping the rest) is harder to get right and hides
surprises from the author.

Propose the exact list, checked against the real SVGs in `content/` (look in every `.docx`'s
`word/media/`). As a starting point:

- **Elements:** the SVG namespace only. Allow shapes and structure: `svg`, `g`, `defs`, `path`,
  `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `text`, `tspan`, `marker`,
  `linearGradient`, `radialGradient`, `stop`, `clipPath`, `mask`, `pattern`, `symbol`, `use`,
  `title`, `desc`. Refuse everything else, including `script`, `foreignObject`, `image`,
  `style`, `a`, `animate`, `set`, `animateMotion`, `animateTransform`, `iframe`, and any element
  in another namespace. `<style>` is refused for now because its rules would apply to the whole
  page and its selectors would clash between SVGs. Say if Word's SVGs need it.
- **Attributes:** refuse any `on…` attribute and any attribute in an unknown namespace. Links
  (`href`, `xlink:href`) must be a reference to an ID in the same SVG (`#name`). Every `url(…)`,
  in attributes or in a `style` attribute, must be `url(#name)` naming an ID in the same SVG.
  Refuse `javascript:`, `data:` and external URLs anywhere.
- **Document:** refuse a DOCTYPE, entity declarations and processing instructions other than
  the XML declaration. xmldom must not fetch anything. Check, and say how you checked.
- **IDs:** refuse duplicate IDs within one SVG.
- **Size:** refuse an SVG over a generous limit (say 1 MiB) with a warning that says why, so a
  huge drawing doesn't silently bloat the page.

Each refusal gives one warning line naming the page, the media file and the reason, such as
`content/x/content.docx: media/image3.svg not inlined: <script> is not allowed`.

## Part 3: IDs and names

- **IDs must be unique on the page.** Two SVGs, or the same SVG twice, may share IDs such as
  `svg1`, `marker2` and `layer1`, and `url(#marker2)` would then point at the wrong one.
  **Prefix every ID** with a prefix unique to the image on its page, deterministic so builds
  stay byte-identical (such as `svg2-` for the page's second SVG), and rewrite every reference
  to it: `url(#…)` in attributes and `style`, and `href`/`xlink:href="#…"`.
- **The author's name** goes in a `data-` attribute on each element that had an ID, holding the
  ID exactly as the author wrote it. Propose the name; `data-svg-part` is a starting point. As
  with `data-word-style`, only site code reads it: the runtime now, and a Sass mixin later.
  Authors use their own names and never write the attribute.
- Every ID becomes a part, including ones the editor made up (`svg1`, `layer1`, `path2`). This is
  harmless and keeps the rule simple: anything with an ID can be found.
- The prefix is private. The runtime never uses it, so the scheme can change.

## Part 4: `Part(name)` in the runtime

- **Shape:** `collection.Part(name)`: every element in the members' SVGs whose author ID is
  exactly `name`. It returns a collection, possibly empty, never null, like the other lookups.
  Members are the runtime's own objects, as always.
- **Only on collections, not on `Page`.** Part names belong to a drawing, and many drawings will
  share names such as `arrow`. Scripts reach a drawing first, through a style name or a typed
  lookup. `Page.Part` can be added later if a lesson needs it.
- **Members must be images.** A member that isn't an image (found as `image`, or by a style on
  an image's paragraph or figure) is a `console.error` and gives nothing for that member, as
  `SectionAfter()` does for members that aren't sections.
- **An image that wasn't inlined** (a PNG, or a refused SVG) is a `console.error` that says why
  in words an author understands: "is a PNG, not an SVG", or "is an SVG the build couldn't
  inline; see the build's warnings". The runtime can tell an SVG `<img>` by its `src`.
- **Empty results warn,** even though chained lookups are normally quiet. Part names are
  exact, author-chosen and easy to mistype, and a quiet nothing would leave a script doing
  nothing with no clue why. The warning names the part and the image, and lists the names the
  image does have if there are only a few. The user agreed to empty `Page` lookups warning for
  the same reason. Flag this departure in the README.
- **Bad input** (not a non-empty string, or extra arguments) is a `console.error` and gives
  nothing.
- **Labels:** `part followMe1 in image #1 in Animated Images Section Marker #1`, following the
  existing label rules.
- **Chaining from parts:** `Element()`, `Section()`, `SectionAfter()` and so on, called on a
  part, give nothing (with an error where the existing rules give one). `Part()` on a part finds
  parts nested inside it, such as a part inside a named group. Say if that falls out naturally
  or needs work.
- **Actions on parts:**
  - `Log()` and `Class()` work. `Class()` puts `data-page-state` on the SVG element, which page
    CSS can style (stroke, fill, opacity).
  - `Pin()` refuses parts with a clear message, as it refuses rows and sections.
  - `Animate()` refuses parts for now, with a message saying SVG properties aren't available
    yet. Spec 2 replaces this.
- **Triggers:** a part can be a trigger's anchor. Its edges are its bounding box on the screen
  (`getBoundingClientRect()`, which takes transforms into account). Check this works with
  ScrollTrigger, which measures anchors itself.

## Part 5: the lesson

- Add to `the-story-so-far.js`: pin the image at the bottom of the screen and drop it after the
  section's last paragraph, as in the goal above. **Decided:** held at the bottom, like the
  table, because a top-held pin with a drop zone hides the text that follows it (see "top and
  bottom pins only" in `CLAUDE.md`).
- Show that `Part()` finds `followMe1`, `arrow1` and `animateMe1`, for example with a
  temporary `Log()` reported in your summary and then removed. Don't add visible effects: the
  look of the parts is the user's to choose, in spec 2.
- Screenshot the section at 390 and 1440 so the user can see the drawing without its panel, with
  the arrowhead on `arrow1`.

## Testing

As in `CLAUDE.md`'s Testing section: Playwright in the session scratchpad, headless Chromium,
and widths 360, 390, 768, 1100, 1152 and 1440. In particular:

- **Safety:** for each refused construct, build a scratch docx (or patch one with a modified
  SVG in `word/media/`) and check the warning and that the image stays an `<img>`. Include at
  least: `<script>`, an `onload` attribute, `<foreignObject>`, an external `href`, a
  `javascript:` link, `url(http…)` in a `style` attribute, `<style>`, `<image>`, an
  `<animate>` setting `href`, a DOCTYPE with an entity, duplicate IDs, and an element in another
  namespace. Then check, in the browser, that no `on…` attribute, script or external request
  appears on the page (collect requests in Playwright).
- **IDs:** a scratch page with the same SVG twice and a different SVG with clashing IDs. Every
  ID on the page is unique, every `url(#…)` and `href` resolves within its own SVG, and the
  arrowhead shows on both copies.
- **Lookups:** every new error and warning message, with the console collected; `Part()` from
  a PNG, a refused SVG, a section, a row and a part; an empty name; a nested part; labels.
- **Layout:** each SVG image renders at the same size and place as its `<img>` did, at all six
  widths, apart from the panel. Check `test`, `pin-demo`, `non-inferiority-trials`,
  `animate-demo` and the home page for any SVGs, and that every page's layout is otherwise
  unchanged (element positions identical). Nothing scrolls sideways.
- **The pin:** the image is held at the bottom and lands exactly after the last paragraph at
  all six widths, scrolling in small steps both ways and jumping.
- **Repeat builds** are byte-identical. `npm ci` from a clean checkout works.
- Ask the user to check on their Android phone.

## Documentation

- `README.md`: SVG images are inlined, what makes one refused and how to tell, naming parts in
  the SVG editor (the ID), `Part()`, its warning on empty results, and which actions work on
  parts.
- `CLAUDE.md`:
  - the map (the new build step, `@xmldom/xmldom`, `Part()`);
  - the Commands section's dependency sentence ("The only npm dependency is `sass`");
  - the design decisions: inline at build time, refuse rather than clean, prefixed IDs, the
    `data-` attribute as a naming hook, `Part()` only on collections, warnings on empty
    results;
  - replace the parked "animating parts inside an SVG" options with what was decided;
  - the roadmap, including the Incremental builds item: a page's hash must now include the
    xmldom version.
- `scroll.js`'s header comment.
- Remind the user at the end that their changes are uncommitted, including `package.json` and
  `package-lock.json`.
