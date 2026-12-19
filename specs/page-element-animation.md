# Spec: animating page elements as drawing parts are animated

Status: built and tested (December 2026), awaiting the user's check on their Android phone. Was: ready to plan. Decisions marked **Decided** were settled with the user,
or proposed and not objected to. Written for an agent picking this up without the
conversation that produced it. Read `CLAUDE.md` first: its rules on working style (plan in
numbered steps, one step at a time, wait for the go-ahead; never commit or push), the
scrollytelling design decisions and the testing checklist all apply. Read `svg-animation.md`
in this folder: it built layers, time-driven playback and hysteresis for drawing parts. This
spec gives page elements the same, as uniformly as is reasonable.

## Background

`Animate()` today:

- **Drawing parts** (found with `Part()`) take `draw`, `opacity`, `x`, `y`, `rotation`,
  `scale`, `follow` and `pointAt`. Calls stack as layers (`PartMotion` in `scroll.js`): relative
  layers add, absolute layers set, and the most recently called absolute layer that has started
  wins. Values are numbers in the drawing's units, written to the `transform` attribute in front
  of the author's own transform.
- **Everything else** (sections, paragraphs, images, tables and so on) takes only
  `backgroundX` and `backgroundY`, each property once per element (the `animated` WeakMap). It
  uses a paused GSAP `fromTo` tween.
- **Time-driven playback** (`duration`, `ease`, hysteresis, finishing at once after jumps) works
  for both already, through `playOverTime()`.

`content/the-story-so-far/` is an experiment: a plain lesson the user extends one feature at a
time, to find where the current features fall short. Its section **"Animated elements
section"** is for this feature. It holds, in order:

- an image alone in its paragraph: an Office apple icon, which the build inlines as an SVG
  (viewBox `0 0 96 96`, root ID `Icons_Apple`, alt text "Apple with solid fill");
- three paragraphs: "Lorem ipsum…", "Mauris elementum…" and "Duis in elit…".

Its heading is meant to be in the Word style **`Animated elements section marker`**, which the
docx defines. When this spec was written, the heading was still plain Heading 1, and the user
was asked to fix it. If it's still Heading 1 when you start, ask the user; don't work around
it with `SectionAfter()`.

## Two use cases

The user expects animation to serve two purposes (December 2026), which later choices can
refer to:

1. **Pinned objects are content:** graphs and diagrams being animated, or tables being
   explained, held while the text about them scrolls past. Their ranges are anchored on that
   text, not on the held object, which ScrollTrigger measures as if it weren't held.
2. **Unpinned objects are mostly decoration:** visual highlights for appeal that don't carry
   essential meaning, such as a picture sliding in. Their ranges are often anchored on the
   moving element itself, by default, so a moving anchor mustn't shift its own range, and an
   element starting off screen must be judged by where it sits before it moves. They are the
   natural candidates to switch off for readers who ask for reduced motion, when that is
   designed.

## Goal

The same properties and rules on page elements as on drawing parts, except where they make no
sense or cost too much. Indicative:

```js
const section = Page.Section("Animated elements section marker");
const apple = section.Element({ type: "image", index: 0 });
apple.Pin({ start: "ebottom vbottom", drop: { after: section.Element({ type: "paragraph", index: -1 }) } });
apple.Animate({ start: { anchor: apple, edges: "ebottom vbottom" }, duration: "0.8s", opacity: [0, 1], x: ["-150%", "0%"] });
apple.Animate({ start: atMiddle(1), end: atMiddle(2), rotation: [0, 20], scale: [1, 1.3] });
```

## Decided

### Properties

