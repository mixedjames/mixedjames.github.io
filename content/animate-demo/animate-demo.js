// Temporary demo of moving section backgrounds, for checking on a phone before Animate()
// is built. Each scene's background is set in animate-demo.css; this script only moves it.
//
// It imports GSAP directly, which lesson scripts must never do: GSAP is private to the Page
// runtime. This is a throwaway prototype, to be replaced by Page...Animate() or deleted.
//
// ?mode=position (default) moves background-position, as Animate() would.
// ?mode=transform moves a transformed layer instead, to compare smoothness.
// ?mode=off doesn't animate.
// ?note=a, b or c shows an option for the reduced-motion note. Without it, option a shows
// only when the reader asks for reduced motion.

import { gsap } from "../site/vendor/gsap-3.15.1/index.js";
import { ScrollTrigger } from "../site/vendor/gsap-3.15.1/ScrollTrigger.js";

gsap.registerPlugin(ScrollTrigger);

const params = new URLSearchParams(location.search);
// position (default): animate background-position, as Animate() would.
// transform: move a transformed layer instead, for comparing painting costs.
// off: no animation.
const mode = params.get("mode") ?? "position";

const scenes = [
  ["gotcha", { backgroundPositionY: ["0%", "100%"] }, 0],
  ["gentle", { backgroundPositionY: ["0%", "100%"] }, 1 / 6],
  ["stronger", { backgroundPositionY: ["0%", "100%"] }, 2 / 7],
  ["pan", { backgroundPositionX: ["0%", "100%"] }, 0],
  ["texture", { backgroundPositionY: ["0px", "300px"] }, 0],
  ["panel", { backgroundPositionY: ["0%", "100%"] }, 1 / 6],
];

for (const [id, props, shift] of scenes) {
  const el = document.getElementById(id);
  if (!el || mode === "off") continue;
  const scrollTrigger = { trigger: el, start: "top bottom", end: "bottom top", scrub: true };
  if (mode === "transform" && shift > 0) {
    // The layer is (1 + shift) tall; moving it down by shift of its own height matches the
    // background-position version.
    el.classList.add("t");
    gsap.fromTo(el, { "--shift": "0%" }, { "--shift": `${(shift / (1 + shift)) * 100}%`, ease: "none", scrollTrigger });
    continue;
  }
  const from = {}, to = { ease: "none", scrollTrigger };
  for (const [key, [a, b]] of Object.entries(props)) { from[key] = a; to[key] = b; }
  gsap.fromTo(el, from, to);
}

const note = params.get("note") ?? (matchMedia("(prefers-reduced-motion: reduce)").matches ? "a" : null);
if (note) {
  const titlePage = document.querySelector(".title-page");
  const el = document.createElement("p");
  el.className = `motion-note ${note}`;
  el.innerHTML = note === "b"
    ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h12M3 12h16M3 16h9"/></svg><span>This lesson moves gently as you scroll.</span>`
    : "This lesson moves gently as you scroll.";
  if (note === "a") titlePage.querySelector(".title-page-content").append(el);
  else titlePage.append(el);
}
