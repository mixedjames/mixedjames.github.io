// Inlines a page's SVG images, so page scripts can reach the parts inside them.
//
// word.lua marks every SVG image with data-svg-inline. After Pandoc has written the page and
// extracted the media, inlineSvgs() replaces each marked <img> with the SVG itself, in the same
// place, so figures and captions work as before. An SVG that fails the safety checks below is
// refused, not cleaned: it stays an <img>, the mark is removed, and the build warns with the
// first reason. Cleaning would hide surprises from the author.
//
// The one exception is translation where nothing is lost: simple <style> rules, as Office
// writes them for theme colours, become presentation attributes first (translateStyles()),
// and the result goes through the same checks. Nothing is ever removed to make an SVG pass.
//
// Each inlined SVG gets:
//   - its IDs prefixed (svg1-, svg2-… by the image's place on the page), with every reference
//     to them rewritten, so two SVGs on one page can't clash;
//   - data-svg-part on each element that had an ID, holding the ID as the author wrote it,
//     which is how the Page runtime finds parts. The prefix is private and may change;
//   - class="svg-image", plus the <img>'s own classes, role="img", and Pandoc's alt text as
//     aria-label.
//
// The SVG is written back in its own form, not reformatted, so the output stays readable.

import { readFile, readdir, rm, rmdir, stat } from "node:fs/promises";
import path from "node:path";
import { warning } from "./report.mjs";

// Exactly as Pandoc writes a marked image: src, then title and class if any (word.lua gives an
// image alone in its paragraph the class image-alone), the mark, then alt if any.
// Anything else is a bug in the filter or a change in Pandoc, and stops the build.
export const MARK = ' data-svg-inline=""';
const MARKED = /<img src="([^"]*)"(?: title="[^"]*")?(?: class="([^"]*)")? data-svg-inline=""(?: alt="([^"]*)")? \/>/g;

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";
const XML_NS = "http://www.w3.org/XML/1998/namespace";
const XMLNS_NS = "http://www.w3.org/2000/xmlns/";

const LIMIT = 1024 * 1024; // 1 MiB

// The allow-list: shapes, text, structure and paint servers. Nothing that runs script, loads
// a file, links away, animates or styles the whole page (<style>).
const ELEMENTS = new Set([
  "svg", "g", "defs", "symbol", "use", "title", "desc",
  "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
  "text", "tspan", "marker",
  "linearGradient", "radialGradient", "stop", "pattern", "clipPath", "mask",
]);

// Attributes holding a space-separated list of IDs, rewritten like links.
const ID_LISTS = new Set(["aria-labelledby", "aria-describedby"]);

// CSS functions other than url() that can load a file, refused in any attribute.
const LOADERS = /(?:^|[^\w-])(image-set|image|src|cross-fade|element|expression)\s*\(/i;

// Every url(…), with its target in one of three forms: "…", '…' or bare.
const URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s"')]*))\s*\)/gi;

// --- Translating simple <style> rules (specs/svg-style-rules.md) ---
//
// Office writes a <style> into an icon recoloured with theme colours: one class per colour,
// such as .MsftOfcThm_Accent1_Stroke_v2 { stroke:#156082; }. A <style> would reach the whole
// page, so it is never inlined. When it holds only simple class rules, translateStyles() copies
// each rule onto the elements it matches as presentation attributes and removes the <style>.
// It does so only where the result renders exactly as the original: anything else is refused.
// Values are checked against a small grammar, because a browser drops a value it can't read
// from a stylesheet (keeping the element's attribute) but ignores it in an attribute (losing
// the attribute it replaced).

const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d*)?|\.\d+)`;
const isNumber = (value) => new RegExp(`^${NUMBER}$`).test(value);
// A number, bare or in px, at least min.
const isLength = (value, min = -Infinity) => {
  const match = value.match(new RegExp(`^(${NUMBER})(?:px)?$`));
  return match !== null && Number(match[1]) >= min;
};

// The CSS Color 4 named colours, plus transparent.
const COLOUR_NAMES = new Set(`
  aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue
  blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk
  crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki
  darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen
  darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue
  dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite
  gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki
  lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
  lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen
  lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen
  magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen
  mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream
  mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid
  palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum
  powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown
  seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen
  steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow
  yellowgreen transparent
