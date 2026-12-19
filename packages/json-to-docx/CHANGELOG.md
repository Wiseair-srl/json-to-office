# @json-to-office/json-to-docx

## 7.12.0

### Minor Changes

- e393578: Import `.docx` files into authoring JSON, and bring corrections made in Word back to the source.

  - **Import.** `importDocx(bytes)` (and `jto docx import <file>`) reads any Word document into plain authoring JSON made of standard components, plus a theme derived from the document's styles and a coverage report. Whatever the schema cannot express is approximated, replaced by its image or dropped, and every case is reported with the place it happened. With LibreOffice and `pdftoppm` installed, the report includes a visual score: the import is generated again and compared with the original page by page.
  - **Import from the playground.** In the playground's New Document dialog, "Import .docx…" (a button at the bottom left, or an entry under Base Document) uploads a Word file to the new `POST /api/docx/import` endpoint. The derived theme is filed as a theme of its own, named after the document (with a `-2`, `-3`… suffix when the name is taken), and the import report is shown before the dialog closes.
  - **New props the import needed.** `table.floating` positions a table on the page as Word does; `table` cell `font` takes `case`, `characterSpacing` and `scale`; `chart.font` sets the text of axes, labels and legend; `section.firstPageHeader` / `firstPageFooter` give a section a different first page. An empty paragraph's paragraph mark now carries its font, so an empty line is as tall as that font. The root's new `embedFonts` asks for the `embed` font mode when the caller names none. A table cell (and `cellDefaults`) takes `spacing: { before, after }`, overriding the theme's tableCell style, and a cell's `content` may be an array of strings and paragraphs, one paragraph each, a paragraph item stating its own spacing, alignment, line spacing and keep-with-next.
  - **Cells of several paragraphs.** A table cell with several paragraphs comes back as an array, one item per paragraph with its own spacing, instead of one paragraph joined with line breaks.
  - **List spacing.** A list's `spacing` takes `itemBefore`, so each item can carry the space before and after the source gave it; the import writes those values instead of their sum, which readers that keep the larger of two neighbouring spaces laid out too loose.
  - **Cell tabs and section rules.** A paragraph in a table cell brings its `tabStops`, and the import keeps the stops a cell's tab goes to (a footer's page number at the right margin). An empty paragraph that ends a section but draws a border is a rule on the page and is no longer dropped.
  - **Breaks and floated pictures.** A paragraph that ends in a line break gives its mark the formatting of the text before the break, which sets the height of its empty last line. A picture floated at the top of a paragraph whose break clears it (a cover logo) comes back inline, followed by the cleared line.
  - **Rules.** An empty paragraph that draws a bottom border becomes a `divider` only when its line is a hairline; one with a line of real height stays an empty bordered paragraph, so the text after it no longer moves up.
  - **Table cells and floating boxes.** A cell whose paragraph style sets its own spacing keeps it (as the cell's `spacing`), and a floating text box or picture anchored in a paragraph of text no longer adds a line.
  - **Embedded fonts.** A file that embeds its fonts comes back with each face as a `data` source in the document's `fontRegistry` and `embedFonts: true`, so the regenerated file embeds them again and its text measures as the source's did. Only faces that de-obfuscate to TrueType or OpenType are kept, at most 16 faces, 5 MiB each and 24 MiB in all; Office's own fonts are left out; every face left out is reported.
  - **Import fidelity.** Measured on a corpus of real reports, the import now applies what Word applies and no prop states: contextual spacing, the paragraph mark's size, theme fonts named beside a fallback, consecutive paragraphs sharing one border, table style paragraph, run and conditional formatting (header row, first column, bands), keep-together on tables, and a paragraph's own border (through a copy of its style).
  - **Corrections.** `proposeCorrections(source, editedBytes)` (and `jto docx corrections <source> <edited>`) turns the edits a reviewer made in Word into proposed patches against the JSON the file was generated from, along with the edits it cannot place. Tracked changes are read directly, with author and date. `applyCorrections` applies an accepted set.
  - **Visual comparison.** `compareDocx` in `@json-to-office/jto-ops` (and `jto docx compare <a> <b>`) renders two `.docx` files with the same renderer and fonts and scores how alike they look, with an optional PNG of each differing page.
  - **Inline spans.** Text props accept `[text]{attributes}` for local run formatting: `{.name}` applies a character style from the theme's new `characterStyles`, and `{key=value}` sets `color`, `highlight`, `shade`, `size`, `font`, `underline`, `strike`, `script`, `caps`, `spacing`, `scale`, `lang` or `noproof` directly. An unknown key or style name is a validation error.

  Imported files are treated as untrusted: external entities are not resolved, archive size and compression ratio are capped, external relationship targets are never fetched, and macro-enabled packages are refused.

  **Behaviour change:** `pageBreak` on a `heading` or `paragraph` now writes `w:pageBreakBefore` on the paragraph, as Word does, instead of starting a new section; the page breaks in the same place, the document keeps one section. An empty `paragraph` with `pageBreak` is written as Word's manual page break (a `w:br w:type="page"` run), and the import keeps a paragraph holding only a page break as one, so a break that overflowed onto a page of its own still does. `section.pageBreak` and `toc.pageBreak` still start a new section.

  **Behaviour change:** a floating `image` or `text-box` placed vertically against the page or margin is anchored in the paragraph before it instead of an empty paragraph of its own, so it no longer pushes the text after it down a line.

  **Behaviour change:** text that already contains a literal `[x]{.y}` or `[x]{a=b}` is now read as a span. Escape the brackets (`\\[x\\]{.y}` in JSON) to keep it literal.

### Patch Changes

- Updated dependencies [e393578]
  - @json-to-office/shared-docx@7.12.0
  - @json-to-office/core-docx@7.12.0

## 7.11.0

### Patch Changes

- 8ab14c6: Bump docx to 9.18.0. A link in a header or footer shown on several kinds of page gets its relationship in each of them, a picture inside a link to a bookmark leads there, and U+FFFE and U+FFFF, which XML does not allow, are left out of the text.
- Updated dependencies [8ab14c6]
- Updated dependencies [fb3d846]
- Updated dependencies [f8e10fb]
- Updated dependencies [89d78a2]
- Updated dependencies [4e190ba]
- Updated dependencies [45b199f]
- Updated dependencies [24ec024]
  - @json-to-office/core-docx@7.11.0
  - @json-to-office/shared-docx@7.11.0

## 7.10.6

### Patch Changes

- 1d7f720: Publish through npm trusted publishing. No code change: this release is built and published by the repository's release workflow with an OIDC token instead of a stored npm token, and carries npm provenance.
- Updated dependencies [1d7f720]
  - @json-to-office/shared@7.10.6

## 7.10.4

### Patch Changes

- ca1f8bf: Bump docx to 9.16.2, which numbers drawings and bookmarks within each document as it packs, and drop the passes that renumbered them here. Documents from the default renderer number their bookmarks from 1. A bookmark named like a contents field's own (`_Toc1`) keeps its name.
- Updated dependencies [d8cbc14]
- Updated dependencies [ca1f8bf]
  - @json-to-office/core-docx@7.10.4
  - @json-to-office/shared-docx@7.10.4

## 7.10.3

### Patch Changes

- 5b2d98d: Bump docx to 9.16.1. Redlines write a paragraph mark's insertion or deletion before its formatting, as the schema orders them, so the Open XML SDK validator accepts them. Table of contents page numbers are now estimated for documents with rows that repeat their table's properties, rows split at multiple line spacing, and overfull text boxes. Packing a document takes about a quarter less time.
- Updated dependencies [5b2d98d]
  - @json-to-office/core-docx@7.10.3
  - @json-to-office/shared-docx@7.10.3

## 7.10.1

### Patch Changes

- 030dcc6: Bump docx to 9.15.4. Its published types no longer add `glob` to `import.meta`, so projects that declare `import.meta.glob` themselves (such as Next.js apps) type-check again.
- Updated dependencies [030dcc6]
  - @json-to-office/core-docx@7.10.1
  - @json-to-office/shared-docx@7.10.1

## 7.10.0

### Patch Changes

- d9157a5: DOCX authoring fixes. A `list` now accepts `footnotes` and `endnotes`, declared once for the whole list, so a `[^id]` marker can sit in any item — the compiler already handled them, only validation refused them. A paragraph whose text starts `1.<tab>` is no longer turned into a markdown list: only spaces separate a markdown marker from its text, so a paragraph numbered by hand against a tab stop keeps its own number and formatting; and a paragraph that is a markdown list now passes its `font`, `keepNext` and `keepLines` on to the items instead of dropping them. Braces are a `{PLACEHOLDER}` only around an identifier name (`{PAGE}`, `{SEQ:figure}`): text such as `{0, 1}` stays plain prose, so note markers and links in the same paragraph keep working.
- Updated dependencies [d9157a5]
  - @json-to-office/shared-docx@7.10.0
  - @json-to-office/core-docx@7.10.0

## 7.9.0

### Minor Changes

- b47990b: DOCX equations. A new `equation` component draws a display formula written in LaTeX — `{ "name": "equation", "props": { "latex": "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}" } }`, with optional `alignment` (default `center`) and `spacing` — and a `paragraph`, a `list` item and a table cell's text take inline formulas between `\(` and `\)`. Both become Word's own equations (`m:oMath`), editable in Word's equation editor: the `docxjs` renderer converts the LaTeX with docx's `latexToMath` and draws it with docx's `Math*` components, behind a new `math` renderer feature. `$…$` is not math, so prices stay prices. Whether a formula converts is asked of the renderer through a new optional `DocxRenderer.checkFormula`: `checkDocxFormulas(document, renderer?)` reports each one that will not as `invalid_latex` at its path, generation refuses it, `FormatAdapter.rendererDiagnostics` carries it to hosts, and `jto_validate` returns it as `E_INVALID_LATEX`. `office-open` reads no LaTeX, so its schema has no `equation` and any formula under it is refused by name. `@json-to-office/shared-docx` exports `collectFormulas`, `inlineMathSpans` and `INLINE_MATH_PATTERN`.

### Patch Changes

- Updated dependencies [b47990b]
  - @json-to-office/shared-docx@7.9.0
  - @json-to-office/core-docx@7.9.0

## 7.8.0

### Minor Changes

- 5a1eeeb: `services.highcharts.acceptImage` lets a host refuse a chart image the export server returned with a 2xx, and have it retried like a failure the server could not answer. It is called with `{ image, mediaType: 'png', options, scale?, attempt }` — the decoded PNG bytes, the Highcharts options that were posted (the request's `infile`) and the post number — and may return a promise. `false` re-posts the same request from the same `retries` budget with the same backoff; a throw fails the generation with that error. When the budget runs out on a refused image, the last one is embedded and a `W_CHART_IMAGE_REJECTED` warning names the chart and the attempts: in docx `context: { code, standardPath, kind, id?, attempts, serverUrl }`, matching the render manifest's `standardPath`; in pptx `slide` and `context: { path, id?, attempts, serverUrl }`. A refused image is never cached or shared with an identical chart in the same document. `getChartRequestStats()` gains `rejectedRetries`; `PipelineWarning` gains an optional `context`. The library ships no check of its own: without `acceptImage`, requests, retries and output are unchanged. Docx and pptx now post charts through one shared `exportChartImage`.

### Patch Changes

- Updated dependencies [5a1eeeb]
  - @json-to-office/shared@7.8.0
  - @json-to-office/core-docx@7.8.0

## 7.7.8

### Patch Changes

- 40833c3: The default DOCX renderer (`docxjs`) now runs on docx 9.15.1 (from 9.15.0),
  pinned exactly in `core-docx`, `json-to-docx` and `shared-docx`.

  Pictures are now stored in the package as `image1.png`, `image2.jpg` and so
  on, as Word names them, rather than under a hash of their bytes, which Word
  for the web showed as an empty box. Nothing else in the output changes.
  `office-open` output does not change.

- Updated dependencies [40833c3]
  - @json-to-office/core-docx@7.7.8
  - @json-to-office/shared-docx@7.7.8

## 7.7.7

### Patch Changes

- fabac9c: The default DOCX renderer (`docxjs`) now runs on docx 9.15.0 (from 9.14.0),
  pinned exactly in `core-docx`, `json-to-docx` and `shared-docx`.

  A table of contents is now marked as Word's Table of Contents gallery part, so
  Word shows **Update Table** on it (dolanmiu/docx#2598). Text containing control
  characters that XML 1.0 does not allow, such as a vertical tab, no longer
  produces a file Word refuses to open. A native chart's embedded workbook is
  zipped without directory entries; the files inside it are unchanged. Nothing
  else in the output changes. `office-open` output does not change.

- Updated dependencies [fabac9c]
  - @json-to-office/core-docx@7.7.7
  - @json-to-office/shared-docx@7.7.7

## 7.7.5

### Patch Changes

- 024c112: The default DOCX renderer (`docxjs`) now runs on docx 9.14.0 (from 9.13.0),
  pinned exactly in `core-docx`, `json-to-docx` and `shared-docx`.

  Every document now sets a half-inch default tab stop in `word/settings.xml`,
  which Word already assumed, so tabs and list text line up in Pages
  (dolanmiu/docx#2590). `word/styles.xml` gains Word's `TOC 7`–`TOC 9`,
  `Caption`, `Bibliography` and `Line Number` styles, hidden until used. A
  theme's own `TOC 1`–`TOC 6` styles are written as before, and nothing else in
  the files changes. `office-open` output does not change.

- Updated dependencies [024c112]
  - @json-to-office/core-docx@7.7.5
  - @json-to-office/shared-docx@7.7.5

## 7.7.4

### Patch Changes

- a6590f4: The default DOCX renderer (`docxjs`) now runs on docx 9.13.0 (from 9.12.0),
  pinned exactly in `core-docx`, `json-to-docx` and `shared-docx`. docx no longer
  depends on `xml` and `xml-js`, so neither is installed any more.

  An image, chart or text box with no alt text no longer writes empty `descr=""`
  and `title=""` on its `wp:docPr` (dolanmiu/docx#3777), so Word 2007 opens it.
  Alt text that is given is written as before. Nothing else in the files changes,
  and `office-open` output does not change.

- Updated dependencies [a6590f4]
  - @json-to-office/core-docx@7.7.4
  - @json-to-office/shared-docx@7.7.4

## 7.7.1

### Patch Changes

- 2362ac2: The default DOCX renderer (`docxjs`) now runs on docx 9.12.0 (from 9.10.0),
  pinned exactly in `core-docx`, `json-to-docx` and `shared-docx`.

  `word/numbering.xml` now restates the start value of every level of a list,
  not only the first (dolanmiu/docx#3768). Every list in a jto document already
  has its own definition, and each value is the one its level declares, so lists
  number as before in Word and LibreOffice. Nothing else in the files changes,
  and `office-open` output does not change.

- Updated dependencies [2362ac2]
  - @json-to-office/core-docx@7.7.1
  - @json-to-office/shared-docx@7.7.1

## 7.7.0

### Minor Changes

- f4c1655: `generateBuffer` and `generateFile` return a `renderManifest` beside `standardDefinition` and `preservedDefinition`: one entry per image embedded in the package, body first in the order of the `<a:blip r:embed>` elements of `word/document.xml`, then each header and footer part (`part: 'header' | 'footer'`). Each entry names the media file (`mediaPath`, one entry per occurrence, so deduplicated media appear more than once), its `sha256`, the producing node's dot path in `standardDefinition` (`standardPath`, e.g. `children.4.children.2`) and its name (`kind`: `image`, `highcharts`, `visual`); a node emitted by a custom component kept by `preserveCustomComponents` also carries that component's path in `preservedDefinition` (`sourcePath`) and name (`sourceKind`), shared by every node it emits. The origin is recorded during expansion and carried to the compiler, not matched by position, and every entry is checked against the media bytes; a package the check cannot account for gets no manifest and a `W_DOCX_RENDER_MANIFEST_UNAVAILABLE` warning instead of a guessed one. The `.docx` is byte-identical to before. `RenderManifest`, `RenderManifestEntry` and `RenderManifestPart` are exported.
- f4c1655: `resolveHighchartsOptions({ options, theme, width?, height?, documentProps?, page?, fonts? })` returns the effective options of a `highcharts` node: exactly the `infile` the render posts to the export server. The theme goes through what generation does to it before any chart is drawn — the document's `themeOverrides`, the design system's type roles, the font export mode, the document's `componentDefaults`, the section's `page` — and then the request is built: the theme's `componentDefaults.highcharts.options` beneath the node's own, the theme's chart palette when the node sets no `colors`, and the document's type scaled to the width the chart is placed at. `resolveHighchartsRequest` returns the whole request body, `resources` with any `@font-face` rules included. Both are pure, and both run the render's own functions rather than a copy of them, so they cannot drift from what was drawn.

### Patch Changes

- Updated dependencies [64f655f]
- Updated dependencies [f4c1655]
- Updated dependencies [f4c1655]
  - @json-to-office/core-docx@7.7.0

## 7.5.1

### Patch Changes

- bc28e76: The default DOCX renderer (`docxjs`) now runs on docx 9.10.0 (from 9.9.0),
  pinned exactly in `core-docx`, `json-to-docx` and `shared-docx`.

  An external link with a fragment (`https://example.com/page#section`) is
  written as Word writes one: the address in the link's relationship and the
  fragment, up to 255 characters, as the hyperlink's `w:anchor`. Word no longer
  drops part of a fragment that holds a second `#`. The link opens the same URL
  in Word and LibreOffice. Nothing else in the files changes, and `office-open`
  output does not change.

- Updated dependencies [bc28e76]
  - @json-to-office/core-docx@7.5.1
  - @json-to-office/shared-docx@7.5.1

## 7.5.0

### Minor Changes

- b6175bb: A theme now carries Highcharts options in `componentDefaults.highcharts.options`, in both formats: the theme's `Highcharts.setOptions`, written beneath every chart's own options, key by key. Precedence is the chart's own options, then the theme's `options`, then the theme's palette and typography for whatever is still empty; `props.componentDefaults.highcharts` on the document merges over the theme's block as for every other component. Per series type, use `plotOptions.<type>` inside `options`, as Highcharts itself does. Any Highcharts option goes and is posted as it is; the library does not judge the content. A theme without the key posts exactly the request it posted before.

  The PPTX `componentDefaults.highcharts` keeps its placement and `resources` defaults and takes the same `options`, which no longer have to state `chart.width` and `height`. The key appears in the generated theme and presentation JSON schemas, in `jto_describe_component` under the root component's `componentDefaults`, and in the design guide, which says when a theme states chart options.

### Patch Changes

- Updated dependencies [b6175bb]
  - @json-to-office/shared@7.5.0
  - @json-to-office/shared-docx@7.5.0
  - @json-to-office/core-docx@7.5.0

## 7.4.0

### Minor Changes

- cccd34f: The default DOCX renderer (`docxjs`) now runs on docx 9.9.0 (from 9.8.1),
  pinned exactly in `core-docx`, `json-to-docx` and `shared-docx`.

  What changes in the files:

  - A table of contents carries the page number of each entry. The pages are
    laid out at generation time with docx 9.9.0's `docx/layout`, as Word lays
    them out, so LibreOffice, PDF export and every reader that does not update
    fields show the numbers. When the layout reaches the end of the document
    without guessing, Word opens it without asking to update fields; when it
    guessed (a frame, a floating table, a font it has no measurements for), Word
    still asks and corrects the numbers. Entries link to their headings, a
    numbered heading keeps its number, and every entry takes its level's
    `TOC{n}` style. Only a document with a table of contents loads
    `docx/layout`; every other one renders exactly as before.
  - When that layout fails, the table of contents is written without page
    numbers, Word asks to update fields as before, and generation reports
    `W_DOCX_PAGE_NUMBERS_UNAVAILABLE` instead of failing. docx 9.9.0's layout
    fails on any document with an empty header or footer.
  - A section that ends on a text frame closes in a one-point paragraph after
    it, on every section rather than the document's last only. docx 9.9.0 writes
    a section's properties into its last paragraph, and in a framed one
    LibreOffice drew the frame at the top left of the page and moved every page
    after it (the annual-report templates).
  - A table cell no style pads, such as one in a header or footer table, states
    Word's default cell margins instead of leaving them to the document's default
    table style.
  - Everything else moves only in spelling: a `TableNormal` default table style,
    a section's properties in its last paragraph instead of an empty one after
    it, a width on each table cell that stated none, and a namespace on
    `comments.xml`. Pages draw as before in LibreOffice, but a page that opens a
    section on a paragraph with space before it sits up to 8pt lower (page 2 of
    the report-chrome blocks and the two block report templates). `office-open`
    output does not change.

### Patch Changes

- Updated dependencies [cccd34f]
  - @json-to-office/core-docx@7.4.0
  - @json-to-office/shared-docx@7.4.0

## 7.3.0

### Minor Changes

- 05da692: Bump the `docx` rendering backend from 9.7.1 to 9.8.1. The pin stays exact in
  `pnpm.overrides` and in every peer/dependency declaration, so consumers of
  `@json-to-office/json-to-docx` install `docx@9.8.1`.

  Package-level consequences, verified part by part against the full corpus, the
  gallery templates and the examples (the `office-open` backend is unchanged):

  - Every document carries docx's stock `word/theme/theme1.xml`, and a document
    with no comments no longer carries an empty `word/comments.xml`.
    Relationship ids shift around both.
  - `styles.xml` no longer repeats docx's own `Title` and `Heading1`–`6` ahead of
    the theme's under the same ids, and `Normal` is marked as the default
    paragraph style.
  - Schema fixes upstream: `w:tentative` and the level `w:pStyle` position in
    numbering, percentage table widths in fiftieths, `w:shd w:val="clear"`,
    `w:tblOverlap` outside `w:tblpPr`, `off` for a false row flag, and a tight
    wrap that keeps its side and its wrap polygon.
  - Drawing ids (`wp:docPr`) are unique across the whole package, headers and
    footers included, and the same on every build.

  The last step, 9.8.1, adds math under `docx/math`, which nothing here uses,
  and drops the `WORKAROUND2`–`4` exports, which nothing here imported: every
  package is byte-identical to what 9.8.0 writes.

  docx now depends on nanoid 6, whose `engines` field reads Node
  `^22 || ^24 || >=26`: on Node 23 or 25 the install prints an engines warning.
  LibreOffice renders every gallery template unchanged; the two contract examples'
  signature tables sit 1pt higher.

### Patch Changes

- Updated dependencies [05da692]
- Updated dependencies [866b3bb]
- Updated dependencies [36920ba]
- Updated dependencies [85c1886]
- Updated dependencies [73bf6ea]
- Updated dependencies [9c3724d]
- Updated dependencies [b5d8a14]
  - @json-to-office/core-docx@7.3.0
  - @json-to-office/shared-docx@7.3.0
  - @json-to-office/shared@7.3.0

## 7.0.0

### Major Changes

- 105b936: `consulting` is the default theme in both formats (#331).

  Breaking changes:

  - A DOCX document that names no theme, or a theme that does not exist, renders on `consulting` instead of `minimal`. Name `"theme": "minimal"` to keep the old look.
  - A PPTX deck that names no theme, or a theme that does not exist, renders on `consulting` instead of the Office-style `default` theme.
  - The PPTX `default` theme is removed. `"theme": "default"` is now an unknown name: validation reports `W_UNKNOWN_THEME` and generation falls back to `consulting`. `dark` and `minimal` remain as explicit alternates; a deck that needs the old blue, orange and green look supplies it as a custom or inline theme.
  - `DEFAULT_PPTX_THEME` is the consulting theme, and `getPptxTheme` falls back to it. Both schemas default `theme` to `"consulting"`, and `BUILT_IN_PPTX_THEME_NAMES` no longer lists `default`.
  - A rasterized DOCX `visual` whose canvas names no theme renders on the consulting PPTX theme, so canvas text without a `fontFace` sets in Calibri rather than Arial. Name `canvas.theme` to choose. Native visuals resolve against the document's DOCX theme and do not change.
  - The playground, `jto init`, the CLI plugin config and the dry-run `Theme:` line use `consulting` where they used `minimal` or `default`; the MCP server's catalog no longer lists `default`, and its instructions say what a theme-less document gets.

### Patch Changes

- Updated dependencies [a599c3f]
- Updated dependencies [105b936]
- Updated dependencies [6425617]
- Updated dependencies [f0cd057]
- Updated dependencies [b822c89]
  - @json-to-office/shared@7.0.0
  - @json-to-office/shared-docx@7.0.0
  - @json-to-office/core-docx@7.0.0

## 6.8.0

### Minor Changes

- dbbf33e: **Node.js 22 or later is required.** Node 20 reached end of life in April 2026, and every package's `engines` range is now `>=22.0.0`. CI tests Node 22, 24 and 26 on Linux and Windows, the CLI, operations and MCP server bundles target Node 22, and the types are `@types/node` 22. Nothing else changes: upgrade the runtime and install as before.

### Patch Changes

- Updated dependencies [02e10f2]
- Updated dependencies [dbbf33e]
  - @json-to-office/core-docx@6.8.0
  - @json-to-office/shared@6.8.0
  - @json-to-office/shared-docx@6.8.0

## 6.0.0

### Patch Changes

- Updated dependencies [f9b6c20]
  - @json-to-office/core-docx@6.0.0
  - @json-to-office/shared@6.0.0
  - @json-to-office/shared-docx@6.0.0

## 5.0.0

### Patch Changes

- Updated dependencies [3e7ad98]
  - @json-to-office/core-docx@5.0.0
  - @json-to-office/shared-docx@5.0.0

## 4.0.0

### Patch Changes

- Updated dependencies [e29475b]
- Updated dependencies [102ab50]
  - @json-to-office/shared-docx@4.0.0
  - @json-to-office/core-docx@4.0.0
  - @json-to-office/shared@4.0.0

## 3.0.0

### Patch Changes

- Updated dependencies [1812512]
- Updated dependencies [4807d5d]
- Updated dependencies [7143379]
  - @json-to-office/shared@3.0.0
  - @json-to-office/shared-docx@3.0.0
  - @json-to-office/core-docx@3.0.0

## 2.0.0

### Patch Changes

- Updated dependencies [2d1a10b]
  - @json-to-office/core-docx@2.0.0
  - @json-to-office/shared-docx@2.0.0

## 1.1.0

### Minor Changes

- 9dbf86b: A DOCX `visual` can now be drawn natively, as a Word drawing group

  **New**

  `visual.props.renderMode: "native"`, on a document with
  `"renderer": "office-open"`, draws the canvas as one DrawingML group
  (`wpg:wgp`) instead of rasterizing it: shapes become `wps:wsp` preset
  geometry, text becomes real text boxes, and images become native pictures with
  SVGs kept vector. The text stays searchable and every object stays editable in
  Word, output for text- and shape-heavy graphics is smaller, and no PPTX, PNG or
  rasterization service is involved anywhere in the path — a document whose
  visuals are all native generates with `services` omitted entirely.

  Placement is unchanged from the raster form: `width`, `height`, `alignment`,
  `caption`, `alt`, `spacing`, `floating`, `keepNext` and `keepLines` all behave
  as they do for an image, and captions remain ordinary paragraphs outside the
  drawing. Geometry is inches or a percentage of the canvas; array order is
  z-order; a canvas background colour or image becomes the bottom-most object.

  Native mode is deliberately strict. Its element model is `text`, `shape` and
  `image`, and every native props schema rejects unknown properties, so a
  gradient fill, a `chart` element or a `dpi` that could not take effect is a
  validation error naming the exact path rather than a silently missing object.
  `renderMode: "native"` under any other renderer is reported at the component's
  own `props/renderMode`, and the compiler's new `drawing-groups` capability
  means IR that reaches `docxjs` by another route is refused before any bytes
  exist instead of losing the graphic.

  `docxPropsSchemaForRenderer` now takes the component name, so exported schemas
  and editor autocomplete offer the raster shape alone under `docxjs` and both
  shapes under `office-open`.

  **Fixed**

  Deep validation now resolves a union props schema to the branch the author
  wrote against, so a bad property inside `visual.props.elements[2]` is reported
  there rather than collapsing into one generic failure at `props`.

  Both `visual.props` shapes are hoisted into their own JSON-Schema definitions
  instead of being inlined at every position a component can appear. `visual` is
  the largest props schema in the registry, and inlining a second one pushed the
  exported `ComponentDefinition` deep enough that Ajv overflowed compiling it —
  so `jto docx validate --schema` failed on any document with a `visual` in a
  section header, footer or table cell, raster ones included. The exported schema
  is now smaller than before this change.

  **Unchanged**

  An omitted `renderMode` still means `raster`, and every existing document
  renders byte-for-byte as before.

### Patch Changes

- Updated dependencies [9dbf86b]
- Updated dependencies [9520fa3]
- Updated dependencies [fdf9c51]
  - @json-to-office/shared-docx@1.1.0
  - @json-to-office/core-docx@1.1.0
  - @json-to-office/shared@1.1.0

## 1.0.0

### Major Changes

- 767552d: DOCX generation now compiles to a renderer-neutral intermediate representation

  Documents are compiled to `DocxIR` — plain, serialisable data describing a
  finished document in Word terms — and a renderer adapter turns that into bytes.
  docx.js is now one backend behind that seam rather than the pipeline itself,
  which is the same shape the PPTX half already had.

  **Output is unchanged.** Every case in the parity corpus produces an identical
  package, part for part, checked against digests recorded from the previous
  implementation (`src/__tests__/corpus-ir-parity.test.ts`).

  **New**

  - `renderer` option on every DOCX generation entry point and on the plugin
    generator: `'docxjs'` (default) or `'office-open'` (experimental, opt-in). An
    unsupported feature fails before any bytes are produced, with the feature name
    and the IR path that needed it.
  - An experimental `@office-open/docx` backend, declared as an optional peer
    dependency. It covers paragraphs, styles, numbering, sections, columns,
    headers and footers, tables, floating tables, inline and floating images, SVG
    with a raster fallback, text boxes, text frames, footnotes, endnotes,
    comments, revisions, fields, bookmarks, cross-references and a table of
    contents with cached entries. Threaded or resolved comments are a verified gap
    — the backend's comment options carry neither a parent nor a resolved state —
    and are rejected up front rather than flattened.
  - `DEFAULT_DOCX_RENDERER_ID`, `docxRendererIds()`, `isDocxRendererId()`,
    `UncompiledComponentError`, `DocxRendererId`.
  - `renderer` on `createDocumentGenerator({...})` and on each
    `generateBuffer` / `generateFile` call, the latter overriding the former.
  - `jto <format> generate --renderer <id>`, and a backend picker in the dev
    playground fed by a new `GET /api/<format>/renderers`. Both formats: the
    plumbing is shared, so `pptxgenjs` / `office-open` are selectable for PPTX
    too. An unsupported feature now answers `400` with the feature name and the
    path that needed it, where it used to be swallowed as a generic `500`.

  **Breaking**

  - `generateDocument()`, `generateDocumentFromJson()` and
    `generateDocumentFromFile()` — all of which returned a docx.js `Document` —
    are removed. Use `generateBufferFromJson` / `generateBufferWithWarnings` /
    `generateBufferFromFile`.
  - `saveDocument(document, path)` and `generateFromConfig()` are removed. Use
    `generateAndSaveFromJson` / `generateAndSaveFromFile`, or write the buffer
    from `generateBufferFromJson` yourself.
  - `DocumentGenerator.generate` is removed; the remaining members are buffer- and
    file-oriented.
  - `DocumentGeneratorOptions.enableCache` is removed. The component render cache
    went with the writer layer — compiling to an IR holds no cross-document state,
    so there is nothing left to cache between documents — and keeping the option
    would have left a documented performance switch that did nothing.
  - The `MemoryCache`, `CacheKeyGenerator` and related cache-analytics facade is
    no longer re-exported from `@json-to-office/core-docx`: no DOCX generation
    path consumes it. Generic cache primitives remain available from
    `@json-to-office/shared/cache` for applications that own their cache keys.
  - The component renderer exports and the text engine behind them
    (`parseTextWithDecorators` and the per-component render functions) are
    removed — they were the docx.js writer layer.
  - `SectionProperties.headers` / `.footers` no longer name docx.js part types.

  No public type now references docx.js.

  **Fixed**

  - Every document-scoped id — revisions, comments, notes, bookmarks, numbering —
    is allocated per compilation instead of in async-local storage, so two
    documents built in one process cannot reach each other's counters. The
    component render cache no longer has to bypass anything to stay correct.
  - The theme's style set is compiled into the IR rather than built by a
    theme-to-docx.js adapter the renderer called itself, so `styles.xml` is
    described by the same data as the rest of the document.
  - A threaded or resolved comment now records a required feature, so a backend
    that cannot write `commentsExtended.xml` refuses the document instead of
    silently flattening the thread.
  - Every `wp:docPr` id the `office-open` backend writes is allocated per render
    rather than from that library's module-level counter, which made the same
    document come out differently on a second call and let two concurrent renders
    interleave. 38 of the 272 corpus cases were affected; none are now.
  - A header or footer whose components are all `enabled: false` now breaks
    Word's link to the previous section instead of inheriting it. The author asked
    for no chrome and the section showed the previous section's, stale or
    confidential content included.
  - The docx.js adapter reads all three chrome slots — `default`, `first` and
    `even` — where it read only `default` in two places: an SVG appearing solely
    in a first-page or even-page part shipped its own bytes labelled `image/png`
    as the raster fallback, and such a part was dropped from the section outright.
  - Each image source is loaded once. The pre-pass fetched every image twice —
    once for its bytes and once for its dimensions — so a source whose response
    changes between the two embedded one image and sized it from another.
  - `text-frames` and `custom-properties` are now recorded as required when a
    document uses them. Both adapters declared and emitted both, but nothing ever
    demanded them, so the capability check for a floating paragraph or a custom
    document property could not fire — a backend that declared them falsely would
    have dropped the content silently.
  - The parity goldens record what each package _contains_ rather than a hash of
    the file. A golden over raw bytes also asserts that the deflate stream is
    identical, and deflate is the runtime's rather than this pipeline's, so a Node
    release with a different zlib fails every case at once while changing nothing
    about any document. Byte stability within one runtime is still asserted, by
    rendering twice, and CI now covers both ends of the advertised `>=20` range.

### Minor Changes

- a05a152: Document JSON can now select its renderer with an optional top-level
  `renderer` discriminator. Omission selects `docxjs` for DOCX and `pptxgenjs`
  for PPTX. Generated schemas, runtime validation, autocomplete and exported
  renderer-profile types derive backend-specific branches from the canonical
  component schemas; compiler capability checks remain authoritative after custom
  component expansion and asset resolution.

  Runtime custom-component schemas are rebuilt from the current plugin
  definitions, so reloading the same component name and version cannot reuse stale
  props or child metadata.

### Patch Changes

- Updated dependencies [cea7b6b]
- Updated dependencies [767552d]
- Updated dependencies [7319f5f]
- Updated dependencies [39b2ced]
- Updated dependencies [a05a152]
- Updated dependencies [d145c9c]
  - @json-to-office/core-docx@1.0.0
  - @json-to-office/shared@1.0.0
  - @json-to-office/shared-docx@1.0.0

## 0.38.0

### Patch Changes

- Updated dependencies [5ff7bba]
- Updated dependencies [10d3b4f]
  - @json-to-office/core-docx@0.38.0
  - @json-to-office/shared-docx@0.38.0

## 0.37.0

### Patch Changes

- Updated dependencies [7010348]
  - @json-to-office/shared-docx@0.37.0
  - @json-to-office/core-docx@0.37.0

## 0.35.0

### Patch Changes

- Updated dependencies [30d01dd]
  - @json-to-office/shared@0.35.0
  - @json-to-office/shared-docx@0.35.0
  - @json-to-office/core-docx@0.35.0

## 0.34.0

### Minor Changes

- ae9b1d4: Bump the `docx` rendering backend from 9.5.1 to 9.7.1 (six releases, ~11
  months). The pin stays exact in `pnpm.overrides` and in every peer/dependency
  declaration.

  Package-level consequences of the upgrade, verified against the full document
  corpus:

  - Every document now carries a `word/endnotes.xml` part plus its relationship
    and content-type override, and `styles.xml` gains docx's default
    `EndnoteReference` / `EndnoteText` / `EndnoteTextChar` styles. Relationship
    ids shift by one as a result.
  - docx serializes some attributes in a different order than 9.5.1 (for example
    `w:spacing`, `w:compatSetting`) — semantically identical output, but a reason
    no downstream code should pattern-match OOXML on attribute position.

  Verified locally: clean build, typecheck, lint, unchanged test counts, all seven
  corpus documents generate with unique `wp:docPr` ids, structurally valid
  packages (well-formed parts, resolvable relationships, complete content types),
  and LibreOffice PDF rasters unchanged apart from that renderer's own
  page-to-page nondeterminism.

### Patch Changes

- Updated dependencies [2ea0f6a]
- Updated dependencies [4d7c554]
- Updated dependencies [7900859]
- Updated dependencies [ae9b1d4]
- Updated dependencies [912f1b7]
- Updated dependencies [ea6b6af]
- Updated dependencies [234a97e]
- Updated dependencies [34fdb52]
- Updated dependencies [5ea33ff]
- Updated dependencies [1f4e1a5]
- Updated dependencies [ed54627]
- Updated dependencies [4bfe683]
- Updated dependencies [bae9e20]
- Updated dependencies [9e14e7a]
- Updated dependencies [58f5331]
- Updated dependencies [98ca046]
- Updated dependencies [51f958a]
- Updated dependencies [baf0fc8]
- Updated dependencies [ed9ba39]
  - @json-to-office/core-docx@0.34.0
  - @json-to-office/shared-docx@0.34.0

## 0.33.0

### Patch Changes

- Updated dependencies [2ae9268]
  - @json-to-office/shared@0.33.0
  - @json-to-office/shared-docx@0.33.0
  - @json-to-office/core-docx@0.33.0

## 0.32.0

### Patch Changes

- Updated dependencies [b2b0bd3]
  - @json-to-office/shared-docx@0.32.0
  - @json-to-office/core-docx@0.32.0

## 0.31.0

### Patch Changes

- Updated dependencies [6b0545a]
  - @json-to-office/core-docx@0.31.0

## 0.30.0

### Patch Changes

- Updated dependencies [6f27201]
  - @json-to-office/core-docx@0.30.0

## 0.29.0

### Patch Changes

- Updated dependencies [b536bb6]
  - @json-to-office/shared@0.29.0
  - @json-to-office/core-docx@0.29.0
  - @json-to-office/shared-docx@0.29.0

## 0.28.0

### Patch Changes

- Updated dependencies [a033a8b]
  - @json-to-office/core-docx@0.28.0
  - @json-to-office/shared@0.28.0
  - @json-to-office/shared-docx@0.28.0

## 0.27.0

### Patch Changes

- Updated dependencies [43defd5]
  - @json-to-office/core-docx@0.27.0

## 0.25.0

### Patch Changes

- Updated dependencies [2801ec4]
- Updated dependencies [f3b3674]
- Updated dependencies [96c30b3]
  - @json-to-office/shared-docx@0.25.0
  - @json-to-office/core-docx@0.25.0
  - @json-to-office/shared@0.25.0

## 0.24.0

### Patch Changes

- Updated dependencies [5e6f5df]
  - @json-to-office/shared-docx@0.24.0
  - @json-to-office/core-docx@0.24.0

## 0.23.0

### Patch Changes

- Updated dependencies [cd2f5f4]
  - @json-to-office/shared-docx@0.23.0
  - @json-to-office/core-docx@0.23.0

## 0.22.0

### Patch Changes

- Updated dependencies [e311268]
- Updated dependencies [e311268]
- Updated dependencies [e311268]
- Updated dependencies [e311268]
- Updated dependencies [e311268]
  - @json-to-office/shared@0.22.0
  - @json-to-office/shared-docx@0.22.0
  - @json-to-office/core-docx@0.22.0

## 0.21.0

### Minor Changes

- 3e05df7: Make generation strict and deterministic by default, harden HTTP rendering,
  ship real schema exports, and migrate CLI output to Ink.

  Behaviour changes to expect when upgrading:

  - **The root component now requires a `props` key.** This aligns the runtime
    validator with the exported JSON Schema, which already marked `props` as
    required. Every field inside it stays optional, so documents that omitted it
    only need `"props": {}`.
  - **Custom component subtrees are now validated.** Standard components authored
    inside a plugin container must satisfy the same prop and tree contract they
    do elsewhere; previously the whole subtree was skipped.
  - **CLI errors go to stderr, and non-TTY output is plain.** Piped or redirected
    output no longer carries terminal escape sequences and is no longer wrapped
    to the terminal width. Use `-f json` for machine-readable results.
  - **Render server:** `resources.files` is rejected in safe mode (Highcharts
    loads it as JavaScript), export dimensions declared under `infile.exporting`
    are now capped, and any `NODE_ENV` other than `development` / `test` gets
    production-grade auth, rate-limit, and outbound-source defaults.

### Patch Changes

- Updated dependencies [3e05df7]
  - @json-to-office/core-docx@0.21.0
  - @json-to-office/shared-docx@0.21.0
  - @json-to-office/shared@0.21.0

## 0.20.0

### Patch Changes

- Updated dependencies [bc15ebf]
  - @json-to-office/core-docx@0.20.0
  - @json-to-office/shared-docx@0.20.0

## 0.19.0

### Patch Changes

- Updated dependencies [a332658]
  - @json-to-office/shared-docx@0.19.0
  - @json-to-office/core-docx@0.19.0

## 0.18.0

### Patch Changes

- Updated dependencies [a079015]
  - @json-to-office/core-docx@0.18.0
  - @json-to-office/shared-docx@0.18.0

## 0.17.0

### Minor Changes

- 542f8ad: fix(docx): surface invalid props on generation instead of silently dropping them

  Closes a correctness gap where the object/buffer generation path accepted malformed input and emitted a silently-wrong document. A typo'd prop such as `lineSpacing: { name: 'single' }` (should be `{ type: 'single' }`) used to be quietly discarded, shipping a document with the property missing. Generation now validates by default — the same check the playground already performs — and reports the error instead of producing corrupt output.

  - **Validation on generation (default on).** `generateDocumentFromJson` / `generateBufferFromJson` validate both string and object input and throw `JsonValidationError` on invalid documents. The plugin generator (`createDocumentGenerator().generate/generateBuffer/generateFile`) validates plugin-aware (standard + registered custom components) and throws `ComponentValidationError`. Need the old pass-through behavior? Set `validation: { enabled: false }`.
  - **Clearer messages for typo'd keys.** Component prop objects reject unknown properties, so a misspelled key surfaces as `Unexpected property "<key>"` rather than being ignored. Highcharts `options` stays an open passthrough.
  - **`allowUnknownFields` opt-out.** `validation: { allowUnknownFields: true }` strips unknown properties instead of rejecting them — a one-line migration aid for documents carrying stray keys. Required and typed fields are still enforced.
  - **Plugin validation fixes.** The plugin generator previously computed validation and discarded the result (so it never reported anything), and `generator.validate()` always returned `{ valid: true }`. Both now work, and registered custom components are no longer mistakenly rejected.

  The playground JSON Schema and the runtime validator both derive from the same TypeBox definitions, so they stay in sync. If a document relied on invalid props being silently dropped, pass `validation: { allowUnknownFields: true }` (strip unknown keys) or `validation: { enabled: false }` (skip validation) to keep the prior behavior.

### Patch Changes

- Updated dependencies [542f8ad]
  - @json-to-office/shared-docx@0.17.0
  - @json-to-office/core-docx@0.17.0

## 0.16.0

### Minor Changes

- 95cc7c4: feat(docx): `visual` component — embed pptx-rendered graphics as PNGs

  Author a free-canvas graphic as a single pptx slide directly inside a
  `.docx.json` document; it is rasterized to a PNG at build time and embedded as
  an image. Unlocks absolute positioning, overlapping shapes and layered art
  (infographics, diagrams, hero compositions) that the docx flow layout cannot
  express — while the visual stays plain, diffable, deterministic JSON.

  Mirrors the `highcharts` pattern: the component offloads rendering to an
  injected service (`services.pptx`) and desugars to a plain `image`. The
  published engine packages stay pure JS — no binary dependency.

  - New `visual` standard component (`canvas` + pptx `elements`, plus
    image-style placement props: `width`, `alignment`, `caption`, `spacing`,
    `floating`). Allowed inside `section` and `columns`.
  - First-class validation: `elements` are validated against the real PPTX
    slide-content union (`PptxSlideContentSchema`, new in
    `@json-to-office/shared-pptx`) — same authoring fidelity as a standalone
    `.pptx.json`, with full Monaco autocomplete. Hoisted into a single
    `PptxSlideContent` JSON-Schema definition (no per-use inlining).
  - New `services.pptx` config (`PptxServiceConfig`): inject an in-process
    `render` callback or an HTTP `serverUrl`; per-component `dpi`/`serverUrl`
    overrides.
  - `createLibreOfficePptxRasterizer()` (from `@json-to-office/jto-cli`):
    pptx → (LibreOffice) PDF → (poppler `pdftoppm`) PNG, with a content-addressed
    on-disk cache. Wired into the `jto` CLI/server docx path automatically; point
    at a remote rasterizer with `JTO_PPTX_RASTERIZER_URL`.
  - `flattenVisuals(doc, { rasterize, dpi })` (re-exported from
    `@json-to-office/json-to-docx`): desugar every `visual` → `image{base64}`
    ahead of time, producing a portable document that builds with no service
    configured.
  - `POST /api/pptx/rasterize` on the `jto` server: `{ presentation, dpi }` →
    `{ base64DataUri, width, height }`, the HTTP backend for `services.pptx.serverUrl`.
  - `jto-render-server` — a standalone combined server (`packages/jto/dist/render-server.js`)
    that serves `POST /rasterize` and reverse-proxies everything else to a
    co-located Highcharts Export Server, so one Render instance backs both
    `services.highcharts` and `services.pptx`. Deployed via the renamed
    `services/jto-render-server` image (Chromium + LibreOffice + poppler).
  - Example: `examples/visual-infographic.docx.json`.

  Robustness:

  - Visuals render and flatten in every position — section/column children,
    section headers/footers, and table cells/headers — not just top-level
    children. `flattenVisuals` rasterizes with bounded concurrency and skips
    disabled visuals.
  - DPI policy is centralized (`DEFAULT/MIN/MAX_VISUAL_DPI`, range 36–600) and
    enforced everywhere; the public `/rasterize` shares one validated handler
    (body-size limit, rate limit, dpi clamp) with the in-app route.
  - The combined server's `/health` reflects the highcharts upstream's readiness;
    proxy and rasterize fetches have timeouts; the entrypoint supervises (restarts)
    highcharts. The rasterizer cache writes atomically and validates PNGs (no
    truncated/0×0 images), and binary resolution is memoized.

### Patch Changes

- Updated dependencies [95cc7c4]
  - @json-to-office/shared@0.16.0
  - @json-to-office/shared-docx@0.16.0
  - @json-to-office/core-docx@0.16.0

## 0.15.0

### Minor Changes

- ffd5c3d: fix(docx): table rows no longer inherit body-paragraph spacing

  Table cells render as a single wrapper paragraph that previously inherited the
  theme's `normal` style, dragging body-prose rhythm (8–10pt after-spacing +
  1.4–1.5× line) into every row. That inflated row height by ~9pt regardless of
  font size, cell padding, or the cell `height` prop (which is `atLeast`, so it
  can only grow rows). A 5pt-font row still rendered ~22pt tall.

  Table cells (and header cells) now get their own dense paragraph spacing by
  default — no extra before/after spacing, single line. Vertical breathing room
  is the job of cell padding. Measured row pitch for a single-line 11pt row drops
  from ~28.9pt to ~13.7pt.

  Themes can tune table spacing via two new conventional style keys (standard
  `StyleProperties`, no schema change):

  - `styles.tableCell` — paragraph spacing/line for body cells
  - `styles.tableHeader` — paragraph spacing/line for header cells

  ```json
  {
    "styles": {
      "tableCell": {
        "spacing": { "after": 6 },
        "lineSpacing": { "type": "multiple", "value": 1.5 }
      }
    }
  }
  ```

  Note: this changes the rendered height of existing tables (rows become tighter).
  Documents relying on the old roomier rows can restore them per-theme via
  `styles.tableCell` / `styles.tableHeader`.

### Patch Changes

- Updated dependencies [ffd5c3d]
  - @json-to-office/core-docx@0.15.0

## 0.14.0

### Minor Changes

- afe9789: feat(docx): tracked-change document diff

  Diff two docx JSON definitions into a redline rendered as native Word tracked
  changes (accept/reject, author, timestamp; opens in review mode).

  - New `revision` prop on `paragraph`/`heading`/`list` items and a
    `trackRevisions` root prop, rendered as `w:ins`/`w:del`.
  - `diffDocuments(oldDoc, newDoc)` (word-level diff, block alignment, fidelity
    summary), re-exported from `@json-to-office/json-to-docx`.
  - CLI: `jto docx diff <old> <new> -o redline.docx`.
  - Playground: `POST /api/docx/diff` endpoint and a Compare dialog that opens
    the redline as a normal document with live preview.

### Patch Changes

- Updated dependencies [afe9789]
- Updated dependencies [8916aaa]
  - @json-to-office/shared-docx@0.14.0
  - @json-to-office/core-docx@0.14.0

## 0.13.0

### Minor Changes

- 755d812: feat(core-docx): surface `standardDefinition` from `generate` / `generateBuffer` / `generateFile` — the post-expansion JSON tree (custom plugins resolved) is returned alongside the document/buffer at no extra cost. Plugin `render()` previously ran twice when callers used the standalone inspection method together with a generate call, duplicating side effects (e.g. external API hits).

  `getStandardComponentsDefinition` is **deprecated** and now implemented as a thin wrapper around `generate(...).standardDefinition`. Existing callers keep working; migrate by reading `standardDefinition` directly off any `generate*` result. The method will be removed in a future major.

### Patch Changes

- Updated dependencies [8744ad2]
- Updated dependencies [755d812]
  - @json-to-office/shared@0.13.0
  - @json-to-office/core-docx@0.13.0
  - @json-to-office/shared-docx@0.13.0

## 0.12.0

### Patch Changes

- c4a57aa: chore: drop highcharts-export-server peerDependency — server is only called over HTTP, no runtime import; removes install-time approve-build warning for consumers
- Updated dependencies [c4a57aa]
- Updated dependencies [c4a57aa]
  - @json-to-office/core-docx@0.12.0
  - @json-to-office/shared@0.12.0
  - @json-to-office/shared-docx@0.12.0

## 0.9.0

### Patch Changes

- Updated dependencies [58c0fb6]
  - @json-to-office/shared@0.9.0
  - @json-to-office/shared-docx@0.9.0
  - @json-to-office/core-docx@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [b1af6ef]
  - @json-to-office/core-docx@0.8.0
  - @json-to-office/shared-docx@0.8.0
  - @json-to-office/shared@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [c0bd927]
  - @json-to-office/shared@0.7.0
  - @json-to-office/core-docx@0.7.0
  - @json-to-office/shared-docx@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [84299d3]
  - @json-to-office/shared-docx@0.6.0
  - @json-to-office/core-docx@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies [b34970d]
  - @json-to-office/core-docx@0.5.0

## 0.4.0

### Minor Changes

- f6f9f3f: Re-export core generation and validation functions from public API

## 0.3.0

### Patch Changes

- Updated dependencies [de674e0]
  - @json-to-office/shared-docx@0.3.0
  - @json-to-office/core-docx@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [1db99a3]
  - @json-to-office/shared@0.2.0
  - @json-to-office/core-docx@0.2.0
  - @json-to-office/shared-docx@0.2.0
