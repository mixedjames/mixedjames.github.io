import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import * as report from "./report.mjs";
import { MARK as SVG_MARK, inlineSvgs } from "./svg.mjs";

const run = promisify(execFile);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const contentDir = path.join(root, "content");
const outputDir = path.join(root, "output");
// Pages use template.html; the home page uses home.html. Both include head.html.
const templates = {
  page: path.join(root, "build", "template.html"),
  home: path.join(root, "build", "home.html"),
};
const filter = path.join(root, "build", "word.lua");
// The site's Sass mixins, which a page's .scss stylesheet can @use. Build-time only: nothing
// here is copied to output/.
const sassDir = path.join(root, "build", "sass");
// Shared files (the site stylesheet and fonts), copied as-is to output/site/.
const siteDir = path.join(root, "build", "site");
const siteOutDir = path.join(outputDir, "site");

// A mistake in the content, such as a bad index.json. Reported as one line, without a stack
// trace, because the fix is in the content rather than the build.
class ContentError extends Error {}

async function findPageConfigs(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const found = entries.some((e) => e.isFile() && e.name === "index.json") ? [dir] : [];
  for (const entry of entries) {
    if (entry.isDirectory()) found.push(...(await findPageConfigs(path.join(dir, entry.name))));
  }
  return found;
}

// The fields that each type of index.json may have. Any other field is an error, because it is
// probably a typo.
const fields = {
  page: { required: ["type", "source", "output"], optional: ["style", "script", "date", "assets", "buildMessages"] },
  home: { required: ["type", "source", "output"], optional: ["style", "script", "assets", "buildMessages"] },
};

// Fields that are true or false rather than a string. The build puts each page's build messages
// in the page, for the console on the page (build/site/console.js), unless its index.json has
// "buildMessages": false.
const flagFields = ["buildMessages"];

// Fields that name a file in the same directory as the index.json.
const fileFields = ["source", "style", "script"];

// Checks the "assets" field: files that the page's stylesheet or script uses, such as
// background images, copied beside the page. The build never reads CSS or JS to find them.
// Each is a relative path with forward slashes, inside the page's directory. Returns nothing;
// calls fail(message) on a mistake.
async function checkAssets(dir, config, fail) {
  const { assets } = config;
  if (!Array.isArray(assets)) fail(`"assets" must be a list of file names`);
  const seen = new Set();
  for (const asset of assets) {
    if (typeof asset !== "string" || asset === "") fail(`"assets" must contain only non-empty strings`);
    const parts = asset.split("/");
    if (asset.includes("\\") || parts.some((part) => part === "" || part === "." || part === "..")) {
      fail(`asset ${asset} must be a relative path inside this directory, with forward slashes`);
    }
    // Compared without case, because macOS and Windows file systems ignore it.
    const key = asset.toLowerCase();
    // The build deletes and rewrites media/ for the images Pandoc extracts from the docx.
    if (parts[0].toLowerCase() === "media") fail(`asset ${asset} can't be in media/, which holds the docx's images`);
    if (key === config.output.toLowerCase()) fail(`asset ${asset} would overwrite the page itself`);
    if (seen.has(key)) fail(`asset ${asset} is listed twice`);
    seen.add(key);

    let info;
    try {
      info = await stat(path.join(dir, ...parts));
    } catch {
      fail(`asset ${asset} does not exist`);
    }
    if (!info.isFile()) fail(`asset ${asset} is not a file`);
  }
}

// The date given to undated pages, so that they sort after every dated one.
const undated = "0000-01-01";

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

// A real calendar date in the form YYYY-MM-DD.
function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

