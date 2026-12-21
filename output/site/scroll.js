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
// names the image has, because part names are easy to mistype. Parts work with Log(), Class(),
// Animate() and as trigger anchors, but can't be pinned.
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
// With duration instead of end, the change plays over time once the reader scrolls past the
// start, and plays back once they scroll back a little way past it:
//
//   square.Animate({ start, duration: "1.5s", ease: "in-out", rotation: [0, 360] });
//
// Parts of drawings have their own properties: draw, opacity, x, y, rotation and scale, in the
// drawing's own units, follow, which moves a part along another part's line, and pointAt, which
// turns it to face another part. Each Animate() call adds a layer: moves add up, and follow,
// pointAt, opacity, draw and backgrounds set their quantity once started, so steps stack in the
// order the script gives them:
//
//   arrow.Animate({ start, end, follow: { path: drawing.Part("curve"), startOnPath: true } });
//   arrow.Animate({ start: later, duration: "0.8s", pointAt: drawing.Part("peak") });
//
// Other elements of the lesson, such as paragraphs, lists, tables and images, fade, move, turn
// and scale too, with x and y as CSS lengths. An image moves as its picture and fades as a
// whole. Sections, table rows and character styles can fade but not move:
//
//   apple.Animate({ start, duration: "0.8s", opacity: [0, 1], x: ["-150%", "0%"] });
//   apple.Animate({ start, end, rotation: [0, 20], scale: [1, 1.3] });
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

import { claimReporter } from "./console.js";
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

// Writes to the console with a prefix, so messages from the runtime are easy to spot. Errors
// and warnings also go to the message console on the page (console.js), when it is on; Log()'s
// tracing stays in the browser's console only.
const reporter = claimReporter();
const console_ = {
  log: (...args) => console.log("[Page]", ...args),
  warn: (...args) => {
    console.warn("[Page]", ...args);
    reporter?.warn(...args);
  },
  error: (...args) => {
    console.error("[Page]", ...args);
    reporter?.error(...args);
  },
};

// A section of the lesson: a heading and what follows it, up to the next heading of the same
// or a higher level. Pandoc marks each with its level, as in level2. The title page and the
// notes at the end are sections in the markup too, but not the lesson's.
function isLessonSection(node) {
  return node.localName === "section" && [...node.classList].some((name) => /^level\d+$/.test(name));
}

// Every element of the lesson in a Word style, in document order. Sections are listed
// separately from the elements inside them. Only <main> is searched, so nothing the site adds
// around a lesson, such as the page menu, can be found by its script.
function styledNodes(sections) {
  return [...document.querySelectorAll(`main [${STYLE}]`)].filter(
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
        // Named as the build's warning names it, media/image4.svg, so the two can be matched.
        const why = /\.svg$/i.test(src)
          ? `is ${src.replace(/^\.\//, "")}, an SVG the build couldn't inline; see the build's warnings`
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
  //
  // Both places are measured from the top of the page, not of the screen. On a page opened or
  // reloaded partway down, the browser scrolls to keep the text still on the screen as the pin
  // goes, so on the screen nothing would seem to move, and the pin's place would stay open.
  #size() {
    const next = followingBox(this.#node);
    if (!next) {
      this.#node.style.marginTop = `-${this.#pin.offsetHeight}px`;
      return;
    }
    this.#node.style.marginTop = "0px";
    const height = this.#pin.getBoundingClientRect().height;
    const withPin = topInPage(next);
    const pinDisplay = this.#pin.style.display;
    this.#pin.style.display = "none";
    this.#node.style.display = "none";
    const withoutPin = topInPage(next);
    this.#pin.style.display = pinDisplay;
    this.#node.style.display = "";
    const margins = withPin - withoutPin - height;
    this.#node.style.marginTop = `-${this.#pin.offsetHeight + margins}px`;
  }
}

// How far the node's top is below the top of the page, wherever the page is scrolled.
function topInPage(node) {
  return node.getBoundingClientRect().top + scrollY;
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

// The properties Animate() can change on sections and other elements of the lesson. The names
// are the runtime's own, not CSS's. Each takes [from, to], two strings in one of the listed
// units, and sets its quantity outright, as an absolute layer, once started.
const PROPERTIES = Object.freeze({
  backgroundX: { css: "backgroundPositionX", units: ["%", "px"] },
  backgroundY: { css: "backgroundPositionY", units: ["%", "px"] },
});

// The properties Animate() can change on parts of a drawing, found with Part(). Each sets one
// of a part's quantities (two for follow with orient). A relative property adds to its
// quantity; an absolute one sets it outright. Values are numbers in the drawing's own units,
// those of its viewBox. range, if given, limits pairs of numbers. See "Layers" below.
const DRAWING_PROPERTIES = Object.freeze({
  draw: { quantity: "draw", absolute: true, example: "draw: [0, 1]", range: [0, 1] },
  opacity: { quantity: "opacity", absolute: true, example: "opacity: [0, 1]", range: [0, 1] },
  x: { quantity: "position", absolute: false, example: "x: [0, 20]" },
  y: { quantity: "position", absolute: false, example: "y: [0, 20]" },
  rotation: { quantity: "rotation", absolute: false, example: "rotation: [0, 90]" },
  scale: { quantity: "scale", absolute: false, example: "scale: [1, 1.5]" },
  follow: { quantity: "position", absolute: true, example: 'follow: { path: drawing.Part("curve") }' },
  pointAt: { quantity: "rotation", absolute: true, example: 'pointAt: drawing.Part("peak")' },
});

// The properties Animate() can change on elements of the lesson that aren't parts of drawings,
// besides their backgrounds: the same names as on parts, with the same layers, but x and y
// are CSS lengths, and the element moves as a CSS box. moves marks the properties that move
// it, which some elements refuse (see fixedReason()).
const LENGTH_UNITS = ["px", "rem", "%"];
const ELEMENT_PROPERTIES = Object.freeze({
  opacity: { quantity: "opacity", absolute: true, example: "opacity: [0, 1]", range: [0, 1] },
  x: { quantity: "position", absolute: false, example: 'x: ["-100%", "0%"]', moves: true, lengths: true },
  y: { quantity: "position", absolute: false, example: 'y: ["2rem", "0rem"]', moves: true, lengths: true },
  rotation: { quantity: "rotation", absolute: false, example: "rotation: [0, 20]", moves: true },
  scale: { quantity: "scale", absolute: false, example: "scale: [1, 1.3]", moves: true },
});

// Why each property only for parts of drawings means nothing on other elements.
const DRAWING_ONLY = Object.freeze({
  draw: "draw traces the stroke of a part of a drawing",
  follow: "follow moves a part of a drawing along a line in the same drawing",
  pointAt: "pointAt turns a part of a drawing to face another part or a point in it",
});

// Options of Animate() that set its range or its timing. Every other option is a property.
const RANGE_KEYS = ["start", "end", "trigger", "duration", "ease"];

const VALUE = /^(-?\d+(?:\.\d+)?)([a-z%]*)$/;

// A time-driven animation's duration, such as "1.5s" or "800ms".
const DURATION = /^(\d+(?:\.\d+)?|\.\d+)(s|ms)$/;

// Eases for time-driven animations: the runtime's own names, mapped to GSAP's privately.
const EASES = Object.freeze({
  linear: "none",
  in: "power2.in",
  out: "power2.out",
  "in-out": "power2.inOut",
});
const DEFAULT_EASE = "in-out";

// Reads Animate()'s timing. Returns { timed: false } for an animation that follows scrolling,
// { timed: true, seconds, ease } for one that plays over time once its start is crossed, or
// null if the animation can't be used at all.
function parseTiming(who, options) {
  if (options.duration === undefined) {
    if (options.ease !== undefined) {
      console_.error(
        `${who}: ease works only with duration, for animations that play over time. An ` +
          `animation that follows scrolling moves evenly, so ease is ignored`
      );
    }
    return { timed: false };
  }
  const match = typeof options.duration === "string" ? DURATION.exec(options.duration.trim()) : null;
  const amount = match ? Number(match[1]) : 0;
  if (!match || amount <= 0) {
    console_.error(
      `${who}: duration must be a time above zero, in s or ms, as a string, such as "1.5s" or ` +
        `"800ms", not ${String(JSON.stringify(options.duration))}, so nothing is animated`
    );
    return null;
  }
  if (options.end !== undefined) {
    console_.error(
      `${who}: takes end or duration, not both. With end, it follows scrolling to the end; ` +
        `with duration, it plays over time from the start. So nothing is animated`
    );
    return null;
  }
  let ease = options.ease ?? DEFAULT_EASE;
  if (!Object.hasOwn(EASES, ease)) {
    console_.error(
      `${who}: unknown ease ${String(JSON.stringify(ease))}; using ${JSON.stringify(DEFAULT_EASE)}. ` +
        `Eases: ${Object.keys(EASES).join(", ")}`
    );
    ease = DEFAULT_EASE;
  }
  return { timed: true, seconds: match[2] === "ms" ? amount / 1000 : amount, ease };
}

// True for a plain options object, not a lookup, trigger, array or null.
function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !(value instanceof Collection) &&
    !(value instanceof Trigger)
  );
}

