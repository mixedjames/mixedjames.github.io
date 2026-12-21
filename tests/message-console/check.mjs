// Checks the build side of the message console (specs/message-console.md): each page carries
// exactly its own build messages, as the terminal printed them, in a
// <script type="application/json" data-build-messages> element; with "buildMessages": false in
// index.json, the page is exactly as without this feature.
//
// One scratch copy, with the real lessons removed to keep it quick, and three lessons:
//   messy    every kind of build message: no date, a Sass @warn in the stylesheet and in a
//            partial it uses, a @debug, an image without alt text and a refused SVG whose
//            reason holds "<style>", so the escaping is tested;
//   clean    nothing to report, so its messages are [];
//   quiet    the same mistakes as messy, with "buildMessages": false.
// The home page carries its messages too.
//
// Needs Node and Pandoc only. Exits 1 on any failure.
// Usage: node tests/message-console/check.mjs   (KEEP=1 keeps the temporary copy)
import fs from "node:fs";
import path from "node:path";
import { addLesson, buildCopy, scratchCopy } from "../lib/scratch-build.mjs";

let failures = 0;
function fail(message) {
  failures += 1;
  console.log(`  FAIL ${message}`);
}

const ELEMENT = /<script type="application\/json" data-build-messages>([\s\S]*?)<\/script>/;
// The element with its line, indentation and newline included, for taking it out of a page.
const LINE = /\n[ \t]*<script type="application\/json" data-build-messages>[\s\S]*?<\/script>(?=\n)/;

// A drawing that is fine, and one the build refuses: a <style> with an @ rule.
const GOOD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>\n`;
const REFUSED_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>@import "x.css";</style><rect width="10" height="10"/></svg>\n`;
const MESSY_MARKDOWN = `---\ntitle: Messy\n---\n\n# A section\n\nSome text.\n\n![](unlabelled.svg)\n\n![A refused drawing](refused.svg)\n`;
const MESSY_STYLE = `@use "page" as *;\n@use "partial";\n@warn "from the stylesheet: a < b </script>";\n@debug "a debug note";\n`;
const PARTIAL = `@warn "from the partial";\n`;

const dir = scratchCopy();
const content = path.join(dir, "content");

// Only the home page stays of the real content, so each build takes a second or two.
for (const entry of fs.readdirSync(content, { withFileTypes: true })) {
  if (entry.isDirectory()) fs.rmSync(path.join(content, entry.name), { recursive: true });
}
const homeIndex = path.join(content, "index.json");
const home = JSON.parse(fs.readFileSync(homeIndex, "utf8"));
fs.writeFileSync(homeIndex, `${JSON.stringify({ ...home, buildMessages: undefined }, null, 2)}\n`);

const messyFiles = { "unlabelled.svg": GOOD_SVG, "refused.svg": REFUSED_SVG };
addLesson(dir, { name: "messy", markdown: MESSY_MARKDOWN, files: messyFiles, index: { date: undefined, style: "messy.scss" } });
addLesson(dir, { name: "clean", markdown: "---\ntitle: Clean\n---\n\n# A section\n\nNothing wrong here.\n", index: {} });
addLesson(dir, { name: "quiet", markdown: MESSY_MARKDOWN, files: messyFiles, index: { date: undefined, style: "quiet.scss", buildMessages: false } });
for (const name of ["messy", "quiet"]) {
  fs.writeFileSync(path.join(content, name, `${name}.scss`), MESSY_STYLE);
  fs.writeFileSync(path.join(content, name, "_partial.scss"), PARTIAL);
}

const pageFile = (name) => path.join(dir, "output", name, `${name}.html`);
const read = (file) => fs.readFileSync(file, "utf8");
// The records in a page, or null if it has no element for them.
function recordsIn(html) {
  const match = ELEMENT.exec(html);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch (error) {
    fail(`the build messages element doesn't hold JSON (${error.message}); a message may have ended it early`);
    return [];
  }
}
// Every file in output/, as path → contents, for comparing whole builds.
function snapshot() {
  const files = new Map();
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.set(path.relative(dir, full), fs.readFileSync(full));
    }
  };
  walk(path.join(dir, "output"));
  return files;
}
function sameBuild(a, b, what) {
  const names = new Set([...a.keys(), ...b.keys()]);
  const differ = [...names].filter((name) => !a.has(name) || !b.has(name) || !a.get(name).equals(b.get(name)));
  if (differ.length) fail(`${what}: ${differ.length} file(s) differ: ${differ.slice(0, 5).join(", ")}`);
}

function mustBuild(build) {
  if (build.status !== 0) {
    console.log(build.log);
    throw new Error(`the build failed (exit ${build.status})`);
  }
  return build;
}

// 1. The messages each page carries.
const first = mustBuild(buildCopy(dir));
const firstOutput = snapshot();

