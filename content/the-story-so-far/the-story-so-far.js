// The section after the full-screen one: the table section, which has no style of its own.
const tableSection = Page.Section("Full Screen Section Marker").SectionAfter();
const table = tableSection.Element({ type: "table", index: 0 });

// Its table is held at the bottom of the screen from when its bottom first reaches the bottom
// of the screen, while the section's text scrolls past, then lands at the end of the section.
table.Pin({
  start: "ebottom vbottom",
  drop: { after: tableSection },
});

// The point where the top of one of the section's paragraphs reaches the middle of the
// screen. Paragraphs count from 0: 1 is "Lorem ipsum…", 2 is "Mauris elementum…".
const paragraphAtMiddle = (index) => ({
  anchor: tableSection.Element({ type: "paragraph", index }),
  edges: "etop vcenter",
});

// As the text scrolls past the held table, each row is highlighted in turn. Rows count from 0,
// the header row, so 1 is "Row heading 1". The second highlight ends as the bottom of the
// section reaches the middle of the screen.
table.Element({ type: "row", index: 1 }).Class("highlight", {
  start: paragraphAtMiddle(1),
  end: paragraphAtMiddle(2),
});
table.Element({ type: "row", index: 2 }).Class("highlight", {
  start: paragraphAtMiddle(2),
  end: { anchor: tableSection, edges: "ebottom vcenter" },
});

// The full-screen section's background moves from 100% to 0%, at about 0.9 of the text's
// speed, while the section is on screen: from its top reaching the bottom of the screen to its bottom passing the top.
// The picture is set in the page's stylesheet; this only moves it.
Page.Section("Full Screen Section Marker").Animate({
  start: "etop vbottom",
  end: "ebottom vtop",
  backgroundY: ["100%", "0%"],
});

// The drawing in the animated images section is held at the bottom of the screen from when its
// bottom first reaches the bottom of the screen, while the section's text scrolls past, then
// lands after the section's last paragraph. A bottom start hides no text before the pin starts.
const imageSection = Page.Section("Animated Images Section Marker");
const drawing = imageSection.Element({ type: "image", index: 0 });
drawing.Pin({
  start: "ebottom vbottom",
  drop: { after: imageSection.Element({ type: "paragraph", index: -1 }) },
});

// While the drawing is held, its parts move as the section's text scrolls past. After the
// first, each step starts when the top of one of the section's paragraphs reaches the middle
// of the screen. Paragraphs count from 0: 0 is "Lorem ipsum…", 1 "Mauris elementum…", 2 "Duis
// in elit…".
const imageParagraphAtMiddle = (index) => ({
  anchor: imageSection.Element({ type: "paragraph", index }),
  edges: "etop vcenter",
});
const guide = drawing.Part("followMe1");
const arrow = drawing.Part("arrow1");
const square = drawing.Part("animateMe1");

// The rounded rectangle is drawn from when the drawing is first held, with the same edges as
// the pin's start, until paragraph 1 reaches the middle. On wider screens, paragraph 0 reaches
// the middle before the drawing is held.
guide.Animate({
  start: { anchor: drawing, edges: "ebottom vbottom" },
  end: imageParagraphAtMiddle(1),
  draw: [0, 1],
});

// As paragraph 1 scrolls past, the arrow travels round the rectangle, pointing at the square as
// it goes. It sits on the rectangle's start from load, so it doesn't jump when it sets off.
arrow.Animate({
  start: imageParagraphAtMiddle(1),
  end: imageParagraphAtMiddle(2),
  follow: { path: guide, startOnPath: true },
  pointAt: square,
});

// When paragraph 2 reaches the middle of the screen, the square makes a full turn, over time.
// The arrow keeps pointing at it.
square.Animate({ start: imageParagraphAtMiddle(2), duration: "1.5s", rotation: [0, 360] });
