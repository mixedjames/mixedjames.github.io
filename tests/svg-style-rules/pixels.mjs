// Checks that translating <style> rules loses nothing: every translated SVG must look exactly
// like its original file shown as an <img>.
//
// The images: every "inline" case in cases.mjs, and every SVG with a <style> in the
// repository's own docx files (found by the ID on its root, as Office icons have), all as
// built by the real build in a temporary copy. Each is drawn on a bare page (no site CSS,
// white, whole-pixel position, natural size) three ways:
//   original     the original file, as an <img>;
//   translated   the <svg> exactly as the build wrote it, inline;
//   untranslated the original inline with its <style> deleted, not translated: a control,
//                which must differ from the original wherever a rule changes anything, to show
//                the comparison can fail.
// Translated and original must match exactly (threshold 0, anti-aliasing counted).
//
// Needs Playwright (with Chromium), pixelmatch and pngjs, which are never installed in this
// repository: set TEST_TOOLS to a folder whose node_modules holds them (see tests/README.md).
// Exits 1 on any failure. KEEP=1 keeps the temporary build and the difference images.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { pagesOf, repo, svgsInDocx } from "../lib/scratch-build.mjs";
import { buildCases } from "./build-cases.mjs";

if (!process.env.TEST_TOOLS) {
  console.log("svg-style-rules pixels: skipped, because TEST_TOOLS isn't set (see tests/README.md)");
  process.exit(0);
}
const tools = createRequire(path.join(path.resolve(process.env.TEST_TOOLS), "noop.js"));
const { chromium } = tools("playwright");
const { PNG } = tools("pngjs");
const pixelmatchModule = tools("pixelmatch");
const pixelmatch = pixelmatchModule.default ?? pixelmatchModule;

const { build, results } = buildCases();
const images = results
  .filter((r) => r.expect === "inline" && r.inlined)
  .map((r) => ({ name: r.name, original: r.svg, built: r.inlined }));

// The repository's own SVGs with a <style>, from each page's docx, found in its built page by
// the ID on the drawing's root.
for (const page of pagesOf()) {
  const html = fs.readFileSync(path.join(build.dir, "output", page.html), "utf8");
  for (const { file, text: original } of svgsInDocx(page.docx)) {
    if (!/<style/.test(original)) continue;
    const id = original.match(/<svg\b[^>]*\sid="([^"]+)"/)?.[1];
    const built = id && html.match(new RegExp(`<svg [^>]*data-svg-part="${id}"[^>]*>[\\s\\S]*?</svg>`))?.[0];
    images.push({
      name: `${path.relative(repo, page.docx)} ${file}`,
      original,
      built,
      missing: !id ? "its root has no ID to find it by" : !built ? "not inlined" : null,
    });
  }
}

const diffs = path.join(build.dir, "pixel-diffs");
fs.mkdirSync(diffs);
// The size an image is drawn at: its width and height, or its viewBox's.
const sizeOf = (svg) => {
  const root = svg.match(/<svg\b[^>]*>/)[0];
  const width = root.match(/\swidth="([\d.]+)"/), height = root.match(/\sheight="([\d.]+)"/);
  if (width && height) return [Number(width[1]), Number(height[1])];
  const box = root.match(/\sviewBox="[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/);
  return [Number(box[1]), Number(box[2])];
};
// Sizes an inline <svg> with a style attribute on its root, adding to one it has.
const sized = (svg, [w, h]) => {
  const sizing = `display:block;width:${w}px;height:${h}px`;
  const root = svg.match(/<svg\b[^>]*>/)[0];
  return svg.replace(root, /\sstyle="/.test(root)
    ? root.replace(/\sstyle="/, ` style="${sizing};`)
    : root.replace(/<svg\b/, `<svg style="${sizing}"`));
};
const page = (inner) => `<!DOCTYPE html><body style="margin:0;background:#fff"><div style="position:absolute;left:20px;top:20px">${inner}</div></body>`;

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 600, height: 600 } });
const shoot = async (html, [w, h], isImg) => {
  await tab.setContent(page(html));
  if (isImg) await tab.evaluate(() => document.querySelector("img").decode());
  return PNG.sync.read(await tab.screenshot({ clip: { x: 12, y: 12, width: Math.ceil(w) + 16, height: Math.ceil(h) + 16 } }));
};
const compare = (a, b, file) => {
  const out = new PNG({ width: a.width, height: a.height });
  const n = pixelmatch(a.data, b.data, out.data, a.width, a.height, { threshold: 0, includeAA: true });
  if (n && file) fs.writeFileSync(file, PNG.sync.write(out));
  return n;
};

let failures = 0;
let insensitive = [];
for (const image of images) {
  if (image.missing) {
    failures += 1;
    console.log(`  FAIL ${image.name}: ${image.missing}`);
    continue;
  }
  const size = sizeOf(image.original);
  const url = "data:image/svg+xml;base64," + Buffer.from(image.original).toString("base64");
  const original = await shoot(`<img style="display:block;width:${size[0]}px;height:${size[1]}px" src="${url}">`, size, true);
  const translated = await shoot(sized(image.built, size), size, false);
  const untranslated = await shoot(sized(image.original.replace(/<\?xml[^>]*>/, "").replace(/<style[\s\S]*?<\/style>/g, ""), size), size, false);
  const differ = compare(original, translated, path.join(diffs, `${image.name.replace(/[^\w.-]+/g, "_")}.png`));
  if (differ) {
    failures += 1;
    console.log(`  FAIL ${image.name}: ${differ} pixels differ from the original`);
  }
  if (!compare(original, untranslated)) insensitive.push(image.name);
}
await browser.close();

console.log(`svg-style-rules pixels: ${images.length} images, ${failures} failure(s)`);
// Expected here: a case where the element's own style attribute wins anyway, a rule matching
// nothing, and real files whose rules repeat their attributes (all Office icons so far).
console.log(`  deleting the <style> instead changes nothing for ${insensitive.length}: ${insensitive.join(", ") || "none"}`);
if (process.env.KEEP) console.log(`  kept: ${build.dir} (difference images in pixel-diffs/)`);
build.cleanup();
process.exitCode = failures ? 1 : 0;
