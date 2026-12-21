// The page menu (build/menu.html). The browser's own popover opens and closes it, with no
// script: from its button, on Escape and on a tap outside. This adds what that leaves out:
// closing it once the reader has chosen a section, and marking the section they are in.
//
// Loaded on every page from head.html, so it can't depend on scroll.js, which only pages with a
// script load. Nothing here is public, and nothing goes on window.

const menu = document.getElementById("Page-Menu");

// The link itself does the jump, straight after this, so it works like any other link: the
// address changes and Back returns the reader to where they were. A click that opens the link in
// a new tab or window is left to the browser: the reader hasn't moved, so nothing here changes.
menu.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
  menu.hidePopover?.();
  choose(link);
});

// Where the reader is
//
// The current section is the last one whose top has reached the middle of the screen. Its
// entry has aria-current="location", and its parent's entry, for a Heading 2, has the class
// page-menu-parent. site.css styles both. On the title page, nothing is marked.
//
// Nobody can see the marks while the menu is closed, so they are worked out as it opens, and
// then at most once a frame if the page scrolls behind it. Positions are always measured
// afresh, because pins, fonts and turning the phone all change them.

const PARENT = "page-menu-parent";

// Each entry with its section, in page order. The title above them, the way back to the start, is
// never marked: at the start, the reader is in no section.
const entries = [...menu.querySelectorAll(".page-menu-sections a")].map((link) => ({
  link,
  section: document.getElementById(decodeURIComponent(link.hash.slice(1))),
}));

// The entry the reader last chose, until they scroll. A short section near the end of a page
// may never reach the middle, so without this, choosing it would mark a later one. y is where
// the jump put the page, or null until it has happened.
let chosen = null;

function choose(link) {
  if (!entries.some((entry) => entry.link === link)) {
    chosen = null;
    return;
  }
  const choice = { link, y: null };
  chosen = choice;
  // The jump follows this click, so by the next frame it is done.
  requestAnimationFrame(() => {
    choice.y = scrollY;
  });
}

function currentLink() {
  if (chosen) return chosen.link;
  // The home page hides its list of lessons while searching.
  const shown = entries.filter(({ section }) => section.getClientRects().length > 0);
  const furthest = document.documentElement.scrollHeight - innerHeight;
  // At the bottom of the page it is the last section, which may never reach the middle.
  if (furthest > 0 && scrollY >= furthest - 1) return shown.at(-1)?.link ?? null;
  return shown.findLast(({ section }) => section.getBoundingClientRect().top <= innerHeight / 2)?.link ?? null;
}

let marked = null;

function mark() {
  const link = currentLink();
  if (link === marked) return;
  const parentOf = (entry) => entry?.closest("ul ul")?.parentElement.querySelector("a");
  marked?.removeAttribute("aria-current");
  parentOf(marked)?.classList.remove(PARENT);
  link?.setAttribute("aria-current", "location");
  parentOf(link)?.classList.add(PARENT);
  marked = link;
}

// Scrolls a long tree, never the page, so that the current entry shows, in the middle if it
// was out of sight. The fade, and the strip holding the close button, cover the bottom of the
// menu.
function showMarked() {
  if (!marked) {
    menu.scrollTop = 0;
    return;
  }
  const view = menu.getBoundingClientRect();
  const foot = menu.querySelector(".page-menu-foot");
  const fade = parseFloat(getComputedStyle(foot, "::before").height);
  const bottom = foot.getBoundingClientRect().top - fade;
  const entry = marked.getBoundingClientRect();
  if (entry.top >= view.top && entry.bottom <= bottom) return;
  menu.scrollTop += (entry.top + entry.bottom) / 2 - (view.top + bottom) / 2;
}

// Whether there is more of the menu below what shows, which site.css marks with a fade.
function markMore() {
  menu.toggleAttribute("data-more", menu.scrollHeight - menu.clientHeight - menu.scrollTop > 1);
}

menu.addEventListener("scroll", markMore, { passive: true });

menu.addEventListener("beforetoggle", (event) => {
  if (event.newState !== "open") return;
  mark();
  // The menu has no size until it is open; this runs before it is first drawn.
  requestAnimationFrame(() => {
    showMarked();
    markMore();
  });
});

let pending = false;
function pageMoved() {
  if (chosen && chosen.y !== null && Math.abs(scrollY - chosen.y) >= 1) chosen = null;
  if (pending || !menu.matches(":popover-open")) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    mark();
    markMore(); // Turning the phone changes the menu's height.
  });
}

// Without popover, the menu never shows (site.css), and :popover-open would be an error.
if (menu.showPopover) {
  addEventListener("scroll", pageMoved, { passive: true });
  addEventListener("resize", pageMoved);
}