// Reads [from, to] as two numbers. Returns [from, to], or null after an error. example shows a
// good value in the message; range, if given, limits both numbers. forParts says whether the
// property is for parts of drawings, whose messages explain the drawing's units.
function parsePair(who, name, value, example, range, forParts = true) {
  if (!Array.isArray(value) || value.length !== 2) {
    console_.error(`${who}: ${name} takes [from, to], such as ${example}, so it is ignored`);
    return null;
  }
  if (value.some((v) => typeof v === "string")) {
    const why = !forParts
      ? ""
      : name === "x" || name === "y"
        ? `. Drawings use their own units, those of their viewBox, not px or %. Elements of the ` +
          `lesson that aren't parts of drawings take lengths, such as x: ["-100%", "0%"]`
        : `. Drawings use their own units, those of their viewBox, not px or %`;
    console_.error(`${who}: ${name} takes plain numbers, such as ${example}${why}, so it is ignored`);
    return null;
  }
  if (!value.every((v) => typeof v === "number" && Number.isFinite(v))) {
    console_.error(`${who}: ${name} takes two numbers, such as ${example}, so it is ignored`);
    return null;
  }
  if (range && !value.every((v) => v >= range[0] && v <= range[1])) {
    console_.error(
      `${who}: ${name} values must be from ${range[0]} to ${range[1]}, such as ${example}, so it ` +
        `is ignored`
    );
    return null;
  }
  return [value[0], value[1]];
}

// Reads a lookup that must have found exactly one part of a drawing. Returns its member, or null
// after an error. what names it in messages, such as "follow's path".
function singlePart(who, name, what, value) {
  const member = single(who, what, value, `${name} is ignored`);
  if (member && !isPart(member.node)) {
    console_.error(
      `${who}: ${what} must be a part of a drawing, found with Part(), but ${member.label} ` +
        `isn't, so ${name} is ignored`
    );
    return null;
  }
  return member;
}

// True for a part with a length along its outline, which can be drawn or followed.
function hasLength(node) {
  return node instanceof SVGGeometryElement && node.getTotalLength() > 0;
}

const FOLLOW_KEYS = ["path", "along", "orient", "startOnPath"];

// Reads follow: { path, along, orient, startOnPath }. Returns
//
//   { path, along: [from, to], orient: null or degrees, startOnPath }
//
// with path a member, or null after an error. What depends on the part that follows is
// checked by layerFor().
function parseFollow(who, value) {
  const example = '{ path: drawing.Part("curve"), along: [0, 1] }';
  if (!isPlainObject(value)) {
    console_.error(`${who}: follow takes options such as ${example}, so it is ignored`);
    return null;
  }
  for (const key of Object.keys(value)) {
    if (!FOLLOW_KEYS.includes(key)) {
      console_.warn(`${who}: unknown option ${JSON.stringify(key)} in follow, ignored. Options: ${FOLLOW_KEYS.join(", ")}`);
    }
  }
  if (!(value.path instanceof Collection)) {
    console_.error(
      `${who}: follow needs a path, a lookup of one part of the same drawing, such as ` +
        `${example}, so it is ignored`
    );
    return null;
  }
  const path = singlePart(who, "follow", "follow's path", value.path);
  if (!path) {
    return null;
  }
  if (!hasLength(path.node)) {
    console_.error(
      `${who}: follow's path must be a shape with a length, such as a path, line or rect, ` +
        `but ${path.label} has none, so follow is ignored`
    );
    return null;
  }
  const along = value.along === undefined ? [0, 1] : parsePair(who, "follow's along", value.along, "along: [0, 0.4]", [0, 1]);
  if (!along) {
    return null;
  }
  let orient = null;
  if (value.orient === true) {
    orient = 0;
  } else if (typeof value.orient === "number" && Number.isFinite(value.orient)) {
    orient = value.orient;
  } else if (value.orient !== undefined && value.orient !== false) {
    console_.error(
      `${who}: follow's orient takes true, or a number of degrees for a part drawn facing ` +
        `another way than right, such as orient: 90, so follow is ignored`
    );
    return null;
  }
  if (value.startOnPath !== undefined && typeof value.startOnPath !== "boolean") {
    console_.error(`${who}: follow's startOnPath takes true or false, so follow is ignored`);
    return null;
  }
  return { path, along, orient, startOnPath: value.startOnPath === true };
}

