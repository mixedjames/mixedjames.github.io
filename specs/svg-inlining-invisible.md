# Spec: inlining is invisible

Status: built (December 2026); see the roadmap entry in `CLAUDE.md`. The user chose the
principle and the panel option (c below), `var(…)` in `image-panel()`, and no panel on
`the-story-so-far`'s drawing. Written for an agent picking this up without the conversation
that produced it. Read `CLAUDE.md` first: its rules on working style (plan in numbered
steps, one step at a time, wait for the go-ahead; never commit or push) and the testing
checklist apply. Read `svg-inlining-and-parts.md` in this folder, which built the inlining in
`build/svg.mjs`. Build this before `svg-style-rules.md`, which depends on it.

## Background

The build inlines SVG images that pass its safety checks and leaves the rest as `<img>`. Which
SVGs pass will change over time: `svg-style-rules.md` is about to let Office's theme-coloured
icons through, and later changes may let in more. If inlining changes how a picture looks, each
such change silently restyles pictures in lessons that are already written.

Today it does, in two ways:

1. **The panel depends on the markup.** `site.css` gives `img` a white panel
   (`--image-panel`, with a 2px radius) and deliberately gives `.svg-image` none. The same file
   looks different depending on whether the build inlined it: `test`'s Firefox logo lost its
   panel when it was inlined, and `the-story-so-far`'s apple would lose its own.
2. **An inlined SVG inherits the page's styles; an `<img>` doesn't.** An `<img>` renders its
   SVG as a separate document with default styles. An inline `<svg>` inherits whatever its
   ancestors set: `body`'s `color: var(--ink)`, EB Garamond, 22px and `line-height: 1.5`;
   `:root`'s `color-scheme: dark`; and whatever a page stylesheet sets on a section (a
   colour, italics, small caps, letter spacing). So `currentColor` turns light, and `<text>`
   without its own font attributes changes font and size. None of the current SVGs shows this,
   but Office icons and drawings with text easily could.

## Decided

- **The principle:** an inlined SVG renders the same as the same file shown as an `<img>`, at
  the same place and size. The only differences allowed are those a page's own stylesheet or
  script makes on purpose (styling parts or states, animating). Record it in `CLAUDE.md` as a
  design decision: inlining is a build detail, invisible to readers.
- **The panel is the same for every image.** Every image, `<img>` or inlined, gets the panel by
  default. A page turns it off for chosen images with a new Sass mixin, `image-panel(none)`,
  used inside `section()` or `element()` like `image-height()`. So the build never decides
  how a picture looks; the page's stylesheet does.
- **A standing test:** every SVG the build inlines is compared, by screenshot, with the same
  file as an `<img>`. This joins the testing checklist in `CLAUDE.md`, so every later change to
  what is inlined is checked the same way.

## The panel

- In `site.css`, the `img` rule's `background` and `border-radius` move to `img, .svg-image`.
  Update the comment above it, which says inlined SVGs have no panel.
- **`image-panel($panel)`** in `build/sass/_page.scss`, beside `image-height()`, with the same
  guard (inside `section()` or `element()` only, or `@error`). It takes `none` (no background,
  no radius) or a colour (the panel in that colour). Anything else is an `@error` naming what
  it takes. It targets `:is(img, .svg-image)`, as `image-height()` does.
- Check that a background and `border-radius` on an outer `<svg>` paint and clip as they do on
  an `<img>` (expected, but measure it).
- **What changes visibly:** `the-story-so-far`'s drawing and `test`'s Firefox logo get their
  panels back. The first of these changes a lesson's current look, so show the user
  screenshots and ask whether `the-story-so-far` should turn its drawing's panel off with the
  new mixin. Don't decide it for them.
- The light theme's `--image-panel: transparent` is unchanged.

## Inherited styles

The inlined `<svg>` must start from what a standalone SVG document starts from, while still
honouring anything the author's SVG sets itself.

- **The catch:** presentation attributes have the lowest priority of any author style, so a
  plain reset on `.svg-image` (`fill: black`, `font-family: …`) would also override the same
  property set as an attribute on the `<svg>` root itself, such as `<svg fill="#333">`, and
  change the drawing. (A `style` attribute on the root is safe: inline styles beat the
  stylesheet.)
