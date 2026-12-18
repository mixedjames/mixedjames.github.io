# Spec: animating parts of SVG drawings

Status: built (December 2026). See `CLAUDE.md` (the Animating drawings design decision) for
what was built, including choices made along the way, and the README for authors. The user had
settled the decisions marked **Decided** below. Written for an agent picking this up without the conversation that produced it. Read
`CLAUDE.md` first: its rules on working style (plan in numbered steps, one step at a time, wait
for the go-ahead; never commit or push), the scrollytelling design decisions and the testing
checklist all apply. Read `svg-inlining-and-parts.md` in this folder: it inlined SVG images and
added `Part()`, which this spec builds on. Shapes marked **proposed** are yours to refine;
explain any change in your plan.

## Background

`content/the-story-so-far/` is an experiment: a plain lesson the user extends one feature at a
time, to find where the current features fall short. Its section in the Word style
`Animated Images Section Marker` holds a drawing, then three paragraphs. The page's script
already holds the drawing at the bottom of the screen and drops it after the section's last
paragraph. The build inlines the drawing, and `Part()` finds its parts by the IDs its author
gave them (`data-svg-part`). Its viewBox is `0 0 132.292 132.292`, and its parts are:

- `followMe1`: a path with two subpaths, a rounded rectangle with a gap in its top edge, white
  stroke, no fill. It is the **guide path**: the path to be traced and followed, not the
  thing that moves;
- `arrow1`: a short line near the top left, just before the path's start, pointing right, with
  an arrowhead marker (`marker-end`). It is the **follower**;
- `animateMe1`: a large rectangle (about 67 × 71) in the middle, with a green fill. It
  **rotates in place**; it never moves along the path, which is why it is large.

The names are the author's and a little misleading, so check which part does what against
this list.

Today `Animate()` moves only `backgroundX` and `backgroundY`, each element's property once, and
refuses drawing parts with "Animate() has no properties for drawing parts yet".

## What the user wants, in their words

- Path-trace `followMe1` using the usual SVG stroke trick.
- Have `arrow1` follow that path, pointing at `animateMe1` as it goes.
- Have `animateMe1` rotate in place.
- Animations stack: one movement followed by another applies in sequence.
- Both scroll-driven (scrubbed) and scroll-triggered, time-driven animations.

The user's model case for composition: **a graph is drawn in sequence, with fades and path
traces, and an arrow moves around it to highlight each section as it changes.**

## Decided

- **Serial `Animate()` calls, not keyframes.** Each call on a part adds a **layer**. Layers
  compose in the order the script calls them. Animations stay simple. There is no keyframe
  system.
- **Centre on path:** a part following a path has the centre of its bounding box on the path.
- **Placing on the path at load is explicit:** an option puts the part on the path's start
  when the page loads, so it doesn't jump when the animation starts. It can only apply to a
  part's first position layer, so it is never the default.
- **Pointing, two uses:**
  1. a marker tracing a path turns as the path turns (orient along the path);
  2. a marker points at another part, even while that part moves.
- **Time-driven animations** start when a line is crossed and then play over time, with
  hysteresis so they don't flicker when the reader hovers at the line.
- **GSAP stays private.** No MotionPath plugin is needed: compute points with the browser's
  `getPointAtLength()` and `getTotalLength()`, and let GSAP tween only plain progress numbers,
  as `Animate()` does now. Don't vendor any other GSAP file without asking.
- **Values are explicit `[from, to]` pairs,** as now (see "Animation" in `CLAUDE.md`).

## Part 1: properties for drawing parts

Accepted only on parts. `backgroundX` and `backgroundY` are accepted only on things that
aren't parts. Using one kind on the other is a `console.error` for that property, which is
ignored, and the rest runs, as unknown properties are today. **Proposed** names and values:

