// Checks the page menu in the browser (specs/page-menu.md), on every page of the site and on
// lessons made here: `long` (many sections, with Heading 2s), `bare` (no headings), `short`
// (three short sections at its end) and `faulty`
// (a script that throws at load and again while scrolling, for the message console).
//
// Checked:
//   - on every page at six widths: the button is there at the top, middle and end, at least
//     44px each way, and is what a tap there hits; its close button is in the same place; no
//     sideways scroll; every element in <main> is where it is with the menu taken out;
//   - choosing each entry puts its section where a plain link does, closes the menu, updates
//     the address and keeps the query; Back returns to the earlier position;
//   - the title goes back to the start, where nothing is marked;
//   - Escape, a tap outside and a second tap on the same spot close it, and the keyboard alone
//     can open it, choose and close it;
//   - a long tree scrolls inside the menu while the page behind stays still, with a fade at the
//     bottom only while there is more below;
//   - the menu and the message console are never both open;
//   - the marked entry, and its parent, match the section worked out from positions measured
//     once at the top of the page: either side of every section's threshold, both ways, after
//     jumps, on the title page and at the bottom; with the menu left open and opened afresh;
//   - an entry just chosen stays marked until the reader scrolls, even at the end of the page;
//     opening an entry in a new tab or window marks nothing and leaves the menu open;
//   - opening a long tree shows the marked entry; nothing on the page changes while idle;
//   - opening a page at a section lands within 1px of where a link in the page puts it (3px on
//     a page without a script), for every section of every page, also with slow fonts, and the
//     page is laid out the same (no gap left at a pin); a time-driven animation it passes is
//     finished; a reload, Back from another page, and scrolling before the page's script or the
//     rest of the page has loaded, never move the reader;
//   - a lesson's script finds a character style in headings and text, not outside <main>;
//   - on the home page, Lessons works from the home view and from a search, which it clears
//     and Back returns to; Back, Forward, clearing and reloading work with both used together;
//   - without JavaScript it still opens and its entries still work; it doesn't print.
//
// Needs Playwright (with Chromium): set TEST_TOOLS (see tests/README.md). Exits 1 on any
// failure. KEEP=1 keeps the temporary build.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { addLesson, buildCopy, pagesOf, scratchCopy } from "../lib/scratch-build.mjs";

if (!process.env.TEST_TOOLS) {
  console.log("page-menu browser: skipped, because TEST_TOOLS isn't set (see tests/README.md)");
  process.exit(0);
}
const tools = createRequire(path.join(path.resolve(process.env.TEST_TOOLS), "noop.js"));
const { chromium } = tools("playwright");

const SIZES = [[360, 740], [390, 844], [768, 1024], [1100, 800], [1152, 720], [1440, 900]];
const LOCAL = "http://localhost/"; // The message console is on.
const PUBLISHED = "http://site.test/"; // It is off, as readers see the page.
const started = Date.now();

