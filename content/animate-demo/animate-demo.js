// Temporary demo of Animate() moving section backgrounds, with a pinned note that drops into a
// space after one of the scenes. For checking on a phone. Each scene's background is set in
// animate-demo.scss; this script only moves it.

// While the section is on screen: from its top reaching the bottom of the screen to its
// bottom passing the top.
const onScreen = { start: "etop vbottom", end: "ebottom vtop" };

// background-size: cover. On a phone this can't move at all, which is why the README warns
// against it.
Page.Section("Gotcha Heading").Animate({ ...onScreen, backgroundY: ["0%", "100%"] });

// The recipe: auto 120%, from 100% to 0%, moving at about 0.9 of the text's speed. Stronger
// uses auto 140%, about 0.8.
Page.Section("Gentle Heading").Animate({ ...onScreen, backgroundY: ["100%", "0%"] });
Page.Section("Stronger Heading").Animate({ ...onScreen, backgroundY: ["100%", "0%"] });

// background-size: cover, panned sideways. Races on a phone, and can't move on a desktop.
Page.Section("Pan Heading").Animate({ ...onScreen, backgroundX: ["0%", "100%"] });

// A repeating texture, moved by pixels, which works at any size.
Page.Section("Texture Heading").Animate({ ...onScreen, backgroundY: ["0px", "300px"] });

// The recipe again, in a column-width panel.
Page.Section("Panel Heading").Animate({ ...onScreen, backgroundY: ["100%", "0%"] });

// Held at the bottom of the screen from when it first comes fully into view, over the moving
// background, then dropped into a space after the Gentle scene.
Page.Element("Pinned Note").Pin({
  start: "ebottom vbottom",
  drop: { after: Page.Section("Gentle Heading") },
});
