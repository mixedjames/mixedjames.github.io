// The scripting interface for lesson pages. A page's own script finds parts of the lesson by
// their Word style names and attaches behaviour to them:
//
//   Page.Element("Key Point").Log();
//   Page.Section("Kidney Scene").Element("Key Point").Log();
//
// Element() finds elements in a paragraph, character, table or heading style. Section() finds
// the sections that begin with a heading in a heading style: the heading and everything up to
// the next heading of the same or a higher level.
//
// Parts without a style of their own are found from parts with one, or by kind:
//
//   const tableSection = Page.Section("Full Screen Section Marker").SectionAfter();
//   tableSection.Element({ type: "table", index: 0 });
//
// SectionAfter() and SectionBefore() find the next or previous section at the same level, and
// Page.FirstSection() and Page.LastSection() the first and last Heading 1 sections. Element()
// with { type, index } finds tables, images, lists, paragraphs or table rows: index counts
// from 0 within each member, and -1 is the last. Without index, it finds every one. A
// paragraph is one of body text, styled or not, outside the title page, lists, tables and
// figures, and not only an image or a display equation. Rows count as in Word, so a table's
// header row is index 0:
//
//   tableSection.Element({ type: "table", index: 0 }).Element({ type: "row", index: 1 });
//
// Part() finds parts of a drawing in an SVG image by the IDs its author gave them in the SVG
// editor. The build inlines SVG images so their parts are on the page. Part() works only on a
// collection of images, or of parts, to find parts inside them, never on Page:
//
//   const drawing = Page.Section("Kidney Scene").Element({ type: "image", index: 0 });
//   drawing.Part("arrow1").Class("lit", { start, end });
//
// Unlike other lookups on a collection, Part() warns when it finds nothing, and lists the
// names the image has, because part names are easy to mistype. Parts work with Log(), Class()
// and as trigger anchors, but can't be pinned or animated yet.
//
// Every lookup returns a collection, which may be empty but is never null, so a chain always
// runs to the end. Actions apply to each member of a collection separately, and return the
// same collection so they can be chained.
//
// Actions that follow scrolling use a trigger: a stretch of scrolling with a start and an end.
// Each end pairs an edge of an anchor element (e) with a line across the viewport (v), in
// either order:
//
//   const scene = Page.Trigger({
//     start: { anchor: Page.Element("Kidney Diagram"), edges: "etop vtop" },
//     end: { anchor: Page.Section("Kidney Scene"), edges: "ebottom vbottom" },
//   });
//   scene.Log();
//
// That trigger starts when the diagram's top reaches the top of the viewport, and ends when
// the scene's bottom reaches the bottom. Edges and lines are top, center, bottom or a
// percentage, such as e25% or v80%. An anchor must be a lookup that found exactly one element.
// Anything else is an error, and the trigger never fires, so the rest of the script still runs.
//
// Actions on a collection take the same shape, but the anchor is optional and defaults to each
// member in turn. A string is short for { edges: ... }:
//
//   Page.Element("Key Point").Log({ start: "etop vbottom", end: "ebottom vtop" });
//
// Pin() holds an element still on screen for a trigger's range, over the page, which scrolls
// beneath it. With a trigger or { start, end }, the pin takes its usual space and scrolls on
// over the page when the range ends:
//
//   Page.Element("Kidney Diagram").Pin(scene);
//
// With { start, drop }, it settles into a drop zone, an empty space the runtime adds before or
// after an element or section, so it covers nothing when the range ends. Its own place is
// closed up once, at load, so the layout never changes as the reader scrolls:
//
//   Page.Element("Kidney Diagram").Pin({
//     start: "ebottom vbottom",
//     drop: { after: Page.Section("Kidney Scene") },
//   });
//
// Animate() moves properties of each member in step with scrolling through a range, from a
// first value to a second. The page's stylesheet sets the look, such as a section's
// background; the script only moves it:
//
//   Page.Section("Kidney Scene").Animate({
//     start: "etop vbottom",
//     end: "ebottom vtop",
//     backgroundY: ["0%", "100%"],
//   });
//
// Class() gives each member a named state while the reader is in its range, and takes it away
// before and after, scrolling either way. The page's stylesheet decides how the state looks,
// with the Sass state() mixin, or [data-page-state~="highlight"] in plain CSS:
//
//   const table = tableSection.Element({ type: "table", index: 0 });
//   table.Element({ type: "row", index: 1 }).Class("highlight", { start, end });
//
// The default edges are "etop vcenter" to "ebottom vcenter": while the middle of the viewport
// is over the anchor.
//
// Add ?scrolldebug to the address to mark every range on the page and outline drop zones.
//
// Everything below is private. Lesson scripts use only Page and the methods of the
// collections it returns. They never see the page's markup, which Pandoc generates, or the
// libraries this file uses.
//
// This is a module, so GSAP stays private to it: nothing it imports becomes a global. The
// page's own script is a module too, which runs after this one, once Page exists.

import { gsap } from "./vendor/gsap-3.15.1/index.js";
import { ScrollTrigger } from "./vendor/gsap-3.15.1/ScrollTrigger.js";

gsap.registerPlugin(ScrollTrigger);

// ?scrolldebug in the address shows ScrollTrigger's markers for every range.
const DEBUG = new URLSearchParams(location.search).has("scrolldebug");

// Fonts change the height of the text, so every range is measured again once they load.
// ScrollTrigger itself measures again when the page loads and when it is resized.
document.fonts.ready.then(() => ScrollTrigger.refresh());

// word.lua writes each element's exact Word style name to this attribute.
const STYLE = "data-word-style";

// Marks an element this runtime pins. site.css styles it.
const PINNED = "data-page-pin";

// Marks a drop zone: the empty space a pin settles into when its range ends. site.css styles it.
const DROP = "data-page-drop";

// Marks the empty block after a pin with a drop zone that closes up the pin's own place.
// site.css styles it.
const CLOSER = "data-page-closer";

// The build (build/svg.mjs) inlines SVG images as <svg class="svg-image">, and writes the ID
// each part had in the drawing, exactly as its author wrote it, to this attribute.
const IMAGE_SVG = "svg.svg-image";
const PART = "data-svg-part";

// An image on the page: an <img>, or an SVG image the build inlined.
const IMAGE = `img, ${IMAGE_SVG}`;

// Holds the names Class() has set on an element, separated by spaces, such as "highlight".
// A page's stylesheet styles them with the Sass state() mixin, or [data-page-state~="highlight"].
const STATE = "data-page-state";

// With ?scrolldebug, marks the whole page, so site.css can outline drop zones.
if (DEBUG) {
  document.documentElement.setAttribute("data-page-debug", "");
}

// Writes to the console with a prefix, so messages from the runtime are easy to spot.
const console_ = {
  log: (...args) => console.log("[Page]", ...args),
  warn: (...args) => console.warn("[Page]", ...args),
  error: (...args) => console.error("[Page]", ...args),
};

// A section of the lesson: a heading and what follows it, up to the next heading of the same
// or a higher level. Pandoc marks each with its level, as in level2. The title page and the
// notes at the end are sections in the markup too, but not the lesson's.
function isLessonSection(node) {
  return node.localName === "section" && [...node.classList].some((name) => /^level\d+$/.test(name));
}

// Every element on the page in a Word style, in document order. Sections are listed
// separately from the elements inside them.
function styledNodes(sections) {
  return [...document.querySelectorAll(`[${STYLE}]`)].filter(
    (node) => (node.localName === "section") === sections
  );
}

