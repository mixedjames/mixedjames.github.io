# Spec: accepting simple `<style>` rules in SVG images

Status: built (December 2026); see the roadmap entry in `CLAUDE.md`. The user chose the
approach (option 1 below); the subset and value grammar were refined against the real files. Written for an agent picking
this up without the conversation that produced it. Read `CLAUDE.md` first: its rules on working
style (plan in numbered steps, one step at a time, wait for the go-ahead; never commit or push)
and the testing checklist apply. Read `svg-inlining-and-parts.md` in this folder, which built
the inlining and its safety checks in `build/svg.mjs`.

**Depends on `svg-inlining-invisible.md`,** which makes an inlined SVG look exactly like the
same file as an `<img>` (panel included) and builds the harness that compares the two. The
translation itself can be built and tested before it (see Testing), but the whole build and
the lesson are checked only once that spec is built, since until then a newly inlined icon
loses its panel.

## Background

The build inlines SVG images so scripts can animate their parts. Its safety checks refuse,
rather than clean, any SVG with something outside an allow-list, and `<style>` is refused
because its rules would apply to the whole page and could clash between SVGs. A refused SVG
stays an `<img>`: it can still be moved as a picture, but has no parts.

When an author recolours an Office icon with theme colours, Word writes a `<style>` into the
SVG. `content/the-story-so-far/`'s apple (`word/media/image4.svg` in `content.docx`) is now:

```xml
<svg viewBox="0 0 96 96" … id="Icons_Apple" overflow="hidden"><style>
.MsftOfcThm_Text2_lumMod_50_lumOff_50_Fill_v2 {
 fill:#4E95D9; 
}
.MsftOfcThm_Text2_lumMod_90_lumOff_10_Stroke_v2 {
 stroke:#163E64; 
}
</style>
<path d="…" class="MsftOfcThm_…_Fill_v2 MsftOfcThm_…_Stroke_v2" stroke="#163E64" … fill="#4E95D9" …/></svg>
```

The build warns `media/image4.svg not inlined: <style> is not allowed`. Most theme-coloured
Office icons will look like this, so the gap is common.

**The real files (surveyed December 2026).** Every SVG in the repository's docx files was
checked. Three have a `<style>`, all Office icons in `the-story-so-far/content.docx`, all
refused today:

| File | Icon | Rules |
|---|---|---|
| `image4.svg` | `Icons_Apple` | `.…_Fill_v2 { fill:#4E95D9; }`, `.…_Stroke_v2 { stroke:#163E64; }` |
| `image8.svg` | `Icons_AngelFace_Outline` | `.MsftOfcThm_Accent1_Stroke_v2 { stroke:#156082; }` |
| `image10.svg` | `Icons_Badge9` | `.MsftOfcThm_Accent2_lumMod_75_Fill_v2 { fill:#C04F15; }` |

In each, the `<style>` has no attributes, each rule is one class with one `fill` or `stroke`
declaration (six-digit hex, a trailing space), and every element with the class already
carries the same value as an attribute. So for every real file so far, translation changes no
value: it only removes the `<style>`. The subset below is wider than this, but only as far as
can be shown to render identically. The fourth Office icon in the lesson, `image6.svg`
(`Icons_AdhesiveBandage`, not theme-coloured), has no `<style>` and is already inlined.

## Decided: translate simple rules into attributes

- **The approach:** when a `<style>` holds only simple class rules, the build copies each rule's
  declarations onto the elements it matches, as presentation attributes, and removes the
  `<style>`. Anything else is refused, as now.
- **The principle changes slightly**, from "refuse, don't clean" to **"refuse, or translate
  when the translation loses nothing"**. Removing parts of an SVG is still never done.
  Translating is allowed only where the result renders identically. Record this in
  `CLAUDE.md`.
- **Why attributes, not a scoped `<style>`:** no page-wide CSS reaches the output, so SVGs can't
  clash, and no CSS selector parsing beyond the trivial is needed. Page stylesheets can still
  restyle parts, since any CSS beats a presentation attribute.
- **Order:** translate first, then run the existing checks on the result, so a translated value
  (such as `fill: url(#grad)`) passes through the same `url()`, scheme and ID checks, and the ID
  prefixing, as an attribute written by the author.

## What counts as simple

- **The `<style>` element:** no attributes other than `type="text/css"`, so no `media`. Its
  content is only text or CDATA. Several `<style>` elements are fine.