`.trim().split(/\s+/));

// rgb() or rgba() in the comma form: three numbers or three percentages, then an optional
// alpha number.
const RGB = new RegExp(
  `^rgba?\\(\\s*(?:${NUMBER}\\s*,\\s*${NUMBER}\\s*,\\s*${NUMBER}` +
  `|${NUMBER}%\\s*,\\s*${NUMBER}%\\s*,\\s*${NUMBER}%)(?:\\s*,\\s*${NUMBER})?\\s*\\)$`,
);

const isColour = (value) =>
  /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ||
  RGB.test(value) ||
  COLOUR_NAMES.has(value) ||
  value.toLowerCase() === "currentcolor";

const isPaint = (value) => value === "none" || isColour(value) || /^url\(#[^\s()"'\\]+\)$/.test(value);
const oneOf = (...words) => (value) => words.includes(value);

// The properties a rule may set, each with a test for its values and what to say if one fails.
const STYLE_PROPERTIES = {
  fill: [isPaint, "a colour, none, currentColor or url(#name)"],
  stroke: [isPaint, "a colour, none, currentColor or url(#name)"],
  color: [isColour, "a colour"],
  "stop-color": [isColour, "a colour"],
  opacity: [isNumber, "a number, such as 0.5"],
  "fill-opacity": [isNumber, "a number, such as 0.5"],
  "stroke-opacity": [isNumber, "a number, such as 0.5"],
  "stop-opacity": [isNumber, "a number, such as 0.5"],
  "stroke-width": [(value) => isLength(value, 0), "a number of 0 or more, bare or in px"],
  "stroke-dashoffset": [(value) => isLength(value), "a number, bare or in px"],
  "stroke-dasharray": [
    (value) => value === "none" || value.split(/\s*,\s*|\s+/).every((part) => isLength(part, 0)),
    "none, or numbers of 0 or more, bare or in px",
  ],
  "stroke-miterlimit": [(value) => isNumber(value) && Number(value) >= 1, "a number of 1 or more"],
  "fill-rule": [oneOf("nonzero", "evenodd"), "nonzero or evenodd"],
  "stroke-linecap": [oneOf("butt", "round", "square"), "butt, round or square"],
  "stroke-linejoin": [oneOf("miter", "round", "bevel"), "miter, round or bevel"],
  visibility: [oneOf("visible", "hidden", "collapse"), "visible, hidden or collapse"],
};

// The reason a declaration's value can't be translated, or null if it can.
function valueRefusal(property, value) {
  if (/^(?:inherit|initial|unset|revert|revert-layer)$/i.test(value)) {
    return `<style> value "${quote(`${property}: ${value}`)}" is not allowed: ${value} doesn't work as an attribute`;
  }
  const [test, takes] = STYLE_PROPERTIES[property];
  return test(value) ? null : `<style> value "${quote(`${property}: ${value}`)}" is not allowed: ${property} takes ${takes}`;
}

