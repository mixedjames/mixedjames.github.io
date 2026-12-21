// The message console on the page: a button showing the counts, and a panel listing the
// messages console.js collected. Loaded by console.js only when the console is on; readers
// never download it. Styled in site.css (Message console).
//
// It sits outside <main>, at the end of <body>, fixed above the page, so lookups and the Sass
// mixins never find it and it takes no space in the flow.
//
// It opens by itself when there is a runtime error, or a page whose script couldn't run. Build
// messages and warnings only change the button's count: they help explain a runtime error, but
// don't interrupt without one. Once the author closes it, it stays closed for the
// rest of the page load; the button still counts.
//
// Only one of this console and the page menu (menu.html) is open at a time: opening either
// closes the other. Opening the menu counts as the author closing the console. All of that is
// here, so that the menu, which readers use, knows nothing of the console.

const LABELS = {
  broken: "Didn't run",
  error: "Error",
  warning: "Warning",
  debug: "Debug",
};

// Most severe first, so what opened the console is at the top: broken, errors, warnings, then
// Sass debug notes. Within each kind, build messages come first, then the runtime's, each in
// the order they arrived (the sort is stable, and console.js keeps them in that order).
const ORDER = { broken: 0, error: 1, warning: 2, debug: 3 };

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function element(name, className, text) {
  const node = document.createElement(name);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// state is { messages, buildMessagesIncluded } from console.js. Returns { changed() }, which
// console.js calls after each new message.
export function start(state) {
  const root = element("aside", "message-console");
  root.setAttribute("aria-label", "Messages for the page's author");

  const button = element("button", "message-console-button");
  button.type = "button";
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "message-console-panel");

  const panel = element("div", "message-console-panel");
  panel.id = "message-console-panel";
  panel.hidden = true;

  const header = element("div", "message-console-header");
  const title = element("h2", "message-console-title", "Messages");
  const close = element("button", "message-console-close", "Close");
  close.type = "button";
  header.append(title, close);

  const list = element("ol", "message-console-list");
  const note = element("p", "message-console-note");
  panel.append(header, list, note);
  root.append(panel, button);
  document.body.append(root);

  let open = false;
  // The menu may already be open, if the author was quick, since this file loads late.
  const menu = document.getElementById("Page-Menu");
  let closedByAuthor = menu.matches(":popover-open");

  function setOpen(value) {
    open = value;
    if (open) menu.hidePopover();
    panel.hidden = !open;
    root.toggleAttribute("data-open", open);
    button.setAttribute("aria-expanded", String(open));
  }

  button.addEventListener("click", () => {
    setOpen(!open);
    if (!open) closedByAuthor = true;
  });
  close.addEventListener("click", () => {
    setOpen(false);
    closedByAuthor = true;
    button.focus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && open) {
      setOpen(false);
      closedByAuthor = true;
      button.focus();
    }
  });

  menu.addEventListener("beforetoggle", (event) => {
    if (event.newState !== "open") return;
    if (open) setOpen(false);
    closedByAuthor = true;
  });

  function render() {
    const { messages } = state;
    // Counted once per kind, repeats included: "2 errors" means two arrived.
    const count = (kind) => messages.filter((m) => m.kind === kind).reduce((sum, m) => sum + m.count, 0);
    const broken = count("broken");
    const errors = count("error");
    const warnings = count("warning");

    // The button: the worst news first.
    let text;
    if (broken) text = "Script didn't run";
    else if (errors || warnings) {
      text = [errors && plural(errors, "error"), warnings && plural(warnings, "warning")].filter(Boolean).join(" · ");
    } else {
      // Claims no more than the console knows: without build messages, only the page is checked.
      text = state.buildMessagesIncluded ? "No problems" : "No page problems";
    }
    button.textContent = text;
    title.textContent = broken || errors || warnings ? `Messages · ${text}` : "Messages";
    root.dataset.worst = broken ? "broken" : errors ? "error" : warnings ? "warning" : "none";

    const sorted = [...messages].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
    list.replaceChildren(
      ...sorted.map((m) => {
        const item = element("li", "message-console-item");
        item.dataset.kind = m.kind;
        const label = element("span", "message-console-kind", `${LABELS[m.kind]}${m.source === "build" ? " · build" : ""}`);
        item.append(label);
        if (m.count > 1) item.append(element("span", "message-console-count", `×${m.count}`));
        if (m.where) item.append(element("span", "message-console-where", m.where));
        item.append(element("span", "message-console-message", m.message));
        return item;
      }),
    );
    if (!messages.length) list.append(element("li", "message-console-empty", "Nothing to report."));

    note.hidden = state.buildMessagesIncluded;
    note.textContent = 'Build messages aren\'t included: index.json has "buildMessages": false.';

    if ((broken || errors) && !open && !closedByAuthor) setOpen(true);
  }

  // Several messages often arrive together, so the console redraws once per batch.
  let pending = false;
  function changed() {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      render();
    });
  }

  render();
  return { changed };
}