| Property | Value | Kind | Meaning |
|---|---|---|---|
| `draw` | `[0, 1]` | absolute | The fraction of the stroke drawn, from its start, using `stroke-dasharray` and `stroke-dashoffset`. Any SVG shape with a length (`path`, `line`, `polyline`, `polygon`, `rect`, `circle`, `ellipse`); anything else is an error. |
| `opacity` | `[0, 1]` | absolute | As in CSS. Works on groups too. |
| `x`, `y` | `[0, 20]` | relative | A move, in the drawing's own units (its viewBox), whatever groups and transforms the part is inside. |
| `rotation` | `[0, 90]` | relative | Degrees, clockwise, about the part's centre. |
| `scale` | `[1, 1.5]` | relative | About the part's centre. |
| `follow` | `{ path, along, orient, startOnPath }` | absolute | The part's centre rides `path`. See below. |
| `pointAt` | a lookup, or `[x, y]` | absolute | The part turns to face another part's centre, or a point in the drawing's units. See below. |

- **Numbers, not strings,** for every drawing property. A string such as `"20px"` is an error
  that says the units are the drawing's own.
- **`follow`:**
  - `path`: a lookup that found exactly one part with a length (as for `draw`), in the same
    drawing. Anything else is an error, as for a trigger's anchor.
  - `along: [from, to]`: the fraction of the path travelled, default `[0, 1]`. This lets one
    guide path serve several steps, such as the arrow moving from one section of a graph to the
    next (`[0, 0.4]`, then later `[0.4, 0.7]`). The fraction counts length along the path, so
    the speed along it is even. Across a gap between subpaths (as in `followMe1`), the part
    jumps the gap; say if that's wrong in practice.
  - `orient: true`, or a number of degrees: the part turns with the path's direction. Its
    "forward" is its own +x direction as drawn (right). A number adds that many degrees, for
    drawings that face another way, such as `orient: 90` for a marker drawn pointing up.
  - `startOnPath: true`: from load, the part's centre sits at the path's point for `along`'s
    `from`. Allowed only on the part's first layer that sets its position. Elsewhere it is an
    error, and ignored.
  - The guide path is used as drawn. If the path itself is animated, follow its drawn shape,
    and say so in the README. Following a moving path is out of scope.
- **`pointAt`:**
  - The target is a lookup that found exactly one part in the same drawing, or `[x, y]` in the
    drawing's units. A part's centre is measured live, every time the pointing part is
    updated, so the pointer tracks a moving target. The angle is recomputed whenever the
    pointer itself moves too, as when it is following a path and pointing at once (the
    lesson's case).
  - Over its range, the part turns from the angle it would otherwise have to face the target.
    It takes the shorter way round, and the turn follows progress, so it is scrubbed or timed
    like anything else. **After the range it keeps tracking** the target, until a later layer
    that sets its rotation takes over.
  - "Forward" is +x as drawn, with an optional offset (**proposed:** `pointAt: { target, offset:
    90 }`, with a bare lookup or `[x, y]` as shorthand).
- **Units in nested transforms:** convert between the drawing's units and each part's own
  coordinates with the browser's matrices (`getCTM()` relative to the inlined `<svg>`), so a
  part inside a scaled or rotated group still moves in drawing units.
- **The author's own transform:** parts may already have a `transform` (`path2` in the marker
  has `scale(-0.5 -0.5)`). Keep it. Put the runtime's transform in front of it, in the
  `transform` attribute, and never replace it. A CSS `transform` property would override the
  attribute in SVG 2, so don't use one. Likewise for `draw`: if the author set
  `stroke-dasharray`, say what happens (proposed: an error, and `draw` is ignored).
- **Markers:** an arrowhead on a path being drawn (`marker-end`) shows at its full place from
  the start. Report how it looks. Don't solve it, unless the fix is trivial and you ask first.

## Part 2: how layers compose

**Proposed rule.** Test it against the graph case and say if it falls short.

- Each part has five quantities: **position, rotation, scale, opacity, draw.**
- A **relative** layer (`x`, `y`, `rotation`, `scale`) adds its current value to the quantity.
  It contributes its `from` before its range and its `to` after it, as `fromTo` does today.
  The `from` is usually 0, or 1 for `scale`. Relative scales multiply.