| Property | On page elements | Value |
|---|---|---|
| `opacity` | yes, on everything | `[0, 1]`, as for parts. Absolute. |
| `x`, `y` | yes, on blocks (see exclusions) | CSS lengths as strings: `px`, `rem` and `%`, such as `["-150%", "0%"]`. `%` is of the element's own size, as in CSS `translate`, so "slide in from its own width" is `["-100%", "0%"]`. A bare number is an error that says page elements take lengths with units, and drawing parts take numbers in the drawing's units. Relative. |
| `rotation` | yes, on blocks | Degrees, clockwise, about the element's centre, as for parts. Relative. |
| `scale` | yes, on blocks | About the element's centre, as for parts. Relative; scales multiply. |
| `backgroundX`, `backgroundY` | as now | Now layers too, absolute, so the "each property once" rule goes. The first layer's `from` holds from load, as now. |
| `follow`, `pointAt`, `draw` | **excluded** | Errors, ignored, the rest runs. `follow` puts a page element on a drawing's path, whose relation to the page changes with every scroll whenever one of them is pinned. `pointAt` exists for followers. `draw` traces an SVG stroke, which page elements don't have. |

Layers compose exactly as for parts (see `svg-animation.md`, Part 2): the same relative and
absolute rules, the same order (move, then rotate and scale about the centre), the first
`opacity` layer's `from` holding from load, and the same treatment of ranges, progress,
"started", jumps and time-driven layers. **Share the logic.** Generalise `PartMotion` (or
split it) so the layer rules exist once, with one writer for drawing parts and one for page
elements. Don't copy them.

### How page elements are moved

- **CSS's separate `translate`, `rotate` and `scale` properties** (Baseline 2022), inline, not
  `transform`. They combine with any `transform` already on the element, from the site, the
  author's CSS or GSAP's pinning, instead of replacing it. CSS applies them in the order
  translate, rotate, scale, about `transform-origin` (the centre by default), which is the
  layer order already used for parts. Don't touch `transform-origin`, and say what happens if
  a page's CSS sets one.
- **Relative moves in different units add up** with `calc()`, such as
  `translate: calc(-150% + 2rem) 0px`.
- **`opacity`** is written inline too. Write only what changed. Remove `translate`, `rotate`
  and `scale` when they return to rest, since even a zero transform changes stacking and breaks
  pinning inside the element. `opacity` keeps the author's value, never removed, so a fade
  never snaps back to the stylesheet's value (agreed with the user, December 2026).

### What moves

- **Images:** `Animate()` on an image moves **the picture itself** (the `<img>`, or the inlined
  `svg.svg-image`), not its block. The block stays for pinning, layout and anchors. A
  column-wide block, with a held pin's paper behind it, would otherwise slide or rotate as a
  whole band. Lookups, labels and anchors still use the block, as now. **Fading** acts on the
  whole block: the picture, its caption and a held pin's paper fade together (decided with the
  user, December 2026).
  - The inlined SVG's root has `data-svg-part` (`Icons_Apple`). `isPart()` treats anything
    inside or equal to `svg.svg-image` as a part, so the root itself would count as a part.
    An image found as an image must be animated as a page element, while `Part("Icons_Apple")`
    gives the root as a part. Make that distinction explicit and test both.
- **Tables:** their `.table-scroll` wrapper, as for pins (`partNode()`).
- **Paragraphs, headings, lists, styled paragraphs:** their own node.
- **Exclusions:** each gets a clear error for the moving properties, and `opacity` still works.
  - **Character styles:** transforms don't apply to inline text. Making it an inline block
    would change how lines wrap.
  - **Table rows:** transforms on `<tr>` are unreliable across browsers, and WebKit can't be
    tested here.
  - **Sections:** moving a full-width section fights the layout and its background. Fading one
    is fine, and backgrounds work as now.

### Sideways scrolling

- **`overflow-x: clip` on `<main>`** in `site.css`, so a moved element past the screen's edge
  can't make the page scroll sideways.
- Unlike `hidden`, `clip` makes no scroll container, so the "never `overflow: hidden` on an
  ancestor" rule's concern (sticky and pinning) doesn't apply. A held pin is fixed to the
  screen, not clipped by `<main>`.
