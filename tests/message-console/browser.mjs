// Checks the message console in the browser (specs/message-console.md).
//
// One scratch build of the whole site plus test lessons with deliberate mistakes:
//   mistakes   build messages (a refused SVG, a Sass @warn and @debug, no date) and runtime
//              ones: an empty lookup three times, an unknown option, Part() on the refused
//              SVG, a rejected promise and a typo that throws;
//   late       warnings at load, then errors thrown while scrolling;
//   silent     build messages left out ("buildMessages": false) and no runtime problems;
//   importing  a lesson script importing a file that doesn't exist;
//   syntax     a lesson script with a syntax error;
//   and `late` again with site/scroll.js missing.
// Pages are served from the build by request routing, as localhost (a local preview, so the
// console is on) and as site.test (a published host, so it is off).
//
// Checked:
//   - the console's list and counts match the browser's console, repeats counted, and its
//     build messages match those the build wrote into the page;
//   - it opens by itself on an error at load and on one while scrolling, doesn't for
//     warnings, and stays closed once the author closes it;
//   - each broken case shows exactly one broken message and none of its knock-on errors,
//     which the browser's console still has;
//   - build warnings are counted on the button without opening the console, and a page that
//     leaves build messages out says so and claims only "No page problems";
//   - off on site.test and with ?pagedebug=off: no console, and console-view.js never fetched;
//     on with ?pagedebug and ?scrolldebug;
//   - at all six widths, on every page: no sideways scroll, and no part of the console past the
//     screen's sides (being fixed, it can't cause sideways scrolling, only be cut off), closed
//     and open; every element in <main> in the same place with the console on and off.
//
// Needs Playwright (with Chromium): set TEST_TOOLS (see tests/README.md). Exits 1 on any
// failure. KEEP=1 keeps the temporary build.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { addLesson, buildCopy, pagesOf, scratchCopy } from "../lib/scratch-build.mjs";

if (!process.env.TEST_TOOLS) {
  console.log("message-console browser: skipped, because TEST_TOOLS isn't set (see tests/README.md)");
  process.exit(0);
}
const tools = createRequire(path.join(path.resolve(process.env.TEST_TOOLS), "noop.js"));
const { chromium } = tools("playwright");

const SIZES = [[360, 740], [390, 844], [768, 1024], [1100, 800], [1152, 720], [1440, 900]];
const LOCAL = "http://localhost/";
const PUBLISHED = "http://site.test/";

let failures = 0;
function fail(message) {
  failures += 1;
  console.log(`  FAIL ${message}`);
}

// --- The build ---

const GOOD = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect id="box" width="10" height="10"/></svg>\n`;
const REFUSED = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>@import "x.css";</style><rect width="10" height="10"/></svg>\n`;
const LONG = Array.from({ length: 30 }, (_, i) => `Paragraph ${i + 1} of the lesson, long enough to scroll.`).join("\n\n");
const lesson = (title) => `---\ntitle: ${title}\n---\n\n# A section\n\nSome text.\n\n![Refused](refused.svg)\n\n![Good](good.svg)\n\n${LONG}\n`;
const files = { "refused.svg": REFUSED, "good.svg": GOOD };