// Reads pointAt: a lookup of one part, [x, y] in the drawing's units, or { target, offset }.
// Returns { target: member or null, point: [x, y] or null, offset: degrees }, or null after
// an error. What depends on the part that points is checked by layerFor().
function parsePointAt(who, value) {
  const example = 'pointAt: drawing.Part("peak"), pointAt: [60, 20] or pointAt: { target, offset: 90 }';
  let target = value;
  let offset = 0;
  if (isPlainObject(value)) {
    for (const key of Object.keys(value)) {
      if (key !== "target" && key !== "offset") {
        console_.warn(`${who}: unknown option ${JSON.stringify(key)} in pointAt, ignored. Options: target, offset`);
      }
    }
    target = value.target;
    if (value.offset !== undefined) {
      if (typeof value.offset !== "number" || !Number.isFinite(value.offset)) {
        console_.error(`${who}: pointAt's offset takes a number of degrees, such as offset: 90, so pointAt is ignored`);
        return null;
      }
      offset = value.offset;
    }
  }
  if (target instanceof Collection) {
    const member = singlePart(who, "pointAt", "pointAt's target", target);
    return member ? { target: member, point: null, offset } : null;
  }
  if (Array.isArray(target)) {
    const point = parsePair(who, "pointAt's point", target, "pointAt: [60, 20]");
    return point ? { target: null, point, offset } : null;
  }
  console_.error(`${who}: pointAt takes a part or a point, such as ${example}, so it is ignored`);
  return null;
}

// Reads [from, to] as two strings, each a number with one of units, in the same unit, such as
// ["-100%", "0%"]. Returns { value: [from, to], unit }, or null after an error. lengths marks x
// and y, whose bare numbers have their own message, since parts of drawings take them.
function parseUnits(who, name, value, example, units, lengths = false) {
  if (!Array.isArray(value) || value.length !== 2) {
    console_.error(`${who}: ${name} takes [from, to], such as ${example}, so it is ignored`);
    return null;
  }
  if (lengths && value.some((v) => typeof v === "number")) {
    console_.error(
      `${who}: ${name} takes lengths with units, ${units.join(", ")}, as strings, such as ` +
        `${example}. Only parts of drawings take plain numbers, in the drawing's units, so it ` +
        `is ignored`
    );
    return null;
  }
  const parsed = value.map((v) => (typeof v === "string" ? VALUE.exec(v.trim()) : null));
  const bad = parsed.findIndex((match) => !match || !units.includes(match[2]));
  if (bad !== -1) {
    console_.error(
      `${who}: ${name} value ${String(JSON.stringify(value[bad]))} must be a number with a unit, ` +
        `${units.join(" or ")}, as a string, such as ${example}, so it is ignored`
    );
    return null;
  }
  const [from, to] = parsed;
  if (from[2] !== to[2]) {
    console_.error(
      `${who}: ${name} values ${JSON.stringify(value[0])} and ${JSON.stringify(value[1])} ` +
        `must use the same unit, so it is ignored`
    );
    return null;
  }
  return { value: [Number(from[1]), Number(to[1])], unit: from[2] };
}

// Reads one property for parts of drawings. Returns its layer's spec, or null after an error.
function parseForParts(who, name, value) {
  const { quantity, absolute, example, range } = DRAWING_PROPERTIES[name];
  const spec =
    name === "follow"
      ? parseFollow(who, value)
      : name === "pointAt"
        ? parsePointAt(who, value)
        : parsePair(who, name, value, example, range);
  return spec ? { name, quantity, absolute, value: spec } : null;
}

// Reads one property for other elements of the lesson. Returns its layer's spec, or null after
// an error.
function parseForElements(who, name, value) {
  if (Object.hasOwn(PROPERTIES, name)) {
    const { units } = PROPERTIES[name];
    const parsed = parseUnits(who, name, value, `${name}: ["0${units[0]}", "100${units[0]}"]`, units);
    return parsed && { name, quantity: name, absolute: true, moves: false, ...parsed };
  }
  const { quantity, absolute, example, range, moves = false, lengths = false } = ELEMENT_PROPERTIES[name];
  if (lengths) {
    const parsed = parseUnits(who, name, value, example, LENGTH_UNITS, true);
    return parsed && { name, quantity, absolute, moves, ...parsed };
  }
  const pair = parsePair(who, name, value, example, range, false);
  return pair && { name, quantity, absolute, moves, value: pair };
}

// Reads Animate()'s properties, for each kind of member the collection holds: parts of drawings
// if parts is true, other elements of the lesson if elements is true. Returns
//
//   { forParts: [spec], forElements: [spec], notForParts: [name], notForElements: [name] }
//
// where each spec is { name, quantity, absolute, value, ... }, with values rebuilt as numbers,
// so nothing from the page is written to it unchecked. A property that can't be used is
// reported and left out. Properties that suit only the other kind are listed by name, for
// Animate() to report on each member.
function parseProperties(who, options, { parts, elements }) {
  const result = { forParts: [], forElements: [], notForParts: [], notForElements: [] };
  const known = [
    ...new Set([
      ...Object.keys(PROPERTIES),
      ...Object.keys(DRAWING_PROPERTIES),
      ...Object.keys(ELEMENT_PROPERTIES),
    ]),
  ];
  for (const [name, value] of Object.entries(options)) {
    if (RANGE_KEYS.includes(name)) {
      continue;
    }
    if (!known.includes(name)) {
      console_.error(`${who}: unknown property ${JSON.stringify(name)}, ignored. Properties: ${known.join(", ")}`);
      continue;
    }
    if (parts) {
      if (Object.hasOwn(DRAWING_PROPERTIES, name)) {
        const spec = parseForParts(who, name, value);
        if (spec) {
          result.forParts.push(spec);
        }
      } else {
        result.notForParts.push(name);
      }
    }
    if (elements) {
      if (Object.hasOwn(PROPERTIES, name) || Object.hasOwn(ELEMENT_PROPERTIES, name)) {
        const spec = parseForElements(who, name, value);
        if (spec) {
          result.forElements.push(spec);
        }
      } else {
        result.notForElements.push(name);
      }
    }
  }
  return result;
}

// Layers
//
// Each Animate() call adds one layer per property to each member, kept in the order the script
// made them. Layers compose rather than fight: a relative layer (x, y, rotation, scale) adds to
// its quantity, and an absolute one (follow, pointAt, opacity, draw, backgroundX, backgroundY)
// sets it outright once its range has started. See "How layers compose" in
// specs/svg-animation.md.