- **Recommended:** reset each property only where the root doesn't set it, one rule per
  property, in `site.css`, for example `.svg-image:not([fill]) { fill: black; }`. It is long
  but plain, and keeps the logic in CSS rather than the build. Wrap the selectors in `:where()`
  so page stylesheets override them without specificity contests. If the list grows unwieldy,
  propose the alternative (the build writes the default values as attributes on the root
  where they are missing) to the user rather than switching silently.
- **Which properties:** every inherited property that a standalone SVG document would leave at
  its initial value but the page might set. Start from this list and check each against the
  CSS and SVG specifications:
  - colour: `color` (as `black`, not `initial`: with `color-scheme: dark` inherited,
    `initial`'s `CanvasText` is light), `color-scheme` (`normal`);
  - text: `font-family`, `font-size` (`medium`), `font-style`, `font-weight`, `font-stretch`,
    `font-variant` (and its longhands, such as `font-variant-numeric`), `font-feature-settings`,
    `font-kerning`, `line-height`, `letter-spacing`, `word-spacing`, `text-transform`,
    `text-shadow`, `text-rendering`, `hyphens`, `overflow-wrap`, `word-break`, `white-space`,
    `direction`, `writing-mode`;
  - SVG painting: `fill`, `fill-opacity`, `fill-rule`, `stroke` and its longhands,
    `paint-order`, `marker` properties, `clip-rule`, `visibility`, `pointer-events`,
    `text-anchor`, `dominant-baseline`, `color-interpolation`, `shape-rendering`.

  Some have no matching presentation attribute (`color-scheme`, `hyphens`): reset those
  unconditionally. `font-family`'s initial value is the browser's default font, which a
  standalone document uses; find a value that gives the same (`initial` may do it; measure).
- **Out of scope:** interaction, as opposed to appearance. Inline `<text>` can be selected
  and an `<img>` can be dragged or saved. Note what differs in `CLAUDE.md`; change nothing
  unless the user asks.

## Testing

The comparison is kept as `tests/svg-inlining-invisible/pixels.mjs` and run by `npm test`
when `TEST_TOOLS` is set (see `tests/README.md`).

- **The comparison:** a small scratch harness (Playwright, in the scratchpad) that, for a given
  page, finds each `.svg-image`, takes its original file (copy it before the build deletes
  it, or extract it from the docx), and screenshots both in the same place and at the same
  size: the inlined one as built, and the file as an `<img>` swapped into the same spot. Pixels
  must match, apart from anti-aliasing you can explain. Run it on every page, at all six
  widths, held and unheld where an image is pinned.
- **Test SVGs** built through the real pipeline (Markdown or docx into a scratch page), each
  compared both ways, inside a section whose page stylesheet sets a colour, italics, small caps
  and letter spacing, so leaks would show:
  - `currentColor` in a fill and a stroke;
  - `<text>` with no font attributes, and with its own;
  - a root `<svg>` with `fill`, `stroke`, `font-family` and `color` attributes (must be kept);
  - a root with a `style` attribute setting the same;
  - a group and a part setting their own values.
- **The panel:** an image with and without `image-panel(none)` and with a colour, both kinds of
  image; every `@error` message.
- **Every page** builds, and its only changes are the panel and reset rules in `site.css` (and
  any page stylesheet the user chooses to change). Screenshots of every page at six widths,
  before and after; list every image whose look changed, and why. Repeat builds are
  byte-identical.
- The usual: no sideways scroll, fonts loaded, console clean.

## Documentation

- `CLAUDE.md`: the principle under the SVG images decision; replace "No image panel on inlined
  SVGs" with the new panel rule; the reset; the `image-panel()` mixin in the map and the page
  stylesheets decision; the comparison in the testing checklist; take the panel off the
  provisional list only if the user reviews its look.
- `README.md`: inlined SVGs now look like any other picture, panel included; `image-panel()`
  for authors, with an example; remove the "no white panel" sentences.
- `svg-style-rules.md`: its testing section already compares `<img>` and inlined renders; point
  it at this spec's harness.
- Remind the user at the end that their changes are uncommitted.
