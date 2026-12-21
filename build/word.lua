-- Turns the Word-flavoured AST from Pandoc's docx+styles reader into the markup our
-- CSS expects: custom styles become classes and Word's page layout is thrown away.
--
-- Each styled element also keeps its exact Word style name in data-word-style. Page scripts
-- find elements by that name through the Page runtime, never through classes or structure.

local here = PANDOC_SCRIPT_FILE:match("^(.*[/\\])") or ""
local docx = dofile(here .. "docx.lua")

-- Styles Word applies by default, which carry no meaning for the page. Lower case.
-- "tablegrid" is Table Grid's ID, kept for a docx whose style list doesn't name it, where
-- table_style() can't turn the ID into the name.
local noise = {}
for _, name in ipairs {
  "normal", "body text", "first paragraph", "compact", "list paragraph",
  "caption", "image caption", "table caption", "captioned figure",
  "footnote text", "endnote text", "footnote reference", "endnote reference",
  "hyperlink", "table", "table grid", "tablegrid", "normal table",
} do
  noise[name] = true
end

local function slug(name)
  return (name:lower():gsub("[^%w]+", "-"):gsub("^-", ""):gsub("-$", ""))
end

-- Replaces a custom-style attribute with a class and the exact style name.
local function apply_style(el)
  local style = el.attributes["custom-style"]
  el.attributes["custom-style"] = nil
  if not style or noise[style:lower()] then
    return
  end
  el.classes:insert(slug(style))
  el.attributes["data-word-style"] = style
end

-- Every style in the docx's style list, as { type, id, name }, read once. type is "paragraph",
-- "character" or "table"; id is the short name Word uses inside the document.
local docx_styles

local function read_docx_styles()
  local styles = pandoc.List {}
  local xml = docx.part(PANDOC_STATE.input_files[1], "word/styles.xml") or ""
  for style in xml:gmatch("<w:style%s.-</w:style>") do
    local start = style:match("^<w:style%s[^>]*>")
    local name = style:match('<w:name w:val="([^"]*)"')
    if name then
      styles:insert {
        type = start:match('w:type="([^"]*)"'),
        id = docx.unescape_xml(start:match('w:styleId="([^"]*)"') or ""),
        name = docx.unescape_xml(name),
      }
    end
  end
  return styles
end

-- Pandoc gives a custom heading style as a class, with spaces turned into hyphens, so
-- "Kidney Scene" arrives as "Kidney-Scene". The exact names come from the docx's style list.
-- Styles that differ only by spaces and hyphens, such as "Twin Scene" and "Twin-Scene", arrive
-- as the same class, so they can't be told apart and get no name.
local heading_styles

local function read_heading_styles()
  docx_styles = docx_styles or read_docx_styles()
  local names = {}
  for _, style in ipairs(docx_styles) do
    if style.type == "paragraph" then
      local class = style.name:gsub("%s", "-")
      names[class] = names[class] or pandoc.List {}
      names[class]:insert(style.name)
    end
  end
  return names
end

-- Pandoc gives a table's style by its ID, not its name. Word makes the ID from the name, mostly
-- by leaving out spaces, so "Data Table" arrives as "DataTable". The exact name comes from the
-- docx's style list. An ID that isn't in the list is kept as it is.
local table_styles

local function table_style(id)
  if not table_styles then
    docx_styles = docx_styles or read_docx_styles()
    table_styles = {}
    for _, style in ipairs(docx_styles) do
      if style.type == "table" then
        table_styles[style.id] = style.name
      end
    end
  end
  return table_styles[id] or id
end

local warned = {}

local function heading_style(class)
  heading_styles = heading_styles or read_heading_styles()
  local names = heading_styles[class]
  if not names then
    return nil
  elseif #names > 1 then
    if not warned[class] then
      warned[class] = true
      io.stderr:write("[WARNING] Heading styles can't be told apart, so scripts can't find them: \""
        .. table.concat(names, "\", \"") .. "\"\n")
    end
    return nil
  end
  return names[1]
end

local function has_attr(el)
  return el.identifier ~= "" or #el.classes > 0 or #el.attributes > 0