async function readConfig(dir) {
  const file = path.join(dir, "index.json");
  const name = configName(dir);
  const fail = (message) => {
    throw new ContentError(`${name}: ${message}`);
  };

  let config;
  try {
    config = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    fail(`not valid JSON (${error.message})`);
  }
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    fail("must be a JSON object");
  }

  const allowed = fields[config.type];
  if (!allowed) fail(`unknown type ${JSON.stringify(config.type)}`);
  for (const key of Object.keys(config)) {
    if (![...allowed.required, ...allowed.optional].includes(key)) fail(`unknown field "${key}"`);
  }
  for (const key of allowed.required) {
    if (!(key in config)) fail(`missing "${key}"`);
  }
  for (const [key, value] of Object.entries(config)) {
    if (key === "assets") continue; // A list, checked by checkAssets() below.
    if (flagFields.includes(key)) {
      if (typeof value !== "boolean") fail(`"${key}" must be true or false`);
      continue;
    }
    if (typeof value !== "string" || value === "") fail(`"${key}" must be a non-empty string`);
  }
  if ("assets" in config) await checkAssets(dir, config, fail);

  for (const key of fileFields) {
    if (key in config && !(await exists(path.join(dir, config[key])))) {
      fail(`"${key}" names ${config[key]}, which does not exist`);
    }
  }
  if (path.extname(config.source) !== ".docx") fail(`"source" must be a .docx file`);
  if ("style" in config && ![".css", ".scss"].includes(path.extname(config.style))) {
    fail(`"style" must be a .css or .scss file`);
  }
  if (path.basename(config.output) !== config.output || path.extname(config.output) !== ".html") {
    fail(`"output" must be a plain filename ending in .html`);
  }

  // The home page is content/index.json, and only it.
  const atRoot = dir === contentDir;
  if (config.type === "home") {
    if (!atRoot) fail(`a "home" page must be content/index.json`);
    if (config.output !== "index.html") fail(`the home page's "output" must be "index.html"`);
  } else if (atRoot) {
    fail(`content/index.json must be the home page, of type "home"`);
  }

  if (config.type === "page") {
    if (!("date" in config)) {
      report.warning(name, `no "date", so it is listed last`);
      config.date = undated;
    } else if (!isDate(config.date)) {
      fail(`"date" must be a real date in the form YYYY-MM-DD`);
    }
  }

  return config;
}

// Sass, loaded the first time a page needs it, so that pages with plain CSS build without it.
let sass;

// The page's stylesheet as CSS, or null if it has none. A .css file is used as it is; a .scss
// file is compiled with Sass. Called while checking, before anything is written, so a Sass
// error stops the build with the output untouched.
async function readStyle(dir, config) {
  if (!config.style) return null;
  const file = path.join(dir, config.style);
  if (path.extname(file) === ".css") return readFile(file, "utf8");

  if (!sass) {
    try {
      sass = await import("sass");
    } catch {
      throw new ContentError(`${path.relative(root, file)} needs Sass, which isn't installed: run npm ci`);
    }
  }

  // Where a Sass message points, such as content/renal/scene.scss:12:3. The file may be a
  // partial the stylesheet uses. Errors and most warnings give a span; @warn gives only a
  // stack, whose first line is "<path relative to the working directory> <line>:<column> …".
  const where = ({ span, stack }) => {
    if (span?.url) {
      return `${path.relative(root, fileURLToPath(span.url))}:${span.start.line + 1}:${span.start.column + 1}`;
    }
    const top = stack?.match(/^(.+?) (\d+):(\d+) /);
    if (top) return `${path.relative(root, path.resolve(top[1]))}:${top[2]}:${top[3]}`;
    return path.relative(root, file);
  };
  // Sass's messages can run over several lines; the build's are one line each.
  const oneLine = (message) => message.replace(/\s+/g, " ").trim();

  try {
    const result = sass.compile(file, {
      style: "expanded", // Readable output, never minified.
      charset: false, // No @charset or byte order mark, which mean nothing inside <style>.
      sourceMap: false,
      loadPaths: [sassDir],
      logger: {
        warn: (message, options) => report.warning(where(options), oneLine(message)),
        debug: (message, options) => report.debug(where(options), oneLine(message)),
      },
    });
    return `${result.css}\n`;
  } catch (error) {
    if (!(error instanceof sass.Exception)) throw error;
    throw new ContentError(`${where(error)}: ${oneLine(error.sassMessage)}`);
  }
}

// xmldom, loaded the first time a page has an SVG image, for build/svg.mjs.
let xmldom;

