// The test cases for simple <style> rules in SVG images (specs/svg-style-rules.md).
//
// Each case is a small 120×120 SVG and what the build must do with it: "inline" (the <style>
// translated into attributes and removed), or the exact reason it gives when it refuses, as
// it appears after "not inlined: " in the build's warning. The names say what each one tests:
//   p-   precedence: which value wins, as a browser would decide it;
//   v-   accepted values, at least one per row of the spec's value table;
//   r-   refused constructs;
//   rv-  refused values.
// Distinct colours make a wrong result show in the pixel comparison.

const root = (body, attrs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"${attrs}>${body}</svg>\n`;
const style = (css, attrs = "") => `<style${attrs}>${css}</style>`;
const square = `<rect class="a" width="50" height="50"/>`;
const singleClasses = (selector) => `<style> rule "${selector}" is not allowed: only single classes, such as .name`;
const paint = "a colour, none, currentColor or url(#name)";

export const cases = [
  // --- Precedence ---
  { name: "p-rule-beats-attribute", expect: "inline",
    svg: root(style(".a { fill: #cc0000; }") + `<rect class="a" x="10" y="10" width="100" height="100" fill="#0000cc"/>`) },
  { name: "p-inline-style-beats-rule", expect: "inline",
    svg: root(style(".a { fill: #cc0000; }") + `<rect class="a" style="fill: #00aa00" x="10" y="10" width="100" height="100" fill="#0000cc"/>`) },
  { name: "p-inline-style-other-property", expect: "inline",
    svg: root(style(".a { fill: #cc0000; }") + `<rect class="a" style="stroke: #00aa00; stroke-width: 6" x="10" y="10" width="100" height="100" fill="#0000cc"/>`) },
  { name: "p-later-rule-same-style", expect: "inline",
    svg: root(style(".a { fill: #cc0000; } .a { fill: #0000cc; }") + `<rect class="a" x="10" y="10" width="100" height="100"/>`) },
  { name: "p-later-rule-across-styles", expect: "inline",
    svg: root(style(".b { fill: #0000cc; } .a { fill: #cc0000; }") + style(".b { fill: #00aa00; }") +
      `<rect class="a b" x="10" y="10" width="45" height="100"/><rect class="b a" x="65" y="10" width="45" height="100"/>`) },
  { name: "p-property-twice-in-rule", expect: "inline",
    svg: root(style(".a { fill: #cc0000; fill: #0000cc }") + `<rect class="a" x="10" y="10" width="100" height="100"/>`) },
  { name: "p-comma-list", expect: "inline",
    svg: root(style(".a, .b { fill: #cc0000 }") + `<rect class="a" x="10" y="10" width="45" height="100"/><rect class="b" x="65" y="10" width="45" height="100" fill="#0000cc"/>`) },
  { name: "p-group-inherited", expect: "inline",
    svg: root(style(".g { fill: #cc0000; stroke: #0000cc; stroke-width: 4 }") +
      `<g class="g"><rect x="10" y="10" width="45" height="100"/><rect x="65" y="10" width="45" height="100" fill="#00aa00"/></g>`) },
  { name: "p-rule-matches-nothing", expect: "inline",
    svg: root(style(".nothing { fill: #cc0000 }") + `<rect class="a" x="10" y="10" width="100" height="100" fill="#0000cc"/>`) },
  { name: "p-gradient-url", expect: "inline",
    svg: root(style(".a { fill: url(#grad) }") +
      `<defs><linearGradient id="grad"><stop offset="0" stop-color="#cc0000"/><stop offset="1" stop-color="#0000cc"/></linearGradient></defs>` +
      `<rect class="a" x="10" y="10" width="100" height="100" fill="#00aa00"/>`) },
  { name: "p-stop-color", expect: "inline",
    svg: root(style(".s { stop-color: #00aa00; stop-opacity: 0.5 }") +
      `<defs><linearGradient id="g2"><stop offset="0" stop-color="#cc0000"/><stop class="s" offset="1" stop-color="#0000cc"/></linearGradient></defs>` +
      `<rect x="10" y="10" width="100" height="100" fill="url(#g2)"/>`) },
  { name: "p-rule-on-root", expect: "inline",
    svg: root(style(".r { fill: #cc0000; stroke: #0000cc; stroke-width: 5 }") + `<circle cx="60" cy="60" r="40"/>`, ` class="r" fill="#00aa00"`) },
  { name: "p-comments-cdata-type", expect: "inline",
    svg: root(style("<![CDATA[ /* theme */ .a{fill:#cc0000;stroke:#0000cc;stroke-width:3;} /* end */ ]]>", ` type="text/css"`) +
      `<rect class="a" x="10" y="10" width="100" height="100"/>`) },
  { name: "p-loose-whitespace", expect: "inline",
    svg: root(style("\n  .a ,\n.b\n{\n fill :  #cc0000 ;\n\n stroke:#0000cc  ;stroke-width : 4 }\n") +
      `<rect class="a" x="10" y="10" width="45" height="100"/><rect class="b" x="65" y="10" width="45" height="100"/>`) },

  // --- Accepted values ---
  { name: "v-paint-colours", expect: "inline",
    svg: root(style(
      ".c1{fill:#c00} .c2{fill:#c008} .c3{fill:#00aa00} .c4{fill:#0000cc80} .c5{fill:rgb(200, 100, 0)} " +
      ".c6{fill:rgb(10%,50%,90%)} .c7{fill:rgba(0,0,0,0.3)} .c8{fill:rebeccapurple} .c9{fill:transparent} " +
      ".c10{fill:none;stroke:teal;stroke-width:3} .c11{color:#cc6600;fill:currentColor} .c12{fill:CurrentColor;color:navy}") +
      Array.from({ length: 12 }, (_, i) => `<rect class="c${i + 1}" x="${10 + (i % 4) * 26}" y="${10 + Math.floor(i / 4) * 36}" width="22" height="30" fill="#888"/>`).join("")) },
  { name: "v-stroke-paint", expect: "inline",
    svg: root(style(".s1{stroke:#cc0000} .s2{stroke:none} .s3{stroke:url(#sg)} .s4{stroke:orange}") +
      `<defs><linearGradient id="sg"><stop offset="0" stop-color="red"/><stop offset="1" stop-color="blue"/></linearGradient></defs>` +
      [1, 2, 3, 4].map((i) => `<line class="s${i}" x1="10" x2="110" y1="${i * 24}" y2="${i * 24}" stroke="#888" stroke-width="8"/>`).join("")) },
  { name: "v-colour-and-stop-colour", expect: "inline",
    svg: root(style(".col{color:darkgreen} .st{stop-color:gold}") +
      `<defs><linearGradient id="cg"><stop offset="0" stop-color="#000"/><stop class="st" offset="1" stop-color="#000"/></linearGradient></defs>` +
      `<g class="col" color="red"><rect x="10" y="10" width="100" height="45" fill="currentColor"/></g><rect x="10" y="65" width="100" height="45" fill="url(#cg)"/>`) },
  { name: "v-opacities", expect: "inline",
    svg: root(style(".o1{opacity:0.5} .o2{fill-opacity:.25} .o3{stroke-opacity:0.4;stroke:#000;stroke-width:10} .o4{opacity:1.5} .o5{fill-opacity:-0.3} .o6{opacity:+0.7}") +
      [1, 2, 3, 4, 5, 6].map((i) => `<rect class="o${i}" x="${10 + ((i - 1) % 3) * 36}" y="${i <= 3 ? 10 : 65}" width="28" height="45" fill="#cc0000" opacity="1"/>`).join("")) },
  { name: "v-stroke-width-offset-dash", expect: "inline",
    svg: root(style(
      ".w1{stroke-width:6px} .w2{stroke-width:0} .w3{stroke-width:2.5} " +
      ".d1{stroke-dasharray:8 4} .d2{stroke-dasharray:8px,4px,2px} .d3{stroke-dasharray:none} .d4{stroke-dasharray:6, 3;stroke-dashoffset:3} .d5{stroke-dasharray:6 3;stroke-dashoffset:-4px}") +
      ["w1", "w2", "w3", "d1", "d2", "d3", "d4", "d5"].map((c, i) => `<line class="${c}" x1="10" x2="110" y1="${10 + i * 13}" y2="${10 + i * 13}" stroke="#000" stroke-width="3" stroke-dasharray="2 2"/>`).join("")) },
  { name: "v-miter-caps-joins", expect: "inline",
    svg: root(style(".m1{stroke-miterlimit:1} .m2{stroke-miterlimit:10} .j1{stroke-linejoin:round} .j2{stroke-linejoin:bevel} .j3{stroke-linejoin:miter} .k1{stroke-linecap:round} .k2{stroke-linecap:square} .k3{stroke-linecap:butt}") +
      ["m1", "m2", "j1", "j2", "j3"].map((c, i) => `<polyline class="${c}" points="${10 + i * 22},40 ${18 + i * 22},10 ${26 + i * 22},40" fill="none" stroke="#000" stroke-width="6" stroke-linejoin="round" stroke-miterlimit="4"/>`).join("") +
      ["k1", "k2", "k3"].map((c, i) => `<line class="${c}" x1="20" x2="100" y1="${65 + i * 18}" y2="${65 + i * 18}" stroke="#000" stroke-width="10" stroke-linecap="butt"/>`).join("")) },
  { name: "v-fill-rule-visibility", expect: "inline",
    svg: root(style(".e{fill-rule:evenodd} .n{fill-rule:nonzero} .h{visibility:hidden} .c{visibility:collapse} .v{visibility:visible}") +
      `<path class="e" d="M30 5 L45 50 L5 22 L55 22 L15 50 Z" fill="#cc0000" fill-rule="nonzero"/>` +
      `<path class="n" d="M90 5 L105 50 L65 22 L115 22 L75 50 Z" fill="#0000cc" fill-rule="evenodd"/>` +
      `<rect class="h" x="10" y="70" width="30" height="40" fill="#000"/><rect class="c" x="45" y="70" width="30" height="40" fill="#000"/>` +
      `<g visibility="hidden"><rect class="v" x="80" y="70" width="30" height="40" fill="#00aa00"/></g>`) },

  // --- Refused constructs ---
  { name: "r-import", expect: "<style> with an @ rule is not allowed",
    svg: root(style("@import url(x.css); .a{fill:red}") + square) },
  { name: "r-url-http", expect: `<style> value "fill: url(http://example.com/x.svg#a)" is not allowed: fill takes ${paint}`,
    svg: root(style(".a{fill:url(http://example.com/x.svg#a)}") + square) },
  // Passes the grammar, then is refused by the checks every attribute goes through.
  { name: "r-url-missing-id", expect: "url(#nope) is not allowed: only url(#name), naming a part of the same SVG",
    svg: root(style(".a{fill:url(#nope)}") + square) },
  { name: "r-element-selector", expect: singleClasses("path"),
    svg: root(style("path{fill:red}") + `<path d="M0 0H50V50Z"/>`) },
  { name: "r-compound", expect: singleClasses(".a.b"),
    svg: root(style(".a.b{fill:red}") + `<rect class="a b" width="50" height="50"/>`) },
  { name: "r-descendant", expect: singleClasses(".a path"),
    svg: root(style(".a path{fill:red}") + `<g class="a"><path d="M0 0H50V50Z"/></g>`) },
  { name: "r-id-selector", expect: singleClasses("#x"),
    svg: root(style("#x{fill:red}") + `<rect id="x" width="50" height="50"/>`) },
  { name: "r-attribute-selector", expect: singleClasses("[fill]"),
    svg: root(style("[fill]{fill:red}") + `<rect fill="blue" width="50" height="50"/>`) },
  { name: "r-pseudo-class", expect: singleClasses(".a:hover"),
    svg: root(style(".a:hover{fill:red}") + square) },
  { name: "r-universal", expect: singleClasses("*"),
    svg: root(style("*{fill:red}") + `<rect width="50" height="50"/>`) },
  { name: "r-comma-with-element", expect: singleClasses(".a, rect"),
    svg: root(style(".a, rect{fill:red}") + square) },
  { name: "r-important", expect: "<style> with !important is not allowed",
    svg: root(style(".a{fill:red !important}") + square) },
  { name: "r-backslash", expect: "<style> with a backslash is not allowed",
    svg: root(style(".a{fill:\\72 ed}") + square) },
  { name: "r-media-attribute", expect: '<style media="print"> is not allowed',
    svg: root(style(".a{fill:red}", ` media="print"`) + square) },
  { name: "r-other-type", expect: '<style type="text/plain"> is not allowed',
    svg: root(style(".a{fill:red}", ` type="text/plain"`) + square) },
  { name: "r-xml-comment-inside", expect: "<style> may hold only text",
    svg: root(style("<!-- hidden -->.a{fill:red}") + square) },
  { name: "r-unknown-property", expect: "<style> property transform is not allowed",
    svg: root(style(".a{transform:rotate(10deg)}") + square) },
  { name: "r-upper-case-property", expect: '<style> declaration "FILL:red" can\'t be read',
    svg: root(style(".a{FILL:red}") + square) },
  { name: "r-empty-rule", expect: '<style> rule ".a" is empty',
    svg: root(style(".a{}") + square) },
  { name: "r-empty-value", expect: "<style> property fill has no value",
    svg: root(style(".a{fill:}") + square) },
  { name: "r-unclosed-comment", expect: "<style> has a comment that never ends",
    svg: root(style(".a{fill:red} /* oops") + square) },
  { name: "r-unclosed-rule", expect: '<style> text ".a{fill:red" can\'t be read',
    svg: root(style(".a{fill:red") + square) },
  { name: "r-nested-braces", expect: '<style> text "} .b{fill:blue}" can\'t be read',
    svg: root(style(".a{fill:red}} .b{fill:blue}") + square) },

  // --- Refused values ---
  { name: "rv-unknown-colour", expect: `<style> value "fill: reddish" is not allowed: fill takes ${paint}`,
    svg: root(style(".a{fill:reddish}") + square) },
  { name: "rv-inherit", expect: '<style> value "fill: inherit" is not allowed: inherit doesn\'t work as an attribute',
    svg: root(style(".a{fill:inherit}") + square) },
  { name: "rv-unset-upper", expect: '<style> value "stroke: UNSET" is not allowed: UNSET doesn\'t work as an attribute',
    svg: root(style(".a{stroke:UNSET}") + square) },
  { name: "rv-quoted", expect: "<style> with a quote is not allowed",
    svg: root(style(`.a{fill:"red"}`) + square) },
  { name: "rv-em-unit", expect: '<style> value "stroke-width: 2em" is not allowed: stroke-width takes a number of 0 or more, bare or in px',
    svg: root(style(".a{stroke-width:2em}") + square) },
  { name: "rv-negative-width", expect: '<style> value "stroke-width: -1" is not allowed: stroke-width takes a number of 0 or more, bare or in px',
    svg: root(style(".a{stroke-width:-1}") + square) },
  { name: "rv-url-fallback", expect: `<style> value "fill: url(#g) red" is not allowed: fill takes ${paint}`,
    svg: root(style(".a{fill:url(#g) red}") + `<defs><linearGradient id="g"/></defs>` + square) },
  { name: "rv-opacity-percent", expect: '<style> value "opacity: 50%" is not allowed: opacity takes a number, such as 0.5',
    svg: root(style(".a{opacity:50%}") + square) },
  { name: "rv-miterlimit-below-1", expect: '<style> value "stroke-miterlimit: 0.5" is not allowed: stroke-miterlimit takes a number of 1 or more',
    svg: root(style(".a{stroke-miterlimit:0.5}") + square) },
  { name: "rv-linejoin-arcs", expect: '<style> value "stroke-linejoin: arcs" is not allowed: stroke-linejoin takes miter, round or bevel',
    svg: root(style(".a{stroke-linejoin:arcs}") + square) },
  { name: "rv-upper-keyword", expect: '<style> value "fill-rule: EvenOdd" is not allowed: fill-rule takes nonzero or evenodd',
    svg: root(style(".a{fill-rule:EvenOdd}") + square) },
  { name: "rv-inline-style-invalid", expect: 'style="fill: foo" sets fill, which a <style> rule sets too, to a value the build can\'t check',
    svg: root(style(".a{fill:#cc0000}") + `<rect class="a" style="fill: foo" width="50" height="50" fill="#0000cc"/>`) },
];