end

local Styles = {}

function Styles.Div(el)
  apply_style(el)
  return has_attr(el) and el or el.content
end

function Styles.Span(el)
  apply_style(el)
  return has_attr(el) and el or el.content
end

function Styles.Figure(el)
  apply_style(el)
  return el
end

function Styles.Table(el)
  local id = el.attributes["custom-style"]
  if id then
    el.attributes["custom-style"] = table_style(id)
  end
  apply_style(el)
  for _, spec in ipairs(el.colspecs) do
    spec[2] = nil
  end
  return el
end

function Styles.Header(el)
  for _, class in ipairs(el.classes) do
    el.attributes["data-word-style"] = heading_style(class)
  end
  el.classes = el.classes:map(slug)
  return el
end

-- SVG images are marked with data-svg-inline, for build.mjs, which replaces each marked <img>
-- with the SVG itself once Pandoc has extracted it, or removes the mark if the SVG fails its
-- safety checks. The mark is private to the build and never reaches a finished page.
function Styles.Image(el)
  el.attributes.width = nil
  el.attributes.height = nil
  if #el.caption == 0 then
    io.stderr:write("[WARNING] Image has no alt text: " .. el.src .. "\n")
  end
  if el.src:lower():match("%.svg$") then
    el.attributes["data-svg-inline"] = ""
  end
  return el
end

local function drop_leading_space(inlines)
  while inlines[1] and inlines[1].t == "Space" do
    inlines:remove(1)
  end
end

-- Footnotes and endnotes aren't supported yet: they are left as Pandoc's plain notes, listed at
-- the end of the page, and the build warns. Sidenotes were removed in November 2026, to be
-- redesigned later; the old version is in git history (commit 36eacb8).
local notes = 0

local Notes = {}

function Notes.Note(el)
  notes = notes + 1
  -- Removing Word's note marker leaves a stray space at the start of the note.
  local first = el.content[1]
  if first and first.content then
    drop_leading_space(first.content)
  end
  return el
end

function Notes.Pandoc(doc)
  if notes > 0 then
    io.stderr:write(string.format(
      "[WARNING] %d footnote(s) or endnote(s): not supported yet, so listed plainly at the end\n",
      notes
    ))
  end
end

-- Pandoc removes Word's "Figure 1" label, but keeps any separator typed after it.
local function drop_leading_separator(inlines)
  drop_leading_space(inlines)
  local first = inlines[1]
  if first and first.t == "Str" then
    first.text = first.text:gsub("^[%-%.:]+", ""):gsub("^\u{2013}", ""):gsub("^\u{2014}", "")
    if first.text == "" then
      inlines:remove(1)
    end
  end
  drop_leading_space(inlines)
end

-- Each kind of caption is numbered separately, in document order.
local function numbered_caption(name, number, caption)
  local first = caption.long[1]
  if not first or not first.content then
    return false
  end
  drop_leading_separator(first.content)
  first.content:insert(1, pandoc.Space())
  first.content:insert(1, pandoc.Span(
    { pandoc.Str(name), pandoc.Space(), pandoc.Str(number .. ".") },
    { class = "caption-label" }
  ))
  return true
end

local figures, tables = 0, 0

local Blocks = {}

function Blocks.Figure(el)
  if #el.caption.long > 0 then
    figures = figures + 1
    numbered_caption("Figure", figures, el.caption)
  end
  return el
end

-- Wide tables and equations scroll within their wrapper rather than widening the page.
function Blocks.Table(el)
  if #el.caption.long > 0 then
    tables = tables + 1
    numbered_caption("Table", tables, el.caption)
  end
  return pandoc.Div({ el }, { class = "table-scroll" })
end

-- An image alone in its paragraph is marked with the class image-alone, so site.css can
-- centre it. CSS alone can't tell such a paragraph from a line of text with one picture in it.
-- Images in figures need no mark: a figure is only ever its image and caption.
-- Returns true if it marked one.
local function mark_lone_image(para)
  local image = nil
  for _, inline in ipairs(para.content) do
    if inline.t == "Image" and not image then
      image = inline
    elseif inline.t ~= "Space" and inline.t ~= "SoftBreak" then
      return false
    end
  end
  if image then
    image.classes:insert("image-alone")
  end
  return image ~= nil