const expected = {
  messy: [
    { page: "content/messy/index.json", kind: "warning", where: "content/messy/index.json", message: `no "date", so it is listed last` },
    { page: "content/messy/index.json", kind: "warning", where: "content/messy/_partial.scss:1:1", message: "from the partial" },
    { page: "content/messy/index.json", kind: "warning", where: "content/messy/messy.scss:3:1", message: "from the stylesheet: a < b </script>" },
    { page: "content/messy/index.json", kind: "debug", where: "content/messy/messy.scss:4:1", message: "a debug note" },
    { page: "content/messy/index.json", kind: "warning", where: "content/messy/messy.docx", message: "image has no alt text: media/rId9.svg" },
    { page: "content/messy/index.json", kind: "warning", where: "content/messy/messy.docx", message: "media/rId12.svg not inlined: <style> with an @ rule is not allowed" },
  ],
  clean: [],
};
for (const [name, records] of Object.entries(expected)) {
  const got = recordsIn(read(pageFile(name)));
  if (got === null) fail(`${name}: no build messages element`);
  else if (JSON.stringify(got) !== JSON.stringify(records)) {
    fail(`${name}: records differ\n      expected: ${JSON.stringify(records, null, 2).replaceAll("\n", "\n      ")}\n      got:      ${JSON.stringify(got, null, 2).replaceAll("\n", "\n      ")}`);
  }
}
const homeRecords = recordsIn(read(path.join(dir, "output", "index.html")));
if (homeRecords === null) fail("home: no build messages element");

// Every record's page is the page carrying it, and its keys come in the fixed order.
const carried = [];
for (const [name, file] of [["messy", pageFile("messy")], ["clean", pageFile("clean")], ["home", path.join(dir, "output", "index.html")]]) {
  const page = name === "home" ? "content/index.json" : `content/${name}/index.json`;
  for (const record of recordsIn(read(file)) ?? []) {
    if (record.page !== page) fail(`${name}: carries a record for ${record.page}`);
    if (Object.keys(record).join() !== "page,kind,where,message") fail(`${name}: keys in the order ${Object.keys(record).join()}`);
    carried.push(`${record.kind}: ${record.where}: ${record.message}`);
  }
}

// The records are the terminal's lines, word for word: every warning and debug line for a page
// that carries its messages is carried by that page.
const carrying = /^(warning|debug): content\/(messy\/|clean\/|index\.json)/;
const printed = first.log.split("\n").filter((line) => carrying.test(line));
if (JSON.stringify([...printed].sort()) !== JSON.stringify([...carried].sort())) {
  fail(`the carried records don't match the terminal's lines\n      printed: ${printed.join("\n               ")}\n      carried: ${carried.join("\n               ")}`);
}

// No message can end the element early: the element ends at its own </script>, and the page's
// raw text holds no "</script" inside it.
const messyHtml = read(pageFile("messy"));
const block = ELEMENT.exec(messyHtml)?.[1] ?? "";
if (block.includes("<")) fail("messy: a raw < inside the build messages element");
if (!block.includes("\\u003c/script>")) fail("messy: the </script> in a message isn't escaped as \\u003c");

// A page that opts out has no element.
if (recordsIn(read(pageFile("quiet"))) !== null) fail(`quiet: has a build messages element despite "buildMessages": false`);

// 2. Repeat builds are byte-identical.
mustBuild(buildCopy(dir));
sameBuild(firstOutput, snapshot(), "a repeat build");

// 3. true is the same as leaving the option out. With false, a page is exactly as without this
// feature: the page with its messages, less their element. The home page is compared, since its
// list of pages doesn't change.
const homeWith = read(path.join(dir, "output", "index.html"));
for (const [value, wanted, what] of [
  [true, homeWith, "the page with it left out"],
  [false, homeWith.replace(LINE, ""), "the page with its messages, less their element"],
]) {
  fs.writeFileSync(homeIndex, `${JSON.stringify({ ...home, buildMessages: value }, null, 2)}\n`);
  mustBuild(buildCopy(dir));
  const got = read(path.join(dir, "output", "index.html"));
  if (got !== wanted) fail(`home with buildMessages ${value}: differs from ${what}`);
  if (ELEMENT.test(got) !== value) fail(`home with buildMessages ${value}: ${value ? "has no" : "still has the"} element`);
}

// 4. Anything but true or false stops the build with one line.
fs.writeFileSync(homeIndex, `${JSON.stringify({ ...home, buildMessages: "yes" }, null, 2)}\n`);
const bad = buildCopy(dir);
const want = `error: content/index.json: "buildMessages" must be true or false`;
if (bad.status !== 1 || !bad.log.includes(want)) fail(`"buildMessages": "yes": expected exit 1 and "${want}", got exit ${bad.status}:\n${bad.log}`);

console.log(`message-console: ${expected.messy.length} build messages checked on 3 lessons and the home page, ${failures} failure(s)`);
if (process.env.KEEP) console.log(`  kept: ${dir}`);
bad.cleanup();
process.exitCode = failures ? 1 : 0;
