# MixedJames

A personal blog focused on medical education, published at <https://mixedjames.github.io>.

Pages are written in Word. A local build converts each `.docx` to HTML with Pandoc and writes a
static site to `./output`, which is committed and published by GitHub Pages.

## Requirements

- [Pandoc](https://pandoc.org) 3.x
- [Node.js](https://nodejs.org) 20 or later

The npm dependencies are [Sass](https://sass-lang.com), which compiles page stylesheets, and
[`@xmldom/xmldom`](https://github.com/xmldom/xmldom), an XML parser the build uses to check SVG
images (see [SVG images](#svg-images)). Both are pinned to exact versions in `package.json`.
Install them once, and again whenever `package-lock.json` changes:

```sh
npm ci
```

## Building

```sh
npm run build
```

This copies the shared files in `build/site/` to `output/site/` and rebuilds every page under
`./content` into `./output`. To preview the site, serve `./output` with a local web server,
such as VS Code's. Opening the HTML files directly doesn't work fully, because the home page
fetches its search index.

The build checks every `index.json` before it writes anything. A mistake, such as an unknown
field, a missing file or an invalid date, stops the build with a one-line error naming the file.

To check the build after changing it, run `npm test`. It needs nothing beyond what the build
needs; the pixel comparisons need a few more tools, installed outside the repository (see
[tests/README.md](tests/README.md)).

Warnings don't stop the build. Each is one line naming the file it is about, such as
`warning: content/renal/renal.docx: image has no alt text: media/image1.png`, and the build ends
with a count, such as `3 warnings`. In a terminal, warnings are yellow and errors bold red;
piped output, and a terminal with `NO_COLOR` set, stay plain text. A page can also carry its
own warnings, to show in the [message console](#the-message-console) on the page.

Don't edit anything in `./output` by hand: the next build overwrites it.

## The message console

While you check a lesson, the page itself can show what went wrong: the build's warnings and
the problems its script ran into, together, so you can see them on a phone too. Readers never
see it.

- **Where it appears:** on a local preview (`localhost`, `127.0.0.1` or `[::1]`, such as VS
  Code's server), and anywhere with `?pagedebug` or `?scrolldebug` in the address, so you can
  check a published lesson on your phone. `?pagedebug=off` hides it, even on a local preview,
  so you can see the page as a reader does. (A page opened as a file, without a server, can't
  run the site's scripts at all, so it shows neither the console nor any scrolling effects.)
- **The button** sits in the bottom-left corner and counts the problems, such as
  `2 errors · 1 warning`, or says `No problems`. It counts
  the build's warnings as well as the page's own problems. Tap it to open the list. On a phone, it can
  cover the corner of something held at the bottom of the screen.
- **It opens by itself** when the page's script hits an error, at load or later as you
  scroll. Warnings, the build's included, only change the count. Once you close it, it stays closed until you reload, though the count
  still changes.
- **The list** shows the most serious first: `Didn't run`, then errors, then warnings, then
  Sass `@debug` notes (listed, not counted). Each says whether it came from the build, names
  the file a build message is about, and gives the message in the same words as the terminal
  or the browser's console. A message that happens several times is listed once, with a count
  such as `×3`.
- **What it collects from the page:** the `Page` runtime's errors and warnings (not `Log()`,
  which stays in the browser's console), errors your script didn't catch, with the line in
  your script's own file (`kidney.js line 8`), and promises rejected with nothing to handle
  them. Everything still goes to the browser's console as well.
- **`Didn't run`** means the page's script couldn't run at all: the runtime (`site/scroll.js`)
  or a file your script imports couldn't be loaded, or your script has a syntax error, such as
  a missing bracket. The console then shows that cause alone, not the errors it leads to (such
  as `Page is not defined`). The browser can't say which imported file failed; its console
  names it.
- **Build messages** are written into every page by the build, so they are in a published
  page's source for anyone to see, file paths included. To leave them out, put
  `"buildMessages": false` in the page's `index.json`. The console then says they aren't
  included, and with nothing else to report its button says `No page problems`.
- Some problems link up: an SVG the build couldn't inline is a build warning naming its file,
  such as `media/image4.svg`, and a `Part()` on it is an error naming the same file.

## The page menu

Every page, the home page included, has a small round button in the bottom-right corner that
opens the page menu: a list of the page's sections, with the one the reader is in marked.
Choosing one jumps straight to it. Above the list is the page's title, which goes back to the
start of the page. Nothing needs setting up; the build makes the list from the
Word document.

- **What is listed:** every Heading 1 and Heading 2, and headings in styles based on them, with
  each Heading 2 under its Heading 1. Deeper headings and anything on the title page aren't
  listed. A page with no headings says `No sections`. The home page has one entry, for its
  list of lessons, below its title. A page with no title says `Back to the start` instead.
- **What an entry shows:** the words of the heading, or of the title, with bold, italics, superscripts, subscripts and
  maths kept. Colours, character styles, links and footnotes are left out, and a picture is
  replaced by its alt text. A heading with no words at all is listed as `Untitled section`, and
  the build warns.
- **Closing it:** choose a section, press Escape, tap outside it, or tap the same spot again.
- **It covers the bottom-right corner** of anything held at the bottom of the screen, so leave
  nothing important there.
- **Links to a section:** choosing a section puts it in the address, such as
  `kidney.html#acid-base-balance`. The address can be shared, and opens the page at that
  section. It comes from the heading's words, so rewording a heading breaks old links to it.
- **Printing:** neither the button nor the menu prints. In a browser too old to support the menu
  (such as Safari before version 17), the button isn't shown.

Opening the menu closes the [message console](#the-message-console), and the other way round.
Opening the menu counts as closing the console yourself, so the console won't open by itself again
until you reload.

## Adding a page

Create a directory anywhere under `./content` and put an `index.json` in it:

```json
{
  "type": "page",
  "source": "article.docx",
  "style": "article.css",
  "script": "article.js",
  "output": "article.html",
  "date": "2026-11-05"
}
```

| Field | Required | Meaning |
|---|---|---|
| `type` | Yes | Must be `"page"`. |
| `source` | Yes | The Word document, relative to this directory. |
| `output` | Yes | The output filename. A plain filename, with no directories. |
| `style` | No | A stylesheet, inlined into the page. It comes after the link to the site stylesheet, so it can override it. Either plain CSS (`.css`), used as it is, or [Sass](https://sass-lang.com) (`.scss`), compiled by the build. A Sass error stops the build with one line giving the file, line and column. |
| `script` | No | A script, inlined at the end of the page as a module, so it runs in strict mode. It runs after the `Page` runtime, which it can use. |
| `date` | No | The date the page was written, as `YYYY-MM-DD`. Pages are listed newest first. An undated page is listed last, and the build warns about it. |
| `assets` | No | A list of files the page's stylesheet or script uses, such as background images, copied beside the page. See [Assets](#assets). |
| `buildMessages` | No | `false` to leave the build's warnings for this page out of the page, so the [message console](#the-message-console) can't show them. `true` is the same as leaving the field out: they are included. |

The page is written to the same path within `./output` as its directory has within
`./content`. For example, `content/renal/acid-base/` becomes `output/renal/acid-base/`.
`content/site/` is reserved, because `output/site/` holds the shared files, and
`content/index.json` is reserved for the home page.

[`content/test/`](content/test/) is a working example.

### Assets

Files that the page's own stylesheet or script uses, such as background images, are listed in
`assets`. The build copies each one beside the page, at the same path, so a URL written
relative to `index.json` works in the page too:

```json
"assets": ["kidney.jpg", "images/nephron.png"]
```

```scss
@include section("Kidney Scene") { background-image: url(kidney.jpg); }
```

Each entry is a path relative to the page's directory, with forward slashes, and can't leave
the directory. Every file must exist, or the build stops. `media/` is reserved for the images
in the Word document, which the build extracts there. The build never reads the stylesheet or
script to find files, so anything they use must be listed. Removing a file from `assets` doesn't
yet delete its old copy from `./output`.

## The home page

`content/index.json` defines the home page, which is written to `output/index.html`:

```json
{
  "type": "home",
  "source": "home.docx",
  "output": "index.html"
}
```

It takes `style`, `script`, `assets` and `buildMessages` like a page, but not `date`. In `home.docx`, write the site's
title and subtitle in Word's Title and Subtitle styles, followed by a short description. These
form the title page. Below it, the build lists every page, newest first. Anything from the first
Heading 1 onwards in `home.docx` is not shown.

The home page has a search box, which searches every page's title, subtitle and keywords.
Typing in it switches the page to a search view; clearing it, or pressing Escape, switches
back. The query is kept in the address (`?q=acid`), so Back, Forward, reloading and shared
links all return to the same search. Choosing Lessons in the [page menu](#the-page-menu)
during a search clears it and shows the list, and choosing the title clears it and goes to the
start. The build writes the search index to `output/search.json`, and the browser searches it
with [Fuse.js](https://www.fusejs.io). Without JavaScript, the search box is hidden and the list
still works.

## Writing in Word

- **Title and subtitle:** use Word's Title and Subtitle styles. They become the page title,
  and are shown in the list of pages on the home page.
- **Keywords:** add Tags in File > Info > Properties, separated by spaces, commas or
  semicolons. Each keyword is one word, so join words with a hyphen, as in `acid-base`.
  Keywords are searched, but not shown.
- **Title page:** the title, the subtitle and everything before the first Heading 1 form the
  title page, which fills at least one screen. A chevron at the bottom hints that there is more
  below.
- **Headings:** use Heading 1, Heading 2 and so on. The first two levels make up the
  [page menu](#the-page-menu).
- **Formatting:** bold, italic, underline, strikethrough, subscript and superscript all work.
- **Colours:** applying a colour directly in Word has no effect, because Pandoc drops it. Create
  a named style instead and colour it in the page's stylesheet.
- **Custom styles:** paragraph and character styles become CSS classes, so `My Key Point`
  becomes `.my-key-point`. A custom heading style must be based on a built-in heading style.
  Its class is on both the heading and its section, so in plain CSS, `main section.kidney-scene`
  styles the whole section. In a Sass stylesheet, use the Word name instead: see
  [Page stylesheets](#page-stylesheets).
- **Footnotes and endnotes:** not supported yet. They are listed plainly at the end of the
  page, and the build warns. Sidenotes will be redesigned later.
- **Captions:** use Word's Insert Caption. Figures and tables are numbered automatically.
- **Images:** PNG, JPEG, GIF and SVG all work. Add alt text in Word, or the build warns. Every
  image fits the column and is at most half the screen's height, scaled down in proportion,
  and centred if it is narrower than the column, on a white panel. A page's stylesheet can
  change the height limit and the panel (see [Image sizes](#image-sizes) and
  [Image panels](#image-panels)). SVG images are built into the page itself: see
  [SVG images](#svg-images).
- **Equations:** use Word's equation editor.

Word's temporary files (`~$*.docx`, `~WRL*.tmp`) are ignored by git.

### SVG images

The build puts each SVG image into the page as the drawing itself, rather than as a picture
file, so a page's script can find the parts inside it (see [Parts of drawings](#parts-of-drawings)).
On the page it looks exactly the same as the file shown as a picture, white panel included:
the page's colours and fonts don't reach into the drawing, and text in it keeps the SVG's own
font, or the browser's default if it sets none. So whether the build puts in the drawing or
the picture, readers see the same thing. Only your page's own stylesheet and script change
it on purpose. For a drawing made for the dark page, turn the panel off with
`image-panel(none)` (see [Image panels](#image-panels)).

- **Naming parts:** a part's name is its ID, set in the SVG editor (in Inkscape, Object ▸
  Object Properties, or the `id` in Edit ▸ XML Editor). Word keeps the IDs when you place the
  SVG. Every element with an ID is a part, including IDs the editor made up, such as `layer1`.
- **Word rewrites the SVG** when it saves, and loses some things on the way. Inkscape's
  arrowheads, for example, take their colour from their line (`fill:context-stroke`), which
  Word drops, so they turn black, in Word too. Give such a marker an explicit fill in the
  editor's XML Editor, and place the SVG again.
- **Colouring an icon in Word with a theme colour** makes Word add a `<style>` element to the
  SVG, with one rule per colour, such as `.MsftOfcThm_Accent1_Stroke_v2 { stroke:#156082; }`.
  The build turns rules this simple into the drawing's own colour attributes and removes the
  `<style>`, so the icon is put in as a drawing, looks exactly the same, and its parts can be
  found. Anything beyond simple rules is refused (see below).
- **What the build refuses:** because the drawing becomes part of the page, the build checks
  it first, and leaves it as an ordinary picture if anything in it could run a script, load
  something from elsewhere or reach outside the drawing. It refuses, rather than removing the
  problem, so nothing changes without you knowing. The build then warns with the first reason:

  ```
  warning: content/renal/renal.docx: media/image3.svg not inlined: <script> is not allowed
  ```

  It allows shapes (`path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`),
  text (`text`, `tspan`), structure (`svg`, `g`, `defs`, `symbol`, `use`, `title`, `desc`),
  markers, gradients, patterns, clip paths and masks. It refuses everything else, including
  `<script>`, `<image>`, `<foreignObject>`, links (`<a>`) and animation elements; `<style>`,
  unless its rules are simple (below);
  any `on…` attribute; `data-` attributes; elements and attributes from other namespaces,
  such as Inkscape's own; links and `url(…)` that don't name a part of the same drawing, such
  as `url(#gradient1)`; `javascript:` and `data:` anywhere; `@`, backslashes and CSS functions
  that load files in `style` attributes; DOCTYPEs and processing instructions; duplicate IDs;
  and files over 1 MiB. An image the build refused works as an ordinary picture, but its parts
  can't be found.
- **Simple `<style>` rules:** a `<style>` is translated only when nothing is lost, so the
  drawing looks exactly as it did. That means:
  - selectors that are single classes, or lists of them (`.a`, `.a, .b`);
  - the properties `fill`, `stroke`, `fill-opacity`, `stroke-opacity`, `opacity`,
    `fill-rule`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit`,
    `stroke-dasharray`, `stroke-dashoffset`, `color`, `stop-color`, `stop-opacity` and
    `visibility`;
  - plain values: colours (`#4E95D9`, `rgb(…)`, names such as `teal`, `currentColor`), `none`,
    `url(#name)`, numbers (bare or in `px`) and the usual keywords (`round`, `evenodd`…);
  - comments and CDATA.

  Anything else is refused with the first problem, for example:

  ```
  warning: content/renal/renal.docx: media/image3.svg not inlined: <style> rule ".a path" is not allowed: only single classes, such as .name
  ```

  That includes other selectors, `@` rules, `!important`, quotes, backslashes, `inherit` and
  the other CSS-wide keywords, other units such as `em`, and percentages for opacity. Rules
  on elements that also set the property in their own `style` attribute are left to that
  attribute, as in a browser.
- An SVG image's title (from Word's alt text title field) is dropped. Its alt text is kept.
## Page stylesheets

A page's stylesheet (the `style` field in `index.json`) is either plain CSS, ending `.css`, or
[Sass](https://sass-lang.com), ending `.scss`. Plain CSS is used as it is. Sass is compiled by
the build into readable CSS, and can use the site's mixins, which find parts of the lesson by
their Word style names, as page scripts do. That way a stylesheet doesn't depend on the HTML
that Pandoc generates.

Start a Sass stylesheet with:

```scss
@use "page" as *;
```

### Styling by Word name

```scss
@include section("Kidney Scene") { … }   // every section with that heading style
@include element("Key Point") { … }      // every element in that paragraph, character or table style
@include element("Kidney Scene") { … }   // the heading itself, not its section
```

Names match exactly, as in [Naming things in Word](#naming-things-in-word): capitals, spaces and
all, in quotes. Inside a `section()`, `element()` and `section()` find only things within that
section:

```scss
@include section("Kidney Scene") {
  padding-block: 3rem;

  @include element("Key Point") {
    color: var(--accent);
  }
}
```

A `section()` rule can override the site's own section styles, such as the column padding, so a
page can turn a section into a column-width panel (see [Moving backgrounds](#moving-backgrounds)).

### Layout

These go inside a `section()`:

| Mixin | What it does |
|---|---|
| `full-screen` | Makes the section at least one screen tall, and taller if its content needs it, as the title page is. `full-screen(1.5)` makes it at least one and a half screens tall, to give a moving background more room (see [Moving backgrounds](#moving-backgrounds)). It doesn't centre the content. |
| `centred-vertically` | Centres the content up and down within the section. It only shows when the section is taller than its content, as with `full-screen`. |
| `centred-horizontally` | Centres each line of text, including captions, and tables narrower than the column. (Images are always centred.) Table cells stay left-aligned. A list is centred as a block, with its items left-aligned so the numbers or bullets line up. |
| `centred` | Both kinds of centring. |
| `text-band(colour, padding)` | A solid band of `colour` behind the content, the full width of the screen, so text stays readable over a background picture. It reaches `padding` (default `1.5rem`) above the first block and below the last, and takes no space, so nothing moves. Spaces between blocks of more than twice `padding` show the picture through. |

```scss
@include section("Chapter Opener") {
  @include full-screen;
  @include centred;
}
```

### Image sizes

Every image is at most half the screen's height, so a pinned image leaves room for the text
scrolling past it. To change the limit for the images in a section, or in an element whose
paragraph or figure has a style, use `image-height()` inside `section()` or `element()`:

```scss
@include section("Kidney Scene") {
  @include image-height(70svh);   // or a length such as 300px, or none for no limit
}
```

Images are scaled down in proportion, never wider than the column, and centred. `svh` is a
share of the screen's height with the browser's toolbars showing, so on a phone the image fits
either way and doesn't change size as they hide. An image has no Word style of its own, so
`image-height()` can't be used on its own, outside `section()` or `element()`.

### Image panels

Every image has a white panel behind it, because Word images are often dark artwork on a
see-through background, which would hardly show on the dark page. A drawing made for the dark
page, such as white lines, needs it turned off. Use `image-panel()` inside `section()` or
`element()`, as with `image-height()`:

```scss
@include section("Kidney Scene") {
  @include image-panel(none);          // no panel: the drawing sits on the page
}

@include element("Diagram") {
  @include image-panel(#f4f2e6);       // a panel in another colour
}

@include element("Quiet Figure") {
  @include image-panel(var(--field));  // or one of the site's colours
}
```

`none` removes the panel and its rounded corners; a colour keeps the corners. Anything else
stops the build with an error saying what `image-panel()` takes.

### Styling states

A page script can give parts of the lesson a named state while the reader scrolls through a
range, with `Class()` (see [States](#states)). The stylesheet says what each state looks like:

```scss
@include state("highlight") {
  background: var(--field);
}
```

That styles anything in the `highlight` state, such as a table row, and outranks the site's
own rules for tables and pinned elements. Inside a `section()` or `element()`, `state()` means
that section or element when it is in the state, and outranks the rule around it, so a state
can change what the rule sets:

```scss
@include section("Kidney Scene") {
  background: url(kidney.jpg) center / auto 120%;

  @include state("lit") {
    background-color: var(--field);
  }
}
```

In plain CSS, write `main [data-page-state~="highlight"]`. The `~=` matters: an element can
be in several states at once.

### Other Sass features

- Anything Sass allows works too: variables, your own mixins, and partials (files whose names
  start with `_`) in the page's directory, used with `@use "name";`. `@use` lines come first.
- Plain CSS still works inside a `.scss` file, including the classes the build gives Word
  styles, such as `.my-key-point`.
- A mistake stops the build with one line giving the file, line and column, as in
  `error: content/renal/scene.scss:12:3: Undefined mixin.` Sass's warnings are shown the same
  way, and the build carries on.
- Sass may rewrite some values in an equivalent form, such as `rgb(0 0 0 / 0.55)` as
  `rgba(0, 0, 0, 0.55)`.

[`content/animate-demo/`](content/animate-demo/) uses a Sass stylesheet.

## Page scripts

A page's script (the `script` field in `index.json`) can make parts of the lesson respond to
scrolling. It finds them through the `Page` object, by their Word style names, or by what they
are and where they are, such as the first table in the section after a named one. It never
uses CSS selectors or the page's HTML, which Pandoc generates and may change.

### Naming things in Word

- **Elements:** apply a custom paragraph, character or table style, such as `Key Point`.
  Everything in that style can be found by its name, so one style can mark several elements.
- **Sections:** apply a custom heading style, based on a built-in heading style, such as
  `Kidney Scene` based on Heading 1. The section is the heading and everything after it, up to
  the next heading of the same or a higher level.
- Names match exactly, including capitals and spaces. Two heading styles that differ only by
  spaces and hyphens, such as `Twin Scene` and `Twin-Scene`, can't be told apart, so neither
  can be found, and the build warns.
- Word's bookmarks don't work as names, because Pandoc drops them.
- **Not everything needs a style.** A section next to a named one, and the tables, images,
  lists, paragraphs and table rows in a section, can be found from it. Here the table section is plain Heading 1 and its
  table is in Word's own Table Grid, so neither needs a style of its own:

  ```js
  // The section after the full-screen one, and its first table.
  const tableSection = Page.Section("Full Screen Section Marker").SectionAfter();

  tableSection.Element({ type: "table", index: 0 }).Pin({
    start: "ebottom vbottom",
    drop: { after: tableSection },
  });
  ```

  Some sections will still need naming, but usually only one in each part of the story.
- Pandoc drops a paragraph style applied to the items of a list or to a captioned image, so
  find those by type.

### Finding things

```js
Page.Element("Key Point")                          // every element in that style
Page.Section("Kidney Scene")                       // every section with that heading style
Page.Section("Kidney Scene").Element("Key Point")  // only those inside that section
Page.Element("Kidney Scene")                       // the heading itself
```

| Lookup | What it finds |
|---|---|
| `Page.Element(name)`, `collection.Element(name)` | Paragraphs, characters, tables or headings in that style |
| `Page.Section(name)`, `collection.Section(name)` | Sections whose heading is in that style, at any level |
| `Page.FirstSection()`, `Page.LastSection()` | The first or last Heading 1 section, styled or not. The title page doesn't count |
| `collection.SectionAfter()`, `collection.SectionBefore()` | The next or previous section at the same level, inside the same section, styled or not. The last Heading 2 in a Heading 1 section has none after it |
| `Page.Element({ type, index })`, `collection.Element({ type, index })` | Tables, images, lists, paragraphs or table rows, styled or not |
| `collection.Part(name)` | Parts of drawings in SVG images, by the ID their author gave them (see [Parts of drawings](#parts-of-drawings)) |

For `Element({ type, index })`:

- `type` is `"table"`, `"image"`, `"list"`, `"paragraph"` or `"row"`.
  - An image is a picture on its own, with its caption if it has one, not one inside a line of
    text.
  - A list is a whole list: lists inside it belong to it.
  - A paragraph is one of body text, styled or not. Paragraphs in the title page, lists,
    tables and captions don't count, and nor does a paragraph that is only a picture (an
    image) or only a displayed equation.
  - A row is a table row, counted as in Word: **the first row is index 0, even if it is the
    header row**, so `index: 1` is the first row under the header. Rows are usually found from
    their table, as in `table.Element({ type: "row", index: 1 })`. From a section, they count
    across all its tables.
  - Pandoc's notes at the end of the page don't count, and anything inside a table belongs to
    the table, apart from its rows.
- `index` picks one by position: `0` is the first, `1` the second, `-1` the last, `-2` the
  one before it. Without `index`, you get all of them.
- On a collection, `index` counts within each member separately, so
  `Page.Section("Kidney Scene").Element({ type: "table", index: 0 })` is the first table in
  each Kidney Scene. From `Page`, it counts over the whole lesson, title page included.
- Anything else, such as an unknown type or an `index` that isn't a whole number, is an error,
  and the lookup finds nothing.

Each lookup returns a collection. A collection may be empty, but is never null, so a chain
always runs to the end. `length` gives the number of members. A lookup from `Page` that finds
nothing warns in the console, since the name is probably mistyped: it lists the style names on
the page, or says how many of that type there are. A lookup from a collection that finds
nothing stays quiet. `SectionAfter()` and `SectionBefore()` on something that isn't a section
are an error.

Actions apply to each member separately and return the same collection, so they can be
chained.

### Parts of drawings

`Part(name)` finds the parts of a drawing in an SVG image by their IDs (see
[SVG images](#svg-images)). Find the image first, by its type or by a style on its paragraph or
figure:

```js
const section = Page.Section("Animated Images Section Marker");
const drawing = section.Element({ type: "image", index: 0 });

drawing.Part("followMe1").Class("lit", { start: "etop vbottom", end: "ebottom vtop" });
```

- Names match the ID exactly. Many drawings share names such as `arrow1`, so `Part()` works
  only on a collection, never on `Page`, and finds parts only in its members' drawings.
- `Part()` on a part finds parts inside it, such as a part inside a named group:
  `drawing.Part("kidney").Part("cortex")`.
- **Unlike other lookups from a collection, `Part()` warns when it finds nothing,** naming the
  part and the image and listing the names the image has, because part names are easy to
  mistype and a script that quietly does nothing gives no clue why.
- A member that isn't an image or a part, such as a section or a table, is an error. So is an
  image that isn't an inlined SVG: the error says whether it is a PNG (or another kind of
  picture) or an SVG the build refused, naming its file (`media/image4.svg`) as the build's
  warning about it does.
- `Element()` and `Section()` on a part find nothing; `SectionAfter()` and `SectionBefore()`
  are errors, as for anything that isn't a section.
- Parts work with `Log()` and `Class()`, which puts the state on the part itself, so the
  page's stylesheet can change its stroke, fill or opacity. They can be a trigger's anchor,
  and `Animate()` can draw, move, turn, scale and fade them (see
  [Animating drawings](#animating-drawings)). They can't be pinned or have a drop zone next to
  them: each is an error.
- A part's edges, as an anchor, are those of its shape, without its stroke or markers. A
  straight horizontal line has no height, so a range on it alone is a single point.
- Ranges anchored on a part of a pinned image are measured where the part would be if the
  image weren't held. While the image is held, anchor ranges on the text scrolling past
  instead.

### Actions

| Action | What it does |
|---|---|
| `trigger.Log()` | Writes to the console as the reader enters and leaves the trigger's range, which way they were scrolling, and their progress in tenths. |
| `collection.Log({ start, end })` | The same, with a trigger for each member. |
| `collection.Pin(trigger)` | Holds one element still on screen for the trigger's range. |
| `collection.Pin({ start, end })` | The same, with a trigger for each member. |
| `collection.Pin({ start, drop })` | Holds one element from the start until it lands in a drop zone. |
| `collection.Animate({ start, end, ...properties })` | Changes properties of each member as the reader scrolls through its own trigger's range. |
| `collection.Animate({ trigger, ...properties })` | The same, for every member on one trigger made with `Page.Trigger()`. |
| `collection.Animate({ start, duration, ease, ...properties })` | Plays the change over time once the reader scrolls past the start. A trigger may be given instead of `start`; only its start is used. |
| `collection.Class(name, { start, end })` | Gives each member a named state while the reader is in its own trigger's range. |
| `collection.Class(name, trigger)` | The same, for every member on one trigger made with `Page.Trigger()`. |

See [Pinning](#pinning), [Animating](#animating) and [States](#states).

### Triggers

A trigger is a stretch of scrolling, with a start and an end. Each end pairs an edge of an
anchor element (`e`) with a line across the viewport (`v`), in either order. The two ends can
be on different elements, however far apart:

```js
const scene = Page.Trigger({
  start: { anchor: Page.Element("Kidney Diagram"), edges: "etop vtop" },
  end: { anchor: Page.Section("Kidney Scene"), edges: "ebottom vbottom" },
});
scene.Log();
```

This trigger starts when the diagram's top reaches the top of the viewport, and ends when the
scene's bottom reaches the bottom. Edges and lines are `top`, `center`, `bottom` or a
percentage, such as `e25%` or `v80%`. Without `edges`, the start is `"etop vcenter"` and the end
`"ebottom vcenter"`: while the middle of the viewport is over the anchor.

An anchor must be a lookup that found exactly one element. If it found nothing or several, or
the anchor is missing, the console shows an error, and the trigger never fires, though the rest
of the script still runs. When a style marks several elements, narrow the lookup with
`Section()`, as in `Page.Section("Kidney Scene").Element("Key Point")`.

Actions on a collection take the same shape, but the anchor is optional and defaults to each
member, which gets a trigger of its own. A string is short for `{ edges: ... }`:

```js
// Each Key Point, from its top reaching the bottom of the viewport to its bottom passing the top.
Page.Element("Key Point").Log({ start: "etop vbottom", end: "ebottom vtop" });

// Each Key Point, from its own top until the summary reaches the middle of the viewport.
Page.Element("Key Point").Log({
  start: "etop vbottom",
  end: { anchor: Page.Element("Summary"), edges: "etop vcenter" },
});
```

Progress runs from 0 at the start to 1 at the end. Jumping straight past a range, by a link or
a fast flick, still reports enter, progress and leave, in that order. A trigger that ends where
it starts, or before, is a single point, and the console warns. Ends on elements less than a
screen apart can run backwards on a phone but not on a desktop.

On phones, viewport lines are measured against the full height of the screen, with the
address bar hidden, and aren't measured again when the bar shows or hides. That keeps triggers
from moving while the reader scrolls. While the bar is showing, `vtop` is still exact, but
`vcenter` is about half the bar's height below the visible centre, and `vbottom` is about one
bar height below the visible bottom, just off screen. Where an exact line matters, prefer
`vtop` or a percentage near the top.

Triggers near the end of a page may never start or finish, because the page can't scroll far
enough. The console says so. It depends on the screen size, so check at phone and desktop
widths.

### Pinning

`Pin()` holds an element still on screen while the page scrolls beneath it. Paragraphs, tables
and images can be pinned, whether found by style or by type. Sections, character styles,
table rows and parts of drawings can't: a section is usually taller than the screen, a
character style is part of a line of text, a row is part of its table, so pin the table
instead, and a part is part of its image, so pin the image instead. Any of these is an
error, and nothing is pinned.

A pinned element has the page's background and a little space above and below it, so it hides
the text passing beneath it and never sits right against the edge of the screen. A pinned
table can still be scrolled sideways if it is too wide for the screen.

With a trigger, or `{ start, end }`, the element keeps its usual place in the page. When the
range ends, it scrolls on with the page, over whatever is beneath it by then. That suits an
element held at the top of the screen, which then scrolls away:

```js
// Held at the top of the screen until the end of the scene scrolls past the top.
Page.Element("Kidney Diagram").Pin({
  start: "etop vtop",
  end: { anchor: Page.Section("Kidney Scene"), edges: "ebottom vtop" },
});
```

A trigger made with `Page.Trigger()` can pin only one element, since several would be held on
top of each other.

With `{ start, drop }`, the element lands in a **drop zone** when the range ends, so it covers
nothing. The runtime adds the drop zone, an empty space exactly as tall as the element, just
before or just after an element or section that you name:

```js
Page.Element("Diagram").Pin({
  start: "ebottom vbottom",
  drop: { after: Page.Section("Kidney Scene") },
});
```

- `drop` takes `before` or `after`, not both. Its lookup must find exactly one element or
  section, and not a character style or a part of a drawing. Choose whichever is part of the same story as the pin,
  so the script doesn't depend on unrelated content.
- The drop zone must be below the pin, and not right next to it.
- The range ends as the drop zone reaches the pin, wherever on screen the pin is held, so
  `drop` replaces `end`. Giving both is an error, and `end` is ignored.
- The element's own place is closed up, margins included, so the content after it follows
  straight on, as if the element weren't there. The element only takes space at its drop
  zone. This is set once, when the page loads, so
  nothing moves as the reader scrolls.
- Hold a dropped element at the bottom of the screen, starting at `"ebottom vbottom"`. Before
  its start, the element sits over the content that follows it, which is still below the
  screen, so nothing is hidden. Pins held in the middle of the screen, such as from
  `"ecenter vcenter"`, cover the text beneath them before they start and feel odd to read.
  They aren't supported for now.
- Several drop zones after the same element stack in the order the script made them.
- If the page ends before the drop zone reaches the pin, the pin never lands, and the console
  warns. It depends on the screen size, so check at phone and desktop widths.

### Animating

`Animate()` changes properties of each member from a first value to a second. It does so in one
of two ways:

- **Following scrolling**, with `start` and `end`: at the start of the range each property has
  its first value, at the end its second, and in between it moves evenly with the reader's
  progress. Scrolling back runs it backwards. Before the range, the property keeps its first
  value; after it, its second.
- **Over time**, with `start` and `duration`: once the reader scrolls past the start, it plays
  by itself (see [Playing over time](#playing-over-time)).

The page's stylesheet decides how things look. The script only moves them.

```js
Page.Section("Kidney Scene").Animate({
  start: "etop vbottom",
  end: "ebottom vtop",
  backgroundY: ["0%", "100%"],
});
```

`start` and `end` work as in [Triggers](#triggers), with each member as the default anchor.
`"etop vbottom"` to `"ebottom vtop"` covers the whole time the member is on screen, which suits
backgrounds. To share one range between several actions, make a trigger and pass it as
`trigger` instead of `start` and `end`.

Sections and other elements of the lesson have these properties. Each takes a pair of values,
`[from, to]`:

| Property | Values | What it changes |
|---|---|---|
| `backgroundX` | `%` or `px`, as strings in the same unit | The background's horizontal position, as in CSS `background-position-x` |
| `backgroundY` | `%` or `px`, as strings in the same unit | The background's vertical position, as in CSS `background-position-y` |
| `opacity` | Numbers from 0 to 1 | How solid it is: 0 is invisible |
| `x`, `y` | `px`, `rem` or `%`, as strings in the same unit | Moves it across and down, by lengths, or by `%` of its own width or height |
| `rotation` | Numbers, in degrees | Turns it clockwise about its centre |
| `scale` | Numbers | Grows or shrinks it about its centre: 1 is its own size |

`opacity`, `x`, `y`, `rotation` and `scale` are described in
[Moving and fading elements](#moving-and-fading-elements). Parts of drawings have properties of
their own (see [Animating drawings](#animating-drawings)). A property that doesn't suit a member
is an error that says why, such as a background property on a part, or `follow` on a paragraph.

Any other name is an error, and that property is ignored; the rest of the animation still runs.
A bad value is an error too, and its property is ignored. `start`, `end`, `trigger`,
`duration` and `ease` are never properties.

Animations stack: each `Animate()` call adds to what earlier calls did, on sections and elements
as on parts of drawings (see [How animations stack](#how-animations-stack)). A later background
animation takes over once it has started.

#### Moving backgrounds

A section whose heading style is based on Heading 1 spans the full width of the screen, so its
background fills the screen, while its text stays in the column. Sections under Heading 2 and
below stay in the column. Give the section its background in the page's stylesheet, found by
its Word name with the `section()` mixin (see [Page stylesheets](#page-stylesheets)).

For a background that drifts gently behind the text, make the picture taller than the section
and move it from top to bottom:

```scss
@use "page" as *;

@include section("Kidney Scene") {
  padding-block: 3rem;
  // A dark layer over the picture keeps the text readable.
  background-image: linear-gradient(rgb(0 0 0 / 0.55), rgb(0 0 0 / 0.55)), url(kidney.jpg);
  background-size: auto 120%;
  background-position-x: center;
}
```

```js
Page.Section("Kidney Scene").Animate({
  start: "etop vbottom",
  end: "ebottom vtop",
  backgroundY: ["100%", "0%"],
});
```

The picture then moves at about 0.9 of the text's speed, so it seems further away than the
text. `auto 140%` gives about 0.8. Moving from `0%` to `100%` instead makes the picture move
faster than the text (about 1.1), as if nearer. To keep the text readable without darkening the
whole picture, put a solid band behind it with `@include text-band(var(--paper));`. List the
picture in `assets` in `index.json`.

- **Don't use `background-size: cover`.** It sizes the picture to fit the section exactly in
  one direction, and a percentage position can't move it in that direction. Which direction
  that is depends on the screen's shape: on a phone, a `cover` background can't move up or
  down at all, and a sideways pan races across the picture. On a desktop, it's the other way
  round.
- **Short, wide sections** can be wider than a picture scaled to `auto 120%`, which then
  repeats with a visible seam. For a 3:2 picture, that happens when a section is more than
  about twice as wide as it is tall.
- **Phones show a narrow slice** of a landscape picture: about a quarter of its width for a
  one-screen section at 390px. Choose pictures whose middle works on its own.
- **Taller sections** (`full-screen(1.5)`) keep the picture in view for longer and let it
  drift further, but barely change how far away it seems: its speed is about 0.90 of the text's
  for one screen, 0.88 for 1.5 and 0.87 for 2. For a stronger effect, use a bigger size, such as
  `auto 140%`. Because the picture is sized to the section, a taller section scales it up: for
  a 3:2 picture, a phone at 390px shows about 26% of its width at one screen, 17% at 1.5 and 13%
  at 2, and a 1440×900 desktop needs a picture about 1620, 2430 and 3240 pixels wide to stay
  sharp.
- **Repeating textures** can move by `px` at any size, such as `backgroundY: ["0px", "300px"]`.
- **A column-width panel:** to keep a section to the column's width, override its width and
  padding:

  ```scss
  @include section("Key Box") {
    max-width: var(--measure);
    margin-inline: auto;
    padding: 2rem var(--gutter);
  }
  ```

- **In plain CSS**, write `main section.kidney-scene`, with the style's class. Both parts
  matter: `.kidney-scene` alone also matches the heading, which would get a second copy of
  the background, and `section.kidney-scene` alone is weaker than the site's own rule for
  sections, so a panel's padding would be ignored.

[`content/animate-demo/`](content/animate-demo/) shows each of these.

#### Moving and fading elements

Paragraphs, headings, styled paragraphs, lists, tables and images can be faded, moved, turned
and scaled:

```js
const section = Page.Section("Animated elements section marker");
const apple = section.Element({ type: "image", index: 0 });
const atMiddle = (index) => ({ anchor: section.Element({ type: "paragraph", index }), edges: "etop vcenter" });

// Held at the bottom of the screen while the text scrolls past, then dropped after the text.
apple.Pin({ start: "ebottom vbottom", drop: { after: section.Element({ type: "paragraph", index: -1 }) } });
// As it is first held, it fades in and slides in from the left, over time.
apple.Animate({ start: { anchor: apple, edges: "ebottom vbottom" }, duration: "0.8s", opacity: [0, 1], x: ["-150%", "0%"] });
// It turns and grows as paragraph 1 scrolls up to paragraph 2…
apple.Animate({ start: atMiddle(1), end: atMiddle(2), rotation: [0, 20], scale: [1, 1.3] });
// …then settles back, over time, so it is at rest before it lands.
apple.Animate({ start: atMiddle(2), duration: "0.8s", rotation: [0, -20], scale: [1, 1 / 1.3] });
```

- **`x` and `y` take lengths with units,** as strings: `px`, `rem`, or `%` of the element's own
  width or height, so `x: ["-100%", "0%"]` slides it in from one width to the left. Both values
  of one animation use the same unit, but different animations may use different units, and
  their moves add up. Plain numbers are an error: only parts of drawings take them.
- **Turning and scaling** are about the element's centre.
- **Moves stack** as on parts of drawings: moves, turns and scales add up (scales multiply),
  and the latest `opacity` to have started wins. The first `opacity` value holds from load, so
  an element to be faded in is hidden until then.
- **An image moves as its picture,** while its block keeps its place: a held image's paper
  stays put behind it, and its caption stays where it is. **Fading** an image fades the whole
  of it, with its caption and a held image's paper.
- **A table** moves as a whole, with its caption.
- **Sections, table rows and text in a character style can't move.** They can still fade, and a
  section's background can move. Moving a full-width section would fight the page's layout,
  rows don't move reliably in every browser, and moving text within a line would change how the
  lines wrap. Trying is an error that says so.
- **The whole drawing** of an SVG image, found with `Part()` by its root's name, can't be
  animated as a part. Animate the image instead.
- **A moved element doesn't push anything aside.** It sits over the page, and other content
  stays where it is. Something moved past the side of the screen is cut off, so the page never
  scrolls sideways. Something moved down past the end of the page makes the page longer, so
  keep downward moves near the end of a lesson small.
- **A moving element can anchor its own range:** ranges are measured from where elements sit
  before they move, so `start: "etop vbottom"` on an element that slides in still means where
  it sits.
- **Held elements:** anchor ranges on the text scrolling past, not on the held element, as for
  [drawings](#animating-drawings).
- **A page's own stylesheet** can change how this looks. CSS applies the moves, then the turn,
  then the scale, then any `transform` the stylesheet gives the element, all about its
  `transform-origin`. So a stylesheet that sets `transform-origin: 0 0` makes elements turn and
  grow about their top-left corner instead of their centre. The moves replace any `translate`,
  `rotate` or `scale` a stylesheet sets while they are moving the element.
- When nothing is moving an element, it carries no moves; a fade keeps its last value, so
  a faded-in element never jumps back to the stylesheet's own opacity.

Mostly, there are two uses. Elements held by a pin are content, such as a diagram or table being
explained, and their animations help explain them. Elements that aren't held are mostly
decoration, such as a picture sliding in.

#### Playing over time

Give `duration` instead of `end`, and the animation plays by itself once the reader scrolls
down past its start, rather than following the scrolling:

```js
// When paragraph 2's top reaches the middle of the screen, the square makes a full turn.
square.Animate({
  start: { anchor: section.Element({ type: "paragraph", index: 2 }), edges: "etop vcenter" },
  duration: "1.5s",
  rotation: [0, 360],
});
```

- `duration` is a time in `s` or `ms`, as a string, such as `"1.5s"` or `"800ms"`. Giving
  both `duration` and `end` is an error, and nothing is animated.
- `ease` shapes the movement: `"linear"`, `"in"` (starts slowly), `"out"` (ends slowly) or
  `"in-out"` (both, the default). `ease` works only with `duration`: an animation that follows
  scrolling always moves evenly, and `ease` on one is an error.
- A trigger made with `Page.Trigger()` may be given instead of `start`. Only its start is used.
- **Scrolling back** past the start plays it backwards to where it began, but only once the
  reader is a little way back: a tenth of the screen's height. So a reader who stops near the
  start line, or nudges the page up and down, never sets it flickering back and forth.
- **Turning round** while it plays carries on from where it is, without a jump.
- **It finishes at once, without playing,** when nobody could see it play: when the page loads
  below the start, as from a link; when the reader jumps more than a screen past the start;
  or when what it changes (the drawing, or the element) is off screen as the start is crossed.
  That is judged by where it sits before anything moves it, so an element sliding in from off
  screen still plays.
- A start the page can't scroll to never plays, and the console warns.
- Animations still play for readers who have asked their device for reduced motion. That is
  deferred, because the effects are kept gentle.

#### Animating drawings

The parts of a drawing in an SVG image (see [Parts of drawings](#parts-of-drawings)) can be
drawn, moved, turned, scaled and faded:

```js
const section = Page.Section("Animated Images Section Marker");
const drawing = section.Element({ type: "image", index: 0 });
const atMiddle = (index) => ({
  anchor: section.Element({ type: "paragraph", index }),
  edges: "etop vcenter",
});

drawing.Part("curve").Animate({ start: atMiddle(0), end: atMiddle(1), draw: [0, 1] });
```

| Property | Example | What it does |
|---|---|---|
| `draw` | `[0, 1]` | Draws the part's line from its start: the fraction of the line shown |
| `opacity` | `[0, 1]` | Fades the part, as CSS `opacity`. Works on groups too |
| `x`, `y` | `[0, 20]` | Moves the part across and down, by this much |
| `rotation` | `[0, 90]` | Turns the part clockwise about its centre, by this many degrees |
| `scale` | `[1, 1.5]` | Grows or shrinks the part about its centre, by this factor |
| `follow` | `{ path: drawing.Part("curve") }` | Moves the part along another part's line |
| `pointAt` | `drawing.Part("peak")` | Turns the part to face another part, or a point |

- **Values are plain numbers, in the drawing's own units,** those of its viewBox, whatever size
  the drawing is on screen, and whatever groups the part is inside. A string such as `"20px"`
  is an error.
- **Hold the drawing while it animates.** Pin it (see [Pinning](#pinning)) and anchor the
  ranges on the text scrolling past, not on the drawing or its parts, which are measured where
  they would be if the drawing weren't held. The one exception is the pin's own start: a range
  can start with the same edges on the drawing, as in `the-story-so-far`.
- **A part's centre** is the middle of its shape's box, without its stroke or markers.
- **The drawing's own transforms are kept.** Movement is added in front of any transform the
  part already has.

**`draw`** works on shapes with a line: paths, lines, polylines, polygons, rectangles, circles
and ellipses. On a group, it is an error. It replaces the line's dashes, so a part that is
already dashed is an error too. A part to be drawn is hidden from the page's load until its
range starts. A line made of several pieces is drawn piece by piece, in order. An arrowhead
(marker) at the line's end shows at its place from the start, however little of the line is
drawn, so give an arrowhead its own part if it should arrive with the line.

**`follow`** puts the part's centre on another part's line, `path`, which must be one part of
the same drawing with a line:

```js
arrow.Animate({
  start: atMiddle(1),
  end: atMiddle(2),
  follow: { path: drawing.Part("curve"), along: [0, 0.4], orient: true, startOnPath: true },
});
```

- `along: [from, to]` is the stretch of the line travelled, as fractions of its length: the
  default `[0, 1]` is all of it. One line can guide several steps, such as `[0, 0.4]` and then
  `[0.4, 0.7]`. The part moves at an even speed along the line. Where the line is in pieces, it
  jumps the gap.
- `orient: true` turns the part with the line's direction. It takes the part's right-hand side,
  as drawn, as its front. A number turns it as well by that many degrees, for a part drawn
  facing another way: `orient: 90` for an arrow drawn pointing up.
- `startOnPath: true` puts the part on the line, at `along`'s first value, from the page's
  load, so it doesn't jump there when the range starts. It applies only to a part's first
  `follow`; on a later one it is an error. Without it, the part jumps onto the line when the
  range starts. A part placed on a line before the line is drawn is visible from load: fade it
  in with `opacity` if it should wait.
- The part follows the line where it is now. If the line's group is moving, the part stays on
  it. A line that is itself being drawn is followed as drawn in full.

**`pointAt`** turns the part to face another part's centre, or a point, given as `[x, y]` in
the drawing's units:

```js
arrow.Animate({ start: atMiddle(1), end: atMiddle(2), pointAt: drawing.Part("square") });
arrow.Animate({ start: atMiddle(3), end: atMiddle(4), pointAt: { target: [60, 20], offset: 90 } });
```

- Over its range, the part turns from where it was facing to face the target, the shorter way
  round. **After the range it keeps facing the target,** even as the target moves, until a later
  animation that sets its turn takes over.
- The front is the part's right-hand side as drawn. `offset` turns it as well, as `orient` does.
- The target must be one part of the same drawing, and not the part itself, a group holding it,
  or a part inside it. Anything else is an error.

##### How animations stack

Each `Animate()` call on a part adds to what earlier calls did, so a part can be moved in
several steps, in the order the script gives them. Sections and other elements stack the same
way, with the properties they have:

- `x`, `y`, `rotation` and `scale` **add to** the part's place, turn and size. Two moves of 10
  make a move of 20.
- `follow`, `pointAt`, `opacity` and `draw` **set** the part's place, turn, opacity or drawn
  fraction outright, once their range has started. The latest one to have started wins, and
  moves made with `x` and `y` before it stop counting, so a part that follows a line stays on
  it. Moves made after it add to it. `follow` with `orient` sets the turn too.
- `opacity` and `draw` start from their first animation's first value at load, so a part to be
  faded in or drawn is hidden until then.
- Scrolling back undoes each step in turn, exactly, whichever way the reader scrolls or jumps.
- Two animations that set the same thing may overlap: the later one wins once it has started.

A graph drawn in steps, with an arrow that points out each part in turn:

```js
const graph = section.Element({ type: "image", index: 0 });
const curve = graph.Part("curve"), arrow = graph.Part("arrow");

curve.Animate({ start: atMiddle(0), end: atMiddle(1), draw: [0, 1] });                  // draw the curve
graph.Part("labels").Animate({ start: atMiddle(1), duration: "0.6s", opacity: [0, 1] }); // fade the labels in

// The arrow rides the curve to the first point of interest, then on to the next.
arrow.Animate({ start: atMiddle(1), end: atMiddle(2), follow: { path: curve, along: [0, 0.4], orient: true, startOnPath: true } });
arrow.Animate({ start: atMiddle(2), end: atMiddle(3), follow: { path: curve, along: [0.4, 0.7], orient: true } });
// Then it turns to point at the peak, and nudges towards it.
arrow.Animate({ start: atMiddle(3), duration: "0.8s", pointAt: graph.Part("peak") });
arrow.Animate({ start: atMiddle(3), end: atMiddle(4), x: [0, 3], y: [0, -3] });
```

Not supported for now: following a line that is moving along its own path, eases on
animations that follow scrolling, groups that are skewed or stretched more one way than the
other, or mirrored (flipped, as some editors do with a negative scale), since turns inside them
come out wrong, and reduced motion.

[`content/the-story-so-far/`](content/the-story-so-far/) has an arrow draw a rectangle over
time, as if it were the pen: the line's `draw` and the arrow's `follow` share the same start,
`duration` and `ease: "linear"`, so the arrow stays on the line's end. Then it turns a square.

### States

`Class()` gives each member a named state while the reader is in its range, and takes it away
before and after, whichever way they scroll or however far they jump. The page's stylesheet
says what the state looks like (see [Styling states](#styling-states)); the script only says
when it applies. Here, as the text scrolls past a pinned table, each row is highlighted in
turn while the paragraph about it crosses the middle of the screen:

```js
const tableSection = Page.Section("Full Screen Section Marker").SectionAfter();
const table = tableSection.Element({ type: "table", index: 0 });

// Where the top of one of the section's paragraphs reaches the middle of the screen.
const paragraphAtMiddle = (index) => ({
  anchor: tableSection.Element({ type: "paragraph", index }),
  edges: "etop vcenter",
});

table.Element({ type: "row", index: 1 }).Class("highlight", {
  start: paragraphAtMiddle(1),
  end: paragraphAtMiddle(2),
});
table.Element({ type: "row", index: 2 }).Class("highlight", {
  start: paragraphAtMiddle(2),
  end: { anchor: tableSection, edges: "ebottom vcenter" },
});
```

- The name is one word of letters, digits, hyphens or underscores, not starting with a digit,
  such as `highlight` or `is-open`. Anything else is an error, and nothing changes.
- A state is not a class, so it never clashes with the site's class names or Word's.
- One member can be in several states at once, and several ranges can give it the same state.
  It keeps the state while any of them is active, so ranges can overlap.
- When one range ends exactly where the next begins, there is one pixel of scrolling between
  them where neither applies, never one where both do.

[`content/the-story-so-far/`](content/the-story-so-far/) uses this.

### Checking

- The [message console](#the-message-console) on the page lists the runtime's warnings and
  errors, and any error in your script, with its line.
- Open the browser's console to see `Log()` and any warnings or errors, all marked `[Page]`.
- Add `?scrolldebug` to the address to mark the start and end of every trigger on the page,
  and to outline drop zones with a dashed line.
  Messages and markers name a trigger made with `Page.Trigger` by number, as in `Trigger #1`,
  and a collection's triggers by member, as in `Key Point #2`. Members found without a style
  name say how they were found, as in `section after Kidney Scene #1`, `first section`,
  `table #2 in Kidney Scene #1`, `row #2 in table #1 in first section` or
  `part arrow1 in image #1 in Kidney Scene #1`. Positions in these names count from 1, unlike `index`.
  Anything with a style keeps its style name however it was found.
- A mistake in edges or an option is reported, and the default is used. A trigger with a bad
  anchor is reported and never fires. Either way, the rest of the script still runs.

### Rules for scripts

- The script is an ES module, so it runs in strict mode and its variables stay local to it.
- Use only `Page` and the collections it returns. The runtime uses GSAP internally, but GSAP
  isn't available to page scripts, so it can change without breaking lessons.

## Writing code

Code that we write or generate stays readable by people: no minified scripts or stylesheets,
and JSON written with indentation and a fixed key order. Third-party libraries in
`build/site/vendor/` are the exception and are copied as their authors ship them.

## Publishing

Commit the changes to `./content` together with the regenerated `./output`, then push to `main`.
A GitHub Actions workflow publishes `./output` as it is. It does not run the build, so always
build before committing.

## Repository layout

| Path | Contents |
|---|---|
| `content/` | Page sources: Word documents, `index.json` files, page CSS and JS |
| `build/build.mjs` | The build script |
| `build/svg.mjs` | Checks SVG images and puts them into the page (see [SVG images](#svg-images)) |
| `build/report.mjs` | The build's warnings and errors: one form, colour in a terminal, and the closing count. It also keeps each page's messages, for pages that carry them |
| `build/word.lua` | Pandoc filter that turns Word's output into clean HTML |
| `build/sass/` | The Sass mixins that page stylesheets use (`_page.scss`). Used only by the build |
| `build/docx.lua` | Helpers for reading parts of the docx that Pandoc doesn't pass on |
| `build/summary.lua` | Pandoc writer that summarises a page (title, subtitle, keywords) for the home page and search |
| `build/site/` | Files shared by every page, copied to `output/site/`: `site.css`, `search.js`, `scroll.js` (the `Page` runtime for page scripts), `menu.js` (the [page menu](#the-page-menu)), `console.js` and `console-view.js` (the [message console](#the-message-console)), the fonts and `vendor/` |
| `build/site/vendor/` | Third-party libraries, each in a folder named with its version, with its licence |
| `build/template.html` | The HTML template for pages |
| `build/home.html` | The HTML template for the home page |
| `build/head.html` | The `<head>` shared by both templates |
| `build/menu.html` | The [page menu](#the-page-menu) and its button, shared by both templates |
| `output/` | The generated site, committed and published |
| `package.json`, `package-lock.json` | The pinned npm dependencies (Sass and `@xmldom/xmldom`) |
| `.npmrc` | npm settings: optional dependencies are left out |
| `.github/workflows/pages.yml` | The publishing workflow |

See [project-description.md](project-description.md) for the design and the plans for later
features.