function styleNames(sections) {
  return [...new Set(styledNodes(sections).map((node) => node.getAttribute(STYLE)))];
}

// The node that stands for a part of the lesson. A table stands for itself everywhere but here:
// word.lua wraps each table in a block that scrolls sideways when the table is too wide, and
// the runtime works on that wrapper. Pinned on its own, a table would change size, couldn't be
// scrolled sideways, and would be clipped out of sight by the wrapper whenever it wasn't held.
// The member's label stays the table's.
function partNode(node) {
  const parent = node.parentElement;
  if (node.localName === "table" && parent?.classList.contains("table-scroll")) {
    return parent;
  }
  return node;
}

// One member of a collection: a part of the lesson, which may or may not have a Word style.
// Its node stays private.
class Member {
  #node;

  // label names the member in messages, in ?scrolldebug markers and, with spaces replaced, in
  // GSAP's class names. Made by styledMember() or reachedMember().
  constructor(node, label) {
    this.#node = partNode(node);
    this.label = label;
    Object.freeze(this);
  }

  contains(node) {
    return this.#node !== node && this.#node.contains(node);
  }

  // For messages only, so the browser's console can highlight the element.
  get node() {
    return this.#node;
  }
}

// Everything on the page in the named style, as members, in document order. Each is labelled
// by the style name and its position among them, counting from 1, as in "Key Point #2".
function membersNamed(name, sections) {
  return styledNodes(sections)
    .filter((node) => node.getAttribute(STYLE) === name)
    .map((node, index) => new Member(node, `${name} #${index + 1}`));
}

// A member for a node in a Word style, labelled as membersNamed() labels it, so a styled part
// reads the same in messages however it was found.
function styledMember(node) {
  const name = node.getAttribute(STYLE);
  const sections = node.localName === "section";
  return membersNamed(name, sections).find((member) => member.node === partNode(node));
}

// A member for a node found by where it is rather than by name, such as the section after
// another, or a table in a section. label says how it was reached, as in "section after Kidney
// Scene #1" or "table #1 in Kidney Scene #1". A node in a Word style keeps its style's label.
function reachedMember(node, label) {
  return node.hasAttribute(STYLE) ? styledMember(node) : new Member(node, label);
}

// Typed lookups
//
// Element({ type, index }) finds parts of the lesson that a reader sees as one thing, by kind
// rather than by style name, so they need no style of their own. Which markup each kind is
// stays here.

// Pandoc's notes at the end of the page aren't part of the lesson. Anything inside a table
// belongs to the table.
function inLesson(node) {
  return node.closest("main") !== null && node.closest("section.footnotes") === null;
}

function inTable(node) {
  return node.parentElement.closest("table") !== null;
}

// True if parent holds child and nothing else: no other element and no text of its own.
function holdsOnly(parent, child) {
  return (
    parent.children.length === 1 &&
    parent.children[0] === child &&
    parent.textContent.trim() === child.textContent.trim()
  );
}

// The outermost block around this one that holds nothing else: the <div> that carries a
// paragraph style, or a quote and the <div> that carries its style. A reader sees them as one
// thing, so they are found as one.
function outerBlock(block) {
  // GSAP's pin wrapper holds only its pin, but isn't part of the lesson.
  while (
    ["div", "blockquote"].includes(block.parentElement.localName) &&
    !block.parentElement.classList.contains("pin-spacer") &&
    holdsOnly(block.parentElement, block)
  ) {
    block = block.parentElement;
  }
  return block;
}

// True for a paragraph that is only an image, which is found as an image instead.
function isImageOnly(paragraph) {
  return holdsOnly(paragraph, paragraph.querySelector(`:scope > :is(${IMAGE})`));
}

// True for a paragraph that is only a display equation. A reader sees an equation, not text.
function isEquationOnly(paragraph) {
  return holdsOnly(paragraph, paragraph.querySelector(':scope > math[display="block"]'));
}

// The block that is only this image: its figure, with the caption, or the paragraph that holds
// nothing else, and any block around that holding nothing else. Returns null for an image
// inside a line of text.
function imageBlock(image) {
  const block = image.parentElement;
  if (!(block.localName === "figure" || (block.localName === "p" && isImageOnly(block)))) {
    return null;
  }
  return outerBlock(block);
}

// A paragraph of the lesson's body text, styled or not. Paragraphs in the title page, a list,
// a table or a figure are parts of those, captions included. A paragraph that is only an image
// is an image, and one that is only a display equation is an equation.
function isBodyParagraph(paragraph) {
  return (
    inLesson(paragraph) &&
    paragraph.closest(".title-page, li, figure, table") === null &&
    !isImageOnly(paragraph) &&
    !isEquationOnly(paragraph)
  );
}

// Each kind, and how to find every one in the lesson, in document order. A table is found as
// its <table>, which carries its style name; partNode() turns it into its wrapper. A paragraph
// is found as the block that is only it, so a styled paragraph is the <div> with its style
// name, and counts once.
const TYPES = Object.freeze({
  table: () =>
    [...document.querySelectorAll("main table")].filter((node) => inLesson(node) && !inTable(node)),
  image: () => [
    ...new Set(
      [...document.querySelectorAll(`main :is(${IMAGE})`)]
        .filter((node) => inLesson(node) && !inTable(node))
        .map(imageBlock)
        .filter((block) => block !== null)
    ),
  ],
  list: () =>
    [...document.querySelectorAll("main ul, main ol")].filter(
      (node) => inLesson(node) && !inTable(node) && node.parentElement.closest("ul, ol") === null
    ),
  paragraph: () => [...document.querySelectorAll("main p")].filter(isBodyParagraph).map(outerBlock),
  // Every row as the author sees rows in Word, so a header row counts, as index 0. Rows of a
  // table nested in a cell belong to that table, which isn't found on its own.
  row: () =>
    [...document.querySelectorAll("main tr")].filter((node) => {
      const table = node.closest("table");
      return inLesson(table) && !inTable(table);
    }),
});

const TYPE_KEYS = ["type", "index"];

// True for options given as an object, such as { type: "table" }, rather than a style name.
function isOptions(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !(value instanceof Collection) &&
    !(value instanceof Trigger)
  );
}

// Reads { type, index }. Returns { type, index }, or null if it can't be used. Every mistake is
// reported at once.
function parseType(options) {
  const types = Object.keys(TYPES).map((type) => JSON.stringify(type));
  const kinds = `${types.slice(0, -1).join(", ")} or ${types.at(-1)}`;
  const example = `such as Element({ type: "table", index: 0 })`;
  let ok = true;
  for (const key of Object.keys(options)) {
    if (!TYPE_KEYS.includes(key)) {
      console_.error(
        `Element(): unknown option ${JSON.stringify(key)}. It takes type and index, ${example}, ` +
          `so nothing is found`
      );
      ok = false;
    }
  }
  if (options.type === undefined) {
    console_.error(`Element(): needs a type, ${kinds}, ${example}, so nothing is found`);
    ok = false;
  } else if (typeof options.type !== "string" || !Object.hasOwn(TYPES, options.type)) {
    console_.error(
      `Element(): type must be ${kinds}, not ${String(JSON.stringify(options.type))}, ` +
        `so nothing is found`
    );
    ok = false;
  }
  if (options.index !== undefined && !Number.isInteger(options.index)) {
    console_.error(
      `Element(): index must be a whole number, counting from 0 for the first, or back from -1 ` +
        `for the last, not ${String(JSON.stringify(options.index))}, so nothing is found`
    );
    ok = false;
  }
  return ok ? { type: options.type, index: options.index } : null;
}

