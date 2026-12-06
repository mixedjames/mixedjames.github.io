// Temporary demo of Pin() with a drop zone. The diagram is held on screen while the steps
// scroll past, then settles into a drop zone after the scene, so it covers nothing.
//
// By default, it is held at the bottom of the screen, from when its bottom reaches the bottom.
// Add ?middle to the address to hold it in the middle instead. Middle pins hide the text
// beneath them before they start, an open issue; only top and bottom pins are supported.

const diagram = Page.Element("Diagram");
const middle = new URLSearchParams(location.search).has("middle");

diagram.Pin({
  start: middle ? "ecenter vcenter" : "ebottom vbottom",
  drop: { after: Page.Section("Kidney Scene") },
});