// Parses one <style>'s CSS into rules, { classes, declarations: [[property, value], …] }, in
// source order. Returns { rules } or { reason }.
function parseStyleRules(css) {
  if (/\/\*(?![\s\S]*?\*\/)/.test(css)) return { reason: "<style> has a comment that never ends" };
  const text = css.replace(/\/\*[\s\S]*?\*\//g, " ");
  for (const [char, what] of [["\\", "a backslash"], ["@", "an @ rule"], ["!", "!important"], ['"', "a quote"], ["'", "a quote"]]) {
    if (text.includes(char)) return { reason: `<style> with ${what} is not allowed` };
  }

  const rules = [];
  const RULE = /\s*([^{}]*)\{([^{}]*)\}/y;
  let end = 0; // where the last rule read ends
  for (let match; (match = RULE.exec(text)); end = RULE.lastIndex) {
    const [, selector, body] = match;
    const classes = [];
    for (const part of selector.split(",")) {
      const name = part.trim().match(/^\.(-?[A-Za-z_][A-Za-z0-9_-]*)$/);
      if (!name) return { reason: `<style> rule "${quote(selector.trim())}" is not allowed: only single classes, such as .name` };
      classes.push(name[1]);
    }
    const declarations = [];
    for (const piece of body.split(";")) {
      if (piece.trim() === "") continue;
      const declaration = piece.match(/^\s*([a-z-]+)\s*:([\s\S]*)$/);
      if (!declaration) return { reason: `<style> declaration "${quote(piece.trim())}" can't be read` };
      const [, property, raw] = declaration;
      const value = raw.trim();
      if (!Object.hasOwn(STYLE_PROPERTIES, property)) return { reason: `<style> property ${property} is not allowed` };
      if (value === "") return { reason: `<style> property ${property} has no value` };
      const reason = valueRefusal(property, value);
      if (reason) return { reason };
      declarations.push([property, value]);
    }
    if (!declarations.length) return { reason: `<style> rule "${quote(selector.trim())}" is empty` };
    rules.push({ classes, declarations });
  }
  const rest = text.slice(end).trim();
  if (rest !== "") return { reason: `<style> text "${quote(rest)}" can't be read` };
  return { rules };
}

// The properties an element's style attribute sets, each with every value it gives, in order.
function inlineDeclarations(el) {
  const found = new Map();
  for (const piece of (el.getAttribute("style") ?? "").split(";")) {
    const colon = piece.indexOf(":");
    if (colon < 0) continue;
    const property = piece.slice(0, colon).trim().toLowerCase();
    if (!found.has(property)) found.set(property, []);
    found.get(property).push(piece.slice(colon + 1).trim());
  }
  return found;
}

// Translates the SVG's <style> elements into presentation attributes and removes them.
// Returns the reason it can't, or null. Changes the document only when it succeeds; a refused
// SVG's document is thrown away anyway.
function translateStyles(doc) {
  const all = elementsOf(doc.documentElement);
  // Only an SVG <style> styles the drawing. Anything else is left for refusal() to judge.
  const styles = all.filter((el) => el.namespaceURI === SVG_NS && !el.prefix && el.localName === "style");
  if (!styles.length) return null;

  const rules = [];
  for (const style of styles) {
    for (const attr of Array.from(style.attributes)) {
      if (attr.name !== "type" || attr.value !== "text/css") return `<style ${attr.name}="${quote(attr.value)}"> is not allowed`;
    }
    let css = "";
    for (const node of Array.from(style.childNodes)) {
      if (node.nodeType !== 3 && node.nodeType !== 4) return "<style> may hold only text";
      css += node.data;
    }
    const parsed = parseStyleRules(css);
    if (parsed.reason) return parsed.reason;
    rules.push(...parsed.rules);
  }

  // Work out every element's attributes first, so a refusal leaves the document unchanged.
  const changes = [];
  for (const el of all) {
    if (styles.includes(el)) continue;
    const classes = new Set((el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean));
    if (!classes.size) continue;
    // Equal specificity: the later rule wins, across <style> elements in document order.
    const values = new Map();
    for (const rule of rules) {
      if (!rule.classes.some((name) => classes.has(name))) continue;
      for (const [property, value] of rule.declarations) values.set(property, value);
    }
    const inline = inlineDeclarations(el);
    for (const [property, value] of values) {
      // An inline style beats a rule, but only with a value the browser accepts: one it
      // drops lets the rule through, which an attribute can't reproduce.
      if (inline.has(property)) {
        for (const given of inline.get(property)) {
          if (valueRefusal(property, given)) {
            return `style="${quote(el.getAttribute("style"))}" sets ${property}, which a <style> rule sets too, to a value the build can't check`;
          }
        }
        continue;
      }
      changes.push([el, property, value]);
    }
  }

  for (const [el, property, value] of changes) el.setAttribute(property, value);
  for (const style of styles) style.parentNode.removeChild(style);
  return null;
}

// Shortens a value for a warning line.
function quote(text) {
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

// Pandoc's HTML escapes in an attribute value, decoded for the DOM, which escapes them again.
function unescapeHtml(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, code) => {
    const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[code.toLowerCase()];
    if (named) return named;
    return String.fromCodePoint(code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10));
  });
}

// Every element under (and including) root, in document order.
function elementsOf(root) {
  const all = [];
  const walk = (node) => {
    all.push(node);
    for (const child of Array.from(node.childNodes)) if (child.nodeType === 1) walk(child);
  };
  walk(root);
  return all;
}