- An **absolute** layer (`follow`, `pointAt`, `opacity`, `draw`) sets the quantity outright.
  - A quantity's value comes from the **most recently called absolute layer that has started**,
    plus every relative layer called after it.
  - Relative layers called before that absolute layer no longer count once it has started.
  - Before any absolute layer has started, the quantity is the part as drawn, plus every
    relative layer.
- **Exceptions:** `opacity` and `draw` take their first layer's `from` at load, as `Animate()`
  does now. Otherwise a path to be drawn would show in full until its range began, and a part
  to fade in would show until then. `follow` does so only with `startOnPath`. `follow` with
  `orient` sets rotation as well as position. `pointAt` sets only rotation.
- **Order of application:** position, then rotation and scale about the part's centre at its
  new position, then the author's own transform.
- **"Started"** means the layer's range has begun (scrubbed), or it has been played
  (time-driven). Scrolling back before its start makes it not started again, so everything
  reverses, both ways and through jumps.
- **Overlapping ranges** of two absolute layers on one quantity are allowed: the later call
  wins once it has started. Document it as the author's choice, not a bug.
- **Lift today's once-per-property rule for parts only.** It stays for backgrounds, until a
  lesson needs more.
- **Update cheaply:** recompute a part only when one of its layers' progress changes, or while
  it is tracking a target that moved. Do no work each frame while nothing moves.

Worked example, the graph case (**illustrative only**):

```js
const graph = section.Element({ type: "image", index: 0 });
const curve = graph.Part("curve"), arrow = graph.Part("arrow");

curve.Animate({ start: p(0), end: p(1), draw: [0, 1] }); // draw the curve
graph.Part("labels").Animate({ start: p(1), duration: "0.6s", opacity: [0, 1] }); // fade in

// The arrow rides the curve to the first point of interest, then on to the next.
arrow.Animate({ start: p(1), end: p(2), follow: { path: curve, along: [0, 0.4], orient: true, startOnPath: true } });
arrow.Animate({ start: p(2), end: p(3), follow: { path: curve, along: [0.4, 0.7], orient: true } });
// Then it turns to point at the peak, and nudges towards it.
arrow.Animate({ start: p(3), duration: "0.8s", ease: "in-out", pointAt: graph.Part("peak") });
arrow.Animate({ start: p(3), end: p(4), x: [0, 3], y: [0, -3] });
```

## Part 3: time-driven animations

- **Shape (proposed):** `Animate({ start, duration: "1.5s", ease: "in-out", …properties })`.
  `duration` takes `s` or `ms`. `end` and `duration` together are an error, and the animation
  is ignored. A `Page.Trigger()` may be given instead of `start`: only its start is used, and
  the README says so.
- **`ease`** (already a reserved range key): our own names, mapped privately to GSAP, such as
  `linear`, `in`, `out` and `in-out`. **Proposed default:** `in-out`. `ease` on a scrubbed
  animation stays unsupported (an error, ignored), since scrubbed animations are linear by
  decision.
- **Playing:** when the reader scrolls down past the start line, it plays forward from where it
  is. When they scroll back up past the start line by more than a margin, it plays backward to
  where it began.
- **Decided: hysteresis.** **Proposed margin:** 10% of the screen's height, fixed, not set by
  authors. Hovering within the margin never reverses it. Scrolling down again past the start
  line plays it forward again. Measure the margin against ScrollTrigger's viewport height, as
  `v` lines are (see "Address bar on phones" in `CLAUDE.md`).
- **Jumps:** if the start line is crossed while it is more than a screen away from being on
  screen, the reader can't see the animation, so it finishes at once rather than playing.
  This covers loading partway down the page, links to anchors and big jumps. The same applies
  going back. Propose the exact test.
- **Interrupted:** scrolling back while it plays turns it round from where it is, with no jump.
- Built on `watch()`, so `?scrolldebug` markers and end-of-page warnings work: a start that the
  page can't scroll to warns, as now.
- **Reduced motion** stays deferred, as for scrubbed animations (see `CLAUDE.md`). Note it in
  the README.

## Part 4: errors

