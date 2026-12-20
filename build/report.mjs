// The build's messages: warnings, debug output from Sass, and errors, each one line, in the form
// "warning: <where>: <message>". Shared by build.mjs and svg.mjs, so they all look alike and are
// counted in one place.
//
// Each message is also kept as a record under the page the build is working on (startPage()),
// so a page can carry its own messages for the console on the page (build/site/console.js),
// when its index.json asks for them with "buildMessages": true. The page is given by the build,
// not worked out from where, because a page's messages can name its index.json, its docx, or a
// Sass partial it uses.
//
// In a terminal, warnings are yellow and errors bold red, so they stand out among the "built"
// lines. Piped or redirected output stays plain text, and so does a terminal when NO_COLOR is
// set to anything but an empty string (https://no-color.org).

const colour =
  process.stderr.isTTY === true && !(process.env.NO_COLOR !== undefined && process.env.NO_COLOR !== "");

const YELLOW = "\x1b[33m";
const BOLD_RED = "\x1b[1;31m";
const RESET = "\x1b[0m";

function paint(code, text) {
  return colour ? `${code}${text}${RESET}` : text;
}

let warnings = 0;

// The page the build is working on, named by its index.json (content/renal/index.json), and
// every page's messages so far, in the order they were made.
let currentPage = null;
const records = new Map();

// Files the messages that follow under page, until the next call.
export function startPage(page) {
  currentPage = page;
}

// The page's messages as records, keys in a fixed order: page, kind ("warning" or "debug"),
// where, message. where and message are exactly as printed.
export function messagesFor(page) {
  return records.get(page) ?? [];
}

function keep(kind, where, message) {
  if (currentPage === null) return;
  if (!records.has(currentPage)) records.set(currentPage, []);
  records.get(currentPage).push({ page: currentPage, kind, where, message });
}

// A warning about a page or a file. where names it, such as content/renal/content.docx.
export function warning(where, message) {
  warnings++;
  keep("warning", where, message);
  console.warn(paint(YELLOW, `warning: ${where}: ${message}`));
}

// Sass's @debug output, which an author asked for, so it is neither coloured nor counted.
export function debug(where, message) {
  keep("debug", where, message);
  console.warn(`debug: ${where}: ${message}`);
}

// A mistake that stops the build.
export function error(message) {
  console.error(paint(BOLD_RED, `error: ${message}`));
}

// Pandoc's messages for one page, from its standard error, as the build's own warnings. Pandoc
// and the Lua filter write "[WARNING] Message", whose continuation lines, if any, are
// indented. Anything else Pandoc writes is reported too, never dropped.
export function pandocMessages(where, stderr) {
  const messages = [];
  for (const line of stderr.split("\n")) {
    if (line.trim() === "") continue;
    const tagged = /^\[(\w+)\]\s*(.*)$/.exec(line);
    if (tagged) {
      const [, level, text] = tagged;
      messages.push(level === "WARNING" ? text : `${level.toLowerCase()}: ${text}`);
    } else if (/^\s/.test(line) && messages.length > 0) {
      messages[messages.length - 1] += ` ${line.trim()}`;
    } else {
      messages.push(line.trim());
    }
  }
  // Lower-cased like the build's own messages, unless it starts with an acronym, such as SVG.
  for (const message of messages) {
    warning(where, /^[A-Z][a-z]/.test(message) ? message.charAt(0).toLowerCase() + message.slice(1) : message);
  }
}

// The closing line, when there were warnings, such as "3 warnings".
export function summary() {
  if (warnings > 0) {
    console.warn(paint(YELLOW, `${warnings} warning${warnings === 1 ? "" : "s"}`));
  }
}