const dir = scratchCopy();
const LESSONS = {
  mistakes: {
    index: { style: "mistakes.scss", date: undefined },
    script: `
Page.Element("Nothing here");
Page.Element("Nothing here");
Page.Element("Nothing here");
Page.Element({ type: "table", wrong: 1 });
Page.Element({ type: "image", index: 0 }).Part("anything");
Page.Element({ type: "image", index: 1 }).Part("nope");
Promise.reject(new Error("a test rejection"));
Page.Elemnt("typo");
`,
  },
  late: {
    index: {},
    script: `
Page.Element("Nothing here");
let thrown = 0;
addEventListener("scroll", () => {
  const n = Math.floor(scrollY / 400);
  if (n > thrown) {
    thrown = n;
    throw new Error(\`thrown while scrolling, #\${n}\`);
  }
});
`,
  },
  silent: { index: { buildMessages: false }, script: `Page.FirstSection();\n` },
  importing: { index: {}, script: `import "./missing.js";\nPage.Element("Nothing here");\n` },
  syntax: { index: {}, script: `Page.Element("Nothing here");\nconst = 3;\n` },
};
for (const [name, { index, script }] of Object.entries(LESSONS)) {
  addLesson(dir, { name, markdown: lesson(name), files, index: { ...index, script: `${name}.js` } });
  fs.writeFileSync(path.join(dir, "content", name, `${name}.js`), script);
}
fs.writeFileSync(path.join(dir, "content", "mistakes", "mistakes.scss"), `@use "page" as *;\n@warn "a test warning";\n@debug "a test note";\n`);
const build = buildCopy(dir);
if (build.status !== 0) {
  console.log(build.log);
  throw new Error(`the build failed (exit ${build.status})`);
}
const output = path.join(dir, "output");
const url = (name) => `${name}/${name}.html`;

// --- In the browser ---

const browser = await chromium.launch();