- **The CSS:**
  - comments (`/* … */`);
  - rules whose selector is one class, or a comma-separated list of single classes (`.a`,
    `.a, .b`). A class name is `-?[A-Za-z_][A-Za-z0-9_-]*`, matched case-sensitively, as
    browsers do in both an `<img>` and an inline SVG;
  - declarations `property: value`, separated by `;`, with an optional `;` after the last,
    and the property on an allow-list of presentation properties: `fill`, `fill-opacity`,
    `fill-rule`, `stroke`, `stroke-width`, `stroke-opacity`, `stroke-linecap`,
    `stroke-linejoin`, `stroke-miterlimit`, `stroke-dasharray`, `stroke-dashoffset`,
    `opacity`, `color`, `stop-color`, `stop-opacity`, `visibility`. Property names are
    lower case. Only `fill` and `stroke` are needed by a real file so far; add others only if
    a real file needs them, and say which.
  - every value on the grammar below.
- **Refused:** any other selector (elements, IDs, compound `.a.b`, descendants, attributes,
  pseudo-classes, `*`), `@` rules, `!important`, backslashes, quotes, an empty rule body or
  value, anything you can't parse, any property off the list, and any value off the grammar.
  The warning names the first problem, as now, such as
  `<style> rule ".a path" is not allowed: only single classes` or
  `<style> value "fill: foo" is not allowed: fill takes a colour, none, currentColor or url(#name)`.
- Write a small, strict, readable parser for this subset. Don't add an npm dependency.

### Values

**Why values are checked.** In a `<style>`, the browser drops a declaration it can't read
(`fill: foo`), and the element's own `fill` attribute still applies. Copied as `fill="foo"`,
the same value replaces that attribute and is then ignored, so the element falls back to the
inherited value: it renders differently. Translation loses nothing only if every value is
one a browser reads the same way in a stylesheet and in an attribute. So values follow a small
grammar, and anything else is refused, however harmless it looks.

- **CSS-wide keywords are refused:** `inherit`, `initial`, `unset`, `revert`,
  `revert-layer`. They work in a stylesheet, but SVG 2 doesn't allow them in presentation
  attributes.
- **Numbers:** an optional `-` or `+`, digits, an optional fraction (`1`, `0.5`, `.5`), no
  exponent.
- **Colours:**
  - `#` and 3, 4, 6 or 8 hex digits, either case;
  - `rgb(…)` or `rgba(…)` with three numbers, or three percentages, and an optional fourth
    number, comma-separated (the form Office and Inkscape write);
  - a CSS named colour, lower case (the CSS Color 4 list, including `transparent`);
  - `currentColor`, in any case.
- **By property:**

  | Property | Values |
  |---|---|
  | `fill`, `stroke` | a colour, `none`, or `url(#name)` alone (no fallback) |
  | `color`, `stop-color` | a colour |
  | `opacity`, `fill-opacity`, `stroke-opacity`, `stop-opacity` | a number (out-of-range numbers are clamped the same way in both). Not a percentage: browsers' support for one in an attribute is uneven |
  | `stroke-width` | a number of 0 or more, with no unit or `px` |
  | `stroke-dashoffset` | a number, with no unit or `px` |
  | `stroke-dasharray` | `none`, or numbers of 0 or more, with no unit or `px`, separated by commas or spaces |
  | `stroke-miterlimit` | a number of 1 or more |
  | `fill-rule` | `nonzero` or `evenodd` |
  | `stroke-linecap` | `butt`, `round` or `square` |
  | `stroke-linejoin` | `miter`, `round` or `bevel` (not `arcs` or `miter-clip`, which browsers don't all support) |
  | `visibility` | `visible`, `hidden` or `collapse` |

  Keywords are lower case. Other units (`em`, `%`, `mm`) are refused: they are valid, but
  none is needed yet, and `em` and `%` depend on context. Add them only if a real file needs
  them, with a rendering test.
- **Values are written trimmed,** exactly as the author gave them otherwise (not normalised),
  so the output stays close to the author's file.

## Getting precedence right

The result must render exactly as the original would:

- A class rule beats a presentation attribute, so the rule's value **replaces** the element's
  attribute.
- An inline `style` attribute beats a class rule, so where the element's `style` sets the
  property, **leave it alone**. But an invalid declaration in `style` is dropped by the browser,
  and the class rule then applies. So where both set a property, the `style` value must also
  pass the value grammar, or the SVG is refused (rare; it keeps the reasoning exact). The
  `style` attribute is read only for this: split on `;`, then on the first `:`.
- Two matching rules setting the same property: with equal specificity, the **later rule in
  source order wins**, across several `<style>` elements in document order. The same goes
  for one property set twice in one rule.
- Inheritance needs no special care. A rule on a group's class becomes an attribute on the
  group, which children inherit as they would the rule.
- **Keep `class` attributes** as they are, so the output stays close to the author's file.
  Rules whose class matches nothing are dropped with the `<style>`, silently.
- Whitespace in values is trimmed (Word writes `fill:#4E95D9; ` with a trailing space).

## The lesson

With this built, the apple, the angel face and the badge are inlined. Only the apple is
animated; for the other two, check that each looks the same as before, through
`svg-inlining-invisible.md`'s comparison harness. Check that `the-story-so-far`'s apple sequence is
unchanged:

- hidden and 150% to the left until the pin starts;
- fading and sliding in over 0.8s;
- turning and growing between paragraphs 1 and 2;
- settling back after paragraph 2;
- landing at rest.

The picture is now `svg.svg-image`, not an `<img>`. Check that the image found as an image is
animated as a page element, and `Part("Icons_Apple")` gives the root as a part, as
`page-element-animation.md` required. Compare with the measurements of the `<img>` version: the
user's reviewer recorded them at 390 and 1440 (half faded and half slid at 0.4s, turned 10°
and scaled 1.15 halfway from paragraph 1 to 2, 19.5° and 1.29 just before paragraph 2, at rest
after, landing 22px below the last paragraph).