// Every animated element's motion, by node. Made when the element's first layer is added.
const motions = new WeakMap();

// The quantities a layer sets or adds to. follow with orient sets rotation as well.
function quantitiesOf(layer) {
  if (layer.name === "follow" && layer.value.orient !== null) {
    return ["position", "rotation"];
  }
  return [layer.quantity];
}

// A layer's value at its progress, for layers whose value is [from, to].
function valueOf(layer) {
  const [from, to] = layer.value;
  return from + (to - from) * layer.progress;
}

// Rounds a number for an attribute, so the markup stays readable.
function round(value) {
  return Number(value.toFixed(4)) || 0;
}

// The transform its author gave an element, as a matrix. For a part the runtime animates, the
// one it had before the runtime wrote its own.
function authorMatrix(node) {
  const motion = motions.get(node);
  if (motion instanceof PartMotion) {
    return motion.author;
  }
  const consolidated = node.transform?.baseVal.consolidate();
  return consolidated ? DOMMatrix.fromMatrix(consolidated.matrix) : new DOMMatrix();
}

// Motions waiting to be drawn again, all at once after the current batch of scroll updates.
const dirty = new Set();
let flushQueued = false;

// How many redraws one flush may make before the runtime gives up. Pointers aimed at each other
// settle at once, since a turn about a part's centre doesn't move it, so this is a safety net.
const MOST_REDRAWS = 1000;

// Draws every waiting motion. Drawing one may put others back on the list, such as a part
// pointing at one that moved, so the list is read until it is empty.
function flushMotions() {
  flushQueued = false;
  let redraws = 0;
  while (dirty.size > 0) {
    const [motion] = dirty;
    dirty.delete(motion);
    // A mistake in the runtime drawing one element mustn't stop the others being drawn.
    try {
      motion.render();
    } catch (error) {
      console_.error(`Animate(): drawing ${motion.label} failed, so it may be out of place:`, error);
    }
    if (++redraws > MOST_REDRAWS) {
      console_.error(`Animate(): parts kept moving each other, so drawing stopped. Check pointAt and follow for a loop`);
      dirty.clear();
    }
  }
}

// Parts with follow or pointAt, which depend on where other parts are.
const trackers = new Set();

// Tells the parts that depend on a node that it moved: those following a path inside it,
// pointing at a part inside it, or inside it themselves.
function moved(node) {
  for (const motion of trackers) {
    if (motion.dependsOn(node)) {
      motion.changed();
    }
  }
}

// From an element's own coordinates to its drawing's units, as it is on screen now, with
// every transform around it, the runtime's included. Both matrices include the page's own
// position and any pin, which cancel out. getScreenCTM() gives the older SVGMatrix, whose
// multiply() takes no DOMMatrix, so both are made DOMMatrix first.
function liveToDrawing(node) {
  const svg = DOMMatrix.fromMatrix(drawingOf(node).getScreenCTM());
  return svg.inverse().multiply(DOMMatrix.fromMatrix(node.getScreenCTM()));
}

// The centre of a part's box, in its drawing's units, where it is now.
function liveCentre(node) {
  const box = node.getBBox();
  const point = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(liveToDrawing(node));
  return [point.x, point.y];
}

// Degrees, clockwise as on screen, of a direction in the drawing's units.
function degrees(x, y) {
  return (Math.atan2(y, x) * 180) / Math.PI;
}