end

function Blocks.Para(el)
  -- A filter's changes to an element are kept only if it returns the element.
  if mark_lone_image(el) then
    return el
  end
  local has_math = false
  for _, inline in ipairs(el.content) do
    if inline.t == "Math" and inline.mathtype == "DisplayMath" then
      has_math = true
    elseif inline.t ~= "Space" and inline.t ~= "SoftBreak" then
      return nil
    end
  end
  if has_math then
    return pandoc.Div({ el }, { class = "equation-scroll" })
  end
end

local TitlePage = {}

-- Everything before the first top-level heading belongs on the title page. It moves into
-- the "titlepage" metadata field, which the template places alongside the title and
-- subtitle. "more" tells the template whether anything follows, for the scroll cue.
--
-- Word's Heading 1 is still level 1 here: --shift-heading-level-by is applied later,
-- when the HTML is written. This pass runs last, so captions are already numbered.
function TitlePage.Pandoc(doc)
  if not doc.meta.title then
    io.stderr:write("[WARNING] No Title: use Word's Title style for the page title\n")
  end

  local intro = pandoc.Blocks {}
  while doc.blocks[1] and not (doc.blocks[1].t == "Header" and doc.blocks[1].level == 1) do
    intro:insert(doc.blocks:remove(1))
  end

  if #intro > 0 then
    doc.meta.titlepage = pandoc.MetaBlocks(intro)
  end
  doc.meta.more = #doc.blocks > 0
  return doc
end

-- The tree of the lesson's sections, for the page menu (menu.html), in the "sectiontree"
-- metadata field: a nested list of links to every Heading 1 and Heading 2, including styles
-- based on them. Runs after TitlePage, so headings on the title page aren't in it.
--
-- Pandoc copies whatever a heading holds into its entry, so everything but the words, and what
-- carries meaning (bold, italics, superscripts, subscripts and maths), is taken out here. A
-- second copy of a character style, or of an SVG image, would otherwise reach the page, where
-- scripts and svg.mjs would find it.
--
-- The page's title, made plain in the same way, goes in the "menutitle" metadata field: the
-- menu's way back to the start.
local SectionTree = {}

local function only_content(el)
  return el.content
end

local plain_entry = {
  Span = only_content,
  Underline = only_content,
  Strikeout = only_content,
  SmallCaps = only_content,
  -- A picture becomes its alt text.
  Image = function(el)
    return el.caption
  end,
  Code = function(el)
    return pandoc.Str(el.text)
  end,
  Math = function(el)
    return pandoc.Math("InlineMath", el.text)
  end,
  LineBreak = function()
    return pandoc.Space()
  end,
}

-- In the title, unlike the tree, Pandoc hasn't already taken out links and notes.
local plain_title = {
  Link = only_content,
  Note = function()
    return {}
  end,
}

local entry_link = {
  -- The entry itself. Pandoc's ID for it, such as toc-the-end, could equal a section's own (a
  -- heading "Toc the end"), and nothing needs it.
  Link = function(el)
    el.identifier = ""
    if pandoc.utils.stringify(el.content) == "" then
      io.stderr:write("[WARNING] A heading has no text, so the page menu calls it \"Untitled section\"\n")
      el.content = pandoc.Inlines("Untitled section")
    end
    return el
  end,
}

function SectionTree.Pandoc(doc)
  local tree = pandoc.structure.table_of_contents(doc.blocks, { toc_depth = 2 })
  if #tree.content > 0 then
    doc.meta.sectiontree = pandoc.MetaBlocks { tree:walk(plain_entry):walk(entry_link) }
  end
  local title = pandoc.Inlines(doc.meta.title or {}):walk(plain_title):walk(plain_entry)
  if pandoc.utils.stringify(title) ~= "" then
    doc.meta.menutitle = pandoc.MetaInlines(title)
  end
  return doc
end

return { Styles, Notes, Blocks, TitlePage, SectionTree }