- **Verify, at all six widths and on every page:** held pins and their landing, drop zones,
  the full-bleed `text-band` (its border-image reaches the screen's edges), scroll wrappers on
  wide tables, the scroll cue, and that nothing in the layout moves. Update the comment at the
  top of `site.css` and the rule in `CLAUDE.md` to say `clip` is allowed and why.

### Moved anchors mustn't move their own ranges

- ScrollTrigger measures anchors with `getBoundingClientRect()`, which includes transforms. If
  an element that is moved or scaled is also an anchor, its range would shift with its own
  animation and feed back into it. This already applies to drawing parts used as anchors.
- **Fix both:** on ScrollTrigger's `revert` event (already used for drop zones), remove the
  runtime's inline `translate`, `rotate` and `scale` from page elements, and its `transform`
  attribute from parts. Write them back after the refresh. Measure, with a test, that a moving
  element anchoring its own range gives the same range as a still one.

### Time-driven playback

- `playOverTime()` finishes at once when the element "is wholly off screen as the line is
  crossed". An element sliding in from off screen starts off screen by design, so judge
  visibility by its **layout box without the runtime's transforms**, such as the image's block.
  Check what parts do (they use the whole drawing) and keep the two consistent.
- Everything else as now: hysteresis, jumps, turning round mid-play.

## The lesson

In `the-story-so-far.js`, for the "Animated elements section". **Proposed** sequence, so the
user has something to judge. They own the look and timing, so show screenshots at each step:

1. Pin the apple's block at the bottom of the screen and drop it after the section's last
   paragraph, as for the drawing above it.
2. As it is first held: the apple fades and slides in from the left, time-driven
   (`opacity: [0, 1]`, `x: ["-150%", "0%"]`, about 0.8s). Hidden from load, because of
   `opacity`'s first `from`.
3. From paragraph 1's top reaching the middle of the screen to paragraph 2's: it turns and
   grows, scrubbed (`rotation: [0, 20]`, `scale: [1, 1.3]`).
4. When paragraph 2's top reaches the middle: it settles back, time-driven, by stacking
   (`rotation: [0, -20]`, `scale: [1, 1 / 1.3]`), so it is at rest before it lands.

Check that every range falls within the pin's hold at all six widths, and that it lands exactly
and at rest.

## Errors

As everywhere: never throw. A `console.error` names the element and property; the property is
ignored and the rest runs. Cover at least: bare numbers and unknown units for `x` and `y`;
numbers in units for parts; each excluded property; moving properties on character styles,
rows and sections; bad values, as for parts.

## Testing

As in `CLAUDE.md`'s Testing section: Playwright in the session scratchpad, headless Chromium,
and widths 360, 390, 768, 1100, 1152 and 1440. In particular:

- **A scratch page** with a paragraph, a heading, a styled paragraph, a list, a table, a PNG and
  an inlined SVG, each moved, turned, scaled and faded, scrubbed and time-driven, with stacked
  layers. Check positions and angles against expected values computed independently, to within
  0.5px and 1°. Check unit mixes (`px` + `rem` + `%`).
- **Composition:** the same cases as for parts, now on page elements. Backgrounds stacking as
  layers, with `animate-demo` unchanged.
- **Every error,** with the console collected.
- **Anchors:** a moving anchor's range equals a still one's.
- **Sideways scrolling:** an element moved well past each edge never changes `scrollWidth`.
- **Every page's layout unchanged** (element positions identical) at all six widths, after the
  `clip` change. Existing pins still land exactly. Repeat builds byte-identical.
- **Idle:** no `translate`, `rotate` or `scale` on elements at rest, and no updates while
  nothing moves.
- **The lesson:** 5px steps both ways and jumps at all six widths; screenshots of each step.
- Ask the user to check on their Android phone.

## Documentation

- `README.md`: the properties on page elements, units, which elements can move, that an
  image's picture moves rather than its block, the exclusions, and the lesson example.
- `CLAUDE.md`: the design decisions (separate CSS properties, units, what moves, exclusions,
  `clip`, anchors during refresh), the map, the roadmap and any gotchas found.
- `scroll.js`'s header comment and `site.css`'s comment on overflow.
- Remind the user at the end that their changes are uncommitted.