// The turn from one angle to another, the shorter way round, from -180 to 180.
function shortestTurn(from, to) {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

// Where a follow layer puts the part, and which way the path runs there: its point at the
// fraction travelled, in the drawing's units, and the path's direction in degrees. Measured
// on the path as it is now, as drawn.
function pathAt(layer) {
  const path = layer.value.path.node;
  const [from, to] = layer.value.along;
  const length = path.getTotalLength();
  const at = length * (from + (to - from) * layer.progress);
  const matrix = liveToDrawing(path);
  // getPointAtLength() gives the older SVGPoint, which takes no DOMMatrix.
  const pointAt = (length) => DOMPoint.fromPoint(path.getPointAtLength(length)).matrixTransform(matrix);
  const point = pointAt(at);
  // The direction from a little before the point to a little after it, one-sided at the ends.
  const step = Math.min(0.05, length / 10000);
  const before = pointAt(Math.max(0, at - step));
  const after = pointAt(Math.min(length, at + step));
  return { point: [point.x, point.y], direction: degrees(after.x - before.x, after.y - before.y) };
}

// The motion of a member's node, made with Kind for its first layer. It is registered only
// once made, because a part's motion measures the part's own transform as its author gave it.
function motionOf(member, Kind) {
  let motion = motions.get(member.node);
  if (!motion) {
    motion = new Kind(member.node, member.label);
    motions.set(member.node, motion);
    everyMotion.add(motion);
  }
  return motion;
}

// Every motion, so their moves can be taken off while ScrollTrigger measures.
const everyMotion = new Set();

// ScrollTrigger measures anchors with getBoundingClientRect(), which includes transforms. An
// element that moves and is also an anchor would shift its own range as it moved, and feed back
// into it. So the runtime's own moves come off when a measurement starts ("refreshInit", at the
// start of every full refresh) and go back when it ends ("refresh"). Both happen in one
// synchronous refresh, so nothing is painted in between. Fades and backgrounds stay, since they
// don't change anything's place.
ScrollTrigger.addEventListener("refreshInit", () => liftAllMoves(true));
ScrollTrigger.addEventListener("refresh", () => liftAllMoves(false));

// True while the runtime's moves are off the page.
let movesLifted = false;

function liftAllMoves(lift) {
  movesLifted = lift;
  for (const motion of everyMotion) {
    if (lift) {
      motion.liftMoves();
    } else {
      motion.restoreMoves();
    }
  }
}

// Where a node sits without the runtime's moves, on it or anything around it, measured with
// them taken off for a moment and put back before anything is painted.
function restingBox(node) {
  if (movesLifted) {
    return node.getBoundingClientRect();
  }
  liftAllMoves(true);
  const box = node.getBoundingClientRect();
  liftAllMoves(false);
  return box;
}

// Quantities whose first layer's from holds from load, before any of their layers has started.
const HELD_FROM_LOAD = ["opacity", "draw", "backgroundX", "backgroundY"];

// An animated element and its layers: the rules for how layers compose, which are the same
// for every kind of element. A subclass works out what the quantities mean for its kind of
// element and writes them, in render(). It is drawn again only when one of its layers changes,
// or when something it depends on moves.
class Motion {
  constructor(node, label) {
    this.node = node;
    this.label = label;
    this.layers = [];
    // What the runtime last wrote, by property, so it writes only what changes.
    this.written = {};
  }

  // Adds a layer, made by one Animate() call. Before its range, or before it plays, its
  // progress is 0 and it hasn't started.
  add(layer) {
    Object.assign(layer, { progress: 0, started: false });
    this.layers.push(layer);
    this.changed();
  }

  // Moves some of this motion's layers to a progress, from 0 to 1. A layer has started once
  // its progress is above 0, so scrolling back to its start undoes it exactly.
  advance(layers, progress) {
    for (const layer of layers) {
      layer.progress = progress;
      layer.started = progress > 0;
    }
    this.changed();
  }

  // Asks for the element to be drawn again once the current scroll updates are done.
  changed() {
    dirty.add(this);
    if (!flushQueued) {
      flushQueued = true;
      queueMicrotask(flushMotions);
    }
  }

  // Works out each quantity from the layers and writes what changed.
  render() {
    throw new Error("render() belongs to each kind of motion");
  }

  layersFor(quantity) {
    return this.layers.filter((layer) => quantitiesOf(layer).includes(quantity));
  }

  // The layer an absolute quantity starts from before any of its layers has started, or null
  // for the element as it is. opacity, draw and backgrounds start from their first layer's
  // from, so an element to be drawn or faded in is hidden from load, and a background is where
  // it starts. A follow with startOnPath puts the part on its path from load, turned with it if
  // it has orient.
  static #initial(layers) {
    const first = layers.find((layer) => layer.absolute);
    if (!first) {
      return null;
    }
    if (HELD_FROM_LOAD.includes(first.quantity)) {
      return first;
    }
    return first.name === "follow" && first.value.startOnPath ? first : null;
  }

  // The base layer for a quantity, from the first n of its layers, and the relative layers
  // that add to it. The base is the most recently made absolute layer that has started; the
  // relative layers made before it no longer count.
  static stack(layers, n = layers.length) {
    for (let i = n - 1; i >= 0; i--) {
      if (layers[i].absolute && layers[i].started) {
        return { base: layers[i], relative: layers.slice(i + 1, n).filter((layer) => !layer.absolute) };
      }
    }
    const head = layers.slice(0, n);
    return { base: Motion.#initial(head), relative: head.filter((layer) => !layer.absolute) };
  }

  // The base layer an absolute quantity, such as opacity, is set by now, or null for the
  // element as it is.
  baseOf(quantity) {
    return Motion.stack(this.layersFor(quantity)).base;
  }

  // The rotation from the first n rotation layers, in degrees, clockwise. An absolute layer
  // gives its own rotation through aim(), which may turn from the rotation the layers before it
  // give, so that is worked out from them first, when asked for.
  rotation(aiming, layers = this.layersFor("rotation"), n = layers.length) {
    const { base, relative } = Motion.stack(layers, n);
    let rotation = 0;
    if (base) {
      rotation = this.aim(base, aiming, () => this.rotation(aiming, layers, layers.indexOf(base)));
    }
    for (const layer of relative) {
      rotation += valueOf(layer);
    }
    return rotation;
  }

  // Takes the runtime's moves off the element while ScrollTrigger measures, and puts them
  // back, exactly as they were written, when it has finished.
  liftMoves() {
    throw new Error("liftMoves() belongs to each kind of motion");
  }

  restoreMoves() {
    throw new Error("restoreMoves() belongs to each kind of motion");
  }

  // The rotation an absolute rotation layer gives. Only parts of drawings have them.
  aim() {
    throw new Error("aim() belongs to parts of drawings");
  }

  // The scale, from every scale layer: they are all relative, and multiply.
  scale() {
    let scale = 1;
    for (const layer of this.layersFor("scale")) {
      scale *= valueOf(layer);
    }
    return scale;
  }

  // Sets an inline style property on node, only when it changes. "" removes it, which restores
  // what the page's or the drawing's own styles say. Each property is written on one node.
  write(property, value, node = this.node) {
    if ((this.written[property] ?? "") !== value) {
      node.style[property] = value;
      this.written[property] = value;
    }
  }
}

// A part of a drawing. It measures the part as its author drew it, once, before writing
// anything, and is drawn again when a part it follows or points at moves, as well as when its
// layers change. It writes the transform attribute, in the drawing's own units.
class PartMotion extends Motion {
  constructor(node, label) {
    super(node, label);
    this.author = authorMatrix(node);
    this.authorText = node.getAttribute("transform");
    // The part's centre as drawn, in its parent's coordinates: its box is in its own
    // coordinates, before its author's transform.
    const box = node.getBBox();
    const centre = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(this.author);
    this.centre = [centre.x, centre.y];
    // From the parent's coordinates to the drawing's units, through the authors' transforms of
    // every group the part is inside. x and y move in these units. Animating a group moves
    // what's inside it, but never changes the units its parts move in.
    const svg = drawingOf(node);
    let toDrawing = new DOMMatrix();
    for (let el = node.parentElement; el && el !== svg; el = el.parentElement) {
      toDrawing = authorMatrix(el).multiply(toDrawing);
    }
    this.fromDrawing = toDrawing.inverse();
    // The nodes this part's follow and pointAt layers depend on.
    this.depends = new Set();
    this.length = null;
  }

  add(layer) {
    const other = layer.name === "follow" ? layer.value.path : layer.name === "pointAt" ? layer.value.target : null;
    if (other) {
      this.depends.add(other.node);
      trackers.add(this);
    }
    super.add(layer);
  }

  // True if this part must be drawn again when node moves.
  dependsOn(node) {
    for (const other of this.depends) {
      if (node.contains(other)) {
        return true;
      }
    }
    return node !== this.node && node.contains(this.node);
  }

  liftMoves() {
    this.#setTransform(this.authorText);
  }

  restoreMoves() {
    this.#setTransform(this.written.transform ?? this.authorText);
  }

  // Sets the transform attribute, or removes it for null.
  #setTransform(text) {
    if (text === null) {
      this.node.removeAttribute("transform");
    } else {
      this.node.setAttribute("transform", text);
    }
  }

  render() {
    const live = liveToDrawing(this.node.parentElement);
    const [cx, cy] = this.centre;

    // Position, as a move in the parent's coordinates. A follow puts the centre on its path,
    // wherever the groups around the part now are. x and y add moves in the drawing's units.
    let tx = 0;
    let ty = 0;
    const position = Motion.stack(this.layersFor("position"));
    if (position.base) {
      const [px, py] = pathAt(position.base).point;
      const there = new DOMPoint(px, py).matrixTransform(live.inverse());
      tx = there.x - cx;
      ty = there.y - cy;
    }
    for (const layer of position.relative) {
      const [dx, dy] = layer.name === "x" ? [valueOf(layer), 0] : [0, valueOf(layer)];
      tx += this.fromDrawing.a * dx + this.fromDrawing.c * dy;
      ty += this.fromDrawing.b * dx + this.fromDrawing.d * dy;
    }

    // Rotation in degrees, clockwise, about the part's centre at its new place. Pointing works
    // from where the centre now is, and which way the part faces as drawn, both as on screen.
    const centre = new DOMPoint(cx + tx, cy + ty).matrixTransform(live);
    const facing = live.multiply(this.author);
    const aiming = { centre: [centre.x, centre.y], facing: degrees(facing.a, facing.b) };
    this.#writeTransform(tx, ty, this.rotation(aiming), this.scale());

    const opacity = this.baseOf("opacity");
    this.write("opacity", opacity ? String(round(valueOf(opacity))) : "");
    const draw = this.baseOf("draw");
    this.#writeDraw(draw ? valueOf(draw) : null);
  }

  // The rotation an absolute rotation layer gives: along its path for a follow with orient, or
  // towards its target for a pointAt, turning from before() over its range. Forward is the
  // part's own +x direction as drawn, turned by orient or offset.
  aim(layer, aiming, before) {
    if (layer.name === "follow") {
      return pathAt(layer).direction + layer.value.orient - aiming.facing;
    }
    const { target, point, offset } = layer.value;
    const [x, y] = target ? liveCentre(target.node) : point;
    const towards = degrees(x - aiming.centre[0], y - aiming.centre[1]) + offset - aiming.facing;
    if (layer.progress >= 1) {
      return towards;
    }
    const from = before();
    return from + shortestTurn(from, towards) * layer.progress;
  }

  // Puts the runtime's transform in front of the author's, in the transform attribute: the
  // move, then turning and scaling about the part's centre at its new place, then the author's
  // own transform. A CSS transform would replace the attribute, so it isn't used.
  #writeTransform(tx, ty, rotation, scale) {
    let text = this.authorText;
    if (round(tx) !== 0 || round(ty) !== 0 || round(rotation) !== 0 || round(scale) !== 1) {
      const [cx, cy] = this.centre;
      const own =
        `translate(${round(cx + tx)} ${round(cy + ty)}) rotate(${round(rotation)}) ` +
        `scale(${round(scale)}) translate(${round(-cx)} ${round(-cy)})`;
      text = text ? `${own} ${text}` : own;
    }
    if (text !== (this.written.transform ?? this.authorText)) {
      this.#setTransform(text);
      this.written.transform = text;
      moved(this.node);
    }
  }

  // Shows the fraction of the stroke drawn, from its start, with a dash as long as the drawn
  // part and a gap longer than the rest. null leaves the stroke as drawn. At 0 the stroke is
  // hidden, since a dash of no length still shows its line caps.
  #writeDraw(fraction) {
    if (fraction === null || fraction >= 1) {
      this.write("strokeDasharray", "");
      this.write("strokeOpacity", "");
      return;
    }
    // A pathLength attribute rescales dashes to the length its author gave.
    this.length ??= this.node.hasAttribute("pathLength")
      ? Number(this.node.getAttribute("pathLength"))
      : this.node.getTotalLength();
    const length = this.length;
    this.write("strokeDasharray", `${round(fraction * length)} ${round(length + 1)}`);
    this.write("strokeOpacity", fraction <= 0 ? "0" : "");
  }
}