// What Page.Element()'s warning adds for a kind, when it found nothing.
const TYPE_NOTES = Object.freeze({
  row: " Rows count from each table's first row, its header row included, which is index 0.",
});

// Members of a kind, counted within each member of the scope separately, or across the whole
// lesson without a scope. With an index, only that one of each: 0 is the first, -1 the last.
// An index past the end gives nothing for that scope member. Unstyled members are labelled by
// their kind, their position counting from 1, and where they were found, as in "table #1 in
// Kidney Scene #1".
function typedMembers({ type, index }, scope) {
  const all = TYPES[type]();
  const groups = scope
    ? scope.map((within) => ({ within, nodes: all.filter((node) => within.contains(partNode(node))) }))
    : [{ within: null, nodes: all }];
  const found = [];
  const seen = new Set();
  for (const { within, nodes } of groups) {
    let positions = nodes.map((node, i) => i);
    if (index !== undefined) {
      const i = index < 0 ? nodes.length + index : index;
      positions = i >= 0 && i < nodes.length ? [i] : [];
    }
    for (const i of positions) {
      const node = partNode(nodes[i]);
      if (seen.has(node)) {
        continue;
      }
      seen.add(node);
      const where = within ? ` in ${within.label}` : "";
      found.push(reachedMember(nodes[i], `${type} #${i + 1}${where}`));
    }
  }
  return found;
}

// Page.Element() with { type, index }: counts over the whole lesson, and warns if it finds
// nothing, as other lookups from Page do.
function pageTyped(options) {
  const spec = parseType(options);
  if (!spec) {
    return new Collection([]);
  }
  const found = typedMembers(spec, null);
  if (found.length === 0) {
    const count = TYPES[spec.type]().length;
    const shown = spec.index === undefined ? "" : `, index: ${spec.index}`;
    console_.warn(
      `Page.Element({ type: ${JSON.stringify(spec.type)}${shown} }) found nothing. ` +
        `This page has ${count || "no"} ${spec.type}${count === 1 ? "" : "s"}.` +
        (TYPE_NOTES[spec.type] ?? "")
    );
  }
  return new Collection(found);
}

// Drawing parts
//
// Part(name) finds parts inside SVG images by the IDs their authors gave them in the SVG
// editor. The build inlines each SVG image, prefixes its IDs so they can't clash on the page,
// and keeps each original ID in data-svg-part, which is all the runtime reads.

// True for a member that is a part of a drawing, found by Part().
function isPart(node) {
  return node instanceof SVGElement && node.closest(IMAGE_SVG) !== null;
}

// The image a member stands for, or null if the member isn't an image. An image member is the
// block that is only the image (imageBlock()), so it is found by its kind, or by a style on its
// paragraph or figure.
function imageOf(node) {
  return [...node.querySelectorAll(IMAGE)].find((image) => imageBlock(image) === node) ?? null;
}

// How many part names a warning lists before it gives up listing them.
const LISTED_PARTS = 12;

// The parts named name inside each member, for Part(). A member that is an image is searched
// with its root; a member that is a part is searched inside, so a part can be found inside a
// named group. Members that aren't images, and images the build didn't inline, are reported and
// give nothing. Unlike other chained lookups, finding nothing warns, because part names are
// exact, chosen by the drawing's author, and easy to mistype.
function parts(members, args) {
  const name = args[0];
  if (args.length !== 1 || typeof name !== "string" || name === "") {
    console_.error(
      `Part() needs one part name: the ID its author gave it in the SVG editor, such as ` +
        `Part("arrow1"), so nothing is found`
    );
    return new Collection([]);
  }
  const notImages = [];
  const found = [];
  const seen = new Set();
  for (const member of members) {
    let within;
    let candidates;
    if (isPart(member.node)) {
      within = member.node;
      candidates = [...within.querySelectorAll(`[${PART}]`)];
    } else {
      const image = imageOf(member.node);
      if (!image) {
        notImages.push(member.label);
        continue;
      }
      if (image.localName === "img") {
        const src = image.getAttribute("src") ?? "";
        const why = /\.svg$/i.test(src)
          ? "is an SVG the build couldn't inline; see the build's warnings"
          : `is a ${/\.(\w+)$/.exec(src)?.[1].toUpperCase() ?? "picture"}, not an SVG`;
        console_.error(`Part(): ${member.label} ${why}, so it has no parts to find`, image);
        continue;
      }
      within = image;
      candidates = [image, ...image.querySelectorAll(`[${PART}]`)];
    }
    const matches = candidates.filter((node) => node.getAttribute(PART) === name);
    if (matches.length === 0) {
      const names = candidates.map((node) => node.getAttribute(PART)).filter((n) => n && n !== name);
      const list = names.map((n) => JSON.stringify(n)).join(", ");
      const has =
        names.length === 0
          ? "It has no named parts."
          : names.length <= LISTED_PARTS
            ? `Its parts: ${list}.`
            : `It has ${names.length} named parts.`;
      console_.warn(`Part(${JSON.stringify(name)}) found nothing in ${member.label}. ${has}`, within);
    }
    for (const node of matches) {
      if (!seen.has(node)) {
        seen.add(node);
        found.push(new Member(node, `part ${name} in ${member.label}`));
      }
    }
  }
  if (notImages.length > 0) {
    const verb = notImages.length === 1 ? "isn't an image" : "aren't images";
    console_.error(`Part(): ${notImages.join(", ")} ${verb}, so ${notImages.length === 1 ? "it has" : "they have"} no parts to find`);
  }
  return new Collection(found);
}

// Trigger ends

const DEFAULT_EDGES = Object.freeze({ start: "etop vcenter", end: "ebottom vcenter" });
const POINT_WORD = /^([ev])(top|center|bottom|\d+(?:\.\d+)?%)$/;
const END_KEYS = ["anchor", "edges"];

// Turns edges such as "etop vbottom" into ScrollTrigger's form, "top bottom": the element's
// edge, then the viewport's. Returns null if they aren't one e word and one v word.
function parseEdges(text) {
  if (typeof text !== "string") {
    return null;
  }
  const point = {};
  for (const word of text.trim().split(/\s+/)) {
    const match = POINT_WORD.exec(word);
    if (!match || point[match[1]]) {
      return null;
    }
    point[match[1]] = match[2];
  }
  return point.e && point.v ? `${point.e} ${point.v}` : null;
}