let failures = 0;
function check(ok, message, detail) {
  if (ok) return;
  failures += 1;
  console.log(`  FAIL ${message}${detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
}

// --- The build ---

const dir = scratchCopy();
const text = Array.from({ length: 4 }, () => "Some text, long enough to fill a few lines on a phone and to give the page some height.").join("\n\n");
addLesson(dir, {
  name: "long",
  markdown: `---\ntitle: Long\n---\n\n${Array.from({ length: 12 }, (_, i) =>
    `# Section ${i + 1}\n\n${text}\n\n## Part ${i + 1}a\n\n${text}\n\n## Part ${i + 1}b\n\n${text}`).join("\n\n")}\n`,
});
addLesson(dir, { name: "bare", markdown: "---\ntitle: Bare\n---\n\nNo headings here.\n" });
addLesson(dir, { name: "short", markdown: `---\ntitle: Short\n---\n\n# Start\n\n${text}\n\n${text}\n\n${text}\n\n# End one\n\nShort.\n\n# End two\n\nShort.\n\n# End three\n\nShort.\n` });
addLesson(dir, { name: "faulty", markdown: `---\ntitle: Faulty\n---\n\n# One\n\n${text}\n\n# Two\n\n${text}\n\n${text}\n`, index: { script: "faulty.js" } });
// A pin that closes up its place, then a section whose picture fades in over 3 seconds from a
// line just above that section's top, so it is on the screen when a link lands there.
addLesson(dir, {
  name: "timed",
  files: { "box.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90" width="90" height="90"><rect id="box" width="90" height="90"/></svg>` },
  markdown: `---\ntitle: Timed\n---\n\n# A [term]{custom-style="Key Term"}\n\nAnother [term]{custom-style="Key Term"}.\n\n![Held](box.svg)\n\n${text}\n\n${text}\n\n# After\n\n![Fades](box.svg)\n\n${text}\n\n${text}\n\n${text}\n\n# Last\n\nShort.\n`,
  index: { script: "timed.js" },
});
fs.writeFileSync(path.join(dir, "content", "timed", "timed.js"), `
const first = Page.FirstSection();
first.Element({ type: "image", index: 0 }).Pin({ start: "ebottom vbottom", drop: { after: first.Element({ type: "paragraph", index: -1 }) } });
const after = first.SectionAfter();
after.Element({ type: "image", index: 0 }).Animate({ start: { anchor: after, edges: "etop v10%" }, duration: "3s", opacity: [0, 1] });
Page.Element("Key Term").Class("found", { start: { anchor: first, edges: "etop vbottom" }, end: { anchor: first, edges: "ebottom vtop" } });
`);
fs.writeFileSync(path.join(dir, "content", "faulty", "faulty.js"),
  `addEventListener("scroll", () => { throw new Error("while scrolling"); }, { once: true });\nPage.Elemnt("typo");\n`);
const build = buildCopy(dir);
if (build.status !== 0) throw new Error(`the build failed:\n${build.log}`);
const output = path.join(dir, "output");

// --- In the browser ---

const browser = await chromium.launch();

// hold is { pattern, until }: requests matching pattern wait for the promise until. edit
// changes the page's HTML. With wait: "commit", open() returns as soon as the page starts.
async function open(address, { width = 390, height = 844, javaScriptEnabled = true, hold, edit, wait = "load" } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, javaScriptEnabled });
  const tab = await context.newPage();
  await tab.route("**/*", async (route) => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
    const file = path.join(output, rel);
    if (hold?.pattern.test(rel)) await hold.until;
    if (edit && rel.endsWith(".html")) return route.fulfill({ contentType: "text/html", body: edit(fs.readFileSync(file, "utf8")) });
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ path: file, ...(/\.m?js$/.test(rel) ? { contentType: "text/javascript" } : {}) });
  });
  await tab.goto(address, { waitUntil: wait });
  if (wait === "load" && javaScriptEnabled) {
    await tab.evaluate(() => document.fonts.ready);
    await tab.waitForTimeout(150);
  }
  return { tab, close: () => context.close() };
}

// Two frames: enough for a jump, and what the page's script does about it, to finish.
const settle = (tab) => tab.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const state = (tab) => tab.evaluate(() => ({
  open: document.getElementById("Page-Menu").matches(":popover-open"),
  console: document.querySelector(".message-console")?.hasAttribute("data-open") ?? null,
  y: scrollY,
  hash: location.hash,
  search: location.search,
}));
const isOpen = async (tab) => (await state(tab)).open;
const BUTTON = ".page-menu-button";
const boxOf = (tab, selector) => tab.evaluate((s) => {
  const { x, y, width, height } = document.querySelector(s).getBoundingClientRect();
  return { x, y, width, height };
}, selector);
const middle = (box) => [box.x + box.width / 2, box.y + box.height / 2];