As everywhere in the runtime: never throw. Bad input is a `console.error` naming the part and
the property. The property is ignored and the rest runs. Cover at least:

- a drawing property on something that isn't a part, and a background property on a part;
- strings or wrong lengths in values;
- `follow` without a single path part, or with a part from another drawing, or one with no
  length;
- `startOnPath` on a layer that isn't the part's first position layer;
- `pointAt` at nothing, at several parts, at itself, or at a part in another drawing;
- `draw` on a group or on a part with its own `stroke-dasharray`;
- `duration` with `end`; `ease` without `duration`; unknown `ease` names; a bad duration.

## Part 5: the lesson

In `the-story-so-far.js`, using the existing pin (held at the bottom, dropped after the last
paragraph). Anchor ranges on the section's paragraphs reaching the middle of the screen, as
the table rows do, so everything happens while the drawing is held. **Proposed sequence:**

1. `followMe1` is drawn (`draw`, scrubbed), from paragraph 0's top reaching the middle of the
   screen to paragraph 1's.
2. `arrow1` follows `followMe1` (`follow` with `startOnPath`, no `orient`), scrubbed, from
   paragraph 1 to paragraph 2. Over the same range it points at `animateMe1` (`pointAt`), so
   `follow` sets its position and `pointAt` its rotation: the two layers compose. Since
   `arrow1` is drawn just before the path's start, `startOnPath` moves it a short way at load.
3. `animateMe1` rotates in place (`rotation`, relative, about its own centre): time-driven when
   paragraph 2's top reaches the middle of the screen. `arrow1` keeps pointing at it, which
   tests live tracking (its centre doesn't move, but the rule must still hold).

Also check the user's first pointing case, `orient`, in the scratch page, since the lesson
doesn't use it. Check every range falls within the pin's hold at all six widths, and report
any that doesn't. Screenshot each step for the user, who owns the drawing and the timing.

## Testing

As in `CLAUDE.md`'s Testing section: Playwright in the session scratchpad, headless Chromium,
and widths 360, 390, 768, 1100, 1152 and 1440. In particular:

- **A scratch page for the graph case,** built through the real template and filter with a
  purpose-made SVG: a curve inside a transformed group, an arrow with an author transform, a
  part to fade, a moving target. Check:
  - positions against the expected ones, computed independently (from `getPointAtLength()` on
    the guide path mapped to screen), to within 0.5px;
  - angles to within 1°: orient matches the path's direction, and pointAt matches the
    direction to the target's centre, live while the target moves;
  - composition: a relative move after a follow adds to it, and one before it stops counting
    once the follow starts;
  - the author's transform kept; `draw` at 0, ½ and 1 visibly correct by screenshot.
- **Sequences:** record each part's quantities at every step, scrolling down and up in 5px
  steps, and jumping top to bottom and back. Going back reverses to exactly the drawn state;
  jumps land on exactly the same state as stepping.
- **Time-driven:**
  - playing forward and back at the expected duration, measured in the page;
  - no reversal while hovering inside the margin (step ±20px around the start line at 390×844,
    where the margin is about 84px);
  - finishing at once on a load past the start, and on a jump;
  - turning round mid-play.
- **Every error message,** with the console collected.
- **No work when idle:** with nothing moving, no layer is recomputed. Count updates.
- **The lesson** at all six widths: screenshots at each step for the user, the pin still lands
  exactly, nothing scrolls sideways, repeat builds byte-identical.
- Ask the user to check on their Android phone, including smoothness.

## Documentation

- `README.md`: drawing properties, the layer rules in plain words with the graph example,
  `follow`, `pointAt`, time-driven animations and hysteresis, units, and what isn't supported
  (moving guide paths, eases on scrubbed animations, reduced motion).
- `CLAUDE.md`: the design decisions (layers, absolute versus relative, centre on path,
  `startOnPath`, pointing, time-driven playback and hysteresis, transforms in the attribute),
  the gotchas you find, the map, and the roadmap. Replace "Animate() refuses parts" wherever it
  appears.
- `scroll.js`'s header comment.
- Remind the user at the end that their changes are uncommitted.
