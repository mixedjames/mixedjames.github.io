// Runs the real build in a temporary copy of the repository, so tests never touch content/
// or output/.
//
// scratchSite() copies the repository (without .git, output/ and node_modules/, which is
// linked instead) into a new temporary folder and builds it as it is.
//
// scratchBuild({ name, markdown, files }) does the same with a test lesson added: it writes
// `files` (a map of relative path → text) beside the lesson's Markdown, turns the Markdown into
// content/<name>/<name>.docx with Pandoc, and adds its index.json.
//
// Both return:
//   dir      the temporary copy, holding the built output/;
//   log      everything the build printed (its warnings are on standard error);
//   status   the build's exit code;
//   cleanup  a function deleting the copy (left in place when KEEP is set, for looking into).
// For tests needing several lessons or several builds of one copy: scratchCopy() makes the
// copy, addLesson(dir, { name, markdown, files, index }) adds a lesson as scratchBuild() does
// (index holds fields to add to or replace in its index.json; a field set to undefined is left
// out; headingStyles, such as { "Kidney Scene": 1 }, makes Word styles based on Heading 1 or 2,
// for use as ::: {custom-style="Kidney Scene"}), and buildCopy(dir) builds it, returning dir, log, status and cleanup as above.
//
// scratchBuild() adds:
//   page     the built lesson's HTML;
//   warnings the build's warnings for the lesson's docx, each without its "warning: <docx>: "
//            prefix.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The repository these tests belong to.
export const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const LEFT_OUT = new Set([".git", "output", "node_modules", ".build-cache"]);

// Copies made by this process, deleted if it is interrupted (Ctrl-C, or killed) before a test
// cleans up, unless KEEP is set.
const copies = new Set();
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (!process.env.KEEP) for (const dir of copies) fs.rmSync(dir, { recursive: true, force: true });
    process.exit(130);
  });
}

function copyRepository() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mixedjames-test-"));
  copies.add(dir);
  fs.cpSync(repo, dir, {
    recursive: true,
    filter: (source) => !LEFT_OUT.has(path.relative(repo, source).split(path.sep)[0]),
  });
  fs.symlinkSync(path.join(repo, "node_modules"), path.join(dir, "node_modules"));
  return dir;
}

function build(dir) {
  const run = spawnSync(process.execPath, ["build/build.mjs"], { cwd: dir, encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });
  return {
    dir,
    log: run.stdout + run.stderr,
    status: run.status,
    cleanup: () => {
      if (!process.env.KEEP) fs.rmSync(dir, { recursive: true, force: true });
      copies.delete(dir);
    },
  };
}

export function scratchSite() {
  return build(copyRepository());
}

export function scratchCopy() {
  return copyRepository();
}

export function buildCopy(dir) {
  return build(dir);
}

// Pandoc's options for a reference document holding the heading styles, or none without any.
// Pandoc's own Lua reads and writes the zip, so tests need no other tool.
function referenceArgs(folder, headingStyles) {
  const names = Object.entries(headingStyles);
  if (!names.length) return [];
  const xml = names.map(([name, level]) =>
    `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${name.replaceAll(" ", "")}"><w:name w:val="${name}"/><w:basedOn w:val="Heading${level}"/></w:style>`).join("");
  fs.writeFileSync(path.join(folder, "styles.xml.part"), xml);
  fs.writeFileSync(path.join(folder, "reference.lua"), `
local function read(name) local f = assert(io.open(name, "rb")); local s = f:read("a"); f:close(); return s end
local archive = pandoc.zip.Archive(pandoc.pipe("pandoc", { "--print-default-data-file", "reference.docx" }, ""))
local entries = pandoc.List {}
for _, entry in ipairs(archive.entries) do
  local text = entry:contents()
  if entry.path == "word/styles.xml" then
    local at = text:find("</w:styles>", 1, true)
    text = text:sub(1, at - 1) .. read("styles.xml.part") .. text:sub(at)
  end
  entries:insert(pandoc.zip.Entry(entry.path, text))
end
local f = assert(io.open("reference.docx", "wb")); f:write(pandoc.zip.Archive(entries):bytestring()); f:close()
`);
  const made = spawnSync("pandoc", ["lua", "reference.lua"], { cwd: folder, encoding: "utf8" });
  if (made.status !== 0) throw new Error(`pandoc lua failed: ${made.stderr || made.error}`);
  return ["--reference-doc=reference.docx"];
}