// The reason an SVG's text can't be inlined, or null if it can. doc is the parsed document.
function refusal(doc) {
  for (const node of Array.from(doc.childNodes)) {
    if (node.nodeType === 10) return "a DOCTYPE is not allowed";
    if (node.nodeType === 7 && node.target !== "xml") return `the processing instruction <?${node.target}?> is not allowed`;
  }
  const root = doc.documentElement;
  if (root.namespaceURI !== SVG_NS || root.localName !== "svg") return `its root element is <${root.nodeName}>, not <svg>`;

  // IDs first, because links and url()s must name one.
  const ids = new Set();
  for (const el of elementsOf(root)) {
    if (!el.hasAttribute("id")) continue;
    const id = el.getAttribute("id");
    if (id === "" || /\s/.test(id)) return `the ID "${quote(id)}" is not allowed: IDs can't be empty or contain spaces`;
    if (ids.has(id)) return `the ID "${quote(id)}" is used twice`;
    ids.add(id);
  }
  const names = (target) => target.startsWith("#") && ids.has(target.slice(1));

  for (const el of elementsOf(root)) {
    for (const node of Array.from(el.childNodes)) {
      // Text, CDATA and comments are harmless. Processing instructions are not allowed.
      if (node.nodeType === 7) return `the processing instruction <?${node.target}?> is not allowed`;
    }
    if (el.namespaceURI !== SVG_NS) return `<${el.nodeName}> from another namespace is not allowed`;
    // An HTML page reads <svg:rect> as an unknown element, not a rectangle.
    if (el.prefix) return `<${el.nodeName}>, with a namespace prefix, is not allowed`;
    if (!ELEMENTS.has(el.localName)) return `<${el.localName}> is not allowed`;

    for (const attr of Array.from(el.attributes)) {
      const { name, value } = attr;
      if (attr.namespaceURI === XMLNS_NS) {
        if (value !== SVG_NS && value !== XLINK_NS) return `the namespace ${quote(value)} is not allowed`;
        continue;
      }
      if (attr.namespaceURI === XML_NS) {
        if (!["space", "lang"].includes(attr.localName)) return `the attribute ${name} is not allowed`;
        continue;
      }
      if (attr.namespaceURI === XLINK_NS) {
        if (!["href", "title"].includes(attr.localName)) return `the attribute ${name} is not allowed`;
      } else if (attr.namespaceURI || attr.prefix) {
        return `the attribute ${name} from another namespace is not allowed`;
      }
      if (/^on/i.test(attr.localName)) return `the ${name} attribute is not allowed`;
      if (/^data-/i.test(name)) return `the ${name} attribute is not allowed: data- attributes are reserved for the site`;

      // Browsers ignore spaces and control characters inside a URL's scheme.
      const squashed = value.replace(/[\s\x00-\x1f]/g, "").toLowerCase();
      for (const scheme of ["javascript:", "vbscript:", "data:"]) {
        if (squashed.includes(scheme)) return `"${scheme}" is not allowed (in ${name})`;
      }
      const loader = value.match(LOADERS);
      if (loader) return `${loader[1]}() is not allowed (in ${name})`;
      if (name === "style") {
        // A CSS escape can spell url( or a scheme without the letters showing.
        if (value.includes("\\")) return "a backslash in a style attribute is not allowed";
        if (value.includes("@")) return "@ in a style attribute is not allowed";
      }

      if (attr.localName === "href") {
        if (!names(value.trim())) return `${name}="${quote(value)}" is not allowed: links must name a part of the same SVG, like href="#name"`;
      }
      if (ID_LISTS.has(name)) {
        for (const id of value.trim().split(/\s+/)) {
          if (!ids.has(id)) return `${name}="${quote(value)}" names "${quote(id)}", which isn't an ID in the same SVG`;
        }
      }
      const urls = [...value.matchAll(URL)];
      if (urls.length !== (value.match(/url\(/gi) ?? []).length) return `a url(…) the build can't read is not allowed (in ${name})`;
      for (const [whole, a, b, c] of urls) {
        if (!names((a ?? b ?? c).trim())) return `${quote(whole)} is not allowed: only url(#name), naming a part of the same SVG`;
      }
    }
  }
  return null;
}

// Prefixes every ID under root, records the author's ID in data-svg-part, and rewrites every
// reference: href, xlink:href, url(#…) in any attribute, and ID lists. refusal() has already
// checked that every reference names an ID in this SVG.
function prefixIds(root, prefix) {
  const els = elementsOf(root);
  for (const el of els) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.namespaceURI === XMLNS_NS || attr.namespaceURI === XML_NS) continue;
      let value = attr.value;
      if (attr.name === "id") {
        el.setAttribute("data-svg-part", value);
        value = prefix + value;
      } else if (attr.localName === "href") {
        value = `#${prefix}${value.trim().slice(1)}`;
      } else if (ID_LISTS.has(attr.name)) {
        value = value.trim().split(/\s+/).map((id) => prefix + id).join(" ");
      } else {
        value = value.replace(URL, (whole, a, b, c) => `url(#${prefix}${(a ?? b ?? c).trim().slice(1)})`);
      }
      if (value !== attr.value) el.setAttributeNS(attr.namespaceURI, attr.name, value);
    }
  }
}