// Reads one end of a trigger: a string of edges, or { anchor, edges }. Returns
//
//   { member, edges, text }   member: the anchor, or null to use the collection's member
//                             edges: in ScrollTrigger's form; text: the page's own words
//
// or null if the end can't be used, which makes the trigger inert. who names the trigger or
// action in messages. anchored says whether an anchor is required, as it is in Page.Trigger().
function parseEnd(who, which, value, anchored) {
  if (value === undefined || typeof value === "string") {
    value = { edges: value };
  } else if (value instanceof Collection) {
    console_.error(
      `${who}: ${which} takes { anchor, edges }, not a lookup on its own, such as ` +
        `{ anchor: Page.Element("Key Point"), edges: "etop vbottom" }, so it never fires`
    );
    return null;
  } else if (value === null || typeof value !== "object") {
    console_.error(
      `${who}: ${which} takes edges such as "etop vbottom", or { anchor, edges }, so it never fires`
    );
    return null;
  }
  for (const key of Object.keys(value)) {
    if (!END_KEYS.includes(key)) {
      console_.warn(`${who}: unknown option ${JSON.stringify(key)} in ${which}, ignored`);
    }
  }

  let member = null;
  if (value.anchor === undefined) {
    if (anchored) {
      console_.error(
        `${who}: ${which} needs an anchor, such as { anchor: Page.Element("Key Point") }, ` +
          `so it never fires`
      );
      return null;
    }
  } else if (!(value.anchor instanceof Collection)) {
    console_.error(
      `${who}: the ${which} anchor must be a lookup, such as Page.Element("Key Point"), ` +
        `so it never fires`
    );
    return null;
  } else {
    member = single(who, `the ${which} anchor`, value.anchor, "it never fires");
    if (!member) {
      return null;
    }
  }

  let text = value.edges ?? DEFAULT_EDGES[which];
  let edges = parseEdges(text);
  if (!edges) {
    console_.error(
      `${who}: ${which} edges ${JSON.stringify(text)} need one element edge and one viewport ` +
        `line, such as "etop vbottom"; using the default ${JSON.stringify(DEFAULT_EDGES[which])}`
    );
    text = DEFAULT_EDGES[which];
    edges = parseEdges(text);
  }
  return { member, edges, text };
}

// Returns the one member a lookup found, or null with an error if it found none or several.
// what names the lookup in the message, and outcome says what happens instead.
function single(who, what, collection, outcome) {
  const members = membersOf(collection);
  if (members.length === 1) {
    return members[0];
  }
  const found =
    members.length === 0
      ? "found nothing"
      : `found ${members.length} elements (${members.map((m) => m.label).join(", ")}); ` +
        `narrow it with Section()`;
  console_.error(`${who}: ${what} must be one element, but ${found}, so ${outcome}`);
  return null;
}

// Drop zones

const DROP_PLACES = ["before", "after"];

// Reads where a pin's drop zone goes: { before: lookup } or { after: lookup }. Returns
// { place, member }, or null if it can't be used.
function parseDrop(who, value) {
  const example = `such as { after: Page.Section("Kidney Scene") }`;
  if (value === null || typeof value !== "object" || value instanceof Collection) {
    console_.error(
      `${who}: drop takes { before: lookup } or { after: lookup }, ${example}, ` +
        `so nothing is pinned`
    );
    return null;
  }
  for (const key of Object.keys(value)) {
    if (!DROP_PLACES.includes(key)) {
      console_.warn(`${who}: unknown option ${JSON.stringify(key)} in drop, ignored`);
    }
  }
  const places = DROP_PLACES.filter((place) => value[place] !== undefined);
  if (places.length !== 1) {
    const which = places.length ? "before or after, not both" : "before or after";
    console_.error(`${who}: drop needs ${which}, ${example}, so nothing is pinned`);
    return null;
  }
  const place = places[0];
  if (!(value[place] instanceof Collection)) {
    console_.error(
      `${who}: drop ${place} must be a lookup, such as Page.Element("Key Point"), ` +
        `so nothing is pinned`
    );
    return null;
  }
  const member = single(who, `drop ${place}`, value[place], "nothing is pinned");
  if (!member) {
    return null;
  }
  if (isPart(member.node)) {
    console_.error(
      `${who}: ${member.label} is a part of a drawing, so a drop zone can't go ${place} it, ` +
        `and nothing is pinned. Use its image instead`
    );
    return null;
  }
  if (member.node.localName === "span") {
    console_.error(
      `${who}: ${member.label} is a character style, inside a line of text, so a drop zone ` +
        `can't go ${place} it, and nothing is pinned. Use a paragraph style or a section`
    );
    return null;
  }
  return { place, member };
}