export function addLesson(dir, { name, markdown, files = {}, index = {}, headingStyles = {} }) {
  const lesson = path.join(dir, "content", name);
  const sources = path.join(dir, "test-sources", name);
  fs.mkdirSync(lesson, { recursive: true });
  fs.mkdirSync(sources, { recursive: true });
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(sources, file)), { recursive: true });
    fs.writeFileSync(path.join(sources, file), text);
  }
  fs.writeFileSync(path.join(sources, `${name}.md`), markdown);
  // --quiet: Pandoc warns that it can't make PNG fallbacks for SVGs without rsvg-convert,
  // which doesn't matter here (the build uses the SVG). Implicit figures are off, so each
  // image stays in its own paragraph.
  const pandoc = spawnSync("pandoc", ["--quiet", "-f", "markdown-implicit_figures", `${name}.md`, "-o", path.join(lesson, `${name}.docx`), ...referenceArgs(sources, headingStyles)],
    { cwd: sources, encoding: "utf8" });
  if (pandoc.status !== 0) throw new Error(`pandoc failed: ${pandoc.stderr || pandoc.error}`);
  fs.writeFileSync(path.join(lesson, "index.json"), JSON.stringify({
    type: "page",
    source: `${name}.docx`,
    output: `${name}.html`,
    date: "2026-01-01",
    ...index,
  }, null, 2) + "\n");
}

export function scratchBuild({ name, markdown, files = {} }) {
  const dir = copyRepository();
  addLesson(dir, { name, markdown, files });

  const result = build(dir);
  const prefix = `warning: content/${name}/${name}.docx: `;
  const pageFile = path.join(dir, "output", name, `${name}.html`);
  return {
    ...result,
    page: fs.existsSync(pageFile) ? fs.readFileSync(pageFile, "utf8") : "",
    warnings: result.log.split("\n").filter((line) => line.startsWith(prefix)).map((line) => line.slice(prefix.length)),
  };
}

// Every SVG image in a docx, as { file, text }, extracted by Pandoc as the build does, so file
// names match the build's media/ names.
export function svgsInDocx(docx) {
  const media = fs.mkdtempSync(path.join(os.tmpdir(), "mixedjames-media-"));
  try {
    spawnSync("pandoc", ["--quiet", docx, `--extract-media=${media}`, "-t", "plain", "-o", path.join(media, "out.txt")]);
    const folder = path.join(media, "media");
    if (!fs.existsSync(folder)) return [];
    return fs.readdirSync(folder).filter((f) => f.endsWith(".svg")).sort()
      .map((file) => ({ file, text: fs.readFileSync(path.join(folder, file), "utf8") }));
  } finally {
    fs.rmSync(media, { recursive: true, force: true });
  }
}

// Every page the build makes, from each content/**/index.json: { name, docx, html }, where
// html is the page's path inside output/.
export function pagesOf(dir = repo) {
  const pages = [];
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "index.json") {
        const index = JSON.parse(fs.readFileSync(full, "utf8"));
        const rel = path.relative(path.join(dir, "content"), folder);
        pages.push({
          name: rel || "home",
          docx: path.join(folder, index.source),
          html: path.join(rel, index.output ?? "index.html"),
        });
      }
    }
  };
  walk(path.join(dir, "content"));
  return pages.sort((a, b) => a.name.localeCompare(b.name));
}
