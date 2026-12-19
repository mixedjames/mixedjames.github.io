# Spec: accepting simple `<style>` rules in SVG images

Status: ready to plan (December 2026). The user chose the approach (option 1 below). Written
for an agent picking this up without the conversation that produced it. Read `CLAUDE.md` first:
its rules on working style (plan in numbered steps, one step at a time, wait for the go-ahead;
never commit or push) and the testing checklist apply. Read `svg-inlining-and-parts.md` in this
folder, which built the inlining and its safety checks in `build/svg.mjs`.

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

## What counts as simple (proposed; refine against real files)

Check the list against every SVG in the repository's docx files (`word/media/`), and against a
few more Office icons if the user can supply them.

- **The `<style>` element:** no attributes other than `type="text/css"`, so no `media`. Its
  content is only text or CDATA. Several `<style>` elements are fine.
- **The CSS:**
  - comments (`/* … */`);
  - rules whose selector is one class, or a comma-separated list of single classes (`.a`,
    `.a, .b`);
  - declarations `property: value`, with the property on an allow-list of presentation
    properties: `fill`, `fill-opacity`, `fill-rule`, `stroke`, `stroke-width`, `stroke-opacity`,
    `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit`, `stroke-dasharray`,
    `stroke-dashoffset`, `opacity`, `color`, `stop-color`, `stop-opacity`, `visibility`.
    Add others only if a real file needs them, and say which.
- **Refused:** any other selector (elements, IDs, compound `.a.b`, descendants, attributes,
  pseudo-classes), `@` rules, `!important`, backslashes, `url()` other than `url(#id)`,
  anything you can't parse, and any property off the list. The warning names the first
  problem, as now, such as `<style> rule ".a path" is not allowed: only single classes`.
- Write a small, strict, readable parser for this subset. Don't add an npm dependency.

## Getting precedence right

The result must render exactly as the original would:

- A class rule beats a presentation attribute, so the rule's value **replaces** the element's
  attribute.
- An inline `style` attribute beats a class rule, so where the element's `style` sets the
  property, **leave it alone**.
- Two matching rules setting the same property: with equal specificity, the **later rule in
  source order wins**, across several `<style>` elements in document order.
- Inheritance needs no special care. A rule on a group's class becomes an attribute on the
  group, which children inherit as they would the rule.
- **Keep `class` attributes** as they are, so the output stays close to the author's file.
  Rules whose class matches nothing are dropped with the `<style>`, silently.
- Whitespace in values is trimmed (Word writes `fill:#4E95D9; ` with a trailing space).

## The lesson

With this built, the apple is inlined again. Check that `the-story-so-far`'s apple sequence is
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

- **Rendering:** for the apple and each test SVG, screenshot it as an `<img>` (the original
  file) and inlined (translated), at the same size, and compare pixels. They must match, apart
  from anti-aliasing you can explain.
- **Precedence cases**, each as a small test SVG, rendered both ways:
  - rule against attribute;
  - rule against an inline `style`;
  - two rules on one property, in one `<style>` and across two;
  - a comma list;
  - a rule on a group inherited by children;
  - a rule matching nothing;
  - `fill: url(#gradient)`, prefixed correctly.
- **Refusals:** one test SVG for each refused construct above, each giving the expected warning
  and staying an `<img>`. Include `@import`, `url(http…)`, an element selector, `!important`, a
  backslash escape, `media="…"` and an unknown property.
- **Every page** builds with the same output as before, apart from SVGs that were refused only
  for `<style>`. List which ones changed. Repeat builds are byte-identical.
- The usual: six widths, no sideways scroll, console clean, the lesson stepped in 5px both ways
  and jumped.

## Documentation

- `README.md`: which SVGs are inlined, now including simple `<style>` rules as Office writes
  them, and what is still refused.
- `CLAUDE.md`: the principle ("refuse, or translate when nothing is lost"), the subset, the
  precedence rules, and the map entry for `build/svg.mjs`.
- `build/svg.mjs`'s header comment.
- Remind the user at the end that their changes are uncommitted.