// Why an element of the lesson can't move, or null if it can. Any element can fade, and any
// can have its background moved.
function fixedReason(node) {
  if (node.localName === "section") {
    return (
      "is a section, which can't move, since moving a full-width section fights the page's " +
      "layout and its background. It can fade, with opacity, and its background can move"
    );
  }
  if (node.localName === "tr") {
    return (
      "is a table row, which can't move, since rows don't move reliably in every browser. It " +
      "can fade, with opacity"
    );
  }
  if (node.localName === "span") {
    return (
      "is text in a character style, which can't move without changing how its lines wrap. It " +
      "can fade, with opacity"
    );
  }
  return null;
}

// The CSS properties that move an element of the lesson.
const MOVES = ["translate", "rotate", "scale"];

// The order units are written in a translate, so the same values always give the same text.
const UNIT_ORDER = ["%", "rem", "px"];

// A sum of lengths by unit, as CSS: one length, a calc() of several, or 0px for none.
function lengthText(sums) {
  const terms = UNIT_ORDER.filter((unit) => round(sums[unit] ?? 0) !== 0).map(
    (unit) => `${round(sums[unit])}${unit}`
  );
  if (terms.length === 0) {
    return "0px";
  }
  return terms.length === 1 ? terms[0] : `calc(${terms.join(" + ")})`;
}

// An element of the lesson that isn't a part of a drawing, such as a section, a paragraph or an
// image. It moves through CSS's separate translate, rotate and scale properties, inline, which
// combine with any transform the page's CSS or a pin gives it, rather than replacing it. CSS
// applies them in that order, about the element's transform-origin, the centre unless the
// page's CSS says otherwise. They are removed when they return to rest, because even a move of
// nothing changes how the page stacks and breaks pinning inside the element. opacity and the
// background's position are absolute, so they keep the author's value, and an element never
// snaps back to its stylesheet's value at the end of a fade.
//
// For an image, the picture itself moves, not its block, so the block keeps its place, and a
// held pin's paper behind it stays put. Fading and backgrounds act on the whole block: the
// picture, its caption and a held pin's paper fade together.
class ElementMotion extends Motion {
  constructor(node, label) {
    super(node, label);
    this.target = imageOf(node) ?? node;
  }

  liftMoves() {
    for (const property of MOVES) {
      this.target.style[property] = "";
    }
  }

  restoreMoves() {
    for (const property of MOVES) {
      this.target.style[property] = this.written[property] ?? "";
    }
  }

  render() {
    for (const [name, { css }] of Object.entries(PROPERTIES)) {
      const base = this.baseOf(name);
      this.write(css, base ? `${round(valueOf(base))}${base.unit}` : "");
    }
    // Moves add up by axis and unit: px, rem and % of the element's own size can be mixed.
    const sums = { x: {}, y: {} };
    for (const layer of this.layersFor("position")) {
      const axis = sums[layer.name];
      axis[layer.unit] = (axis[layer.unit] ?? 0) + valueOf(layer);
    }
    const [x, y] = [lengthText(sums.x), lengthText(sums.y)];
    this.write("translate", x === "0px" && y === "0px" ? "" : `${x} ${y}`, this.target);
    const rotation = round(this.rotation(null));
    this.write("rotate", rotation === 0 ? "" : `${rotation}deg`, this.target);
    const scale = round(this.scale());
    this.write("scale", scale === 1 ? "" : String(scale), this.target);
    const opacity = this.baseOf("opacity");
    this.write("opacity", opacity ? String(round(valueOf(opacity))) : "");
  }
}