// Says why a drop zone can't take this pin, or returns null if it can. The drop zone must come
// after the pin in the page, so the pin moves down the page to reach it, and must be outside
// the pin, which would otherwise land on itself.
function dropProblem(pin, drop) {
  const where = `the drop zone ${drop.place} ${drop.member.label}`;
  if (drop.member.node === pin.node) {
    return `${where} is next to the pin itself, not the content it should land by`;
  }
  if (pin.node.contains(drop.member.node)) {
    return `${where} would be inside the pin`;
  }
  const position = drop.member.node.compareDocumentPosition(pin.node);
  const pinFollows = (position & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  const pinInside = (position & Node.DOCUMENT_POSITION_CONTAINED_BY) !== 0;
  // Before an element the pin follows, or is inside, puts the drop zone above the pin. After an
  // element the pin is inside puts it at that element's end, below the pin.
  if (drop.place === "before" ? pinFollows : pinFollows && !pinInside) {
    return `${where} would be above the pin, and it must be below`;
  }
  return null;
}

// The empty space a pin settles into when its range ends, so that it never covers the
// content after it. It is a block as tall as the pin, with the same margins, placed just
// before or after an element or section. The pin's range ends when the drop zone reaches the
// pin, wherever the pin is held, so the pin lands exactly in it.
class DropZone {
  #pin;
  #node;

  // pin is the pinned element's node. place is "before" or "after", and member is the element
  // or section it is placed next to.
  constructor(pin, place, member) {
    this.#pin = pin;
    this.#node = document.createElement("div");
    this.#node.setAttribute(DROP, "");
    this.#node.setAttribute("aria-hidden", "true");
    // Element.before() and Element.after() insert next to the member. Drop zones placed after
    // the same element stack in the order the script made them, as those placed before it do.
    let next = member.node;
    if (place === "after") {
      while (next.nextElementSibling?.hasAttribute(DROP)) {
        next = next.nextElementSibling;
      }
    }
    next[place](this.#node);
    this.label = `the drop zone ${place} ${member.label}`;
    // ScrollTrigger puts every pin back in its place, at its natural size, before it measures
    // the page again, and then announces "revert". The drop zone copies the pin's size then,
    // before anything is measured. A new width can change the pin's height.
    ScrollTrigger.addEventListener("revert", () => this.size());
  }

  // Copies the pin's height and vertical margins. The pin must be in its place, not held.
  //
  // GSAP wraps a pin in a block that keeps its place in the page, sized from the pin's
  // offsetHeight, which the browser rounds to a whole pixel. The drop zone uses the same
  // height, so it matches the space the held pin takes.
  size() {
    const style = getComputedStyle(this.#pin);
    this.#node.style.height = `${this.#pin.offsetHeight}px`;
    this.#node.style.marginTop = style.marginTop;
    this.#node.style.marginBottom = style.marginBottom;
  }

  // How far the page scrolls while the pin is held: the drop zone's distance below the pin's
  // own place, which is the same at any scroll position. Called while ScrollTrigger measures
  // the page, when the pin is in its place but not yet wrapped. Wrapping it moves everything
  // below, the drop zone included, by the wrapper's rounding, so the distance is measured from
  // where the wrapper will end rather than from the pin's own bottom.
  distance() {
    const pin = this.#pin.getBoundingClientRect();
    return this.#node.getBoundingClientRect().top - pin.bottom + this.#pin.offsetHeight;
  }

  // For messages only, so the browser's console can highlight the drop zone.
  get node() {
    return this.#node;
  }
}

// Closes up a pin's own place in the page, so that the pin takes space only at its drop zone.
// The page is laid out once: the pin stays where it is among the lesson's elements, but the
// content after it is drawn up beneath it. Before its range starts, the pin scrolls with the
// page over that content; while it is held, the content scrolls on beneath it; and it lands in
// the space the drop zone keeps for it. Nothing moves in the layout as the reader scrolls.
//
// It is an empty block just after the pin, with a negative top margin that closes up the pin's
// height and its margins, so what follows sits where it would if the pin weren't there. The
// block is a formatting context of its own (site.css), so that margin doesn't merge with the
// margins of what follows.
class Closer {
  #pin;
  #node;

  // pin is the pinned element's node, which must already be marked as pinned, since that
  // changes its height.
  constructor(pin) {
    this.#pin = pin;
    this.#node = document.createElement("div");
    this.#node.setAttribute(CLOSER, "");
    this.#node.setAttribute("aria-hidden", "true");
    // GSAP wraps the pin where it is, so this block stays just after the wrapper.
    pin.after(this.#node);
    this.#size();
    // Sized again whenever GSAP has put the pin back at its natural size to measure the page,
    // as the drop zone is, since a new width can change the pin's height.
    ScrollTrigger.addEventListener("revert", () => this.#size());
  }

  // Measures how much space the pin and its margins add before whatever follows it, by taking
  // the pin and this block out of the page for a moment, and closes up that much. The pin must
  // be in its place, not held. GSAP's wrapper is the pin's offsetHeight tall, rounded to a
  // whole pixel, so that is the height to close up, plus the space the margins add.
  #size() {
    const next = followingBox(this.#node);
    if (!next) {
      this.#node.style.marginTop = `-${this.#pin.offsetHeight}px`;
      return;
    }
    this.#node.style.marginTop = "0px";
    const height = this.#pin.getBoundingClientRect().height;
    const withPin = next.getBoundingClientRect().top;
    const pinDisplay = this.#pin.style.display;
    this.#pin.style.display = "none";
    this.#node.style.display = "none";
    const withoutPin = next.getBoundingClientRect().top;
    this.#pin.style.display = pinDisplay;
    this.#node.style.display = "";
    const margins = withPin - withoutPin - height;
    this.#node.style.marginTop = `-${this.#pin.offsetHeight + margins}px`;
  }
}

// The first element after node in the page, not inside it, that takes up space, or null if
// there is none.
function followingBox(node) {
  let current = node;
  while (current && current !== document.body) {
    let next = current.nextElementSibling;
    while (next) {
      if (next.getClientRects().length > 0) {
        return next;
      }
      next = next.nextElementSibling;
    }
    current = current.parentElement;
  }
  return null;
}

// Reads both ends of a trigger from an action's options. Returns { start, end }, or null if
// either end can't be used. Both ends are read first, so every mistake is reported at once.
function parseEnds(who, options, anchored) {
  if (options === null || typeof options !== "object" || options instanceof Collection) {
    console_.error(`${who}: takes options such as { start: ..., end: ... }`);
    options = {};
  }
  for (const key of Object.keys(options)) {
    if (!(key in DEFAULT_EDGES)) {
      console_.warn(`${who}: unknown option ${JSON.stringify(key)}, ignored`);
    }
  }
  const start = parseEnd(who, "start", options.start, anchored);
  const end = parseEnd(who, "end", options.end, anchored);
  return start && end ? { start, end } : null;
}

// Animation

// The properties Animate() can change. The names are the runtime's own, not GSAP's or CSS's,
// so GSAP can be replaced without breaking lessons. Each takes [from, to], two strings in one
// of the listed units.
const PROPERTIES = Object.freeze({
  backgroundX: { css: "backgroundPositionX", units: ["%", "px"] },
  backgroundY: { css: "backgroundPositionY", units: ["%", "px"] },
});

// Options of Animate() that set its range. Every other option is a property.
const RANGE_KEYS = ["start", "end", "trigger"];

const VALUE = /^(-?\d+(?:\.\d+)?)([a-z%]*)$/;

// The properties each element has had animated, by Word style node. Each property of an
// element can be animated once, for now: two animations of it would fight over its value.
const animated = new WeakMap();

// Reads Animate()'s properties. Returns [{ name, css, from, to }], with values rebuilt from
// the parsed numbers, so nothing from the page reaches GSAP unchecked. A property that can't
// be used is reported and left out.
function parseProperties(who, options) {
  const properties = [];
  const names = Object.keys(PROPERTIES).join(", ");
  for (const [name, value] of Object.entries(options)) {
    if (RANGE_KEYS.includes(name)) {
      continue;
    }
    if (!Object.hasOwn(PROPERTIES, name)) {
      console_.error(`${who}: unknown property ${JSON.stringify(name)}, ignored. Properties: ${names}`);
      continue;
    }
    const { css, units } = PROPERTIES[name];
    const example = `such as ${name}: ["0${units[0]}", "100${units[0]}"]`;
    if (!Array.isArray(value) || value.length !== 2) {
      console_.error(`${who}: ${name} takes [from, to], ${example}, so it is ignored`);
      continue;
    }
    const parsed = value.map((v) => (typeof v === "string" ? VALUE.exec(v.trim()) : null));
    const bad = parsed.findIndex((match) => !match || !units.includes(match[2]));
    if (bad !== -1) {
      console_.error(
        `${who}: ${name} value ${String(JSON.stringify(value[bad]))} must be a number with a unit, ` +
          `${units.join(" or ")}, as a string, ${example}, so it is ignored`
      );
      continue;
    }
    const [from, to] = parsed;
    if (from[2] !== to[2]) {
      console_.error(
        `${who}: ${name} values ${JSON.stringify(value[0])} and ${JSON.stringify(value[1])} ` +
          `must use the same unit, so it is ignored`
      );
      continue;
    }
    properties.push({ name, css, from: `${Number(from[1])}${from[2]}`, to: `${Number(to[1])}${to[2]}` });
  }
  return properties;
}

// States

// A state name is one CSS identifier: letters, digits, hyphens and underscores, not starting
// with a digit or a hyphen and a digit, as a class name would be.
const STATE_NAME = /^-?[A-Za-z_][A-Za-z0-9_-]*$/;

// How many active ranges hold each state on each element, by node, then by name. Two ranges
// with the same name on one element may overlap: the name stays until neither holds it.
const stateCounts = new WeakMap();

// Adds one hold on a state name to a node, setting the name when it is the first.
function holdState(node, name) {
  const counts = stateCounts.get(node) ?? new Map();
  stateCounts.set(node, counts);
  const count = (counts.get(name) ?? 0) + 1;
  counts.set(name, count);
  if (count === 1) {
    const names = (node.getAttribute(STATE) ?? "").split(" ").filter(Boolean);
    node.setAttribute(STATE, [...names, name].join(" "));
  }
}

// Removes one hold on a state name from a node, removing the name when it was the last, and
// the attribute when no name is left.
function releaseState(node, name) {
  const counts = stateCounts.get(node);
  const count = (counts?.get(name) ?? 0) - 1;
  if (count < 0) {
    return;
  }
  counts.set(name, count);
  if (count === 0) {
    const names = node.getAttribute(STATE).split(" ").filter((n) => n && n !== name);
    if (names.length > 0) {
      node.setAttribute(STATE, names.join(" "));
    } else {
      node.removeAttribute(STATE);
    }
  }
}

// Watching

const BEFORE = 0;
const ACTIVE = 1;
const AFTER = 2;

// Follows the reader through a trigger's range and calls the handlers:
//
//   enter(direction), leave(direction)   direction is "down" or "up"
//   progress(value)                      from 0 at the start of the range to 1 at the end
//
// The reader is before, in or after the range. The range includes its start and excludes its
// end, so ranges that meet never overlap or leave a gap. Events are worked out from the change in
// state, so a jump straight past the range, by a link or a fast flick, still reports enter,
// progress and leave, in that order. A range that ends where it starts, or before, is a
// single point: crossing it reports all three at once.
//
// Near the end of a page, a range may start or end beyond the furthest the page can scroll.
// It then never starts, or never finishes, and warn() says so.
//
// extra holds further ScrollTrigger options, such as the element to pin.
function watch(label, ends, handlers, warn, extra = {}) {
  let state = BEFORE;

  const update = (value) => {
    const next = value <= 0 ? BEFORE : value >= 1 ? AFTER : ACTIVE;
    if (next === state && next !== ACTIVE) {
      return;
    }
    const direction = next > state ? "down" : "up";
    if (state !== ACTIVE && next !== state) {
      handlers.enter(direction);
    }
    handlers.progress(value);
    if (next !== ACTIVE && next !== state) {
      handlers.leave(direction);
    }
    state = next;
  };

  // An end at a drop zone is a distance from the start, measured again at every refresh.
  // ScrollTrigger reads "+=" as relative to the start.
  const drop = ends.end.drop;
  const end = drop
    ? { end: () => `+=${drop.distance()}` }
    : { endTrigger: ends.end.member.node, end: ends.end.edges };

  // A range includes the scroll position of its start and excludes that of its end, so where
  // one range ends and the next begins, as when a highlight moves from one table row to the
  // next, exactly one of them is active at every position. ScrollTrigger rounds both ends to
  // whole pixels and counts the reader as before the range on its start pixel, where progress
  // is still 0, and it calls onUpdate only when progress changes. So ScrollTrigger's range
  // begins a pixel early ("center+=1" moves the viewport line a pixel down), and progress is
  // already above 0 on the start pixel. A pin keeps its exact start, because GSAP holds it
  // from ScrollTrigger's own start, and a pin's range is never shared.
  const lead = extra.pin ? 0 : 1;
  const start = lead ? `${ends.start.edges}+=${lead}` : ends.start.edges;

  ScrollTrigger.create({
    trigger: ends.start.member.node,
    start,
    ...end,
    markers: DEBUG,
    id: DEBUG ? label : undefined,
    ...extra,
    onUpdate: (trigger) => update(trigger.progress),
    onRefresh: (trigger) => {
      const furthest = ScrollTrigger.maxScroll(window);
      // ScrollTrigger moves the end of a backwards range to a hundredth of a pixel past its start.
      // The range's own start is a pixel after ScrollTrigger's, by lead.
      if (trigger.end - trigger.start < 1 + lead) {
        warn("the range ends where it starts, or before, so it is a single point");
      }
      if (trigger.start + lead > furthest) {
        warn("the page ends before the range starts, so it never starts at this size");
      } else if (trigger.end > furthest) {
        warn(
          drop
            ? `the page ends before ${drop.label} reaches the pin, so it never lands at this size`
            : "the page ends before the range ends, so it never finishes at this size"
        );
      }
      update(trigger.progress);
    },
  });
}

// Triggers

let triggerCount = 0;

// Read a trigger's ends and give its warnings, which are private to it. Set by Trigger's
// static block, so they stay inside this module.
let endsOf;
let warnerOf;

// A stretch of scrolling, from one anchor's edge crossing a viewport line to another's. An
// inert trigger, whose ends couldn't be used, accepts every action and never fires; the
// mistake was reported when it was made.
class Trigger {
  #label;
  #ends;
  #own;
  #warned = new Set();

  static {
    endsOf = (trigger) => trigger.#ends;
    warnerOf = (trigger) => (message) => trigger.#warn(message);
  }

  // label names the trigger in messages. ends is from parseEnds(), or null for an inert
  // trigger. own is the collection member the trigger belongs to, if any: an end anchored on
  // it isn't named again in messages.
  constructor(label, ends, own = null) {
    this.#label = label;
    this.#ends = ends;
    this.#own = own;
    Object.freeze(this);
  }

  // Warns once about each problem, however many actions use the trigger.
  #warn(message) {
    if (!this.#warned.has(message)) {
      this.#warned.add(message);
      console_.warn(`${this.#label}: ${message}`);
    }
  }

  // Describes one end for messages, as in "etop vtop" of Kidney Diagram #1, or as the drop
  // zone a pin's range ends at.
  #describe(end) {
    if (end.drop) {
      return end.drop.label;
    }
    const text = JSON.stringify(end.text);
    return end.member === this.#own ? text : `${text} of ${end.member.label}`;
  }

  // Writes the reader's progress through the range to the console: when it enters and
  // leaves, which way the reader was scrolling, and its progress in tenths.
  Log() {
    if (!this.#ends) {
      return this;
    }
    const { start, end } = this.#ends;
    const nodes = [start.member.node];
    if (end.drop) {
      nodes.push(end.drop.node);
    } else if (end.member !== start.member) {
      nodes.push(end.member.node);
    }
    console_.log(
      `Log: ${this.#label}, from ${this.#describe(start)} to ${this.#describe(end)}`,
      ...nodes
    );
    let tenths = null;
    watch(
      this.#label,
      this.#ends,
      {
        enter: (direction) => console_.log(`${this.#label}: enter, scrolling ${direction}`),
        leave: (direction) => console_.log(`${this.#label}: leave, scrolling ${direction}`),
        progress: (value) => {
          const now = Math.floor(value * 10);
          if (now !== tenths) {
            tenths = now;
            console_.log(`${this.#label}: progress ${(now / 10).toFixed(1)}`);
          }
        },
      },
      (message) => this.#warn(message)
    );
    return this;
  }
}

// Collections

// Reads a collection's members, which are private to it. Set by Collection's static block,
// so it stays inside this module.
let membersOf;

class Collection {
  #members;

  static {
    membersOf = (collection) => collection.#members;
  }

  constructor(members) {
    this.#members = Object.freeze(members);
    Object.freeze(this);
  }

  // The number of members. Zero means the lookup found nothing.
  get length() {
    return this.#members.length;
  }

  // Elements in the named style inside any member of this collection. With { type, index },
  // tables, images, lists, paragraphs or rows, styled or not, counted within each member
  // separately.
  Element(name) {
    if (isOptions(name)) {
      const spec = parseType(name);
      return new Collection(spec ? typedMembers(spec, this.#members) : []);
    }
    return find("Element", name, false, this.#members);
  }

  // Sections whose heading is in the named style, inside any member of this collection.
  Section(name) {
    return find("Section", name, true, this.#members);
  }

  // The section just after each member, at the same level and inside the same section, whether
  // or not its heading has a style. The last Heading 2 in a Heading 1 section has none after it.
  SectionAfter(...args) {
    return neighbours("SectionAfter", "after", this.#members, args);
  }

  // The section just before each member, as SectionAfter() finds the one after. The first
  // Heading 1 section has none before it: the title page isn't a section of the lesson.
  SectionBefore(...args) {
    return neighbours("SectionBefore", "before", this.#members, args);
  }

  // The parts of each member's drawing whose ID, as its author gave it in the SVG editor, is
  // exactly name. Each member must be an image, or a part, to find parts inside it. Warns if
  // a member has no such part.
  Part(...args) {
    return parts(this.#members, args);
  }

  // Gives each member its own trigger, anchored on the member unless an end names another
  // anchor, and returns the triggers. Returns none if the options can't be used. verb says what
  // the action does, for the message when there are no members.
  #triggers(action, options, verb = action.toLowerCase()) {
    const ends = parseEnds(`${action}()`, options, false);
    if (!ends) {
      return [];
    }
    if (this.#members.length === 0) {
      console_.log(`${action}: nothing to ${verb}`);
    }
    const anchor = (end, member) => ({ ...end, member: end.member ?? member });
    return this.#members.map((member) => {
      const own = { start: anchor(ends.start, member), end: anchor(ends.end, member) };
      return new Trigger(member.label, own, member);
    });
  }

  // Reads Pin()'s { start, drop } form. Returns a function that makes a member's trigger and
  // its drop zone, or null if the options can't be used. The range starts as for Log(), and
  // ends when the drop zone reaches the pin.
  #dropTriggers(options) {
    const who = "Pin()";
    for (const key of Object.keys(options)) {
      if (key !== "start" && key !== "drop" && key !== "end") {
        console_.warn(`${who}: unknown option ${JSON.stringify(key)}, ignored`);
      }
    }
    if (options.end !== undefined) {
      console_.error(
        `${who}: takes end or drop, not both. The drop zone sets where the range ends, ` +
          `so end is ignored`
      );
    }
    if (this.#members.length > 1) {
      const labels = this.#members.map((m) => m.label).join(", ");
      console_.error(
        `${who}: one drop zone can take one pin, but this collection has ` +
          `${this.#members.length} (${labels}), so nothing is pinned. Narrow it with Section()`
      );
      return null;
    }
    const start = parseEnd(who, "start", options.start, false);
    const drop = parseDrop(who, options.drop);
    if (!start || !drop) {
      return null;
    }
    return (member) => {
      const problem = dropProblem(member, drop);
      if (problem) {
        console_.error(`${who}: ${problem}, so nothing is pinned`);
        return null;
      }
      const zone = new DropZone(member.node, drop.place, drop.member);
      const ends = {
        start: { ...start, member: start.member ?? member },
        end: { member: null, drop: zone, text: zone.label },
      };
      return new Trigger(member.label, ends, member);
    };
  }

  // Holds each member still on screen for its trigger's range: it stays where it was when the
  // range started, over the page, which scrolls beneath it. Takes a trigger made by
  // Page.Trigger(), { start, end } as for Log(), or { start, drop }.
  //
  // With end, the pin scrolls on with the page when the range ends, over whatever is beneath
  // it then. With drop, the runtime adds a drop zone, an empty space as tall as the pin, just
  // before or after an element or section, and the range ends as the drop zone reaches the
  // pin, which settles into it and covers nothing:
  //
  //   Page.Element("Diagram").Pin({
  //     start: "ebottom vbottom",
  //     drop: { after: Page.Section("Kidney Scene") },
  //   });
  //
  // Only elements in a paragraph or table style can be pinned. A section is usually taller
  // than the screen, and pinning one breaks the text column; a character style is part of a
  // line of text. A trigger from Page.Trigger(), or a drop zone, can take one element only,
  // since several would be held on top of each other.
  Pin(options = {}) {
    // Makes the trigger for the member at an index, or returns null if there is none.
    let triggerFor;
    if (options instanceof Trigger) {
      if (this.#members.length > 1) {
        const labels = this.#members.map((m) => m.label).join(", ");
        console_.error(
          `Pin(): one trigger can pin one element, but this collection has ` +
            `${this.#members.length} (${labels}), so nothing is pinned. Narrow it with ` +
            `Section(), or pass { start, end } to give each its own trigger`
        );
        return this;
      }
      triggerFor = () => options;
    } else if (
      options !== null &&
      typeof options === "object" &&
      !(options instanceof Collection) &&
      options.drop !== undefined
    ) {
      triggerFor = this.#dropTriggers(options);
      if (!triggerFor) {
        return this;
      }
    } else {
      const triggers = this.#triggers("Pin", options);
      triggerFor = (member, i) => triggers[i] ?? null;
    }
    this.#members.forEach((member, i) => {
      // Checked before the trigger is made, which may add a drop zone to the page.
      const unpinnable = {
        section: ["a section", "Pin an element, such as a paragraph or table, instead"],
        span: ["a character style", "Pin an element, such as a paragraph or table, instead"],
        tr: ["a table row", "Pin its table instead"],
      };
      if (isPart(member.node)) {
        console_.error(`Pin(): ${member.label} is a part of a drawing, which can't be pinned, so it isn't. Pin its image instead`);
        return;
      }
      if (Object.hasOwn(unpinnable, member.node.localName)) {
        const [kind, instead] = unpinnable[member.node.localName];
        console_.error(`Pin(): ${member.label} is ${kind}, which can't be pinned, so it isn't. ${instead}`);
        return;
      }
      const trigger = triggerFor(member, i);
      const ends = trigger && endsOf(trigger);
      if (!ends) {
        return;
      }
      // site.css makes a pinned element contain its children's margins. GSAP fixes its height,
      // so margins that collapsed through it would otherwise be lost, moving what follows.
      // Set before GSAP measures it, and before a drop zone copies its size.
      member.node.setAttribute(PINNED, "");
      ends.end.drop?.size();
      // A pin with a drop zone takes no space in its own place, only in the drop zone.
      if (ends.end.drop) {
        new Closer(member.node);
      }
      const quiet = { enter() {}, leave() {}, progress() {} };
      // The label names the pin's markers with ?scrolldebug. GSAP also puts it in a class name
      // on its pin wrapper, and class names can't contain spaces.
      const label = `Pin ${member.label}`.replaceAll(/\s+/g, "-");
      watch(label, ends, quiet, warnerOf(trigger), {
        pin: member.node,
        pinSpacing: false,
      });
    });
    return this;
  }

  // Changes properties of each member in step with scrolling through its range: each property
  // has its first value at the start, its second at the end, and moves evenly between them.
  // Before the range it keeps its first value, and after it, its second. The page's stylesheet
  // decides how things look; this only moves them:
  //
  //   Page.Section("Kidney Scene").Animate({
  //     start: "etop vbottom",
  //     end: "ebottom vtop",
  //     backgroundY: ["0%", "100%"],
  //   });
  //
  // The range is { start, end } as for Log(), with each member as the default anchor, or
  // { trigger } with a trigger made by Page.Trigger(), shared by every member. Every other
  // option is a property, from PROPERTIES.
  Animate(options = {}) {
    const who = "Animate()";
    if (
      options === null ||
      typeof options !== "object" ||
      options instanceof Collection ||
      options instanceof Trigger
    ) {
      console_.error(
        `${who}: takes options such as { start, end, backgroundY: ["0%", "100%"] }, ` +
          `or { trigger, backgroundY: ["0%", "100%"] }, so nothing is animated`
      );
      return this;
    }
    const properties = parseProperties(who, options);
    if (properties.length === 0) {
      // A property that was given but couldn't be used has been reported already.
      if (Object.keys(options).every((key) => RANGE_KEYS.includes(key))) {
        console_.error(`${who}: no properties to animate, such as backgroundY: ["0%", "100%"]`);
      }
      return this;
    }

    // Makes the trigger for the member at an index, or returns null if there is none.
    let triggerFor;
    if (options.trigger !== undefined) {
      if (!(options.trigger instanceof Trigger)) {
        console_.error(`${who}: trigger must be made by Page.Trigger(), so nothing is animated`);
        return this;
      }
      if (options.start !== undefined || options.end !== undefined) {
        console_.error(
          `${who}: takes trigger, or start and end, not both. The trigger sets the range, ` +
            `so start and end are ignored`
        );
      }
      if (this.#members.length === 0) {
        console_.log("Animate: nothing to animate");
      }
      triggerFor = () => options.trigger;
    } else {
      const triggers = this.#triggers("Animate", { start: options.start, end: options.end });
      triggerFor = (member, i) => triggers[i] ?? null;
    }

    this.#members.forEach((member, i) => {
      if (isPart(member.node)) {
        console_.error(
          `${who}: ${member.label} is a part of a drawing, and Animate() has no properties for ` +
            `drawing parts yet, so it isn't animated`
        );
        return;
      }
      const done = animated.get(member.node) ?? new Set();
      const fresh = properties.filter((property) => {
        if (done.has(property.name)) {
          console_.error(
            `${who}: ${member.label} already animates ${property.name}, and each property can ` +
              `be animated once, so this one is ignored`
          );
          return false;
        }
        return true;
      });
      const trigger = triggerFor(member, i);
      const ends = trigger && endsOf(trigger);
      if (fresh.length === 0 || !ends) {
        return;
      }
      for (const property of fresh) {
        done.add(property.name);
      }
      animated.set(member.node, done);

      // A paused tween, moved to the reader's progress through the range. It never leaves this
      // module. fromTo applies the first values at once, so they hold before the range starts.
      const from = {};
      // GSAP rounds pixel values to whole pixels unless told not to, which moves a slow
      // background in visible steps.
      const to = { ease: "none", paused: true, autoRound: false };
      for (const property of fresh) {
        from[property.css] = property.from;
        to[property.css] = property.to;
      }
      const tween = gsap.fromTo(member.node, from, to);
      watch(
        `Animate ${member.label}`,
        ends,
        { enter() {}, leave() {}, progress: (value) => tween.progress(value) },
        warnerOf(trigger)
      );
    });
    return this;
  }

  // Gives each member a named state while the reader is in its range, and takes it away before
  // and after, scrolling either way. The page's stylesheet decides how the state looks; this
  // only says when it applies:
  //
  //   table.Element({ type: "row", index: 1 }).Class("highlight", { start, end });
  //
  // and in the page's Sass, @include state("highlight") { background: var(--field); }.
  //
  // The range is a trigger made by Page.Trigger(), shared by every member, or { start, end }
  // as for Log(), with each member as the default anchor. The name is one CSS identifier. It
  // is kept apart from class names, so it never clashes with the site's own. Ranges with the
  // same name on one element may overlap: the state stays while any of them is active.
  Class(name, options = {}) {
    const who = "Class()";
    if (typeof name !== "string" || !STATE_NAME.test(name)) {
      console_.error(
        `${who}: the name must be one word of letters, digits, hyphens or underscores, not ` +
          `starting with a digit, such as Class("highlight", { start, end }), not ` +
          `${String(JSON.stringify(name))}, so nothing changes`
      );
      return this;
    }
    let triggerFor;
    if (options instanceof Trigger) {
      if (this.#members.length === 0) {
        console_.log("Class: nothing to give a state");
      }
      triggerFor = () => options;
    } else {
      const triggers = this.#triggers("Class", options, "give a state");
      triggerFor = (member, i) => triggers[i] ?? null;
    }
    this.#members.forEach((member, i) => {
      const trigger = triggerFor(member, i);
      const ends = trigger && endsOf(trigger);
      if (!ends) {
        return;
      }
      const node = member.node;
      watch(
        `Class ${name} ${member.label}`,
        ends,
        {
          enter: () => holdState(node, name),
          leave: () => releaseState(node, name),
          progress() {},
        },
        warnerOf(trigger)
      );
    });
    return this;
  }

  // Writes each member's progress through its trigger to the console. See Trigger.Log().
  Log(options = {}) {
    for (const trigger of this.#triggers("Log", options)) {
      trigger.Log();
    }
    return this;
  }
}

