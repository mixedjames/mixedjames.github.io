// The standing comparison (specs/svg-inlining-invisible.md): every SVG the build inlines must
// look the same as its original file shown as an <img>, in the same place, at the same size.
//
// The whole site is built in a temporary copy, and each page is loaded at six widths, twice:
//   static  lesson scripts blocked (no pins, no animation), each image centred on screen;
//   live    scripts running: each image centred, and each pinned image also held (the middle
//           of its held range) and landed (just after it).
// At each place the image's box (plus 8px around it) is shot as built, then the <svg> is
// swapped for an <img> of its original file, with the same classes and inline style, and shot
// again, then put back.
//
// Chromium rasterises an inline <svg> and an <img> slightly differently when a picture is
// scaled to a fractional size, so each comparison has a control: the same file, inline and as
// an <img>, at the same size and fractional offset, on a blank page without the site's CSS.
// A comparison passes when the boxes match and its difference (pixelmatch, threshold 0.1) is no
// more than the control's plus max(10 pixels, 10%).
//
// A live failure whose static comparison passes is the script's own work, such as a moved
// part, which the principle allows: it is reported as SCRIPT, not a failure, with its
// difference image kept (KEEP=1) to look at by eye.
//
// The originals are extracted from each page's docx; each inlined SVG is matched to its
// original by its shape (element names and path data), which the build never changes.
//
// Needs Playwright (with Chromium), pixelmatch and pngjs, never installed in this repository:
// set TEST_TOOLS to a folder whose node_modules holds them (see tests/README.md).
// Exits 1 on any failure.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { DOMParser } from "@xmldom/xmldom";
import { pagesOf, scratchSite, svgsInDocx } from "../lib/scratch-build.mjs";

if (!process.env.TEST_TOOLS) {
  console.log("svg-inlining-invisible pixels: skipped, because TEST_TOOLS isn't set (see tests/README.md)");
  process.exit(0);
}
const tools = createRequire(path.join(path.resolve(process.env.TEST_TOOLS), "noop.js"));
const { chromium } = tools("playwright");
const { PNG } = tools("pngjs");
const pixelmatchModule = tools("pixelmatch");
const pixelmatch = pixelmatchModule.default ?? pixelmatchModule;

const SIZES = [[360, 740], [390, 844], [768, 1024], [1100, 800], [1152, 720], [1440, 900]];
const SITE = "http://site.test/";

// --- The build and the originals ---

const site = scratchSite();
if (site.status !== 0) {
  console.log(site.log);
  throw new Error(`the build failed (exit ${site.status})`);
}
const diffs = path.join(site.dir, "pixel-diffs");
fs.mkdirSync(diffs);

// What the build never changes about a drawing: its elements, in order, and their path data.
// Its <style> (translated) is left out.
function shape(text) {
  const parts = [];
  const walk = (node) => {
    if (node.nodeType !== 1) return;
    if (node.localName !== "style") parts.push(`${node.localName} ${node.getAttribute("d") ?? ""} ${node.getAttribute("points") ?? ""}`);
    for (const child of Array.from(node.childNodes)) walk(child);
  };
  walk(new DOMParser({ onError: () => {} }).parseFromString(text, "image/svg+xml").documentElement);
  return parts.join("\n");
}

const pages = [];
for (const page of pagesOf(site.dir)) {
  const html = fs.readFileSync(path.join(site.dir, "output", page.html), "utf8");
  const inlined = [...html.matchAll(/<svg [^>]*class="[^"]*\bsvg-image\b[^"]*"[^>]*>[\s\S]*?<\/svg>/g)].map((m) => m[0]);
  if (!inlined.length) continue;
  const originals = svgsInDocx(page.docx).map((o) => ({ ...o, shape: shape(o.text) }));
  const files = inlined.map((svg, i) => {
    const matches = originals.filter((o) => o.shape === shape(svg));
    if (!matches.length) throw new Error(`${page.html}: no original in ${page.docx} matches inlined SVG #${i + 1}`);
    return matches[0];
  });
  pages.push({ ...page, files });
}