// Opens a page, served from the build. Returns the tab, the browser's console as a list of
// { kind, text } (the runtime's lines without "[Page] ", and uncaught errors), and the paths
// requested. block names files to answer with 404.
async function open(address, { width = 390, height = 844, block = [] } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  const tab = await context.newPage();
  const consoleLines = [];
  const requested = [];
  tab.on("console", (m) => {
    const text = m.text();
    if (m.type() === "warning" && text.startsWith("[Page] ")) consoleLines.push({ kind: "warning", text: text.slice(7).replace(/ JSHandle@\w+$/, "") });
    if (m.type() === "error" && text.startsWith("[Page] ")) consoleLines.push({ kind: "error", text: text.slice(7).replace(/ JSHandle@\w+$/, "") });
  });
  tab.on("pageerror", (e) => consoleLines.push({ kind: "uncaught", text: e.message }));
  for (const host of [LOCAL, PUBLISHED]) {
    await tab.route(`${host}**`, (route) => {
      const rel = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
      requested.push(rel);
      const file = path.join(output, rel);
      if (block.includes(rel) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
      // .mjs isn't known to Playwright's types, and modules need a JavaScript type.
      return route.fulfill({ path: file, ...(/\.m?js$/.test(rel) ? { contentType: "text/javascript" } : {}) });
    });
  }
  await tab.goto(address, { waitUntil: "load" });
  await tab.evaluate(() => document.fonts.ready);
  await tab.waitForTimeout(200);
  return { tab, context, consoleLines, requested };
}

// The console as shown: whether it exists and is open, the button's text, and each item.
function shown(tab) {
  return tab.evaluate(() => {
    const root = document.querySelector(".message-console");
    if (!root) return null;
    return {
      open: root.hasAttribute("data-open"),
      inMain: !!root.closest("main"),
      button: root.querySelector(".message-console-button").textContent,
      note: !root.querySelector(".message-console-note").hidden,
      items: [...root.querySelectorAll(".message-console-item")].map((item) => ({
        kind: item.dataset.kind,
        build: item.querySelector(".message-console-kind").textContent.includes("build"),
        count: Number(item.querySelector(".message-console-count")?.textContent.slice(1) ?? 1),
        where: item.querySelector(".message-console-where")?.textContent ?? null,
        message: item.querySelector(".message-console-message").textContent,
      })),
    };
  });
}

// The button's text worked out from the browser's console and the page's build messages.
function expectedButton(consoleLines, buildRecords) {
  const errors = consoleLines.filter((l) => l.kind !== "warning").length;
  const warnings = consoleLines.filter((l) => l.kind === "warning").length + buildRecords.filter((r) => r.kind === "warning").length;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (!errors && !warnings) return "No problems";
  return [errors && plural(errors, "error"), warnings && plural(warnings, "warning")].filter(Boolean).join(" · ");
}

// The page's build messages, as the build wrote them.
function buildRecordsOf(name) {
  const html = fs.readFileSync(path.join(output, url(name)), "utf8");
  const block = /<script type="application\/json" data-build-messages>([\s\S]*?)<\/script>/.exec(html);
  return block ? JSON.parse(block[1]) : [];
}

// The console's list against the browser's console and the build's records: every runtime
// line is one item (repeats counted), every build record one build item, and nothing else.
function sameMessages(label, console_, consoleLines, buildRecords) {
  const runtime = console_.items.filter((i) => !i.build);
  const build_ = console_.items.filter((i) => i.build);
  const keys = console_.items.map((i) => JSON.stringify([i.kind, i.build, i.where, i.message]));
  if (new Set(keys).size !== keys.length) fail(`${label}: the same message is listed twice instead of counted`);

  const counted = new Map();
  for (const line of consoleLines) {
    const kind = line.kind === "uncaught" ? "error" : line.kind;
    const item = runtime.find((i) => i.kind === kind && (line.kind === "uncaught" ? i.message.includes(line.text) : i.message === line.text));
    if (!item) fail(`${label}: not in the console: ${line.kind}: ${line.text}`);
    else counted.set(item, (counted.get(item) ?? 0) + 1);
  }
  for (const item of runtime) {
    if ((counted.get(item) ?? 0) !== item.count) fail(`${label}: listed ×${item.count}, but the browser's console has ${counted.get(item) ?? 0}: ${item.message}`);
  }
  const wanted = buildRecords.map((r) => JSON.stringify([r.kind, r.where, r.message])).sort();
  const got = build_.map((i) => JSON.stringify([i.kind, i.where, i.message])).sort();
  if (JSON.stringify(wanted) !== JSON.stringify(got)) fail(`${label}: build messages differ\n      wanted: ${wanted.join("\n              ")}\n      got:    ${got.join("\n              ")}`);

  const want = expectedButton(consoleLines, buildRecords);
  if (console_.button !== want) fail(`${label}: the button says "${console_.button}", expected "${want}"`);
  const order = { broken: 0, error: 1, warning: 2, debug: 3 };
  const kinds = console_.items.map((i) => order[i.kind]);
  if (kinds.some((k, i) => i > 0 && k < kinds[i - 1])) fail(`${label}: not ordered by severity: ${console_.items.map((i) => i.kind).join(", ")}`);
}

// 1. A page full of mistakes: everything listed, counted and opened at load.
{
  const { tab, context, consoleLines } = await open(LOCAL + url("mistakes"));
  const c = await shown(tab);
  if (!c) fail("mistakes: no console");
  else {
    sameMessages("mistakes", c, consoleLines, buildRecordsOf("mistakes"));
    if (!c.open) fail("mistakes: didn't open by itself on errors at load");
    if (c.inMain) fail("mistakes: the console is inside <main>");
    if (!c.items.some((i) => i.count === 3)) fail("mistakes: the repeated lookup isn't counted ×3");
    if (!c.items.some((i) => i.kind === "debug" && i.build)) fail("mistakes: the Sass @debug note isn't listed");
    const part = c.items.find((i) => i.message.startsWith("Part(): image #1"));
    const refused = buildRecordsOf("mistakes").find((r) => r.message.includes("not inlined"));
    const file = refused?.message.split(" ")[0];
    if (!part || !file || !part.message.includes(file)) fail(`mistakes: the Part() error doesn't name ${file}, as the build's warning does`);
    const typo = c.items.find((i) => i.message.includes("Page.Elemnt"));
    if (!typo?.message.endsWith("(mistakes.js line 9)")) fail(`mistakes: the typo isn't reported at mistakes.js line 9: ${typo?.message}`);
    if (!consoleLines.some((l) => l.kind === "uncaught") || !consoleLines.some((l) => l.kind === "warning")) {
      fail("mistakes: the browser's console is missing what the lesson should produce");
    }
  }
  await context.close();
}

// 2. Warnings at load don't open it; an error while scrolling does; once closed, it stays
// closed, and the counts still change.
{
  const { tab, context, consoleLines } = await open(LOCAL + url("late"));
  let c = await shown(tab);
  if (!c || c.open) fail("late: opened, or is missing, with only warnings at load");
  if (c && c.button !== expectedButton(consoleLines, buildRecordsOf("late"))) fail(`late: the button says "${c?.button}" at load`);
  if (consoleLines.some((l) => l.kind !== "warning")) fail("late: the browser's console has errors at load");
  await tab.evaluate(() => scrollTo(0, 450));
  await tab.waitForTimeout(200);
  c = await shown(tab);
  if (!c?.open) fail("late: didn't open on an error thrown while scrolling");
  // A real click, so a Close button the author couldn't reach fails.
  await tab.click(".message-console-close", { timeout: 2000 }).catch((error) => fail(`late: couldn't click Close: ${error.message.split("\n")[0]}`));
  await tab.evaluate(() => scrollTo(0, 850));
  await tab.waitForTimeout(200);
  c = await shown(tab);
  if (c?.open) fail("late: reopened after the author closed it");
  if (c) sameMessages("late", c, consoleLines, buildRecordsOf("late"));
  if (consoleLines.filter((l) => l.kind === "uncaught").length !== 2) fail("late: expected two errors thrown while scrolling");
  await context.close();
}

// 3. Broken pages: one broken message each, none of its knock-on errors.
for (const [label, address, block, cause, knockOn] of [
  ["scroll.js missing", LOCAL + url("late"), ["site/scroll.js"], "../site/scroll.js, or a file it imports, couldn't be loaded", "Page is not defined"],
  ["import missing", LOCAL + url("importing"), [], "importing.js, or a file it imports, couldn't be loaded", null],
  ["syntax error", LOCAL + url("syntax"), [], "the page's script has a syntax error, so none of it ran", null],
]) {
  const { tab, context, consoleLines } = await open(address, { block });
  const c = await shown(tab);
  const broken = c?.items.filter((i) => i.kind === "broken") ?? [];
  const runtimeErrors = c?.items.filter((i) => !i.build && i.kind === "error") ?? [];
  if (broken.length !== 1 || !broken[0].message.startsWith(cause)) fail(`${label}: expected one broken message starting "${cause}", got ${JSON.stringify(broken.map((i) => i.message))}`);
  if (runtimeErrors.length) fail(`${label}: knock-on errors listed: ${runtimeErrors.map((i) => i.message).join("; ")}`);
  if (knockOn && !consoleLines.some((l) => l.text.includes(knockOn))) fail(`${label}: the browser's console should still have "${knockOn}"`);
  if (!c?.open) fail(`${label}: didn't open by itself`);
  if (c?.button !== "Script didn't run") fail(`${label}: the button says "${c?.button}"`);
  if (label === "syntax error" && !broken[0]?.message.endsWith("(syntax.js line 2)")) fail(`syntax error: not reported at syntax.js line 2: ${broken[0]?.message}`);
  await context.close();
}

// 4. Off and on.
for (const [address, on] of [
  [PUBLISHED + url("mistakes"), false],
  [LOCAL + url("mistakes") + "?pagedebug=off", false],
  [LOCAL + "index.html?pagedebug=off", false],
  [PUBLISHED + url("mistakes") + "?pagedebug", true],
  [PUBLISHED + url("mistakes") + "?scrolldebug", true],
  [LOCAL + "index.html", true],
]) {
  const { tab, context, requested } = await open(address);
  const c = await shown(tab);
  const fetchedView = requested.includes("site/console-view.js");
  if (on && (!c || !fetchedView)) fail(`${address}: should be on`);
  if (!on && (c || fetchedView)) fail(`${address}: should be off, but ${c ? "the console is on the page" : "console-view.js was fetched"}`);
  await context.close();
}

// 5. Build messages by default, and left out. The real non-inferiority lesson has a
// build warning (no date) and no runtime problems; if that is ever fixed, use another page with only build warnings.
{
  const name = "non-inferiority-trials";
  const records = buildRecordsOf(name);
  if (!records.some((r) => r.kind === "warning")) fail(`${name}: no build warning any more, so it can't test one alone`);
  const { tab, context, consoleLines } = await open(LOCAL + url(name));
  const c = await shown(tab);
  sameMessages(name, c, consoleLines, records);
  if (c.open) fail(`${name}: opened by itself for build warnings alone`);
  if (c.note) fail(`${name}: says build messages aren't included, but they are`);
  await context.close();
}
{
  const { tab, context } = await open(LOCAL + url("silent"));
  const c = await shown(tab);
  if (c.button !== "No page problems") fail(`silent: the button says "${c.button}", expected "No page problems"`);
  if (!c.note) fail("silent: doesn't say build messages aren't included");
  if (c.open || c.items.length) fail("silent: should be closed and empty");
  await context.close();
}

// 6. Layout, at every width on every page: no sideways scroll, closed or open, and nothing in
// <main> moved by the console. Read at the top of the page, after the console has drawn.
const layout = () => {
  const boxes = [...document.querySelectorAll("main *")].map((e) => {
    const r = e.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100).join(",");
  });
  // The console is fixed, so it can't make the page scroll sideways; instead, none of it may
  // reach past the screen's sides, where it would be cut off.
  const outside = [...document.querySelectorAll(".message-console *")].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && (r.left < -0.5 || r.right > innerWidth + 0.5);
  }).length;
  return { boxes, sideways: document.documentElement.scrollWidth - innerWidth, outside };
};
const pages = pagesOf(dir).map((p) => p.html.split(path.sep).join("/"));
const jobs = pages.flatMap((page) => SIZES.map(([width, height]) => async () => {
  const where = `${page} @${width}`;
  const on = await open(LOCAL + page, { width, height });
  const off = await open(`${LOCAL}${page}?pagedebug=off`, { width, height });
  const a = await on.tab.evaluate(layout);
  const b = await off.tab.evaluate(layout);
  if (a.sideways) fail(`${where}: scrolls sideways by ${a.sideways}px with the console on`);
  if (a.outside) fail(`${where}: ${a.outside} part(s) of the closed console reach past the screen's sides`);
  const moved = a.boxes.filter((box, i) => box !== b.boxes[i]).length;
  if (a.boxes.length !== b.boxes.length || moved) fail(`${where}: ${moved || "the number of"} element boxes in <main> differ with the console on and off`);
  const c = await shown(on.tab);
  if (!c) fail(`${where}: no console`);
  else {
    // Clicked through the DOM: this checks layout, not what the pointer can reach.
    if (!c.open) await on.tab.evaluate(() => document.querySelector(".message-console-button").click());
    const opened = await on.tab.evaluate(layout);
    if (opened.sideways) fail(`${where}: scrolls sideways by ${opened.sideways}px with the console open`);
    if (opened.outside) fail(`${where}: ${opened.outside} part(s) of the open console reach past the screen's sides`);
  }
  await on.context.close();
  await off.context.close();
}));
const workers = Array.from({ length: 6 }, async () => {
  while (jobs.length) {
    try {
      await jobs.shift()();
    } catch (error) {
      fail(`a layout check threw: ${error.message.split("\n")[0]}`);
    }
  }
});
await Promise.all(workers);

await browser.close();
console.log(`message-console browser: ${pages.length} pages at ${SIZES.length} widths, broken pages, on and off, ${failures} failure(s)`);
if (process.env.KEEP) console.log(`  kept: ${dir}`);
build.cleanup();
process.exitCode = failures ? 1 : 0;