// Finds everything in the named style. With a scope, keeps only what lies inside one of
// the scope's members; without one, searches the whole lesson.
function find(method, name, sections, scope) {
  if (typeof name !== "string") {
    const typed = method === "Element" ? `, or { type, index }, such as Element({ type: "table", index: 0 })` : "";
    console_.error(`${method}() needs a Word style name, such as ${method}("Key Point")${typed}`);
    return new Collection([]);
  }
  let members = membersNamed(name, sections);
  if (scope) {
    members = members.filter((candidate) =>
      scope.some((member) => member.contains(candidate.node))
    );
  }
  return new Collection(members);
}

// Reports arguments given to a lookup that takes none, such as SectionAfter(2).
function noArguments(method, args) {
  if (args.length > 0) {
    const given = args.map((arg) => String(JSON.stringify(arg))).join(", ");
    console_.warn(`${method}() takes nothing yet, so ${given} is ignored`);
  }
}

// The section after or before each member, for SectionAfter() and SectionBefore(). Members
// that aren't sections are reported and give nothing. Finding no section is quiet, as for any
// chained lookup.
function neighbours(method, place, members, args) {
  noArguments(method, args);
  const others = members.filter((member) => !isLessonSection(member.node));
  if (others.length > 0) {
    const labels = others.map((member) => member.label).join(", ");
    const verb = others.length === 1 ? "isn't a section" : "aren't sections";
    console_.error(`${method}(): ${labels} ${verb}, so nothing is found ${place} ${others.length === 1 ? "it" : "them"}`);
  }
  const step = place === "after" ? "nextElementSibling" : "previousElementSibling";
  const found = [];
  for (const member of members) {
    if (!isLessonSection(member.node)) {
      continue;
    }
    let node = member.node[step];
    while (node && !isLessonSection(node)) {
      node = node[step];
    }
    if (node) {
      found.push(reachedMember(node, `section ${place} ${member.label}`));
    }
  }
  return new Collection(found);
}

