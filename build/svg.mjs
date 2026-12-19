// Inlines a page's SVG images, so page scripts can reach the parts inside them.
//
// word.lua marks every SVG image with data-svg-inline. After Pandoc has written the page and
// extracted the media, inlineSvgs() replaces each marked <img> with the SVG itself, in the same
// place, so figures and captions work as before. An SVG that fails the safety checks below is
// refused, not cleaned: it stays an <img>, the mark is removed, and the build warns with the
// first reason. Cleaning would hide surprises from the author.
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
      reason = parsed.reason ?? refusal(parsed.doc);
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
