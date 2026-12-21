// The message console's collector: gathers the page's build messages and the runtime's, for
// authors checking a lesson. See specs/message-console.md.
//
// Loaded on every page from head.html, before site/scroll.js and the lesson's own script, so
// nothing they report is missed. Modules run in the order the page lists them, once the page
// has been read, so this one runs first.
//
// On a local preview (localhost, 127.0.0.1, [::1] or a file: page), or anywhere with
// ?pagedebug or ?scrolldebug in the address, it collects:
//   - the page's build messages, which the build writes into the page unless its
//     index.json has "buildMessages": false;
//   - every error and warning the Page runtime reports (scroll.js hands them over);
//   - errors nothing caught, and promises rejected with nothing to handle them;
//   - "broken" messages, when the page's script couldn't run at all: a script that failed to
//     load, a file the lesson script imports that failed to load, or a syntax error in the
//     lesson script. Errors nothing caught after one are left out, because they are its
//     knock-on effects (Page is not defined, once scroll.js is missing).
// ?pagedebug=off turns it off anywhere, so a page can be seen as a reader sees it. Off, it does
// nothing at all. Everything still reaches the browser's console as before, whether on or off.
//
// The console itself, the button and the panel, is console-view.js, loaded only when on, so
// readers never download it.
//
// Nothing here is public: lesson scripts can't read, add or clear messages, and nothing goes
// on window. The only export, claimReporter(), gives its reporter once, to scroll.js, which
// runs before the lesson script.

const params = new URLSearchParams(location.search);
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const ON =
  params.get("pagedebug") !== "off" &&
  (params.has("pagedebug") ||
    params.has("scrolldebug") ||
    location.protocol === "file:" ||
    LOCAL_HOSTS.includes(location.hostname));

// Every message so far, build messages first, then the runtime's in the order they happened.
// Each is { source: "build" | "page", kind: "broken" | "error" | "warning" | "debug", where,
// message, element, count }. where is the file a build message names (null for the
// runtime's); element is what a runtime message is about, where the runtime gave one; count is
// how many times an identical message (same source, kind, where and text) arrived.
const messages = [];
const byKey = new Map();

// Whether the page carries its build messages (it doesn't with "buildMessages": false in
// index.json), so an empty list can be told from one that was left out.
let buildMessagesIncluded = false;

// Whether the page's script couldn't run, after which uncaught errors are knock-on effects.
let broken = false;

// The view, once loaded: told after each new message, so it can update.
let view = null;

function add(source, kind, where, message, element = null) {
  const key = JSON.stringify([source, kind, where, message]);
  const known = byKey.get(key);
  if (known) {
    known.count += 1;
  } else {
    const entry = { source, kind, where, message, element, count: 1 };
    messages.push(entry);
    byKey.set(key, entry);
  }
  view?.changed();
}

// The runtime's arguments to console_.warn() or console_.error() as one message and the
// element it is about: strings and other values joined with spaces, an Error as its message,
// the first element kept apart.
function fromArguments(args) {
  let element = null;
  const words = [];
  for (const arg of args) {
    if (arg instanceof Element) element ??= arg;
    else if (arg instanceof Error) words.push(`${arg.name}: ${arg.message}`);
    else words.push(String(arg));
  }
  return { message: words.join(" "), element };
}

// Gives the runtime's reporter once. scroll.js claims it as it loads, before the lesson
// script runs, so a lesson script that imports this file gets null.
let claimed = false;
export function claimReporter() {
  if (claimed) return null;
  claimed = true;
  const report = (kind) => (...args) => {
    if (!ON) return;
    const { message, element } = fromArguments(args);
    add("page", kind, null, message, element);
  };
  return { error: report("error"), warn: report("warning") };
}

// The build's messages, as build.mjs wrote them into the page.
function readBuildMessages() {
  const block = document.querySelector('script[type="application/json"][data-build-messages]');
  if (!block) return;
  buildMessagesIncluded = true;
  for (const { kind, where, message } of JSON.parse(block.textContent)) {
    add("build", kind, where, message);
  }
}

// Where an uncaught error happened, as " (the-story-so-far.js line 8)", when the browser says.
// The lesson script is inline in the page, so the browser counts its lines from the top of the
// page; the build marks its tag with its file and first line, to count from the file's own.
function line(event) {
  if (!event.lineno) return "";
  if (event.filename === location.href || event.filename === "") {
    const lesson = document.querySelector("script[data-lesson-script][data-first-line]");
    const first = Number(lesson?.dataset.firstLine);
    if (lesson && event.lineno >= first) {
      return ` (${lesson.dataset.lessonScript} line ${event.lineno - first + 1})`;
    }
    return ` (line ${event.lineno} of the page)`;
  }
  return ` (${new URL(event.filename).pathname.split("/").slice(-2).join("/")} line ${event.lineno})`;
}

// The browser reports a script, or any file it imports, failing to load as an error on the
// script's own element, without saying which file.
function scriptFailed(script) {
  broken = true;
  const src = script.getAttribute("src");
  const what = script.dataset.lessonScript ?? src ?? "a script";
  const also = /(^|\/)site\/scroll\.js$/.test(src ?? "") ? ", and nor did the page's script, which needs it" : "";
  add("page", "broken", null, `${what}, or a file it imports, couldn't be loaded, so it didn't run${also}; the browser's console names the file`, script);
}

function onError(event) {
  // A script that failed to load fires a plain error event on its element, which reaches the
  // window only while capturing. Other elements that fail to load, such as images, aren't
  // the console's business.
  if (event.target instanceof HTMLScriptElement) {
    scriptFailed(event.target);
    return;
  }
  if (!(event instanceof ErrorEvent) || broken) return;
  const text = event.message.replace(/^Uncaught /, "");
  if (event.error instanceof SyntaxError) {
    broken = true;
    add("page", "broken", null, `the page's script has a syntax error, so none of it ran: ${text}${line(event)}`);
  } else {
    add("page", "error", null, `${text}${line(event)}`);
  }
}

function onRejection(event) {
  if (broken) return;
  const { reason } = event;
  const text = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason);
  add("page", "error", null, `a promise was rejected and nothing handled it: ${text}`);
}

if (ON) {
  readBuildMessages();
  window.addEventListener("error", onError, true);
  window.addEventListener("unhandledrejection", onRejection);
  // Messages arriving while the view loads are kept, and shown when it starts.
  import("./console-view.js").then(({ start }) => {
    view = start({ messages, buildMessagesIncluded });
  }, (error) => console.error("The message console couldn't be shown:", error));
}
