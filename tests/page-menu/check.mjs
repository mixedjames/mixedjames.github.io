// Checks the build side of the page menu (specs/page-menu.md): the tree of sections in each
// page, built from lessons made here, in a temporary copy of the repository.
//
//   - the tree holds every Heading 1 and 2, in order and nested, custom styles based on them
//     included, and no Heading 3, nor a heading on the title page;
//   - an entry is plain: emphasis, subscripts, superscripts and maths stay; styles, links and
//     pictures go (a picture leaves its alt text), and an SVG in a heading is inlined once;
//   - the page's title is above the tree, as plain as an entry, and links to the start;
//   - every entry links to a section, and no ID appears twice;
//   - a page with no headings, an unnamed heading, and the home page;
//   - repeat builds are byte-identical.
//
// Needs Node and Pandoc only. Exits 1 on any failure.
import fs from "node:fs";
import path from "node:path";
import { addLesson, buildCopy, pagesOf, scratchCopy } from "../lib/scratch-build.mjs";

let failures = 0;
function check(ok, what, detail = "") {
  if (!ok) failures += 1;
  if (!ok) console.log(`FAIL  ${what}${detail ? `\n      ${detail}` : ""}`);
}
function same(got, want, what) {
  check(JSON.stringify(got) === JSON.stringify(want), what, `got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`);
}

const svg = (id) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9" width="9" height="9"><path id="${id}" d="M1 1h7"/></svg>`;

const dir = scratchCopy();
addLesson(dir, {
  name: "tree",
  headingStyles: { "Kidney Scene": 1, "Kidney Part": 2 },
  markdown: `---
title: Tree
---

Introduction.

## On the title page

# First

Text.

## Part one

### Too deep

## Part two

# Repeated

# Repeated

::: {custom-style="Kidney Scene"}
Styled scene
:::

::: {custom-style="Kidney Part"}
Styled part
:::

# Last
`,
});
addLesson(dir, {
  name: "entries",
  files: { "one.svg": svg("one"), "two.svg": svg("two") },
  markdown: `---
title: 'The *whole* [kidney]{custom-style="Key Term"}: H~2~O, a [link](https://example.org) ![and a picture](two.svg)'
---

# Plain *slanted* **heavy** H~2~O x^2^ $a+b$

# A [term]{custom-style="Key Term"} and a [link](https://example.org)

# Picture ![of a kidney](one.svg)

![a second picture](two.svg)

# ![Only a picture](two.svg)

# The end

# Toc the end

# Page menu

# Noted^[A footnote.]

# ![](two.svg)
`,
});
addLesson(dir, { name: "bare", markdown: "---\ntitle: Bare\n---\n\nNo headings here.\n" });
addLesson(dir, { name: "untitled", markdown: "# Top\n\nText.\n" });

const first = buildCopy(dir);
check(first.status === 0, "the build succeeds", first.log);
const pages = pagesOf(dir);
const read = () => pages.map((page) => fs.readFileSync(path.join(dir, "output", page.html), "utf8"));
const html = Object.fromEntries(read().map((text, index) => [pages[index].name, text]));

const menuOf = (page) => page.match(/<nav class="page-menu-sections"[^>]*>\n([\s\S]*?)\n<\/nav>/)?.[1] ?? "";
// Each entry as [depth, address, HTML], depth counting the lists around it.
function entriesOf(page) {
  const entries = [];
  let depth = 0;
  for (const [tag, , href, inside] of menuOf(page).matchAll(/<\/?ul>|<a( href="([^"]*)")?[^>]*>([\s\S]*?)<\/a>/g)) {
    if (tag === "<ul>") depth += 1;
    else if (tag === "</ul>") depth -= 1;
    else entries.push([depth, href, inside]);
  }
  return entries;
}