// The first or last Heading 1 section of the lesson, for Page.FirstSection() and
// Page.LastSection(). Warns if the lesson has none, as other lookups from Page do.
function endSection(method, which, args) {
  noArguments(method, args);
  const sections = [...document.querySelectorAll("main > section")].filter(isLessonSection);
  const node = which === "first" ? sections[0] : sections.at(-1);
  if (!node) {
    console_.warn(`Page.${method}() found nothing. This page has no Heading 1 sections.`);
    return new Collection([]);
  }
  return new Collection([reachedMember(node, `${which} section`)]);
}

// Lookups from Page search the whole lesson. If they find nothing, the style name is
// probably mistyped, so they warn and list the names that do exist. Lookups chained from a
// collection stay quiet, because finding nothing inside a section can be intended.
function lookup(method, name, sections) {
  const found = find(method, name, sections, null);
  if (found.length === 0 && typeof name === "string") {
    const names = styleNames(sections);
    console_.warn(
      `Page.${method}(${JSON.stringify(name)}) found nothing. ` +
        (names.length
          ? `Styles on this page: ${names.map((n) => JSON.stringify(n)).join(", ")}`
          : `This page has no ${sections ? "heading styles" : "styles"} to find.`)
    );
  }
  return found;
}

// A trigger with an anchor on each end. Triggers are numbered in the order the script makes
// them, as in "Trigger #1", to name them in messages.
function makeTrigger(options) {
  const label = `Trigger #${++triggerCount}`;
  return new Trigger(label, parseEnds(label, options, true));
}

window.Page = Object.freeze({
  Element: (name) => (isOptions(name) ? pageTyped(name) : lookup("Element", name, false)),
  Section: (name) => lookup("Section", name, true),
  FirstSection: (...args) => endSection("FirstSection", "first", args),
  LastSection: (...args) => endSection("LastSection", "last", args),
  Trigger: makeTrigger,
});