// Parses an SVG file's text. Returns { doc } or { reason }.
function parse(text, { DOMParser }) {
  const messages = [];
  let doc;
  try {
    doc = new DOMParser({ onError: (level, message) => messages.push(message) }).parseFromString(text, "image/svg+xml");
  } catch (error) {
    if (!messages.length) messages.push(error.message);
  }
  // Any warning or error is a refusal: an undefined entity, text after the root, and so on.
  // xmldom never expands entities declared in a DOCTYPE, and never fetches anything.
  if (messages.length) return { reason: `it isn't well-formed XML: ${quote(messages[0].split("\n")[0])}` };
  return { doc };
}

// Replaces the marked images in a page's HTML. outDir is the page's output directory, which
// holds media/. source names the docx in warnings. xmldom is the loaded @xmldom/xmldom module.
// Returns the new HTML. Media files whose every use was inlined are deleted, since nothing
// refers to them any more.
export async function inlineSvgs(html, { outDir, source, xmldom }) {
  const marks = html.split(MARK).length - 1;
  const matches = [...html.matchAll(MARKED)];
  if (matches.length !== marks) {
    throw new Error(`${source}: ${marks} SVG image(s) marked by word.lua, but only ${matches.length} in the form build/svg.mjs expects`);
  }

  // IDs already on the page, such as Pandoc's section IDs, which a prefixed ID must not take.
  const pageIds = new Set([...html.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]));
  const serializer = new xmldom.XMLSerializer();
  const files = new Map(); // src → { text, reason } for each media file, read once
  const keep = new Set(); // media files still used by an <img>
  let count = 0;

  const replacements = [];
  for (const match of matches) {
    const [whole, src, imgClasses, alt] = match;
    count += 1;
    if (!/^\.\/media\/[\w.-]+\.svg$/i.test(src)) throw new Error(`${source}: unexpected SVG image path ${src}`);

    if (!files.has(src)) {
      const file = path.join(outDir, ...src.split("/").slice(1));
      const size = (await stat(file)).size;
      if (size > LIMIT) {
        files.set(src, { reason: `it is ${size} bytes, over the limit of 1 MiB (${LIMIT} bytes)` });
      } else {
        const text = (await readFile(file, "utf8")).replace(/^﻿/, "");
        files.set(src, text.includes("�") ? { reason: "it isn't UTF-8 text" } : { text });
      }
    }
    let { text, reason } = files.get(src);

    let svg;
    if (!reason) {
      const parsed = parse(text, xmldom);
      // Translate first, so translated values pass the same checks as the author's own.
      reason = parsed.reason ?? translateStyles(parsed.doc) ?? refusal(parsed.doc);
      if (!reason) {
        svg = parsed.doc.documentElement;
        const prefix = `svg${count}-`;
        const clash = elementsOf(svg).find((el) => el.hasAttribute("id") && pageIds.has(prefix + el.getAttribute("id")));
        if (clash) reason = `its ID "${clash.getAttribute("id")}" would become "${prefix}${clash.getAttribute("id")}", which the page already uses`;
        else prefixIds(svg, prefix);
      }
    }

    if (reason) {
      warning(source, `${src.slice(2)} not inlined: ${reason}`);
      keep.add(src);
      replacements.push(whole.replace(MARK, ""));
      continue;
    }

    const classes = [svg.getAttribute("class"), "svg-image", imgClasses].filter(Boolean).join(" ");
    svg.setAttribute("class", classes);
    svg.setAttribute("role", "img");
    if (alt) svg.setAttribute("aria-label", unescapeHtml(alt));
    // An <img>'s title, if any, is dropped: an inline <svg> has no title attribute.
    replacements.push(serializer.serializeToString(svg));
  }

  let i = 0;
  const result = html.replace(MARKED, () => replacements[i++]);

  for (const src of files.keys()) {
    if (!keep.has(src)) await rm(path.join(outDir, ...src.split("/").slice(1)));
  }
  const media = path.join(outDir, "media");
  if ((await readdir(media)).length === 0) await rmdir(media);
  return result;
}