// One page at one width: the button, layout and every entry.
async function checkPage(page, [width, height]) {
  const at = `${page.name} @${width}`;
  const { tab, close } = await open(`${PUBLISHED}${page.html}?keep=1`, { width, height });

  for (const share of [0, 0.5, 1]) {
    await tab.evaluate((s) => scrollTo(0, s * (document.documentElement.scrollHeight - innerHeight)), share);
    await settle(tab);
    const found = await tab.evaluate((selector) => {
      const button = document.querySelector(selector);
      const box = button.getBoundingClientRect();
      // Points across the button, inside its round shape.
      const points = [[0.5, 0.5], [0.5, 0.05], [0.5, 0.95], [0.05, 0.5], [0.95, 0.5]];
      return {
        width: box.width,
        height: box.height,
        inside: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
        hit: points.every(([x, y]) => button.contains(document.elementFromPoint(box.left + x * box.width, box.top + y * box.height))),
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    }, BUTTON);
    check(found.width >= 44 && found.height >= 44 && found.inside && found.hit, `${at}: the button can be tapped at ${share} of the page`, found);
    check(found.sideways === 0, `${at}: no sideways scroll`, found.sideways);
  }

  // Taking the button and the menu out moves nothing in the lesson.
  const moved = await tab.evaluate(() => {
    const boxes = () => [...document.querySelectorAll("main, main *")].map((node) => {
      const box = node.getBoundingClientRect();
      return `${box.x},${box.y},${box.width},${box.height}`;
    }).join();
    const nodes = document.querySelectorAll(".page-menu-button, .page-menu");
    const before = boxes();
    for (const node of nodes) node.style.display = "none";
    const without = boxes();
    for (const node of nodes) node.style.display = "";
    return before !== without;
  });
  check(!moved, `${at}: the menu moves nothing in <main>`);

  // Opening: the menu fits the screen, and its close button is where the button was.
  await tab.evaluate(() => scrollTo(0, 0));
  await settle(tab);
  const button = await boxOf(tab, BUTTON);
  await tab.mouse.click(...middle(button));
  await settle(tab);
  check(await isOpen(tab), `${at}: a tap opens the menu`);
  check(JSON.stringify(await boxOf(tab, ".page-menu-close")) === JSON.stringify(button), `${at}: the close button takes the button's place`);
  const fit = await tab.evaluate(() => {
    const menu = document.getElementById("Page-Menu");
    const box = menu.getBoundingClientRect();
    const short = [...menu.querySelectorAll("a")].filter((a) => a.getBoundingClientRect().height < 43.5).length;
    return {
      ok: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight && menu.scrollWidth <= menu.clientWidth,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      short,
      // With the whole tree in view, no fade.
      faded: menu.scrollHeight <= menu.clientHeight && menu.hasAttribute("data-more"),
    };
  });
  check(fit.ok && fit.sideways === 0 && fit.short === 0 && !fit.faded, `${at}: the open menu fits, with rows tall enough to tap`, fit);
  await tab.mouse.click(...middle(button));
  check(!(await isOpen(tab)), `${at}: a second tap on the same spot closes it`);

  // Every entry, against where a plain link in the page puts the same section. On the widths in
  // between, only the first and last: a jump doesn't depend on the menu's look.
  let links = await tab.evaluate(() => [...document.querySelectorAll(".page-menu a")].map((a) => a.getAttribute("href")));
  if (![390, 1440].includes(width)) links = [...new Set([links[0], links.at(-1)].filter(Boolean))];
  for (const href of links) {
    await tab.evaluate((h) => {
      const link = Object.assign(document.createElement("a"), { href: h });
      document.body.append(link);
      link.click();
      link.remove();
    }, href);
    await settle(tab);
    const want = (await state(tab)).y;
    await tab.evaluate(() => { history.replaceState(null, "", location.pathname + location.search); scrollTo(0, 200); });
    await settle(tab);
    const from = (await state(tab)).y;
    await tab.click(BUTTON);
    await tab.click(`.page-menu a[href="${href}"]`);
    await settle(tab);
    const now = await state(tab);
    check(Math.abs(now.y - want) <= 1 && !now.open && now.hash === (href === "#" ? "" : href) && now.search === "?keep=1", `${at}: choosing ${href}`, { want, now });
    if (href === "#") {
      await tab.click(BUTTON);
      const found = await marks(tab);
      await tab.keyboard.press("Escape");
      check(now.y === 0 && found.current === "", `${at}: the title goes back to the start, where nothing is marked`, { now, found });
    }
    if (href === "#" || href === links.at(-1)) {
      await tab.goBack();
      await settle(tab);
      const back = await state(tab);
      check(Math.abs(back.y - from) <= 1 && back.hash === "", `${at}: Back returns to where the reader was`, { from, back });
    }
  }
  await close();
}

async function checkClosing([width, height]) {
  const at = `long @${width}`;
  const { tab, close } = await open(`${PUBLISHED}long/long.html`, { width, height });
  const focused = () => tab.evaluate(() => document.activeElement.getAttribute("href") || document.activeElement.className || document.activeElement.localName);

  await tab.click(BUTTON);
  await tab.keyboard.press("Escape");
  check(!(await isOpen(tab)), `${at}: Escape closes it`);
  await tab.click(BUTTON);
  await tab.mouse.click(20, 20);
  check(!(await isOpen(tab)), `${at}: a tap outside closes it`);

  // The wheel over the menu, past the end of the tree and back past its top.
  await tab.evaluate(() => scrollTo(0, 1000));
  await tab.click(BUTTON);
  const menu = await boxOf(tab, ".page-menu");
  await tab.mouse.move(menu.x + 60, menu.y + 60);
  const inside = () => tab.evaluate(() => {
    const m = document.getElementById("Page-Menu");
    return { top: m.scrollTop, left: m.scrollHeight - m.clientHeight - m.scrollTop, y: scrollY };
  });
  check((await inside()).left > 100, `${at}: the long tree is taller than the menu`);
  // The fade over the last entry in view, once it has finished changing.
  const fade = async () => {
    await tab.waitForTimeout(200);
    return tab.evaluate(() => getComputedStyle(document.querySelector(".page-menu-foot"), "::before").opacity);
  };
  check((await fade()) === "1", `${at}: the fade shows while there is more below`, await fade());
  for (let i = 0; i < 8; i++) { await tab.mouse.wheel(0, 600); await tab.waitForTimeout(40); }
  await tab.waitForTimeout(150);
  const end = await inside();
  // Within 1px, as in menu.js, because browsers round the heights.
  check(end.left <= 1 && end.y === 1000, `${at}: the tree scrolls to its end, the page stays still`, end);
  const last = await tab.evaluate(() => {
    const link = [...document.querySelectorAll(".page-menu a")].at(-1);
    const box = link.getBoundingClientRect();
    // Both ends of the row: the close button is at the right.
    return [box.left + 5, box.right - 20].every((x) => [box.top + 5, box.bottom - 5].every((y) => link.contains(document.elementFromPoint(x, y))));
  });
  check((await fade()) === "0", `${at}: the fade goes at the end of the tree`, await fade());
  check(last, `${at}: the last entry is clear of the close button's strip`);
  await tab.keyboard.press("Escape");

  // The keyboard alone. The button is the first thing it reaches on the page.
  await tab.reload();
  await tab.keyboard.press("Tab");
  check((await focused()) === "page-menu-button", `${at}: Tab reaches the button first`, await focused());
  await tab.keyboard.press("Enter");
  check(await isOpen(tab), `${at}: Enter opens it`);
  await tab.keyboard.press("Tab");
  check((await focused()) === "#", `${at}: Tab goes into the menu, to the title first`, await focused());
  await tab.keyboard.press("Tab");
  check((await focused()) === "#section-1", `${at}: Tab goes into the menu`, await focused());
  await tab.keyboard.press("Escape");
  check(!(await isOpen(tab)) && (await focused()) === "page-menu-button", `${at}: Escape returns focus to the button`, await focused());
  await tab.keyboard.press("Space");
  await tab.keyboard.press("Tab");
  await tab.keyboard.press("Tab");
  await tab.keyboard.press("Tab");
  await tab.keyboard.press("Enter");
  await settle(tab);
  const chosen = await state(tab);
  const top = await tab.evaluate(() => document.getElementById("part-1a").getBoundingClientRect().top);
  check(!chosen.open && chosen.hash === "#part-1a" && Math.abs(top) <= 1, `${at}: Enter chooses an entry`, { chosen, top });
  // Focus must not be left on something hidden inside the closed menu.
  check(!(await tab.evaluate(() => document.getElementById("Page-Menu").contains(document.activeElement))), `${at}: focus leaves the closed menu`);

  await tab.emulateMedia({ media: "print" });
  check(await tab.evaluate(() => getComputedStyle(document.querySelector(".page-menu-button")).display === "none"), `${at}: the button doesn't print`);
  await close();
}

// The marks as shown: the current entry, and its parent.
const marks = (tab) => tab.evaluate(() => ({
  current: [...document.querySelectorAll(".page-menu [aria-current]")].map((a) => a.getAttribute("href")).join(),
  parent: [...document.querySelectorAll(".page-menu .page-menu-parent")].map((a) => a.getAttribute("href")).join(),
}));

// The marked entry over a whole page. The expected one comes from positions measured once, at
// the top (the layout never changes as the reader scrolls), and Pandoc's own section levels.
async function checkMarks(page, [width, height]) {
  const at = `${page.name} @${width}`;
  const { tab, close } = await open(`${PUBLISHED}${page.html}`, { width, height });
  const result = await tab.evaluate(async () => {
    const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const menu = document.getElementById("Page-Menu");
    const sections = [...document.querySelectorAll("main section.level2, main section.level3, main section.lessons")].map((node) => ({
      href: `#${node.id}`,
      top: node.getBoundingClientRect().top + scrollY,
      parent: node.classList.contains("level3") ? `#${node.parentElement.closest("section.level2").id}` : "",
    }));
    const end = document.documentElement.scrollHeight - innerHeight;
    const expected = (y) => {
      if (end > 0 && y >= end - 1) return sections[sections.length - 1];
      let found;
      for (const section of sections) if (section.top - y <= innerHeight / 2) found = section;
      return found;
    };
    const wrong = [];
    let compared = 0;
    const compare = (how) => {
      const want = expected(scrollY);
      const current = [...menu.querySelectorAll("[aria-current='location']")].map((a) => a.getAttribute("href")).join();
      const parent = [...menu.querySelectorAll(".page-menu-parent")].map((a) => a.getAttribute("href")).join();
      compared += 1;
      if (current !== (want?.href ?? "") || parent !== (want?.parent ?? "")) wrong.push({ how, y: scrollY, want: want?.href, current, parent });
    };
    // Two pixels either side of each threshold, as whole pixels round, and steps between.
    const stops = new Set([0, end]);
    for (const { top } of sections) for (const offset of [-2, 2]) stops.add(Math.round(top - innerHeight / 2 + offset));
    for (let y = 0; y < end; y += innerHeight) stops.add(Math.round(y));
    const near = (y) => sections.some(({ top }) => Math.abs(top - innerHeight / 2 - y) < 1);
    const path = [...stops].filter((y) => y >= 0 && y <= end && !near(y)).sort((a, b) => a - b);
    const jumps = [path.at(-1), path[0], path[Math.floor(path.length / 2)], path[0]];

    menu.showPopover();
    for (const [how, ys] of [["down", path], ["up", [...path].reverse()], ["jump", jumps]]) {
      for (const y of ys) {
        scrollTo(0, y);
        await frames();
        compare(how);
      }
    }
    menu.hidePopover();
    for (const y of [path[Math.floor(path.length / 3)], path.at(-1), 0]) {
      scrollTo(0, y);
      await frames();
      menu.showPopover();
      compare("opened");
      menu.hidePopover();
    }

    // Nothing changes on the page while nothing scrolls, with the menu open.
    menu.showPopover();
    await frames();
    let changes = 0;
    const observer = new MutationObserver((records) => { changes += records.length; });
    observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    await new Promise((done) => setTimeout(done, 200));
    observer.disconnect();
    return { wrong, compared, changes };
  });
  check(result.wrong.length === 0, `${at}: the marked entry (${result.wrong.length} of ${result.compared} wrong)`, result.wrong.slice(0, 3));
  check(result.changes === 0, `${at}: nothing changes while idle`, result.changes);
  compared += result.compared;
  await close();
}
let compared = 0;

async function checkChosen([width, height]) {
  const at = `short @${width}`;
  const { tab, close } = await open(`${PUBLISHED}short/short.html`, { width, height });
  const choose = async (href) => {
    await tab.click(BUTTON);
    await tab.click(`.page-menu a[href="${href}"]`);
    await tab.waitForTimeout(100);
  };
  const markedOnOpening = async () => {
    await tab.click(BUTTON);
    const found = await marks(tab);
    await tab.keyboard.press("Escape");
    return found;
  };
  // Opened in a new tab or window, an entry changes nothing here: the reader hasn't moved.
  for (const key of ["ControlOrMeta", "Shift"]) {
    await tab.click(BUTTON);
    const opened = tab.context().waitForEvent("page");
    await tab.click('.page-menu a[href="#end-one"]', { modifiers: [key] });
    await (await opened).close();
    const now = { ...(await state(tab)), ...(await marks(tab)) };
    check(now.open && now.y === 0 && now.hash === "", `${at}: ${key} and a click leaves the menu open and the page still`, now);
    await tab.keyboard.press("Escape");
    const found = await markedOnOpening();
    check(found.current === "", `${at}: ${key} and a click marks nothing`, found);
    if (await isOpen(tab)) await tab.keyboard.press("Escape");
  }
  // Three short sections at the end, none of which can reach the top of the screen.
  for (const href of ["#end-one", "#end-two"]) {
    await choose(href);
    const found = await markedOnOpening();
    check(found.current === href && found.parent === "", `${at}: ${href} stays marked once chosen`, found);
  }
  // Scrolled away and back to the very same place: by then the reader has scrolled.
  await tab.mouse.move(100, 200);
  await tab.mouse.wheel(0, -60);
  await tab.waitForTimeout(150);
  await tab.mouse.wheel(0, 300);
  await tab.waitForTimeout(150);
  const after = await markedOnOpening();
  check(after.current === "#end-three", `${at}: after scrolling, the last section is marked at the bottom`, after);
  await close();
}

async function checkLongTree([width, height]) {
  const at = `long @${width}`;
  const { tab, close } = await open(`${PUBLISHED}long/long.html`, { width, height });
  for (const id of ["part-11b", "section-6", "section-1"]) {
    await tab.evaluate((i) => scrollBy(0, document.getElementById(i).getBoundingClientRect().top - innerHeight / 2 + 2), id);
    await settle(tab);
    const y = (await state(tab)).y;
    await tab.click(BUTTON);
    await settle(tab);
    const shown = await tab.evaluate(() => {
      const box = document.querySelector(".page-menu [aria-current]").getBoundingClientRect();
      return {
        top: box.top - document.getElementById("Page-Menu").getBoundingClientRect().top,
        bottom: document.querySelector(".page-menu-foot").getBoundingClientRect().top - box.bottom -
          parseFloat(getComputedStyle(document.querySelector(".page-menu-foot"), "::before").height),
      };
    });
    const found = await marks(tab);
    check(found.current === `#${id}` && shown.top >= 0 && shown.bottom >= 0, `${at}: opening at ${id} shows its entry`, { found, shown });
    check((await state(tab)).y === y, `${at}: showing the entry leaves the page still`);
    await tab.keyboard.press("Escape");
  }
  await tab.evaluate(() => scrollTo(0, 0));
  await settle(tab);
  await tab.click(BUTTON);
  await settle(tab);
  check((await tab.evaluate(() => document.getElementById("Page-Menu").scrollTop)) === 0 && (await marks(tab)).current === "",
    `${at}: on the title page, the tree opens at its top with nothing marked`);
  await close();
}

const topOf = (tab, id) => tab.evaluate((i) => document.getElementById(i).getBoundingClientRect().top, id);

// Every section of a page opened directly, against a link followed in the loaded page.
async function checkLinks(page, [width, height], slowFonts) {
  const at = `${page.name} @${width}${slowFonts ? " with slow fonts" : ""}`;
  const address = `${PUBLISHED}${page.html}`;
  const within = await open(address, { width, height });
  const ids = await within.tab.evaluate(() => [...document.querySelectorAll("main section[id]")].filter((s) => s.getClientRects().length).map((s) => s.id));
  // Without a script, the landing is the browser's own, up to 2px out once the fonts arrive.
  const allowed = (await within.tab.evaluate(() => !!window.Page)) ? 1 : 3;
  // The long lesson has no script, so three of its sections stand for the rest.
  for (const id of page.name === "long" ? [ids[1], ids[20], ids.at(-1)] : ids) {
    await within.tab.evaluate((i) => { location.hash = ""; location.hash = i; }, id);
    await settle(within.tab);
    const place = () => ({ y: scrollY, height: document.documentElement.scrollHeight });
    const want = await within.tab.evaluate(place);
    const hold = slowFonts ? { pattern: /woff2$/, until: new Promise((done) => setTimeout(done, 500)) } : undefined;
    const direct = await open(`${address}#${id}`, { width, height, hold });
    const got = await direct.tab.evaluate(place);
    check(Math.abs(got.y - want.y) <= allowed, `${at}: opening #${id} lands on it`, { want, got });
    // A pin whose own place isn't closed up leaves a gap, which makes the page taller.
    check(got.height === want.height, `${at}: opening at #${id} lays the page out the same`, { want, got });
    linksOpened += 1;
    await direct.close();
  }
  await within.close();
}
let linksOpened = 0;

// Visits that must be left where the reader is. All on pages with pins above the section.
async function checkLeftAlone([width, height]) {
  const id = "animated-elements-section";
  const address = `${PUBLISHED}the-story-so-far/the-story-so-far.html#${id}`;
  const at = `the-story-so-far @${width}`;
  const y = (tab) => tab.evaluate(() => scrollY);

  // A reload, and Back from another page, from two places.
  const { tab, close } = await open(address, { width, height });
  for (const by of [450, -900]) {
    await tab.evaluate((d) => scrollBy(0, d), by);
    await tab.waitForTimeout(250);
    const before = await y(tab);
    await tab.reload();
    await tab.waitForTimeout(250);
    check(Math.abs((await y(tab)) - before) <= 1, `${at}: a reload keeps the reader's place`, { before, after: await y(tab) });
    await tab.goto(`${PUBLISHED}index.html`);
    await tab.goBack();
    await tab.waitForTimeout(250);
    check(Math.abs((await y(tab)) - before) <= 1, `${at}: Back from another page keeps the reader's place`, { before, after: await y(tab) });
  }
  await close();

  // Scrolling once the script has run, while something else is still loading.
  let release;
  const until = new Promise((done) => { release = done; });
  const slow = (html) => html.replace("</main>", '</main><img src="/slow.png" alt="" style="position: fixed; width: 1px; height: 1px">');
  const late = await open(address, { width, height, wait: "commit", hold: { pattern: /slow\.png$/, until }, edit: slow });
  await late.tab.waitForFunction(() => window.Page && document.readyState === "interactive" && scrollY > 0);
  await late.tab.waitForTimeout(250);
  check(Math.abs(await topOf(late.tab, id)) <= 1, `${at}: lands on the section before the page has finished loading`, await topOf(late.tab, id));
  await late.tab.mouse.move(100, 200);
  await late.tab.mouse.wheel(0, 300);
  await late.tab.waitForTimeout(250);
  const scrolled = await y(late.tab);
  release();
  await late.tab.waitForLoadState("load");
  await late.tab.waitForTimeout(250);
  check(Math.abs((await y(late.tab)) - scrolled) <= 1 && (await topOf(late.tab, id)) < -200, `${at}: scrolling before the page has loaded is left alone`, { scrolled, after: await y(late.tab) });
  await late.close();

  // A script that arrives after the browser has jumped and the reader has scrolled on. (Chrome
  // itself waits for a page's scripts before it jumps, whatever the reader has done, so the
  // script is taken out of the page and added later.)
  const SCRIPT = '<script type="module" src="../site/scroll.js"></script>';
  const early = await open(address, { width, height, edit: (html) => html.replace(SCRIPT, "").replace(/<script type="module" data-lesson-script[\s\S]*?<\/script>/, "") });
  const jumped = await y(early.tab);
  await early.tab.mouse.move(100, 200);
  await early.tab.mouse.wheel(0, -300);
  await early.tab.waitForTimeout(250);
  const moved = await y(early.tab);
  await early.tab.addScriptTag({ type: "module", url: "../site/scroll.js" });
  await early.tab.waitForFunction(() => window.Page);
  await early.tab.waitForTimeout(250);
  check(moved < jumped - 100 && Math.abs((await y(early.tab)) - moved) <= 1, `${at}: scrolling before the script arrives is left alone`, { jumped, moved, after: await y(early.tab) });
  await early.close();
}

async function checkTimed([width, height]) {
  const at = `timed @${width}`;
  const decoy = (html) => html.replace("<main>", '<p id="decoy" data-word-style="Key Term">Outside the lesson</p><main>');
  // With slow fonts too, since the script may then make its animations before the first landing.
  for (const fonts of [0, 500]) {
    const hold = { pattern: /woff2$/, until: new Promise((done) => setTimeout(done, fonts)) };
    const { tab, close } = await open(`${PUBLISHED}timed/timed.html#after`, { width, height, hold });
    const landed = await tab.evaluate(() => ({
      top: document.getElementById("after").getBoundingClientRect().top,
      opacity: [...document.querySelectorAll("#after p")].map((p) => getComputedStyle(p).opacity)[0],
    }));
    check(Math.abs(landed.top) <= 1 && landed.opacity === "1", `${at}, fonts ${fonts}ms late: the animation a link passes is finished`, landed);
    await close();
  }

  const lookups = await open(`${PUBLISHED}timed/timed.html`, { width, height, edit: decoy });
  await lookups.tab.evaluate(() => document.getElementById("a-term").scrollIntoView());
  await settle(lookups.tab);
  const found = await lookups.tab.evaluate(() => [...document.querySelectorAll("[data-page-state~=found]")].map((node) => node.id || node.parentElement.localName));
  check(found.join() === "h2,p", `${at}: a character style is found in the heading and the text only`, found);
  await lookups.close();
}

// The home page's search and its menu entry together. Each step gives what it does and what the
// page must then show: the view, the address, whether the list is at the top of the screen (or
// as near as the page can scroll), and how many history entries have been added.
async function checkHome([width, height]) {
  const run = async (name, start, steps) => {
    const { tab, close } = await open(`${PUBLISHED}index.html${start}`, { width, height });
    const lengthAtStart = await tab.evaluate(() => history.length);
    for (const [what, act, want] of steps) {
      await act(tab);
      await tab.waitForTimeout(150);
      const got = await tab.evaluate((before) => {
        const list = document.getElementById("lessons");
        const furthest = document.documentElement.scrollHeight - innerHeight;
        return {
          searching: document.querySelector("main").classList.contains("searching"),
          listed: list.getClientRects().length > 0,
          results: document.querySelectorAll(".search-results li").length > 0 && !document.querySelector(".search-results").hidden,
          box: document.getElementById("search-input").value,
          address: location.search + location.hash,
          atList: list.getClientRects().length > 0 && scrollY > 0 && (Math.abs(list.getBoundingClientRect().top) <= 1 || scrollY >= furthest - 1),
          added: history.length - before,
          menuOpen: document.getElementById("Page-Menu").matches(":popover-open"),
        };
      }, lengthAtStart);
      const search = /^\?q=(\w+)/.exec(want.address)?.[1] ?? "";
      const full = { searching: !!search, listed: !search, results: !!search, box: search, menuOpen: false, atList: false, ...want };
      check(JSON.stringify(Object.entries(full).sort()) === JSON.stringify(Object.entries(got).sort()), `home @${width}, ${name}: ${what}`, { want: full, got });
    }
    await close();
  };
  const lessons = async (tab) => { await tab.click(BUTTON); await tab.click('.page-menu a[href="#lessons"]'); };
  const start = async (tab) => { await tab.click(BUTTON); await tab.click('.page-menu a[href="#"]'); };
  const type = (word) => async (tab) => { await tab.focus("#search-input"); await tab.keyboard.type(word); };
  const escape = async (tab) => { await tab.focus("#search-input"); await tab.keyboard.press("Escape"); };
  const back = (tab) => tab.goBack();
  const forward = (tab) => tab.goForward();
  const reload = (tab) => tab.reload();

  await Promise.all([
    run("from a search", "", [
      ["typing searches", type("demo"), { address: "?q=demo", added: 1 }],
      ["Lessons clears it and shows the list", lessons, { address: "#lessons", atList: true, added: 2 }],
      ["Back returns to the search", back, { address: "?q=demo", added: 2 }],
      ["Forward returns to the list", forward, { address: "#lessons", atList: true, added: 2 }],
      ["Back again", back, { address: "?q=demo", added: 2 }],
      ["Escape clears it, to the entry before", escape, { address: "", added: 2 }],
    ]),
    run("from the home view", "", [
      ["Lessons shows the list", lessons, { address: "#lessons", atList: true, added: 1 }],
      ["choosing it again adds nothing", lessons, { address: "#lessons", atList: true, added: 1 }],
      ["typing then searches", type("demo"), { address: "?q=demo", added: 2 }],
      ["Lessons clears it", lessons, { address: "#lessons", atList: true, added: 3 }],
      ["Back to the search", back, { address: "?q=demo", added: 3 }],
      ["reloading keeps the search", reload, { address: "?q=demo", added: 3 }],
      ["Lessons after reloading", lessons, { address: "#lessons", atList: true, added: 3 }],
      ["reloading keeps the list", reload, { address: "#lessons", atList: true, added: 3 }],
    ]),
    run("to the start", "", [
      ["typing searches", type("demo"), { address: "?q=demo", added: 1 }],
      ["the title clears it", start, { address: "", added: 2 }],
      ["Back returns to the search", back, { address: "?q=demo", added: 2 }],
      ["Lessons shows the list", lessons, { address: "#lessons", atList: true, added: 2 }],
      ["the title leaves the list", start, { address: "", added: 3 }],
    ]),
    run("from a shared search", "?q=demo", [
      ["Lessons clears it", lessons, { address: "#lessons", atList: true, added: 1 }],
      ["Back returns to the search", back, { address: "?q=demo", added: 1 }],
      ["Escape clears it in place", escape, { address: "", added: 1 }],
    ]),
  ]);
}

async function checkConsole([width, height]) {
  const at = `faulty @${width}`;
  const { tab, close } = await open(`${LOCAL}faulty/faulty.html`, { width, height });
  const both = async (want, message) => {
    const now = await state(tab);
    check(now.open === want.open && now.console === want.console, `${at}: ${message}`, now);
  };
  await both({ open: false, console: true }, "the console opens by itself on an error");
  // By script, because on a phone the console's panel covers the button.
  await tab.evaluate(() => document.getElementById("Page-Menu").showPopover());
  await both({ open: true, console: false }, "opening the menu closes the console");
  await tab.evaluate(() => scrollBy(0, 100));
  await tab.waitForTimeout(150);
  await both({ open: true, console: false }, "an error while the menu is open doesn't open the console");
  check((await tab.textContent(".message-console-button")).startsWith("2 errors"), `${at}: but it is counted`);
  await tab.evaluate(() => document.querySelector(".message-console-button").click());
  await both({ open: false, console: true }, "opening the console closes the menu");
  await tab.click(".message-console-close");
  await tab.click(BUTTON);
  await both({ open: true, console: false }, "the menu opens after the console is closed");
  await close();
}

async function checkNoScript() {
  const { tab, close } = await open(`${PUBLISHED}long/long.html`, { javaScriptEnabled: false });
  await tab.click(BUTTON);
  check(await tab.isVisible(".page-menu"), "without JavaScript, the button opens the menu");
  await tab.click('.page-menu a[href="#section-2"]');
  check(tab.url().endsWith("#section-2"), "without JavaScript, an entry is still a link", tab.url());
  await close();
}

// Independent checks, a few at a time.
const jobs = [checkNoScript];
for (const size of [SIZES[1], SIZES[5]]) jobs.push(() => checkClosing(size), () => checkConsole(size), () => checkChosen(size), () => checkLongTree(size),
  () => checkLeftAlone(size), () => checkTimed(size), () => checkHome(size));
for (const page of pagesOf(dir)) for (const size of SIZES) {
  jobs.push(() => checkPage(page, size));
  // The long lesson's many sections take a while, and only its length differs between widths.
  if (page.name !== "long" || size === SIZES[1] || size === SIZES[5]) jobs.push(() => checkMarks(page, size));
}
for (const page of pagesOf(dir)) for (const size of [SIZES[1], SIZES[5]]) {
  jobs.push(() => checkLinks(page, size, false));
  if (page.name === "the-story-so-far" || page.name === "timed") jobs.push(() => checkLinks(page, size, true));
}
const count = jobs.length;
await Promise.all(Array.from({ length: 10 }, async () => {
  while (jobs.length) {
    const job = jobs.shift();
    try {
      await job();
    } catch (error) {
      check(false, `a check stopped: ${error.stack.split("\n").slice(0, 6).join(" ")}`);
    }
  }
}));
await browser.close();
build.cleanup();
console.log(`page-menu browser: ${count} checks run on ${pagesOf().length} pages and 5 lessons, ${compared} positions compared, ${linksOpened} links opened, ${failures} failure(s), in ${Math.round((Date.now() - started) / 1000)}s`);
process.exitCode = failures ? 1 : 0;
