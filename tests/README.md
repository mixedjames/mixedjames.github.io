# Tests

Automated tests that stay with the repository, so a later change can be checked the same way
as when a feature was built. Nothing here is built or published: the build reads only
`content/`.

```sh
npm test                                  # every check.mjs; browser tests say they are skipped
TEST_TOOLS=~/mixedjames-test-tools npm test   # every test, browser tests included
```

## How a test works

Each feature has a folder, named after its spec in `specs/`:

- `check.mjs` needs only what the build needs (Node and Pandoc). It runs the real build on a
  test lesson in a temporary copy of the repository (`lib/scratch-build.mjs`), so it never
  touches `content/` or `output/`, and checks the result.
- `pixels.mjs`, where there is one, compares screenshots in headless Chromium. It needs
  Playwright, pixelmatch and pngjs.
- `browser.mjs`, where there is one, checks behaviour in headless Chromium without comparing
  pixels. It needs Playwright, through the same `TEST_TOOLS`.

Each script can be run on its own (`node tests/svg-style-rules/check.mjs`) and exits 1 on a
failure. Set `KEEP=1` to keep the temporary copy and look into it; the script prints where it
is.

## The tools for pixel tests

Playwright and the image libraries are never installed in this repository, to keep the
build's dependencies to the two it needs. Install them once, in a folder of their own, and
name that folder in `TEST_TOOLS`:

```sh
mkdir ~/mixedjames-test-tools && cd ~/mixedjames-test-tools
npm init -y
npm install playwright pixelmatch pngjs
npx playwright install chromium
```

## The tests

- **`svg-inlining-invisible/`** (`specs/svg-inlining-invisible.md`): every SVG the build
  inlines must look the same as its original file shown as an `<img>`.
  - `pixels.mjs` builds the whole site, loads every page with inlined SVGs at six widths,
    with lesson scripts blocked and running, and compares each image as built against its
    original swapped in, centred on screen and, for pinned images, held and landed. About 20
    seconds.
  - **SCRIPT** lines are differences a lesson's own script makes on purpose, such as a moved
    part. They don't fail the test; with `KEEP=1`, look at their difference images in the
    kept copy's `pixel-diffs/`.
  - Console errors fail it; console warnings are listed as notes.
- **`svg-style-rules/`** (`specs/svg-style-rules.md`): simple `<style>` rules in SVG images.
  - `cases.mjs` holds 56 small SVGs, each with what the build must do: inline it with the
    `<style>` translated, or refuse it with an exact warning.
  - `check.mjs` builds them and checks every result and warning.
  - `pixels.mjs` checks that every translated case, and every SVG with a `<style>` in the
    repository's own docx files, looks exactly like its original file as an `<img>`.
  - Add a case to `cases.mjs` for every change to what is translated or refused.
- **`message-console/`** (`specs/message-console.md`): the message console on the page.
  - `check.mjs` builds three lessons and checks that each page with `"buildMessages": true`
    carries exactly its own build messages, word for word as the terminal printed them (a Sass
    warning from a partial included), escaped so none can end its element; that a page without
    it is unchanged; that a bad value stops the build; and that repeat builds are identical.
    About 2 seconds.
  - `browser.mjs` builds the site with four lessons full of mistakes and checks the console
    against the browser's own: every message listed and counted, most serious first, opening by
    itself on errors (at load and while scrolling) and staying closed once closed, one
    `Didn't run` message for each broken page without its knock-on errors, off on a published
    host and with `?pagedebug=off`, and, on every page at six widths, no sideways scroll, no
    part of the console off screen, and nothing in `<main>` moved. About 13 seconds.