## Testing

The cases below, and the pixel comparison, are kept in `tests/svg-style-rules/` and run by
`npm test` (see `tests/README.md`).

- **Rendering, in two stages:**
  - **The translation alone,** before `svg-inlining-invisible.md` is built: for the three real
    icons and each test SVG, render the original file as an `<img>` and the translated SVG
    inline, at the same size, in a bare scratch page with no site CSS (white background, no
    inherited styles to leak), and compare pixels. They must match, apart from anti-aliasing
    you can explain. This tests the translation without depending on the panel or the reset.
  - **On the real pages,** once that spec is built: its comparison harness over every page,
    which now includes the three icons. The harness is described under "Inlined SVGs against
    `<img>`" in `CLAUDE.md`'s Testing section, including the blank-page control it needs for
    Chromium's own differences between inline and `<img>` rendering. (While that spec was
    being finished, its harness already ran over this translation in progress: the apple,
    angel face and badge were pixel-identical to their `<img>`, held and landed for the apple.
    Repeat it once this spec is complete.)
- **Precedence cases**, each as a small test SVG, rendered both ways:
  - rule against attribute;
  - rule against an inline `style`;
  - two rules on one property, in one `<style>` and across two;
  - a comma list;
  - a rule on a group inherited by children;
  - a rule matching nothing;
  - `fill: url(#gradient)`, prefixed correctly;
  - one property set twice in one rule;
  - a rule on a `<stop>` (`stop-color`) and on the root `<svg>`;
  - a `style` attribute setting the property the rule sets (left alone), and one setting
    another property (the rule applies).
- **Refusals:** one test SVG for each refused construct above, each giving the expected warning
  and staying an `<img>`. Include `@import`, `url(http…)`, an element selector, `!important`, a
  backslash escape, `media="…"` and an unknown property. Also values off the grammar: an
  unknown colour name, a CSS-wide keyword (`inherit`), a quoted value, a unit other than `px`,
  a negative `stroke-width`, `url(#a) red`, an opacity percentage, and a `style` attribute with
  an invalid value for a property a rule also sets.
- **Values accepted:** for each row of the value table, at least one accepted value rendered
  both ways, to show the grammar's claims hold in Chromium.
- **Every page** builds with the same output as before, apart from SVGs that were refused only
  for `<style>` (expected: `the-story-so-far`'s `image4`, `image8` and `image10`, and their
  media files deleted). List which ones changed. Repeat builds are byte-identical.
- The usual: six widths, no sideways scroll, console clean, the lesson stepped in 5px both ways
  and jumped.

## Documentation

- `README.md`: which SVGs are inlined, now including simple `<style>` rules as Office writes
  them, and what is still refused.
- `CLAUDE.md`: the principle ("refuse, or translate when nothing is lost"), the subset, the
  precedence rules, and the map entry for `build/svg.mjs`.
- `build/svg.mjs`'s header comment.
- Remind the user at the end that their changes are uncommitted.