// Builds a page or the home page. css is the page's stylesheet, from readStyle(). extraArgs
// are passed to Pandoc as they are.
async function buildPage(dir, config, css, extraArgs = []) {
  const outDir = path.join(outputDir, path.relative(contentDir, dir));
  const includes = await mkdtemp(path.join(tmpdir(), "mixedjames-"));

  try {
    await mkdir(outDir, { recursive: true });
    await rm(path.join(outDir, "media"), { recursive: true, force: true });

    const args = [
      path.join(dir, config.source),
      "--from=docx+styles",
      "--to=html5",
      "--standalone",
      `--template=${templates[config.type]}`,
      `--lua-filter=${filter}`,
      "--mathml",
      "--section-divs",
      "--shift-heading-level-by=1", // The docx Title is the page's only <h1>.
      "--wrap=none",
      "--extract-media=.",
      `--output=${config.output}`,
      ...extraArgs,
    ];

    // The path from this page back to the output root, such as "../", for linking to the
    // shared files. Always uses forward slashes, as URLs do.
    const toRoot = path.relative(outDir, outputDir).split(path.sep).join("/");
    args.push(`--variable=siteroot:${toRoot ? `${toRoot}/` : ""}`);

    // The template links the site stylesheet first, so page styles can override it.
    if (css !== null) {
      const file = path.join(includes, "style.html");
      await writeFile(file, `<style>\n${css}</style>\n`);
      args.push(`--include-in-header=${file}`);
    }

    if (config.script) {
      const js = await readFile(path.join(dir, config.script), "utf8");
      const file = path.join(includes, "script.html");
      // A literal </script> inside the source would end the inline element early. The tag names
      // the file, so the message console can report its errors by the file's own lines (see
      // withLessonScriptLine()).
      await writeFile(file, `<script type="module" ${LESSON_SCRIPT}="${escapeHtml(config.script).replaceAll('"', "&quot;")}">\n${js.replaceAll("</script", "<\\/script")}</script>\n`);
      args.push(`--include-after-body=${file}`);
      // The page's script is a module, so it runs in strict mode, after site/scroll.js, which
      // the template loads just before it and which defines Page.
      args.push("--variable=pagescript");
    }

    // An empty element for the page's build messages, filled in below once they are all known.
    const carriesMessages = config.buildMessages !== false;
    if (carriesMessages) args.push("--variable=buildmessages");

    // Pandoc runs from the page's output directory so that media links are relative. Its
    // warnings, and the Lua filter's, are reported as the build's own, naming the page.
    const source = path.relative(root, path.join(dir, config.source));
    const { stderr } = await run("pandoc", args, { cwd: outDir });
    if (stderr) report.pandocMessages(source, stderr);

    // Pandoc's page is finished in three steps, each needing the one before.
    const pageFile = path.join(outDir, config.output);
    let html = await readFile(pageFile, "utf8");

    // SVG images become the SVG itself, so page scripts can reach their parts. Done after
    // Pandoc, because the SVGs exist only once Pandoc has extracted them.
    if (html.includes(SVG_MARK)) {
      if (!xmldom) {
        try {
          xmldom = await import("@xmldom/xmldom");
        } catch {
          throw new ContentError(`${path.relative(root, path.join(dir, config.source))} has SVG images, which need @xmldom/xmldom, which isn't installed: run npm ci`);
        }
      }
      html = await inlineSvgs(html, { outDir, source, xmldom });
    }

    // After inlining SVGs, the last step that can report a message.
    if (carriesMessages) html = withBuildMessages(html, report.messagesFor(configName(dir)));

    // Last, because the steps before it change the page's lines.
    if (config.script) html = withLessonScriptLine(html);

    await writeFile(pageFile, html);

    // Assets keep their paths relative to the page, so the page's CSS and script can use the
    // same relative URLs as in content/. An asset removed from the list stays in output until
    // incremental builds learn to delete stale output.
    for (const asset of config.assets ?? []) {
      const parts = asset.split("/");
      await mkdir(path.join(outDir, ...parts.slice(0, -1)), { recursive: true });
      await cp(path.join(dir, ...parts), path.join(outDir, ...parts));
    }
  } finally {
    await rm(includes, { recursive: true, force: true });
  }

  console.log(`built ${path.relative(root, path.join(outDir, config.output))}`);
}

// The page's index.json, relative to the repository, as report.mjs names the page.
function configName(dir) {
  return path.relative(root, path.join(dir, "index.json"));
}

// Fills the empty element head.html leaves for build messages with the page's messages, as
// indented JSON. Every < is escaped (\u003c, which JSON reads back as <), so no message can
// end the element early. The browser neither runs nor shows it.
const BUILD_MESSAGES = "<script type=\"application/json\" data-build-messages></script>";
function withBuildMessages(html, messages) {
  const at = html.indexOf(BUILD_MESSAGES);
  if (at === -1) throw new Error(`the page has no ${BUILD_MESSAGES} for its build messages`);
  const json = JSON.stringify(messages, null, 2).replaceAll("<", "\\u003c");
  const filled = BUILD_MESSAGES.replace("></", `>\n${json}\n</`);
  return html.slice(0, at) + filled + html.slice(at + BUILD_MESSAGES.length);
}

// Marks the lesson script's tag with the line of the page its first line is on, so the message
// console can turn a page line, as the browser reports an error in an inline script, into a
// line of the lesson's own file: file line = page line - data-first-line + 1.
const LESSON_SCRIPT = "data-lesson-script";
function withLessonScriptLine(html) {
  const tag = `<script type="module" ${LESSON_SCRIPT}=`;
  const at = html.indexOf(tag);
  if (at === -1) throw new Error(`the page has no ${tag} for its script`);
  const end = html.indexOf(">", at);
  // The script's first line is the line after its tag's.
  const firstLine = html.slice(0, at).split("\n").length + 1;
  return `${html.slice(0, end)} data-first-line="${firstLine}"${html.slice(end)}`;
}

