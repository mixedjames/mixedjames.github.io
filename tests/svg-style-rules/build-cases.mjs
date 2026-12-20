// Builds every case in cases.mjs as one test lesson (one image per case, its alt text the
// case's name), and finds what the build did with each: the inlined <svg>, or the <img> left
// in its place with the build's reason. Used by check.mjs and pixels.mjs.
import { scratchBuild } from "../lib/scratch-build.mjs";
import { cases } from "./cases.mjs";

export function buildCases() {
  const files = {};
  let markdown = "---\ntitle: Style rules test\n---\n\n# Cases\n\n";
  for (const c of cases) {
    files[`svgs/${c.name}.svg`] = c.svg;
    markdown += `![${c.name}](svgs/${c.name}.svg)\n\n`;
  }
  const build = scratchBuild({ name: "style-test", markdown, files });

  // Each refusal names the image's media file; the page's <img> links that file to its case.
  const reasons = new Map();
  for (const warning of build.warnings) {
    const match = warning.match(/^(media\/\S+) not inlined: (.*)$/);
    if (match) reasons.set(match[1], match[2]);
  }
  const results = cases.map((c) => {
    const svg = build.page.match(new RegExp(`<svg [^>]*aria-label="${c.name}"[^>]*>[\\s\\S]*?</svg>`));
    const img = build.page.match(new RegExp(`<img src="\\./(media/[^"]+)"[^>]*alt="${c.name}"`));
    return { ...c, inlined: svg?.[0] ?? null, media: img?.[1] ?? null, reason: img ? reasons.get(img[1]) ?? null : null };
  });
  const explained = new Set(results.map((r) => r.media));
  const unexplained = build.warnings.filter((w) => {
    const match = w.match(/^(media\/\S+) not inlined: /);
    return !match || !explained.has(match[1]);
  });
  return { build, results, unexplained };
}
