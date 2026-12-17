// The section after the full-screen one: the table section, which has no style of its own.
const tableSection = Page.Section("Full Screen Section Marker").SectionAfter();

// Its table is held at the bottom of the screen from when its bottom first reaches the bottom
// of the screen, while the section's text scrolls past, then lands at the end of the section.
tableSection.Element({ type: "table", index: 0 }).Pin({
  start: "ebottom vbottom",
  drop: { after: tableSection },
});