// Names a collection's members in messages: the first few, then how many more.
function listLabels(members) {
  if (members.length === 0) {
    return "nothing";
  }
  const shown = members.slice(0, 3).map((member) => member.label).join(", ");
  return members.length > 3 ? `${shown} and ${members.length - 3} more` : shown;
}

// The drawing a part belongs to: its inlined <svg>.
function drawingOf(node) {
  return node.closest(IMAGE_SVG);
}

// Checks a parsed drawing property against the part it animates, and returns the layer, or
// null after an error. Some checks need the part: whether it has a stroke to draw, whether a
// path or target is in its drawing, and whether it is the part's first follow.
function layerFor(who, member, property, earlier) {
  const { name, quantity, absolute, value } = property;
  const node = member.node;
  const ignored = `so ${name} is ignored`;
  const other = (what, part) => {
    if (part.node === node) {
      console_.error(`${who}: ${member.label} can't ${what} itself, ${ignored}`);
      return true;
    }
    if (drawingOf(part.node) !== drawingOf(node)) {
      console_.error(`${who}: ${part.label} isn't in the same drawing as ${member.label}, ${ignored}`);
      return true;
    }
    return false;
  };
  const layer = { name, quantity, absolute, value };
  if (name === "draw") {
    if (!(node instanceof SVGGeometryElement)) {
      console_.error(
        `${who}: draw needs a shape with a stroke, such as a path, line or rect, but ` +
          `${member.label} is a <${node.localName}>, ${ignored}`
      );
      return null;
    }
    if (getComputedStyle(node).strokeDasharray !== "none") {
      console_.error(
        `${who}: ${member.label} has its own stroke-dasharray, which draw would replace, ${ignored}`
      );
      return null;
    }
  } else if (name === "follow") {
    if (other("follow", value.path)) {
      return null;
    }
    if (value.startOnPath && earlier.some((layer) => layer.name === "follow")) {
      console_.error(
        `${who}: startOnPath works only on a part's first follow, and ${member.label} already ` +
          `has one, so startOnPath is ignored`
      );
      layer.value = { ...value, startOnPath: false };
    }
  } else if (name === "pointAt" && value.target) {
    if (other("point at", value.target)) {
      return null;
    }
    // Turning a group would move a target inside it, and a part moving inside a group moves
    // the group's centre: either way, each turn would move what it points at.
    if (value.target.node.contains(node) || node.contains(value.target.node)) {
      console_.error(
        `${who}: ${member.label} can't point at ${value.target.label}, because one is inside ` +
          `the other and turning would move the target, ${ignored}`
      );
      return null;
    }
  }
  return layer;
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
//   refreshed()                          optional: after the range is measured, and its
//                                        events for where the reader is have been reported
//
// enter and leave also get ScrollTrigger's own object, for its start, end and scroll(). It
// stays inside this module.
//
// A start with a below, such as "10%", has its viewport line that far lower on the screen, so
// the range starts that much sooner, as a share of ScrollTrigger's own viewport height.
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

  const update = (value, trigger) => {
    const next = value <= 0 ? BEFORE : value >= 1 ? AFTER : ACTIVE;
    if (next === state && next !== ACTIVE) {
      return;
    }
    const direction = next > state ? "down" : "up";
    if (state !== ACTIVE && next !== state) {
      handlers.enter(direction, trigger);
    }
    handlers.progress(value);
    if (next !== ACTIVE && next !== state) {
      handlers.leave(direction, trigger);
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
  // A start moved lower by below needs no lead: nothing meets it exactly.
  const below = ends.start.below;
  const lead = extra.pin || below ? 0 : 1;
  const start = below ? `${ends.start.edges}+=${below}` : lead ? `${ends.start.edges}+=${lead}` : ends.start.edges;

  ScrollTrigger.create({
    trigger: ends.start.member.node,
    start,
    ...end,
    markers: DEBUG,
    id: DEBUG ? label : undefined,
    ...extra,
    onUpdate: (trigger) => update(trigger.progress, trigger),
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
      update(trigger.progress, trigger);
      handlers.refreshed?.();
    },
  });
}

// Playing over time

// How far back past its start line the reader must scroll before a time-driven animation plays
// backwards, as a share of the viewport's height. Hovering at the line never reverses it.
const HYSTERESIS = "10%";

// Plays a time-driven animation: forward over its duration when the reader scrolls down past
// its start line, and backward to where it began when they scroll back up past the line by
// more than HYSTERESIS. Turning round while it plays carries on from where it is. apply(value)
// gets its eased progress, from 0 to 1.
//
// Nobody could see it play, so it finishes at once, when the page first loads past the line,
// when the line is crossed while the reader is more than a screen past it, as after a jump or
// a link, when landOnSection() puts the reader past it, or when shown, the element whose look it changes, is wholly off screen as the line is
// crossed. Where shown is is judged without the runtime's moves, so an element sliding in from
// off screen, as it is by design, still plays. start is the parsed start end, anchored.
function playOverTime(label, start, timing, shown, apply, warn) {
  const state = { value: 0 };
  // A paused tween of a plain number: GSAP sees nothing from the page.
  const tween = gsap.to(state, {
    value: 1,
    duration: timing.seconds,
    ease: EASES[timing.ease],
    paused: true,
    onUpdate: () => apply(state.value),
  });
  const finish = (value) => {
    tween.pause();
    tween.progress(value);
    apply(state.value);
  };
  let loaded = false;
  // The range runs from HYSTERESIS before the start line to the line itself: after it, the
  // animation plays forward; before it, backward; inside it, nothing changes.
  const ends = { start: { ...start, below: HYSTERESIS }, end: start };
  watch(
    label,
    ends,
    {
      enter() {},
      progress() {},
      leave: (direction, trigger) => {
        const forward = direction === "down";
        const scroll = trigger.scroll();
        const past = forward ? scroll - trigger.end : trigger.start - scroll;
        const box = restingBox(shown);
        const offScreen = box.bottom <= 0 || box.top >= innerHeight;
        if (!loaded || landing || past > innerHeight || offScreen) {
          finish(forward ? 1 : 0);
        } else if (forward) {
          tween.play();
        } else {
          tween.reverse();
        }
      },
      refreshed: () => {
        loaded = true;
      },
    },
    // watch() speaks of a range; here only the start line matters.
    (message) =>
      warn(/the page ends before/.test(message) ? "the page ends before its start, so it never plays at this size" : message)
  );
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
  // option is a property, from PROPERTIES, or DRAWING_PROPERTIES for parts of drawings. Each
  // call adds a layer per property to each member, so calls stack (see "Layers").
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
    // Mistakes in the options name what was to be animated.
    const named = `${who} on ${listLabels(this.#members)}`;
    const timing = parseTiming(named, options);
    if (!timing) {
      return this;
    }
    if (Object.keys(options).every((key) => RANGE_KEYS.includes(key))) {
      console_.error(
        `${who}: no properties to animate, such as opacity: [0, 1], or backgroundY: ["0%", "100%"] ` +
          `on a section`
      );
      return this;
    }
    // Parts of drawings and other elements take different properties, so each kind present is
    // read on its own.
    const kinds = {
      parts: this.#members.some((member) => isPart(member.node)),
      elements: this.#members.some((member) => !isPart(member.node)),
    };
    const { forParts, forElements, notForParts, notForElements } = parseProperties(named, options, kinds);
    const nothing = [forParts, forElements, notForParts, notForElements].every((list) => list.length === 0);
    if (this.#members.length > 0 && nothing) {
      // Every property given was reported already.
      return this;
    }

    // Makes the trigger for the member at an index, or returns null if there is none. A
    // time-driven animation uses only its trigger's start.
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
    } else if (timing.timed) {
      // Only a start: the animation plays over time once the start is crossed.
      const start = parseEnd(who, "start", options.start, false);
      if (this.#members.length === 0) {
        console_.log("Animate: nothing to animate");
      }
      triggerFor = (member) => {
        if (!start) {
          return null;
        }
        const own = { ...start, member: start.member ?? member };
        return new Trigger(member.label, { start: own, end: own }, member);
      };
    } else {
      const triggers = this.#triggers("Animate", { start: options.start, end: options.end });
      triggerFor = (member, i) => triggers[i] ?? null;
    }

    this.#members.forEach((member, i) => {
      const part = isPart(member.node);
      for (const name of part ? notForParts : notForElements) {
        console_.error(
          part
            ? `${who}: ${member.label} is a part of a drawing, and ${name} is only for ` +
                `sections and other elements of the lesson, so it is ignored`
            : `${who}: ${member.label} isn't a part of a drawing, so ${name} is ignored: ` +
                `${DRAWING_ONLY[name]}, found with Part()`
        );
      }
      // An image's root is the whole drawing, not a part inside it, so it has nowhere in the
      // drawing to move to. The image itself moves and fades as an element of the lesson.
      if (part && member.node.matches(IMAGE_SVG)) {
        for (const property of forParts) {
          console_.error(
            `${who}: ${member.label} is the whole drawing, not a part inside it, so ` +
              `${property.name} is ignored. To move or fade the whole picture, animate the image ` +
              `itself, such as section.Element({ type: "image", index: 0 })`
          );
        }
        return;
      }
      // Some elements can't move, but they can still fade.
      const fixed = part ? null : fixedReason(member.node);
      const usable = forElements.filter((property) => {
        if (fixed && property.moves) {
          console_.error(`${who}: ${member.label} ${fixed}, so ${property.name} is ignored`);
          return false;
        }
        return true;
      });
      // Each member gets its own layers, since a layer holds its own progress.
      const earlier = motions.get(member.node)?.layers ?? [];
      const fresh = part
        ? forParts.map((property) => layerFor(who, member, property, earlier)).filter(Boolean)
        : usable.map((property) => ({ ...property }));
      const trigger = triggerFor(member, i);
      const ends = trigger && endsOf(trigger);
      if (fresh.length === 0 || !ends) {
        return;
      }
      const motion = motionOf(member, part ? PartMotion : ElementMotion);
      for (const layer of fresh) {
        motion.add(layer);
      }
      // The call's layers share its range, so they move together. After the range, their
      // progress is 1.
      const progress = (value) => motion.advance(fresh, value);
      if (timing.timed) {
        // A part may be outside its drawing's visible area on purpose, so whether it can be
        // seen is judged by the whole drawing.
        const shown = part ? drawingOf(member.node) : member.node;
        playOverTime(`Animate ${member.label}`, ends.start, timing, shown, progress, warnerOf(trigger));
        return;
      }
      watch(`Animate ${member.label}`, ends, { enter() {}, leave() {}, progress }, warnerOf(trigger));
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

// Links to a section
//
// Opening a page at a section, as in lesson.html#the-end, the browser jumps to it before or
// while pins close up their places, which leaves the reader short of it. So the page goes to the
// section again after each measurement, until the page has loaded and nothing more will move.
// Links within a loaded page need none of this.

// The section, or any element of the lesson, that the address names, or null.
function addressed() {
  let id = location.hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // Not valid encoding, so it is taken as it is, as the browser does.
  }
  const node = id === "" ? null : document.getElementById(id);
  return node && inLesson(node) ? node : null;
}