function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

// Summarises a page for the home page list and search. build/summary.lua supplies the title,
// subtitle and keywords; the date and the address come from index.json.
async function summarisePage(dir, config) {
  const writer = path.join(root, "build", "summary.lua");
  const { stdout } = await run("pandoc", [
    path.join(dir, config.source),
    "--from=docx+styles",
    `--to=${writer}`,
  ]);
  const summary = JSON.parse(stdout);

  // A page without a Title is listed by its filename. The filter has already warned.
  const titleText = summary.titleText.trim() || config.output;
  const title = summary.title || escapeHtml(config.output);

  // Keys in a fixed order, so that generated JSON is stable and easy to read.
  return {
    // Relative to the output root, with forward slashes, as URLs use.
    url: path.join(path.relative(contentDir, dir), config.output).split(path.sep).join("/"),
    date: config.date,
    title,
    titleText,
    subtitle: summary.subtitle,
    subtitleText: summary.subtitleText.trim(),
    keywords: summary.keywords,
  };
}

const months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// "2026-11-05" becomes "5 November 2026". Undated pages show no date.
function formatDate(date) {
  if (date === undated) return "";
  const [year, month, day] = date.split("-").map(Number);
  return `${day} ${months[month - 1]} ${year}`;
}

// The home page's list of pages, for home.html. Titles and subtitles are already HTML.
function homeListArgs(pages) {
  const list = pages.map((page) => ({
    href: encodeURI(page.url).replaceAll("&", "&amp;"),
    date: page.date,
    dateText: formatDate(page.date),
    title: page.title,
    subtitle: page.subtitle,
  }));
  return [`--variable-json=pages:${JSON.stringify(list)}`];
}

// The search index, output/search.json, which the home page fetches when someone first types
// in the search box. Pages are newest first. Written with indentation, to stay readable.
async function writeSearchIndex(pages) {
  const index = pages.map((page) => ({
    url: page.url,
    date: page.date,
    dateText: formatDate(page.date),
    title: page.title,
    titleText: page.titleText,
    subtitle: page.subtitle,
    subtitleText: page.subtitleText,
    keywords: page.keywords,
  }));
  const file = path.join(outputDir, "search.json");
  await writeFile(file, `${JSON.stringify(index, null, 2)}\n`);
  console.log(`wrote ${path.relative(root, file)}`);
}

// Newest first. Pages with the same date are ordered by title, then address, so that the order
// never depends on the order the files were found in.
function byNewest(a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (a.titleText !== b.titleText) return a.titleText < b.titleText ? -1 : 1;
  return a.url < b.url ? -1 : 1;
}

process.on("uncaughtException", (error) => {
  if (!(error instanceof ContentError)) throw error;
  report.error(error.message);
  process.exit(1);
});

const pageDirs = await findPageConfigs(contentDir);

// output/site/ belongs to the shared files, so no page may be written inside it.
for (const dir of pageDirs) {
  const rel = path.relative(contentDir, dir);
  if (rel.split(path.sep)[0] === "site") {
    throw new ContentError(`${path.join("content", rel, "index.json")}: content/site/ is reserved for shared files`);
  }
}

// Read and check every index.json, and every stylesheet, before writing anything, so that a
// mistake in one leaves the output untouched.
const configs = [];
for (const dir of pageDirs) {
  report.startPage(configName(dir));
  const config = await readConfig(dir);
  configs.push({ dir, config, css: await readStyle(dir, config) });
}

// Replace rather than merge, so that files removed from build/site/ disappear from output.
await rm(siteOutDir, { recursive: true, force: true });
await cp(siteDir, siteOutDir, { recursive: true });
console.log(`copied ${path.relative(root, siteOutDir)}/`);

const summaries = [];
for (const { dir, config, css } of configs) {
  if (config.type !== "page") continue;
  report.startPage(configName(dir));
  await buildPage(dir, config, css);
  summaries.push(await summarisePage(dir, config));
}
const pages = summaries.sort(byNewest);

await writeSearchIndex(pages);

// The home page comes last, because it lists every other page.
for (const { dir, config, css } of configs) {
  if (config.type !== "home") continue;
  report.startPage(configName(dir));
  await buildPage(dir, config, css, homeListArgs(pages));
}

report.startPage(null);
report.summary();