// --- In the browser ---

// Waits until nothing on the page has changed for 100ms (a timed animation playing keeps it
// waiting, up to 4s).
const settle = () => new Promise((resolve) => {
  let last = performance.now();
  const observer = new MutationObserver(() => { last = performance.now(); });
  observer.observe(document, { subtree: true, attributes: true, childList: true, characterData: true });
  const start = performance.now();
  let frames = 0;
  const tick = () => {
    frames += 1;
    const now = performance.now();
    if ((now - last > 100 && frames > 3) || now - start > 4000) { observer.disconnect(); resolve(); }
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const twoFrames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const heldStates = () => [...document.querySelectorAll(".svg-image")].map((svg) => {
  for (let e = svg; e; e = e.parentElement) if (getComputedStyle(e).position === "fixed") return true;
  return false;
});

function difference(a, b, file) {
  const A = PNG.sync.read(a), B = PNG.sync.read(b);
  if (A.width !== B.width || A.height !== B.height) return -1;
  const out = new PNG({ width: A.width, height: A.height });
  const n = pixelmatch(A.data, B.data, out.data, A.width, A.height, { threshold: 0.1 });
  if (n > 0 && file) fs.writeFileSync(file, PNG.sync.write(out));
  return n;
}

// Shoots image i as built and as an <img> of its original. Returns null if it is off screen.
async function compareAt(page, i, original, stem) {
  const viewport = page.viewportSize();
  const box = (selector) => page.evaluate(({ i, selector }) => {
    const r = document.querySelectorAll(selector)[i].getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, { i, selector });
  const before = await box(".svg-image");
  const x = Math.max(0, Math.floor(before.x - 8)), y = Math.max(0, Math.floor(before.y - 8));
  const x2 = Math.min(viewport.width, Math.ceil(before.x + before.w + 8)), y2 = Math.min(viewport.height, Math.ceil(before.y + before.h + 8));
  if (x2 <= x || y2 <= y) return null;
  const clip = { x, y, width: x2 - x, height: y2 - y };
  const built = await page.screenshot({ clip });

  const after = await page.evaluate(async ({ i, src }) => {
    const svg = document.querySelectorAll(".svg-image")[i];
    const img = document.createElement("img");
    for (const name of svg.classList) if (name !== "svg-image") img.classList.add(name);
    if (svg.getAttribute("style")) img.setAttribute("style", svg.getAttribute("style"));
    img.alt = svg.getAttribute("aria-label") ?? "";
    img.src = src;
    window.__swap = { svg, img };
    svg.replaceWith(img);
    await img.decode();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const r = img.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, { i, src: `${SITE}__original/${original}` });
  const asImg = await page.screenshot({ clip });
  await page.evaluate(() => { window.__swap.img.replaceWith(window.__swap.svg); delete window.__swap; });
  await page.evaluate(twoFrames);

  return {
    box: before,
    sameBox: ["x", "y", "w", "h"].every((k) => Math.abs(before[k] - after[k]) < 0.5),
    diff: difference(built, asImg, path.join(diffs, `${stem}.png`)),
  };
}

// Where each image is held: { from, to } scroll positions, or nulls if it never is. A coarse
// scan, a quarter of a screen per step, finds each held range (pins are held while at least
// that much text scrolls past); then each end is found to within 2px by halving.
async function heldRanges(tab, count) {
  const isHeld = async (top, i) => {
    await tab.evaluate((top) => scrollTo({ top, behavior: "instant" }), top);
    await tab.evaluate(twoFrames);
    return (await tab.evaluate(heldStates))[i];
  };
  const { total, step } = await tab.evaluate(() => ({ total: document.documentElement.scrollHeight - innerHeight, step: Math.floor(innerHeight / 4) }));
  const samples = [];
  for (let y = 0; y <= total + step - 1; y += step) {
    const top = Math.min(y, total);
    await tab.evaluate((top) => scrollTo({ top, behavior: "instant" }), top);
    await tab.evaluate(twoFrames);
    samples.push([top, await tab.evaluate(heldStates)]);
  }
  const ranges = [];
  for (let i = 0; i < count; i++) {
    const first = samples.findIndex(([, held]) => held[i]);
    if (first < 0) { ranges.push({ from: null, to: null }); continue; }
    let last = first;
    while (last + 1 < samples.length && samples[last + 1][1][i]) last += 1;
    // Halve between the last position outside and the first inside, at each end.
    let [out, inside] = [first > 0 ? samples[first - 1][0] : samples[first][0], samples[first][0]];
    while (inside - out > 2) { const mid = Math.round((out + inside) / 2); if (await isHeld(mid, i)) inside = mid; else out = mid; }
    const from = inside;
    [inside, out] = [samples[last][0], last + 1 < samples.length ? samples[last + 1][0] : samples[last][0]];
    while (out - inside > 2) { const mid = Math.round((out + inside) / 2); if (await isHeld(mid, i)) inside = mid; else out = mid; }
    ranges.push({ from, to: inside });
  }
  return ranges;
}

// One page at one width, static or live: every comparison on it.
async function checkPage(browser, page, mode, width, height) {
  const results = [];
  const originals = new Map(page.files.map((f) => [f.file, f.text]));
  const context = await browser.newContext({ viewport: { width, height } });
  const tab = await context.newPage();
  const where = `${page.name} @${width} ${mode}`;
  tab.on("console", (m) => { if (["error", "warning"].includes(m.type())) consoleProblems.push({ where, mode, kind: m.type(), text: m.text() }); });
  tab.on("pageerror", (e) => consoleProblems.push({ where, mode, kind: "error", text: e.message }));
  // The site is served from the temporary build; the originals from memory.
  await tab.route(`${SITE}**`, (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
    if (rel.startsWith("__original/")) {
      return route.fulfill({ body: originals.get(rel.slice("__original/".length)), contentType: "image/svg+xml" });
    }
    if (mode === "static" && /\.m?js$/.test(rel)) return route.abort();
    const file = path.join(site.dir, "output", rel);
    return fs.existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
  });
  await tab.goto(SITE + page.html.split(path.sep).join("/"), { waitUntil: "load" });
  await tab.evaluate(() => document.fonts.ready);
  await tab.evaluate(settle);
  const count = await tab.evaluate(() => document.querySelectorAll(".svg-image").length);
  if (count !== page.files.length) throw new Error(`${page.html}: ${count} inlined SVGs on the page, ${page.files.length} in the HTML`);

  const held = mode === "live" ? await heldRanges(tab, count) : page.files.map(() => ({ from: null, to: null }));
  for (let i = 0; i < count; i++) {
    const meta = { page: page.name, width, mode, image: i, file: page.files[i].file };
    const places = [["centred", null]];
    if (held[i].from !== null) places.push(["held", Math.round((held[i].from + held[i].to) / 2)], ["landed", held[i].to + 40]);
    for (const [place, top] of places) {
      if (top === null) await tab.evaluate((i) => document.querySelectorAll(".svg-image")[i].scrollIntoView({ block: "center", behavior: "instant" }), i);
      else await tab.evaluate((top) => scrollTo({ top, behavior: "instant" }), top);
      await tab.evaluate(settle);
      const stem = `${page.name.replace(/\W+/g, "_")}-${width}-${mode}-image${i}-${place}`;
      const result = await compareAt(tab, i, page.files[i].file, stem);
      results.push({ ...meta, place, ...(result ?? { offScreen: true }) });
    }
  }
  await context.close();
  return results;
}

const started = Date.now();
const browser = await chromium.launch();
const consoleProblems = [];
// Six pages at a time, each in its own browser context.
const jobs = pages.flatMap((page) => ["static", "live"].flatMap((mode) => SIZES.map(([w, h]) => () => checkPage(browser, page, mode, w, h))));
const results = [];
const workers = Array.from({ length: 6 }, async () => {
  while (jobs.length) results.push(...await jobs.shift()());
});
await Promise.all(workers);
// In a fixed order, so the report reads the same every time.
const order = (r) => [r.page, r.mode, String(r.width).padStart(5), r.image, r.place].join(" ");
results.sort((a, b) => order(a).localeCompare(order(b)));

// --- Controls, on a blank page ---

const tab = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const controls = new Map();
const controlKey = (r) => `${r.page} ${r.file} ${r.box.x % 1} ${r.box.y % 1} ${r.box.w} ${r.box.h}`;
for (const r of results.filter((r) => !r.offScreen)) {
  if (controls.has(controlKey(r))) continue;
  const { x, y, w, h } = r.box;
  const text = pages.find((p) => p.name === r.page).files.find((f) => f.file === r.file).text;
  const sizing = `display:block;width:${w}px;height:${h}px`;
  let svg = text.replace(/<\?xml[^>]*>/, "");
  const root = svg.match(/<svg\b[^>]*>/)[0];
  svg = svg.replace(root, /\sstyle="/.test(root) ? root.replace(/\sstyle="/, ` style="${sizing};`) : root.replace(/<svg\b/, `<svg style="${sizing}"`));
  const src = "data:image/svg+xml;base64," + Buffer.from(text).toString("base64");
  const wrap = (inner) => `<!DOCTYPE html><body style="margin:0"><div style="position:absolute;left:${20 + (x % 1)}px;top:${20 + (y % 1)}px">${inner}</div></body>`;
  const clip = { x: 12, y: 12, width: Math.ceil(w + 16), height: Math.ceil(h + 16) };
  await tab.setContent(wrap(svg));
  const inline = await tab.screenshot({ clip });
  await tab.setContent(wrap(`<img style="${sizing}" src="${src}">`));
  await tab.evaluate(() => document.querySelector("img").decode());
  controls.set(controlKey(r), difference(inline, await tab.screenshot({ clip })));
}
await browser.close();

// --- Verdicts ---

const passes = (r) => {
  const control = controls.get(controlKey(r));
  return r.sameBox && r.diff >= 0 && r.diff <= control + Math.max(10, control * 0.1);
};
let failures = 0, scripts = 0, compared = 0;
for (const r of results) {
  if (r.offScreen) continue;
  compared += 1;
  if (passes(r)) continue;
  const staticPasses = r.mode === "live" && results.some((s) => s.mode === "static" && !s.offScreen
    && s.page === r.page && s.width === r.width && s.image === r.image && passes(s));
  const label = `${r.page} @${r.width} ${r.mode} image ${r.image + 1} (${r.file}) ${r.place}: box ${r.sameBox ? "same" : "differs"}, ${r.diff} pixels differ, control ${controls.get(controlKey(r))}`;
  if (staticPasses) { scripts += 1; console.log(`  SCRIPT ${label}`); }
  else { failures += 1; console.log(`  FAIL ${label}`); }
}
// Errors fail the test. Warnings are the lesson's own business, such as a range the page is too
// short to finish (an open issue), so they are reported but don't fail it.
for (const { where, mode, kind, text } of consoleProblems) {
  if (mode === "static" && /Failed to load resource|Page is not defined/.test(text)) continue; // scripts blocked on purpose
  if (kind === "warning") { console.log(`  note: console warning, ${where}: ${text}`); continue; }
  failures += 1;
  console.log(`  FAIL console error, ${where}: ${text}`);
}
const images = pages.reduce((n, p) => n + p.files.length, 0);
console.log(`svg-inlining-invisible pixels: ${images} inlined SVGs on ${pages.length} pages, ${compared} comparisons, ${failures} failure(s), ${scripts} script difference(s) to check by eye, in ${Math.round((Date.now() - started) / 1000)}s`);
if (process.env.KEEP) console.log(`  kept: ${site.dir} (difference images in pixel-diffs/)`);
site.cleanup();
process.exitCode = failures ? 1 : 0;