// True on a fresh visit whose reader hasn't scrolled yet: the page is at its top, before the
// browser's jump, or where that jump put it. That is at the section, or at the bottom of the
// page for a section too near the end to reach the top of the screen. On a reload, or coming
// Back or Forward, the browser returns the reader to where they were, which is left alone.
function freshVisit(node) {
  if (performance.getEntriesByType("navigation")[0]?.type !== "navigate") return false;
  if (scrollY < 1) return true;
  const top = node.getBoundingClientRect().top;
  const atBottom = scrollY >= document.documentElement.scrollHeight - innerHeight - 1;
  return Math.abs(top) < 2 || (atBottom && top > 0);
}

// True while landOnSection() moves the page, so time-driven animations it passes finish at
// once, as they do on a page loaded below their start.
let landing = false;

function landOnSection() {
  const node = addressed();
  if (!node || !freshVisit(node)) return;

  // Anything the reader does that could scroll the page leaves it to them from then on.
  const done = new AbortController();
  for (const type of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    addEventListener(type, () => done.abort(), { capture: true, passive: true, signal: done.signal });
  }

  const land = () => {
    if (done.signal.aborted) return;
    landing = true;
    node.scrollIntoView({ block: "start", behavior: "instant" });
    ScrollTrigger.update();
    landing = false;
  };
  ScrollTrigger.addEventListener("refresh", land);
  // After everything else that waits for the page to load, ScrollTrigger's last measurement
  // included.
  addEventListener("load", () => {
    setTimeout(() => {
      land();
      done.abort();
      ScrollTrigger.removeEventListener("refresh", land);
    });
  });
}

landOnSection();

window.Page = Object.freeze({
  Element: (name) => (isOptions(name) ? pageTyped(name) : lookup("Element", name, false)),
  Section: (name) => lookup("Section", name, true),
  FirstSection: (...args) => endSection("FirstSection", "first", args),
  LastSection: (...args) => endSection("LastSection", "last", args),
  Trigger: makeTrigger,
});