same(entriesOf(html.tree), [
  [1, "#first", "First"],
  [2, "#part-one", "Part one"],
  [2, "#part-two", "Part two"],
  [1, "#repeated", "Repeated"],
  [1, "#repeated-1", "Repeated"],
  [1, "#styled-scene", "Styled scene"],
  [2, "#styled-part", "Styled part"],
  [1, "#last", "Last"],
], "the tree matches the headings");

const entries = entriesOf(html.entries);
const maths = entries[0]?.[2].match(/<math[\s\S]*<\/math>/)?.[0] ?? "";
check(maths.includes("<mi>a</mi>"), "an entry keeps its maths", entries[0]?.[2]);
same(entries.map(([, , inside]) => inside.replace(maths, "MATHS")), [
  "Plain <em>slanted</em> <strong>heavy</strong> H<sub>2</sub>O x<sup>2</sup> MATHS",
  "A term and a link",
  "Picture of a kidney",
  "Only a picture",
  "The end",
  "Toc the end",
  "Page menu",
  "Noted",
  "Untitled section",
], "entries are plain");
check(first.log.includes('warning: content/entries/entries.docx: A heading has no text, so the page menu calls it "Untitled section"'),
  "the build warns about a heading with no text", first.log);
same([...html.entries.matchAll(/<path id="(svg\d+-\w+)"/g)].map((match) => match[1]),
  ["svg1-two", "svg2-one", "svg3-two", "svg4-two", "svg5-two"], "each SVG is inlined once, numbered by its place in the lesson");

const startOf = (page) => page.match(/<p class="page-menu-start"><a href="#">([\s\S]*?)<\/a><\/p>/)?.[1];
same(startOf(html.tree), "Tree", "the title is the way back to the start");
same(startOf(html.entries), "The <em>whole</em> kidney: H<sub>2</sub>O, a link and a picture", "the title is plain in the menu");
same(startOf(html.untitled), "Back to the start", "a page with no title still has a way back");
check(startOf(html.home), "the home page has a way back to the start");

same(menuOf(html.bare), '<p class="page-menu-empty">No sections</p>', "a page with no headings says so");
same(entriesOf(html.home), [[1, "#lessons", "Lessons"]], "the home page has one entry");

for (const [name, page] of Object.entries(html)) {
  // Outside scripts and styles, whose text could look like markup.
  const markup = page.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "");
  const ids = [...markup.matchAll(/\sid="([^"]*)"/g)].map((match) => match[1]);
  same(ids.filter((id, index) => ids.indexOf(id) !== index), [], `${name}: no ID appears twice`);
  for (const [, href] of entriesOf(page)) {
    check(new RegExp(`<section[^>]* id="${href.slice(1)}"`).test(markup), `${name}: ${href} is a section`);
  }
  check(markup.split('popovertarget="Page-Menu"').length === 3 && ids.includes("Page-Menu"), `${name}: has the button and the menu`);
  check(!/data-word-style|data-svg|custom-style|<img|<span|<a/.test(startOf(page)) && !/data-word-style|data-svg|custom-style|<img|<span/.test(menuOf(page)), `${name}: nothing but plain entries in the menu`);
  check(markup.indexOf('id="Page-Menu"') < markup.indexOf("<main"), `${name}: the menu is outside <main>`);
  // Every top-level section of the lesson is in the tree, on the real lessons too.
  if (name !== "home") {
    same(entriesOf(page).filter(([depth]) => depth === 1).map(([, href]) => href.slice(1)),
      [...markup.matchAll(/<section id="([^"]*)" class="level2[ "]/g)].map((match) => match[1]), `${name}: every Heading 1 is in the tree`);
  }
}

const again = buildCopy(dir);
check(again.status === 0, "the second build succeeds", again.log);
check(read().every((text, index) => text === html[pages[index].name]), "repeat builds are identical");

first.cleanup();
console.log(failures ? `page-menu check: ${failures} failed` : `page-menu check: passed (${pages.length} pages)`);
process.exitCode = failures ? 1 : 0;
