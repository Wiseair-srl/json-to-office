# @json-to-office/shared-docx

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

## 7.11.0

### Minor Changes

- f8e10fb: An endnote takes a `table` under its text, for the figures behind a claim: the props of the `table` component, with cells of text only. Both renderers write it. Footnotes keep to text, because LibreOffice, which draws the preview and the PDF, cannot lay a table out in one.
- 89d78a2: `locked` on an `image` stops Word selecting it with the mouse, so a logo cannot be dragged, resized or reformatted by accident. It works in the body, in a table cell and in a header or footer, on both renderers.
- 45b199f: `mirrorMargins` on the `docx` root mirrors the margins of facing pages, for a document printed on both sides: `left` becomes the inside margin, `right` the outside one, and the `gutter` moves to the inside of each sheet. Both renderers write it.
- 24ec024: A new `signature-line` component draws Word's line for a digital signature: an X, the line, and the signer's name and title under it. It takes `signer`, `signerTitle`, `signerEmail`, `showSignDate`, `allowComments`, `alignment` and `spacing`, and the document is written unsigned, to be signed in Word for Windows. Only the default `docxjs` renderer draws it; `office-open` refuses it by name.

### Patch Changes

- 8ab14c6: Bump docx to 9.18.0. A link in a header or footer shown on several kinds of page gets its relationship in each of them, a picture inside a link to a bookmark leads there, and U+FFFE and U+FFFF, which XML does not allow, are left out of the text.
- fb3d846: An `equation` is written as display math (`m:oMathPara`, docx's `MathParagraph`) with its alignment stated on it, so LibreOffice and other readers set it on a line of its own as Word does, rather than at the left in inline size.

## 7.10.5

### Patch Changes

- 58ccbd2: Honor `keepNext` and `keepLines` on a `highcharts` component. The chart is placed as an image in a paragraph of its own, and the two flags never reached that paragraph, so a chart could not be kept on the page of the paragraph after it the way an `image`, a `chart` or a `visual` can. Both are now declared in the component's schema and written on the chart's paragraph.

## 7.10.4

### Patch Changes

- ca1f8bf: Bump docx to 9.16.2, which numbers drawings and bookmarks within each document as it packs, and drop the passes that renumbered them here. Documents from the default renderer number their bookmarks from 1. A bookmark named like a contents field's own (`_Toc1`) keeps its name.

## 7.10.3

### Patch Changes

- 5b2d98d: Bump docx to 9.16.1. Redlines write a paragraph mark's insertion or deletion before its formatting, as the schema orders them, so the Open XML SDK validator accepts them. Table of contents page numbers are now estimated for documents with rows that repeat their table's properties, rows split at multiple line spacing, and overfull text boxes. Packing a document takes about a quarter less time.

## 7.10.1

### Patch Changes

- 030dcc6: Bump docx to 9.15.4. Its published types no longer add `glob` to `import.meta`, so projects that declare `import.meta.glob` themselves (such as Next.js apps) type-check again.

## 7.10.0

### Minor Changes

- d9157a5: DOCX authoring fixes. A `list` now accepts `footnotes` and `endnotes`, declared once for the whole list, so a `[^id]` marker can sit in any item — the compiler already handled them, only validation refused them. A paragraph whose text starts `1.<tab>` is no longer turned into a markdown list: only spaces separate a markdown marker from its text, so a paragraph numbered by hand against a tab stop keeps its own number and formatting; and a paragraph that is a markdown list now passes its `font`, `keepNext` and `keepLines` on to the items instead of dropping them. Braces are a `{PLACEHOLDER}` only around an identifier name (`{PAGE}`, `{SEQ:figure}`): text such as `{0, 1}` stays plain prose, so note markers and links in the same paragraph keep working.

## 7.9.0

### Minor Changes

- b47990b: DOCX equations. A new `equation` component draws a display formula written in LaTeX — `{ "name": "equation", "props": { "latex": "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}" } }`, with optional `alignment` (default `center`) and `spacing` — and a `paragraph`, a `list` item and a table cell's text take inline formulas between `\(` and `\)`. Both become Word's own equations (`m:oMath`), editable in Word's equation editor: the `docxjs` renderer converts the LaTeX with docx's `latexToMath` and draws it with docx's `Math*` components, behind a new `math` renderer feature. `$…$` is not math, so prices stay prices. Whether a formula converts is asked of the renderer through a new optional `DocxRenderer.checkFormula`: `checkDocxFormulas(document, renderer?)` reports each one that will not as `invalid_latex` at its path, generation refuses it, `FormatAdapter.rendererDiagnostics` carries it to hosts, and `jto_validate` returns it as `E_INVALID_LATEX`. `office-open` reads no LaTeX, so its schema has no `equation` and any formula under it is refused by name. `@json-to-office/shared-docx` exports `collectFormulas`, `inlineMathSpans` and `INLINE_MATH_PATTERN`.

## 7.7.8

### Patch Changes

- 40833c3: The default DOCX renderer (`docxjs`) now runs on docx 9.15.1 (from 9.15.0),
  pinned exactly in `core-docx`, `json-to-docx` and `shared-docx`.

  Pictures are now stored in the package as `image1.png`, `image2.jpg` and so
  on, as Word names them, rather than under a hash of their bytes, which Word
  for the web showed as an empty box. Nothing else in the output changes.
  `office-open` output does not change.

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

## 7.7.4

### Patch Changes

- a6590f4: The default DOCX renderer (`docxjs`) now runs on docx 9.13.0 (from 9.12.0),
  pinned exactly in `core-docx`, `json-to-docx` and `shared-docx`. docx no longer
  depends on `xml` and `xml-js`, so neither is installed any more.

  An image, chart or text box with no alt text no longer writes empty `descr=""`
  and `title=""` on its `wp:docPr` (dolanmiu/docx#3777), so Word 2007 opens it.
  Alt text that is given is written as before. Nothing else in the files changes,
  and `office-open` output does not change.

## 7.7.1

### Patch Changes

- 2362ac2: The default DOCX renderer (`docxjs`) now runs on docx 9.12.0 (from 9.10.0),
  pinned exactly in `core-docx`, `json-to-docx` and `shared-docx`.

  `word/numbering.xml` now restates the start value of every level of a list,
  not only the first (dolanmiu/docx#3768). Every list in a jto document already
  has its own definition, and each value is the one its level declares, so lists
  number as before in Word and LibreOffice. Nothing else in the files changes,
  and `office-open` output does not change.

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

## 7.5.0

### Minor Changes

- b6175bb: A theme now carries Highcharts options in `componentDefaults.highcharts.options`, in both formats: the theme's `Highcharts.setOptions`, written beneath every chart's own options, key by key. Precedence is the chart's own options, then the theme's `options`, then the theme's palette and typography for whatever is still empty; `props.componentDefaults.highcharts` on the document merges over the theme's block as for every other component. Per series type, use `plotOptions.<type>` inside `options`, as Highcharts itself does. Any Highcharts option goes and is posted as it is; the library does not judge the content. A theme without the key posts exactly the request it posted before.

  The PPTX `componentDefaults.highcharts` keeps its placement and `resources` defaults and takes the same `options`, which no longer have to state `chart.width` and `height`. The key appears in the generated theme and presentation JSON schemas, in `jto_describe_component` under the root component's `componentDefaults`, and in the design guide, which says when a theme states chart options.

### Patch Changes

- Updated dependencies [b6175bb]
  - @json-to-office/shared@7.5.0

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

- 866b3bb: The default `docxjs` renderer draws a natively rendered `visual`
  (`renderMode: "native"`): the canvas becomes one Word drawing group of real
  shapes, text boxes and pictures, as it already did on `office-open`. A native
  visual no longer needs `"renderer": "office-open"`, and the schema offers both
  visual shapes under either renderer.

  It uses `docx/shapes`, which docx 9.8.0 added and the exact pin already
  guarantees. The entry is imported only when a document holds a native visual,
  so every other document renders exactly as before and loads nothing more.

  Where docx.js writes something that cannot be stated through its options, the
  package is repaired after packing: group-child ids are deterministic, rotations
  are whole units, a group without alt text carries no description, and a text
  box keeps Word's text-box flag. A child placed past its canvas grows the
  drawing's frame rather than spilling outside it, and a line width or text inset
  past Word's 1584pt maximum is clamped rather than refused.

- 73bf6ea: The docx `chart` component draws on the default docx.js renderer (docx 9.8
  `ChartRun`), with an embedded workbook and the theme's palette and fonts;
  `renderer: "office-open"` is no longer needed. Both renderers now refuse a
  multi-series pie, negative pie/doughnut values, empty series, non-numeric
  values and a chart with no room, and warn on scatter labels that are not
  numbers and on axis titles for pies. Embedded workbooks in a .docx are
  normalized for byte-identical output.

  `office-open` charts now draw in the same Word Insert Chart look as docx.js:
  light gridlines and axis lines in a tint of the theme's Text 1, no tick marks,
  Word's bar gaps, straight 2.25pt lines with round markers, slice borders in
  Background 1 and a doughnut with a hole. This also fixes four office-open
  defects: line charts drawn as curves, a doughnut with no hole, scatter x values
  plotted at 1, 2, 3… (they are now numbers, in the chart and its workbook), and
  an untitled chart given a title from its series' name. The shared chart splice
  takes the matching opt-in edits (axis position, ticks and line, theme-colour
  gridlines, bar gaps, pie angle, hole size, marker outline, numeric scatter x),
  which pptx does not use, so pptx output does not change.

### Patch Changes

- Updated dependencies [73bf6ea]
- Updated dependencies [9c3724d]
  - @json-to-office/shared@7.3.0

## 7.2.0

### Minor Changes

- 8f09402: A DOCX table cell's `content` now takes a string or one of `paragraph`, `image`, `visual` and `highcharts`, and validation refuses anything else. The schema typed cell content as any component, but a cell renders one paragraph: a `statistic`, `heading`, `list`, nested `table` or any other component came out as the grey text `[Unsupported component type: statistic]`, and nothing told the author. Three statistics set in a table as a KPI row shipped that way.

  - Validation reports `unsupported_cell_content` at the cell's `content`, once per cell, naming what a cell takes; `jto_validate` returns it as `E_UNSUPPORTED_CELL_CONTENT` with the fix in `suggestion`. A block whose output puts one in a cell is refused at the slot the author wrote. To set statistics side by side, use a `columns` component with one `statistic` per column.
  - The published schema narrows cell content the same way, so an editor offers only those four and `jto_describe_component` names them. `TABLE_CELL_COMPONENTS` exports the list.
  - A document that still reaches generation with one — a plugin's output, a caller that turned validation off — renders as before, but generation now warns `W_UNSUPPORTED_CELL_CONTENT` for each such cell, naming where it is.
  - The rendered pass gains `rendered/placeholder` (`W_QUALITY_RENDERED_PLACEHOLDER`): the placeholder on a page is reported at the cell that holds the component, or on its page when nothing in the document accounts for it. The text inventory expects the placeholder at such a cell rather than the component's own text, so the statistic's number and label are no longer reported missing. `unrenderedComponentText` and `unrenderedComponentName` in `@json-to-office/quality` spell the placeholder for the renderer and the pass alike.
  - The design evals count the new code as an integrity defect and a placeholder leak.

## 7.1.2

### Patch Changes

- 777fa17: An image, native visual, native chart or text-box shape inside a DOCX text box, or in a column of a multi-column section, is now sized against that box or column instead of the page: an image with no width fills the box instead of running past it, a percentage width is a share of the box, and a chart with no width takes the box's width. `widthRelativeTo: 'page'` still measures the page. A Highcharts chart is placed the same way but keeps a page-relative type scale, so in a narrow box its text comes out smaller.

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

### Minor Changes

- a599c3f: The block coverage matrix spans both formats and every template (#343).

  - `jto-ops`:
    - `buildMatrixInventory` lists every JSON block definition the playground templates embed, using the extraction `jto://blocks` publishes. For each definition it gives the themes, canvases, fonts and slot edges it is supported on, and a reason for each one it is not. `generateMatrixCases` builds boundary reports and decks from it.
    - The rendered text matcher finds a report line the reading order took for a table, such as a memo header's tab-aligned "Date — value", by reading the rows as they lie.
  - Validation reports two defects in a definition at the `ref` that causes them, instead of only at expansion and only at a pointer into the expanded tree:

    - a body that names a block the document does not define (`block_unknown_reference`);
    - a definition that invokes itself on every expansion (`block_expansion_limit`).

    Validation also names what replaced removed syntax: a deck's slide `templates`, `template`, `placeholders` and `layout` point to JSON blocks, and a component named like a block, or a block invocation that uses `name` instead of `ref`, is told how to invoke the block.

  - The consulting deck blocks now span the theme's safe area horizontally, so they stay inside it on 4:3 as well. Their budgets now match what the house sizes hold:
    - action titles: 17 words, down from 24;
    - the statement assertion: 11 words, down from 14.

### Patch Changes

- Updated dependencies [a599c3f]
- Updated dependencies [6425617]
- Updated dependencies [b822c89]
  - @json-to-office/shared@7.0.0

## 6.8.0

### Minor Changes

- dbbf33e: **Node.js 22 or later is required.** Node 20 reached end of life in April 2026, and every package's `engines` range is now `>=22.0.0`. CI tests Node 22, 24 and 26 on Linux and Windows, the CLI, operations and MCP server bundles target Node 22, and the types are `@types/node` 22. Nothing else changes: upgrade the runtime and install as before.

### Patch Changes

- Updated dependencies [dbbf33e]
  - @json-to-office/shared@6.8.0

## 6.4.0

### Minor Changes

- 8c69315: A `text-box` holds what a section holds. The published DOCX schema narrowed it to headings, paragraphs, images and dividers — the renderer compiles the box as a one-cell table and takes any flow content, so the cover block's metadata band (a table inside a floating box) built and rendered while the editor and the published schema flagged `table` as not accepted.

  Flow content — what a section body holds — is now one shared recursive definition (`FlowContent_<renderer>`) that `section`, `group` and `text-box` reference, instead of a copy inlined per container. That is what lets the containers in flow nest each other (a text-box holding a columns holding a text-box), which the inlining pass could not express and the `group` special case only approximated: inside a group the editor used to report a bad component name twice, once against every component and once against the allowed ones. `columns` keeps its narrower list (everything but another `columns`).

  The block-authoring schema no longer loses a component branch that is inlined while it is still being built, which the now-cyclic definition graph exposed.

  Two guards: every bundled playground template validates without a marker through the editor's own JSON language service, and every gallery template satisfies the JSON Schema the MCP server publishes.

### Patch Changes

- Updated dependencies [8c69315]
  - @json-to-office/shared@6.4.0

## 6.0.0

### Patch Changes

- Updated dependencies [f9b6c20]
  - @json-to-office/shared@6.0.0

## 5.3.1

### Patch Changes

- 46b60e4: Fix `"theme"` autocomplete offering the wrong set of themes

  Two independent defects left the playground's `"theme": ""` completion
  showing four names on a pptx deck when eleven were available.

  The pptx schema hardcoded its own copy of the built-in names, so `vermilion`
  and `devportal` were completable on docx and invisible on pptx for as long as
  they shipped. Both formats now build the description and the `examples` from a
  single exported list, and guard tests pin the theme registry to it.

  Custom themes were dropped entirely on pptx: the injector checked `type ===
'string'` before anything else, and pptx declares `theme` as `string | inline
theme config` — a union node with `anyOf` and no `type` of its own. It now
  recurses into union branches first, so themes served from the playground's
  theme library complete alongside the built-ins.

## 5.0.0

### Major Changes

- 3e7ad98: **Breaking (`@json-to-office/core-docx`, `@json-to-office/mcp-server`)**: the DOCX quality profile `technical-report` is now an archetype profile with requirements, and the format default is the new `general` profile. A document that names no profile is judged by `general` and reports `profileId: "general"` where it reported `technical-report`; a document that names `technical-report` now gets the archetype's findings: a running head with page numbers on every section after the cover, a source wherever a block declares one, heading skips as warnings, the three theme-consistency rules with at most nine sizes, rendered empty and under-filled pages as warnings, and at least one chart or table. Nothing blocks by default; the findings advise. Kept as one id rather than a second: a technical-report profile that asked nothing of a technical report was the format default under the wrong name.

  The `technical-report` blueprint (#338): a data-heavy report (summary, scope and method, results with a chart and two sub-headed findings and a runs table, recommendations, a readiness statement, references), a narrative one (summary, context, an analysis table, options and risks, a recommendation) and a memo (To, From, Date and Subject in place of a cover, the recommendation first, the options in one table, what would change the answer), all under a running head that numbers the pages and, in the reports, a contents list that LibreOffice renders from cached entries. Its definitions come from a new gallery template, `technical-report-blocks.docx.json`, a load-test report on the house theme that also defines `memo-header`; a test holds a definition shared by name across templates to one shape. `jto_scaffold` fills `memo-header` slots from the brief (`to`, `from`, `date`, and `title` as the subject), maps `###` headings to a section's level-2 heading markers, and writes outline paragraphs only into the body text between one opener and the next, so a memo's single section fills in order.

## 4.3.0

### Minor Changes

- 88a3683: fix(docx): raise the `font.size` cap from 120pt to the format's real limit

  The cap had no basis in the format. OOXML stores font size in `w:sz` as half-points (`ST_HpsMeasure`, an unsigned measurement with no low ceiling), and Word's own UI accepts up to 1638pt. Successive caps — 72pt originally, 120pt since `font.scale` landed — still rejected valid display type: cover numerals, chapter headings, pull quotes. The maximum is now 1638; the `minimum: 8` sanity floor is unchanged.

  The renderer never clamped — `w:sz` is emitted as `size * 2` at every conversion site — so documents that set a size above the cap already produced correct output; only the schema disagreed. A 163pt heading now validates and round-trips to `<w:sz w:val="326"/>`.

  `TextFormattingPropertiesSchema` is spread into the component font schema and both theme style schemas, so the new range applies uniformly to `props.font`, `theme.styles.*` and `theme.styles.TOC1..6`.

- d413e25: feat(docx): `list` accepts `font`, `keepNext` and `keepLines`

  Styling and hanging indent were not orthogonal. A list's items were built on an empty base run style and carried no keep flags, so a consumer rendering a nested block — a tree of conditions under its heading — had to choose: `list` for the hanging indent but no colour or size, or `paragraph` for the styling but no indent. Inline decorators (`**bold**`, `*italic*`) were the only variation reachable inside an item.

  `ListPropsSchema` now carries `font` — the same `Type.Partial(FontDefinitionSchema)` the paragraph uses — plus optional `keepNext` and `keepLines`. The schema is `additionalProperties: false` with validation on by default, so without this the props were rejected before reaching the renderer.

  `compileList` resolves the `font` once for the whole list through the same `runFormatting` the paragraph path uses, so a colour token, a size in points, or an italic reads identically either side, and the resolved base is the parse base for both plain items and tracked-change ones. The keep flags are set on every item, not just the first: keeping a list with what introduces it means keeping it whole.

  Distinct from a level's `font`, which styles the marker glyph and nothing else — the two compose. Fully additive: a list with no `font` still gets an empty base and no keep flags, and renders byte-for-byte as before.

## 4.0.0

### Minor Changes

- e29475b: **Breaking (`@json-to-office/mcp-server`)**: `jto_discover`'s `formats[].themes` is now an array of theme objects rather than of names. A client that read it as `string[]` — `themes.includes(name)`, or passing an entry straight to the `theme` option — must read `themes[].name` instead. The names are unchanged and the tools still take a name. Kept as one field rather than added beside the old one: a theme an agent cannot describe is a theme it picks at random, which is what this release exists to stop.

  Discovery describes themes and a generated design guide (#333). Every built-in theme states `whenToUse` beside its voice; `jto_discover` lists themes as `{name, displayName, description, whenToUse, extended}` instead of bare names, and `jto://themes` carries each theme's typefaces, palette and, for an extended theme, its resolved type roles, scale, spacing, chrome recipes and motif. New `jto://guide/design/<format>` resources render the themes, quality profiles, rule pack, block catalogue and blueprints into one page from the registries `jto_validate` enforces; a drift test holds the guide, the catalogue and the resources together. `QualityRule` gains an optional `description`, set on every built-in rule, printed by the guide and pinned against the playground mirror. Server instructions point to the guide.

### Patch Changes

- Updated dependencies [102ab50]
  - @json-to-office/shared@4.0.0

## 3.3.0

### Minor Changes

- 8866586: Blueprints: document archetypes as data. A blueprint names a recommended theme, the quality profile that judges the result, the playground template whose JSON blocks it invokes, and structural variants whose every slot holds a `{{…}}` scaffold marker carrying the guidance for filling it. The first is `client-report` for DOCX, with a `data-heavy` and a `narrative` variant; `instantiateDocxBlueprint` turns one into a schema- and semantic-valid document that carries the definitions it invokes and their dependencies, plus a fill map listing every marker with its pointer, kind, budget and guidance. `jto_discover` lists the bundled blueprints as summaries.

  Profiles, not themes, own required chrome. Two DOCX rules, off by default: `docx/required-chrome` reports a block slot with a role the profile requires — a takeaway, a source — left empty, at the slot; `docx/running-head` reports a section from `fromSection` on without the header, footer or page-number field the profile expects. The new `client-report` profile turns both on and promotes heading skips to warnings. Both formats gain an optional root `qualityProfile`: the shipped profile validation judges the document by when the caller names none, a caller's profile winning and an unknown name falling back to the default — so a scaffold is judged against its archetype's bar from the first `jto_validate`.

  Fixes: an authored invocation was recorded twice when its definition invoked another block, doubling its slot-budget facts; a `metadata.date` the Date parser rejects — a scaffold marker, "Q3 2026" — no longer fails generation and leaves the package timestamps to the generation date.

### Patch Changes

- Updated dependencies [8866586]
  - @json-to-office/shared@3.3.0

## 3.0.0

### Major Changes

- 1812512: Replace named DOCX report components with document-local JSON blocks. Definitions live in `props.blocks`; invoke with `name: "block"`, `props.ref` and `props.slots`. Remove the four old component schemas and composition compilers without aliases. Support typed slots, bounded repetition, optional regions, theme bindings, section effects and registered plugin composition with authored source maps.

  Ship complete playground examples and a derived MCP authoring-reference catalog. Workspace inspection exposes local definitions, derived slot schemas and fill pointers. Catalog names are never implicit runtime blocks. The report examples deliberately change typography/spacing; content budgets now fail validation before rendering. PPTX migration follows separately.

  Block definitions inherit their format from the document. Generated authoring schemas provide component, plugin-property and binding completion inside block bodies, nested compositions and section chrome, with descriptions for directives, options and slot constraints. Component and plugin property descriptions are preserved through binding wrappers. Repeated omission, nested budget metadata, plugin validation errors and partial gallery regeneration are covered by regression tests.

  Binding completion follows the expected value type through references, unions, defaults, conditionals and repetition. Directive options narrow after selection, and normal properties exclude whole-object directive alternatives. Ordinary document schemas remain unchanged.

### Patch Changes

- Updated dependencies [1812512]
- Updated dependencies [4807d5d]
- Updated dependencies [7143379]
  - @json-to-office/shared@3.0.0

## 2.7.0

### Minor Changes

- 2569f34: Three DOCX blocks give a report its architecture, styled from the theme's chrome recipes: `cover` (title, subtitle, client, date, confidentiality, logo — put it in a section of its own), `section-opener` (number as an eyebrow, title as a level-1 heading, and the tracker label the running head shows) and `running-head` (header with document title and section tracker, footer with confidentiality, page `n / N` and date). A running head is declared once and fills its section and every later one that authors no chrome; each section's opener changes the tracker; authored `header`/`footer` always win. Every slot is one line by schema and word-budgeted by `W_QUALITY_SLOT_BUDGET`; generated chrome maps back to the slot that produced it; a `running-head` anywhere but directly under a top-level section is a validation error (`invalid_placement`), and a cover logo must name exactly one source.

  The header/footer compile path now honours a paragraph's `themeStyle`, `tabStops`, `indent` and `characterSpacing` (the `practice-note` example's running head gains the tracking it authored). Run properties stay explicit on every run so LibreOffice paints page fields in the role's face.

## 2.6.0

### Minor Changes

- 22a9f62: The DOCX block tier, with its first block (#334). A block is a content
  component with bounded slots that the pipeline lowers, purely, into the
  existing primitives styled from the resolved theme. `key-takeaways` holds
  3–5 one-sentence takeaways under a label and compiles to a rule in the
  accent, the label in the theme's `label` role, a list and a closing
  hairline, all read from the theme's `chrome.keyTakeaways` recipe (with
  defaults that hold on a theme that declares none). The block stays where the
  author put it — its compiled primitives become its `children` — so every
  authored pointer keeps its address, and a source map ties each compiled node
  back to its slot: a quality finding inside the box is reported at the
  takeaway the author can patch. Too few or too many items is a schema error
  at `/props/items`; an item over 25 words is the new `W_QUALITY_SLOT_BUDGET`
  at that item. `jto_validate` gains `includeCompiled` to return the compiled
  form, its source map and the lowered blocks' pointers.

### Patch Changes

- Updated dependencies [20e7cf2]
  - @json-to-office/shared@2.6.0

## 2.5.0

### Minor Changes

- 99b6ac8: Add shared palette, typography and canvas-spacing theme layers for DOCX and PPTX. Named roles compile into native styles, ordered chart palettes reach both chart paths, and quality checks recognize the extended colors. Fix DOCX theme font weights and support case formatting. Preserve existing theme defaults; chrome/motif recipes are schema contracts for later consumers.

### Patch Changes

- Updated dependencies [99b6ac8]
  - @json-to-office/shared@2.5.0

## 2.0.0

### Patch Changes

- 2d1a10b: The bundled DOCX theme set is now `minimal`, `devportal`, `vermilion`.

  `corporate`, `apex` and `modern` are removed, along with the exported
  `corporateTheme` and `modernTheme` consts (`devportalTheme` and
  `vermilionTheme` are exported instead). A document naming a removed theme
  falls back to `minimal` with the existing `W_UNKNOWN_THEME` warning; to keep
  one of the removed looks, copy its last shipped JSON into your own theme file
  and load it with `--theme-path` / `customThemes`.

  The three surviving themes set their `mono` font role to Courier New. Every
  family they name — Helvetica, Arial, Calibri, Courier New — has a
  metric-compatible substitute in the hosted playground's LibreOffice preview
  (Liberation Sans, Carlito, Liberation Mono), so the PDF preview breaks lines
  where Word does; Menlo and Consolas, the previous mono roles, fall back to
  DejaVu Sans Mono with different advance widths.

  `vermilion` now ships `componentDefaults` — the `vermilion-annual-report`
  table recipe (gray hairline rows, open sides, full width, red bold headers
  over a red hairline, 9.5pt cells with roomy padding) plus em-dash list
  markers, centered images/statistics and `section.pageBreak: false` — so a
  bare table on `vermilion` looks like the annual report instead of a default
  grid.

  Tables also breathe: a body paragraph or list item directly above a table now
  keeps at least 12pt of space before the table's top rule (a stated
  `spacing.after` still wins), and the last item of a list no longer inherits
  the inter-item gap — it falls back to the body style's space-after, so lists
  stop ending a couple of points before whatever follows.

  The two shipped example documents were replaced, and the themes now carry
  their looks outright. `proposal` and `technical-guide` gave way to
  `practice-note` — a single-column Atelier Still note — and `field-review` — a
  two-column Northstar editorial with column breaks, pull quotes and a
  scorecard table. Their palettes and type were folded into the themes:
  `minimal` is now Calibri with sage-green ink on ivory, `devportal`
  (displayName "Field Editorial") is Helvetica in near-black ink with a
  burnt-orange accent, and both examples state `props.theme` and no
  `themeOverrides` at all. The exported `proposalExample`/
  `technicalGuideExample` loaders are now `practiceNoteExample`/
  `fieldReviewExample`, and the `-t proposal` / `-t technical-guide` CLI
  template names are now `-t practice-note` / `-t field-review`.

  A table where no column declares a `header` no longer emits an empty header
  row — previously an invisible phantom that any theme header fill would
  suddenly paint as a bare tinted band.

  The playground templates and remaining documents no longer restate
  values their theme already provides (table borders and recipe, list markers,
  image alignment, first-section page breaks, a background color override) —
  verified byte-identical before and after.

## 1.10.0

### Minor Changes

- d76f59c: Rename the `rule` component to `divider`.

  `rule` was the typographic term and the word #291 used, but this codebase
  already spends it: `QualityRule`, rule packs, rule ids, `docx/line-box`, and
  OOXML's own `lineRule` sits in the very property the component sets. Prose
  about the component and prose about the lint were a paragraph apart and read
  the same. `divider` is what component libraries settle on for the same reason.

  Nothing but the authored name changes — same props, same paragraph border, same
  collapsed line box, byte-identical output, and the corpus goldens did not move.
  `W_QUALITY_LINE_BOX_COLLAPSE` now points at `"divider"`.

  **Breaking for anyone who wrote `{ "name": "rule" }` against 1.9.0**, which
  shipped the component under its old name. There is no alias: keeping one would
  enshrine the ambiguity the rename exists to remove, and the name was published
  for a matter of minutes. Rename the node; nothing else moves.

## 1.9.0

### Minor Changes

- aaab6ee: New `docx/line-box` rule (`W_QUALITY_LINE_BOX_COLLAPSE`): an `exactly` line box
  shorter than the capitals of the text it holds. `font.size` is floored at 8pt
  because smaller type cannot be read, but the box the glyphs sit in had no guard
  at all, so `{ "type": "exactly", "value": 1 }` on 8pt type validated clean and
  rendered as a smear of overlapping lines (#291).

  The guard is relative rather than a schema floor, because an absolute floor
  would be wrong: an empty spacer paragraph legitimately pins 2pt, and the stock
  templates draw thin gaps that way. It fires only on `exactly` — `atLeast` and
  the multiples can never be shorter than the text needs — only where there is
  text to clip, and only below 0.7 em, which is cap height on the faces the stock
  templates use and below every legitimate value in the reference corpus (whose
  tightest exact box is 10pt on 12pt type). The repair grows the box to one em,
  not to the floor: rendered at 8pt, stacked lines still touch at the floor and
  are clean at one em. Sizes resolve through `componentDefaults` and the
  paragraph style — its own size, else the theme font it names — so a collapsed
  box is caught whether or not the component states its own size.

  `lineSpacing.type` and `lineSpacing.value` also gained the descriptions they
  never had — which unit each rule reads, and why `value` has no floor.

- 6bfe784: New `rule` component: a horizontal rule, the thin line a brand system draws
  between sections. Follow-up to #291, whose closing note this implements — the
  route that issue caught (an 8pt paragraph with a 1pt exact line box, wanted as
  a 3pt rule) existed because nothing else drew a line: `font.size` floors at
  8pt, `paragraph` has no border, and the alternatives were a `visual`, a
  bordered `text-box` or a one-row table.

  ```json
  {
    "name": "rule",
    "props": { "thickness": 3, "color": "accent", "width": "40%" }
  }
  ```

  `thickness` (points, 0.25–12), `color` (hex or theme token, default the theme's
  `border`), `style` (solid/dashed/dotted/double), `width` (points or `"NN%"`,
  default the full measure), `alignment`, `spacing` (default 6pt either side).

  It compiles to what Word itself draws: an empty paragraph wearing a `w:pBdr`
  bottom border, so the result stays a real Word object rather than a picture of
  a line. The paragraph's own line box is collapsed to 1pt — the same
  construction #291 reports when it is hand-rolled on a paragraph carrying text,
  correct here because there are no glyphs to clip, and done once in the compiler
  so nobody has to reach for it. A partial `width` becomes paragraph indents,
  resolved against the theme page like `image`'s percentage widths; the default
  full-measure rule states no indent at all and is therefore exact wherever it
  lands.

  `W_QUALITY_LINE_BOX_COLLAPSE` now names the component in its suggestion, which
  is the point: that finding is usually someone drawing a line, not setting
  leading.

  Both renderers emit it, from the same IR, byte-identically — `borders` leaves
  the list of features the compiler could only declare and joins the capability
  set both adapters prove with a test. `docxjs` gained paragraph-border emission
  to get there; it had the IR field and dropped it. The empty-paragraph spacer
  idiom is untouched: that draws a gap, not a rule.

## 1.7.0

### Minor Changes

- 4b596aa: docx validation gets one source of truth for validity (#292). The deep walk's
  embedded-component positions (section header/footer, table cell content) are
  now declared on `STANDARD_COMPONENTS_REGISTRY` entries and the walk is driven
  from those declarations, with a test pinning them to the `createPropsSchema`
  factories that wire the same positions into the live document schema.

  The flip-to-valid rescue no longer fails open: when the whole-document check
  rejects and the walk finds nothing, the document is accepted only for the
  three audited false-reject classes (`allowUnknownFields`, documents that use a
  registered plugin component, and `allowedChildren` containment — verified
  precisely against a containment-relaxed schema); anything else now fails
  closed. Unknown or wrong-typed keys next to `name`/`props`/`children` (a
  `bogus: 1`, an `enabled: "yes"`) — previously accepted silently, even inside
  section headers — are rejected with a path-addressed error, and a new guard test
  sweeps every closed object position of every component's props asserting
  validate, validateStrict and generation agree on rejecting unknown keys.

  The jto server now reads the document title for filenames from
  `props.metadata.title` (docx) / `props.title` (pptx) instead of a root-level
  `metadata` that was never part of the schema — real playground documents had
  always fallen back to the generic filename. Because that is the first time
  user-authored text reaches the filename, the title is sanitized where the name
  is built: path separators and control characters are replaced and the length is
  capped, on both the generated and the cache-hit branch. The filename travels
  into the generate response and into the `Content-Disposition` of
  `/preview/*-from-json`, which interpolates it verbatim, so an unescaped CR/LF
  in a title would otherwise have split that header.

## 1.6.0

### Minor Changes

- 40ceaa4: New `vermilion-annual-report` gallery template — a 16-page A4 annual report
  (SVG page art, page-anchored floating text, real financial tables) with
  bundled Clash Display fonts declared through `fontRegistry` file sources — and
  a new bundled `vermilion` theme (poster-red / ink / creams). All runnable
  `examples/` and the shipped `proposal` and `technical-guide` templates are
  restyled onto it.

  Table cells also gain `font.lineSpacing` (single / atLeast / exactly / double
  / multiple), carried end to end — `exactly` pins the line height for dense rows —
  with an agreement test pinning that validate and generate accept the same
  documents.

### Patch Changes

- 40ceaa4: Table border sides you name now always render, identically everywhere. A side
  named in a per-side `borderColor`/`borderSize` object on a cell or its column
  survives `hideBorders` (which now only silences inherited table-level borders)
  and owns its shared edge: the compiler adjudicates every interior edge — a
  named side beats an inherited one, equals fall to ECMA-376 §17.4.66's weight
  rules — and writes the winner on both cells, so Word and LibreOffice stop
  resolving the same file differently. Previously a cell's red divider could
  render in Word but vanish from the LibreOffice-rendered PDF preview, and
  templates had to state both halves of every internal edge to compensate.
  Scalar `borderColor`/`borderSize` on a cell remain restyling knobs that claim
  no side.

  Also fixes `mergeWithDefaults` destroying an object-form table-level
  `borderColor`/`borderSize` when the theme's `componentDefaults.table` states a
  scalar for the same key — the string was spread into `{0:'#',1:'f',…}` and the
  author's per-side object silently vanished.

- Updated dependencies [40ceaa4]
  - @json-to-office/shared@1.6.0

## 1.5.0

### Patch Changes

- 9870128: Design quality becomes a first-class pipeline (#216, #218).

  Adds autonomous `@json-to-office/quality`: facts/rules/profiles/policy,
  certainty and evidence, suppressions, budgets, rule isolation, rich diagnostics,
  and explicit gates.

  DOCX/PPTX cores own preparation, authored-path provenance, facts, built-in rule
  packs, and five initial document-class profiles. Official adapters reuse one
  opaque `PreparedDocument` for analysis and rendering. Core entry points and
  format adapters expose the evidence-rich `QualityAnalysis` contract directly.

  CLI, MCP, HTTP, cache hits, and playground generation preserve rich quality
  diagnostics. Advisory remains default; profile/policy can block validation or
  generation before rendering. The executable 15-case reference corpus pins
  poor/professional/excellent verdicts and authored digests; the reference stock
  templates stay warning-clean apart from findings recorded as known-true.

  Estimator thresholds are calibrated against rendered ground truth: a new
  harness (jto-ops `test:ground-truth`) renders mutated stock templates through
  LibreOffice and scores predictions against exact PDF word geometry
  (`extractPdfTextGeometry`, exported from jto-ops). Calibration admits only
  top-aligned, unrotated boxes whose bottom-edge spill is directly comparable.
  The pptx text-fit `characterWidthFactor` moves 0.45 → 0.46 (the measured
  zero-false-warning optimum), pptx text facts gain box geometry, alignment,
  rotation, and compiler-aligned `autoFit`, and one stock template's undersized
  content slot — a measured 25pt real overflow — is fixed. Deterministic
  diagnostics now carry ready-made RFC 6902 `fixes`: fully specified table column
  rescaling, heading level repair, minimum font floor, and a fitting `fontSize`
  for estimated overflows when a size allowed by the active profile/policy fits.

  Three further rules close the gaps a dogfooding pass over the shipped templates
  exposed. DOCX had two active rules, neither about whether text fits, so five
  render defects scored clean: `docx/svg-text-bounds` reports a `<text>` baseline
  past its viewBox, which is never painted and leaves the PDF text layer with it;
  `docx/text-fit` reports a word too wide for its floating frame and a frame whose
  wrapped block runs off the sheet. Its width model sums per-character advances
  rather than applying one factor, since the same face measures 0.694 em/char for
  caps against 0.435 for lowercase, and it speaks only past an 8% overrun — the
  model's measured error against rendered geometry.

  `pptx/text-contrast` adds the accessibility axis, comparing each run against the
  surface actually behind it: its own fill, else the topmost earlier-drawn shape
  covering it, else the slide. Text under an image or chart yields no finding
  rather than a guess. Gradients are sampled at the text box, using a radius
  measured off a rendered slide — the last stop lands at half the bounding-box
  diagonal from the focus corner.

  The four legacy playground decks are removed, so the shipped set is exactly the
  reference corpus. Five render defects and three typos in the remaining templates
  are repaired, and 76 runs are recoloured to the ink that reads best at their
  worst point.

  `jto-cli` no longer truncates `--format json`: `process.exit()` in the same tick
  as a large write discarded whatever was still queued when stdout was a pipe, so
  output stopped at one pipe buffer and became invalid JSON, while a file redirect
  hid the bug entirely. All commands that terminate deliberately now flush first.

- Updated dependencies [9870128]
  - @json-to-office/shared@1.5.0

## 1.4.0

### Patch Changes

- 47bd0af: Fix two DOCX layout defects that only show up in a rendered page.

  **A list marker sat outside the page margin.** Every bundled theme set
  `componentDefaults.list.indent: 3`. That field is points, so level 0 compiled to
  `w:ind w:left="60" w:hanging="360"` — a marker 300 twips to the _left_ of the text
  margin, outdented past the body text it labels. The themes no longer state it, so
  the per-level default applies: 720/360, which is Word's own. `IndentSchema` now
  documents its unit, since the neighbouring `ParagraphIndentSchema` is twips and
  neither said so — which is how the value came to be written in the first place.

  **Whatever followed a table drew on its bottom border.** OOXML gives a table no
  space-after; the property does not exist. A heading was fine because its style
  carries space above, but a body paragraph and a list item both landed on the rule.
  A body block directly under a table now gets 120 twips above it. Styles that
  already contribute their own space are left alone — topping up a `Heading2` would
  make it less separated, not more — and so is an author who stated a value.

  For that last part to hold, list spacing had to start treating zero as a value.
  `itemSpacing` tested `before`, `after` and `item` for truthiness, so
  `spacing: { before: 0 }` produced no `beforeTwips` at all and was
  indistinguishable from silence — the new rule would have handed such a list the
  120 twips it explicitly asked not to have. All three are read against `undefined`
  now, which also makes `spacing: { after: 0 }` mean what it says instead of
  falling through to `item`; the corpus case named `component-defaults-instance-wins`
  had that exact shape and the instance was not winning.

- 47bd0af: The DOCX `statistic` renders the props it has always accepted, and defines the
  styles it has always named.

  `unit`, `size`, `trend` and `trendValue` were declared, accepted by the schema,
  reported clean by validation and generation, and read by nothing:
  `{ "number": "99", "unit": "%" }` produced `99`. The shipped `docx-report` starter
  used `unit: "%"`, so an agent copying it — which is what starters are for — lost
  the percent sign with no diagnostic anywhere in the pipeline.

  - `unit` renders as a suffix run at half the figure's size, with no separator, so
    `"99"` + `"%"` reads as one value. Write the space into the prop if you want one.
  - `size` sets the figure to 20/28/40pt for small/medium/large. `medium` states
    nothing on the run and takes it from the style.
  - `trend` renders `▲`/`▼`/`–` — a glyph, not a colour, because the palette has no
    semantic success/danger slot and down is not bad for churn — with `trendValue`
    beside it in the muted text colour.
  - `format` remains unimplemented; "number format pattern" names no dialect. It now
    warns (`W_STATISTIC_FORMAT_IGNORED`) instead of vanishing.

  The two paragraphs also carried `StatisticNumber` and `StatisticDescription`,
  style ids that nothing in the codebase defined. An undefined `w:pStyle` is not an
  error in OOXML — it resolves to Normal — so the component built for KPIs rendered
  at body size and weight, and a heading plus a paragraph gave a better result than
  the purpose-built component. Both styles are now generated from the theme: the
  figure at 28pt in the heading font on the primary colour, `keepNext` so it never
  splits from its caption; the caption at 10pt in the muted text colour. A theme
  that names either id under `styles` still wins.

  Only documents that contain a statistic get the styles, so no other output moved.

- Updated dependencies [5dc65ef]
- Updated dependencies [f6476d3]
  - @json-to-office/shared@1.4.0

## 1.3.0

### Minor Changes

- 06f2f1b: Add a native `chart` component for DOCX, drawn by the `office-open` renderer.

  A real Word chart part with its own embedded workbook: recipients can restyle it
  with Word's chart tools and open its numbers with **Edit Data**, it stays crisp
  at any zoom, and it needs no export server — so unlike `highcharts` it also
  works in the browser. Props mirror the pptx `chart` component (`type`, `data`,
  `title`, `showLegend`, `chartColors`) with the flow placement `image` and
  `highcharts` already use; slide coordinates are rejected rather than ignored.

  `bubble` is not among the types: `@office-open` spells a bubble series as
  x/y/size triples rather than categories and values, and handing it the latter
  throws from inside its own bundle. It is refused by the schema and again at
  compile time.

  `docxjs` has no chart primitive at all, so it declines the new `charts`
  capability and a document using the component fails with a named capability
  error instead of losing the figure. The component is absent from that renderer's
  schema branch entirely, so editors never offer it there.

  `@office-open/docx` forwards only eight `ChartSpaceOptions` fields from a chart
  run, which leaves the chart with no `c:externalData`, no series colours and no
  axis titles — "Edit Data" fails and every series ignores the theme. Those parts
  are spliced into the package after generation, and the workbook is built here
  because nothing in `@office-open/core` writes one.

### Patch Changes

- Updated dependencies [efd9982]
  - @json-to-office/shared@1.3.0

## 1.2.0

### Minor Changes

- ad35065: Make the published PPTX schema and the PPTX validator ask for the same `props`. The generated document schema marked `props` required on every component, including `slide`, whose props are all optional — so `{ "name": "slide", "children": [...] }`, a slide that validates and renders, was flagged by every editor and agent reading that schema. In the other direction the deep validator accepted a bare `{ "name": "text" }`: `text` and `runs` are both optional fields, so an empty props object passed and a missing one passed with it, and the component that exists to draw content was allowed to carry none.

  Requiredness is now one answer per component, held in the registry and read by the schema generator and the deep walk alike: `slide` may omit `props`; every other PPTX component — the `pptx` root, `text`, `image`, `shape`, `table`, `highcharts`, `chart` — must carry it, and its absence is reported as `required_property` at that node's `/props` pointer instead of passing silently.

  **Behaviour change.** Documents that already write `props` everywhere are unaffected. Documents that omitted it on a `text` or an `image` are not: generation runs the deep validator, so those used to produce a file — a slide with nothing drawn on it — and now fail validation with a pointer to the node. That is the intended outcome for `text`, whose whole purpose is the content the key carries; `image` follows because the published schema has required `props` there since it was first generated, and reading the schema's own answer instead would have loosened that contract rather than fixed the disagreement. `image` remains half enforced: the missing key is caught, an empty `"props": {}` is not, since a sourceless image is an `IMAGE_NO_SOURCE` warning at generation rather than an error.

  Three smaller divergences on the same key close with it. `"props": null` was read as an omission by the nested walk — in both formats — while the schema typed the key as an object; it is now reported as a type error at the key it was written on. A slide's `placeholders` record accepted the whole component union, so a `slide`, or the `pptx` root, could sit in a title slot: placeholder values are narrowed to what a slide's `children` accept, in the schema and the walk together, and `jto_describe_component` now names those six components in the slot's schema instead of every component there is. And a registered plugin component may no longer omit `props`, which the published plugin branch has always required — the walk checks the key's presence and leaves its contents to the plugin layer, so the failure arrives as `required_property` at the node rather than as "expected object" from inside the plugin check.

  The generated schemas also declare `$schema` as `http://json-schema.org/draft-07/schema#`, draft-07's own `$id`. The previous `https://` spelling read as an unknown dialect, so a consumer had to rewrite the field or pass `validateSchema: false` before a stock Ajv would compile the schema at all.

  Released as a minor rather than a major deliberately: every document the validator starts rejecting was already invalid against the published JSON Schema for that component, so this brings the runtime into line with the contract it documents rather than changing that contract. The one contract that does change — `slide`'s `props` becoming optional — only accepts more.

### Patch Changes

- Updated dependencies [ad35065]
  - @json-to-office/shared@1.2.0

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

- fdf9c51: Fix the exported DOCX schema applying one renderer's rules to the other

  The exported schema's recursive component definition was named
  `ComponentDefinition` in **both** renderer branches, and the export pass keys
  `definitions` by that name with a plain overwrite — so the last branch walked,
  `office-open`, answered for both. Every position that reaches components
  through that definition (section `props.header`/`props.footer`, table
  `props.columns[].cells[].content`, `componentDefaults.section.header`) got the
  `office-open` view whatever the document's `renderer` said, in both directions:
  a `docxjs` threaded comment in a section header was rejected, and a
  `renderMode: "native"` visual under `docxjs` was accepted. Positions reached
  through a branch's own narrowed child union — a direct child of `docx` or of
  `section` — were always right, which is what made it look local: the same
  `visual` was refused in a section body and accepted in that section's header.

  The runtime validator was correct throughout (`collectDocxRendererErrors` walks
  the real document), so no bad document ever shipped; the cost was
  schema-driven editors and `jto docx validate --schema` showing the other
  renderer's diagnostics.

  The definition is now named per renderer — `ComponentDefinition_docxjs` and
  `ComponentDefinition_office-open` — and the `$ref` fix-up passes resolve a bare
  reference against whatever was actually hoisted rather than one hard-coded
  name. Anything reading `definitions.ComponentDefinition` out of the exported
  DOCX schema should use `docxComponentDefinitionName(renderer)`, newly exported
  from `@json-to-office/shared-docx`.

  The second definition roughly doubles that part of the file: pretty-printed
  `schemas/document.schema.json` goes from 8.7 MB to 12.2 MB, and Ajv's compile
  from ~3.1 s to ~4.3 s. Nesting depth — what decides whether Ajv overflows V8's
  stack — is unchanged, because the second definition sits beside the first
  rather than inside it.

  Also fixes the exported **theme** schema, which did not compile at all. The
  same fix-up pass rewrote every untyped array item into a `$ref` at the root
  definition name whether or not such a definition existed. `componentDefaults`
  is shared between the document and theme schemas, and its `section.header` and
  `section.footer` hold components — but only the document schema carries a
  component definition to point them at, so `theme.schema.json` shipped with an
  unresolvable `#/definitions/ComponentDefinition`, and Ajv refuses to compile a
  schema over one. Every theme validated against the shipped schema failed on the
  schema itself, whatever the theme said. With nothing to point at, the item now
  stays untyped. The CLI's own `--type theme` was never affected: it validates
  against TypeBox, not the exported schema.

- Updated dependencies [fdf9c51]
  - @json-to-office/shared@1.1.0

## 1.0.0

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

- Updated dependencies [39b2ced]
- Updated dependencies [a05a152]
- Updated dependencies [d145c9c]
  - @json-to-office/shared@1.0.0

## 0.38.1

### Patch Changes

- 8b73a8d: Cap the inline-SVG raster fallback by area, so a page of them cannot exhaust
  the renderer.

  `SVG_RASTER_SCALE` is applied to one edge, which says nothing about how big the
  bitmap gets: resvg renders RGBA, so a full-page SVG at 3x is 2382x3367 ≈ 8 MP ≈
  32 MB live. The annual-report templates carry two dozen page-sized SVGs, which
  took one render past 1.1 GB and had the hosted playground's container killed
  mid-request — the reader saw the proxy's HTML error page, not a document. The
  edge is now also capped so the whole bitmap stays within 1 MP, which keeps a
  full page near 120 DPI; only Word before 2016 ever draws this fallback, since
  everything newer draws the vector. Small SVGs are untouched.

  Report the failure in terms an author can act on. The playground parsed every
  generate response as JSON, so a proxy's HTML error page surfaced as
  `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`. It now reads the
  body only when it is JSON and, when it is not, names the likely cause — a
  502/503/504 says the server ran out of memory or restarted mid-request.

  Express the two `renderAs: "shape"` limits in the JSON Schema as well as in the
  deep validator. The validator only runs when a document is generated, so a
  shape missing its height was reported at Run; `if`/`then` puts the same rule
  where the editor can underline it while it is being typed.

## 0.38.0

### Minor Changes

- 10d3b4f: Reject the two `text-box` `renderAs: "shape"` requests a shape can never honour
  at validation instead of quietly rendering a table.

  A shape carries an absolute size and has no autofit, and its outline carries no
  dash pattern — so a shape without both `width` and `height`, or with a
  `dashed`/`dotted`/`double` border, could only ever come back as the default
  one-cell table. That downgrade was reported with a `console.warn`, which is
  invisible in an editor that shows only the rendered result: the author asked for
  a shape, got a table, and was told nothing. Both cases are now validation errors
  naming the two ways out — fix the prop, or write `renderAs: "table"`, which
  auto-fits and draws every border style.

  The third fallback stays at render time: content that renders as a table rather
  than a paragraph (a nested `columns`) depends on what the children produce, not
  on the props, so no static check can see it coming.

  Documents relying on either fallback now fail validation.

## 0.37.0

### Minor Changes

- 7010348: Apply `heading.props.numbering`, which the schema has always accepted and the
  renderer always ignored. `true` binds the heading to one shared multilevel
  definition — 1., 1.1., 1.1.1., with each level linked to its `Heading1`–`Heading6`
  style — so Word renders the number and keeps it right when sections move. Turn
  it on document-wide through `componentDefaults.heading.numbering`; `false` opts
  a single heading out. A numbered heading's number also joins its cached TOC
  entry, which is what keeps the cached copy and Word's own refresh in agreement.

  Add `[@id]` cross-references to numbered headings and list items, alongside the
  prerequisite per-item `id` on `list` items (which also makes an item an
  internal-link target). `[@id]` writes a hyperlinked Word `REF` field carrying the
  number as a cached value, so the PDF path — headless LibreOffice, which never
  updates fields — shows it too; `:no_context`, `:full_context` and `:none` select
  the other switches. A reference to an unknown id renders as literal text with a
  warning rather than as Word's "Error! Reference source not found".

  Add `text-box` `renderAs: 'shape'`, which emits a native Word text box (a WPS
  DrawingML shape) instead of the default borderless one-cell table: real wrap
  modes and z-order, at the cost of autofit, per-side borders and lazily-resolved
  percentage sizes. `'table'` remains the default and is unchanged. Shape mode
  falls back to the table rendering, with a warning, for content a shape cannot
  hold (a nested `columns`) or a missing `width`/`height`.

## 0.35.0

### Minor Changes

- 30d01dd: Make custom fonts work end to end, especially in hosted playgrounds.

  `props.fontRegistry` and a theme-level `fontRegistry` now actually resolve
  fonts. The field was documented in the schema and in the guide, but nothing
  read it: validation and `FontRegistry` saw only `options.fonts.extraEntries`,
  so a correctly declared non-safe family still warned `FONT_UNRESOLVED` and
  previews fell back to a host font. Precedence is theme < document < runtime. A
  registry is treated as a declaration rather than a set of references, so its
  entries no longer self-satisfy validation and `substitute` mode no longer
  renames a registration onto a SAFE_FONTS name.

  Font warnings now reach the caller. They were collected in core and then
  dropped at the `FormatAdapter` seam, because `emitGenerationWarnings` routes to
  a diagnostics sink that is a no-op outside an interactive CLI task. Generation
  warnings are also cached alongside the buffer, so they survive a repeat render
  of the same document. `jto pptx generate` previously printed no core warnings
  at all; it now does.

  The playground gained a **Custom** font tab: upload a TTF/OTF, or embed any
  Google family through the materialize endpoint. Both become self-contained
  `kind: "data"` registry entries, so the font travels with the JSON. The fast
  in-browser preview now synthesizes an `@font-face` block from the registry,
  including rules for the synthetic sub-family names that intermediate weights
  are written as, so a `fontWeight: 300` run no longer renders as Regular.

  Docx `visual` components are rasterized to PNG by an out-of-process
  LibreOffice, which previously received no font bytes and so rendered every
  custom family in a fallback. Resolved fonts are now forwarded to the
  rasterizer and staged around its `soffice` launch, and the rasterizer's
  content-addressed cache key absorbs a font digest — without that, a shared
  render server would serve one document's fontless PNG to another.

  Also: Geist, Geist Mono, Space Grotesk and Archivo joined the bundled Google
  catalog, and the shipped templates stopped hand-authoring synthesized family
  names like `"Geist Light"` — a shape the renderer emits, never one it accepts.

  **Behaviour change:** generating a document that contains a `visual` now
  materializes fonts (including Google Fonts network fetches) even with no
  preview listener attached, because the rasterizer needs real font files.
  Documents without a `visual` are unaffected.

  **Deploy ordering:** ship `jto-render-server` before the playground. Both
  rasterize schemas are `additionalProperties: false`, so a `fonts`-bearing body
  reaches an old server as a 400 rather than being ignored. The batch path
  retries once without fonts, but ordering avoids the wasted round trip.

  PPTX chart labels and table defaults can now carry a font weight. The five
  chart font-face props (`titleFontFace`, `legendFontFace`, `dataLabelFontFace`,
  `catAxisLabelFontFace`, `valAxisLabelFontFace`) each gained a `*FontWeight`
  companion, and `TablePropsSchema` gained a table-level `fontWeight` next to its
  table-level `fontFace`. Both run through the same `synthesizeFamilyName` seam a
  run-level `fontFace`/`fontWeight` pair does, so `{ dataLabelFontFace: "Inter",
dataLabelFontWeight: 300 }` renders as the `Inter Light` face. Previously the
  only weight-ish companion in the chart schema was the boolean
  `dataLabelFontBold`, and tables had a weight per cell but none at table level —
  so nine sites across the shipped decks rendered Regular where the design said
  Light or Medium. Those weights are restored. The legend is the one slot
  PowerPoint gives no bold toggle: `legendFontWeight: 700` renders Regular and
  emits a new `CHART_FONT_WEIGHT_DROPPED` warning.

  **Rasterizer font-cache keys change.** `fontsDigest` now hashes the decoded
  font bytes rather than the base64 text, matching its own documented
  content-addressed contract — three spellings of the same bytes (padded,
  unpadded, newline-wrapped) previously staged identical fonts under three keys.
  Existing font-bearing entries in the rasterizer's disk cache become unreachable
  orphans; fontless entries keep byte-identical keys and are unaffected.

  **`/rasterize` now rejects malformed font data.** `RasterizeFontFaceSchema.data`
  is held to a strict base64 pattern instead of relying on `Buffer.from`, which
  silently tolerates whitespace, `data:` prefixes and invalid characters and so
  let garbage reach LibreOffice. Third-party clients sending MIME-wrapped or
  `data:`-prefixed base64 now get a 400; in-repo producers are unaffected, and
  the docx side already retries without fonts when a server 400s. The route also
  honours the configured body limit instead of a hardcoded 32 MiB, clamped to a
  64 MiB ceiling.

  **WOFF/WOFF2 faces are no longer forwarded to the rasterizer.** Every stager
  renames a face via `rewriteFontFamilyName`, which returns non-sfnt input
  unchanged — so a web font was either unparseable or indexed under the wrong
  family, and rendered as a silent fallback either way. Only `ttf`/`otf` are sent
  now, via an allowlist so a newly added format stays excluded until a stager
  supports it.

  A face the rasterizer's stagers cannot register (WOFF/WOFF2) now produces a
  `FONT_FORMAT_NOT_RASTERIZABLE` generation warning instead of being dropped
  silently. The drop itself is correct — those formats never rendered — but a
  visual falling back to a system face without saying so is the exact silent
  substitution this work exists to eliminate.

### Patch Changes

- Updated dependencies [30d01dd]
  - @json-to-office/shared@0.35.0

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

- 912f1b7: Add comment threads: replies and resolved state.

  A `comment` now accepts `replies` (in order) and `resolved`. Every comment in a
  thread anchors over the same range — how Word groups them in the review pane —
  and thread parentage is derived rather than authored: the renderer allocates the
  ids, sets each reply's parent, and lets docx write
  `word/commentsExtended.xml` with the `w15:paraIdParent` links and `w15:done`
  flags.

  Word threads are one level deep, so a reply carries the comment fields without
  threading of its own.

  One docx limitation is surfaced rather than swallowed: the resolved flag lives
  in `commentsExtended.xml`, which docx writes only when the document contains at
  least one reply. Setting `resolved` on a comment with no replies anywhere warns
  that the flag will not survive.

  Needs docx 9.7.1 — none of the threading machinery exists in 9.5.1.

- ea6b6af: Add Word review comments (single, unthreaded).

  `heading`, `paragraph`, `list` and table cells (header and body) accept a
  `comment` prop — `{ text, author?, initials?, date? }`. The commented runs are
  wrapped in a `w:commentRangeStart` / `w:commentRangeEnd` pair followed by a
  `w:commentReference` run, with the body written to `word/comments.xml`. A
  list-level comment spans the whole list: the range opens on the first rendered
  item and closes on the last.

  Comment ids come from their own registry — a separate OOXML namespace from the
  `w:ins`/`w:del` ids, but the same per-render async-local scoping, so concurrent
  generations cannot interleave counters. Author and date default to stable
  values so identical input still produces identical bytes.

  Supporting changes:

  - `componentDefaults` now rejects `comment` as well as `revision`. Both come
    from one exported `PER_INSTANCE_PROPS` list, and the regression test is driven
    by that list so a future per-instance prop cannot be forgotten.
  - New `'comment-ids'` cache-bypass reason (`ComponentBypassReason`), so a
    commented component is never served from the cross-document cache.
  - The document differ no longer reports a changed `comment` as an untracked
    formatting change.
  - Dropped the vestigial `includeComments` request flag: comments are authored on
    the components that carry them, so a request-level toggle has nothing to mean.
    The options object stays open, so existing callers are unaffected.

- 234a97e: Add endnotes.

  A `paragraph` now accepts `endnotes` alongside `footnotes`, with the same
  `[{ id, text }]` shape and the same `[^id]` markers. The two differ only in
  where Word puts the body: the foot of the page, or the end of the document.

  - An id resolves against `footnotes` first, then `endnotes`. Declaring the same
    id in both warns and uses the footnote, so the result does not depend on prop
    order.
  - Footnotes and endnotes number independently — they are separate OOXML parts —
    and both are emitted only when a marker actually resolves to them.
  - Endnote text picks up the theme's `normal` style two points smaller, through
    Word's built-in `EndnoteText` / `EndnoteReference` styles.

  The note schema and resolver are shared rather than duplicated:
  `schemas/components/footnote.ts` becomes `note.ts` (exporting `NoteSchema`,
  `FootnotesSchema`, `EndnotesSchema`) and `footnoteResolver.ts` becomes
  `noteResolver.ts`. `endnotes` joins the per-instance props excluded from
  `componentDefaults`.

  Needs docx 9.7.1: `IPropertiesOptions.endnotes` does not exist in 9.5.1.

- 34fdb52: Add footnotes.

  A footnote is authored in two halves: an inline `[^id]` marker in a
  `paragraph`'s text and the body declared on the same paragraph via a new
  `footnotes` prop (`[{ id, text }]`). The marker renders as a
  `w:footnoteReference` and the body lands in `word/footnotes.xml`, so Word
  numbers the notes and places them at the foot of the page.

  - `[^id]` is only syntax where footnotes are declared, so existing documents —
    including prose containing regex character classes like `[^a-z]+` — are
    untouched.
  - Numbering follows reference order; a body no marker resolves to is not
    emitted and is reported. A repeated marker reuses the same note.
  - Markers resolve at the leaf of the text parser, so `**bold[^n]**` keeps its
    emphasis and a marker beside a link still works. They are not recognised in
    text that also carries `{PLACEHOLDER}` substitutions, which now warns instead
    of failing silently.
  - Footnote ids come from a per-render async-local registry, so concurrent
    generations cannot cross-reference each other's bodies.

  `createWordStyles` now always emits the `default` styles key rather than only
  when a document language is set, and fills in the `footnoteText` /
  `footnoteReference` hooks from the theme's `normal` style two points smaller —
  otherwise notes would render in Word's default font rather than the document's.

- 5ea33ff: Add per-level marker styling to lists.

  A list level now accepts a `font` (`family`, `size`, `color`, `bold`, `italic`,
  `underline`) that maps to the numbering level's own run properties, so the
  number or bullet glyph can carry a font, size, weight or colour independent of
  the list text. `color` accepts a hex value or a theme colour token like every
  other colour in the schema. This was the one thing about list markers that was
  previously inexpressible: numbering only ever emitted paragraph indentation.

  Levels without a `font` emit exactly the XML they did before.

- 51f958a: Add table row insert/delete and cell text revisions, and teach the differ to
  diff tables row by row.

  **Authoring.** The table model is column-major, so anything belonging to a whole
  row lives in a new row-parallel `props.rows` array indexed like
  `columns[].cells`: `{ revision?, cantSplit?, tableHeader? }`. A row `revision`
  is structural (`{ type: 'insert' | 'delete', author?, date? }`) — the existing
  `Revision` shape cannot express it, since it requires text segments. Cells now
  also accept a `revision` of their own, so a plain string cell can carry tracked
  changes without being wrapped in a paragraph.

  Marking a row deleted emits both halves Word needs: `w:trPr/w:del` **and** every
  cell's runs and closing paragraph mark marked deleted. Without the second half,
  accepting the change leaves an empty row behind instead of removing it. An
  inserted row is marked symmetrically.

  **Differ.** `diffDocuments` no longer treats a column-based table as opaque. It
  builds a row-major view, aligns rows on their markdown-stripped cell texts, and
  pairs unmatched runs — so a rewritten row becomes cell-level word changes rather
  than a delete plus an insert. A deleted table is kept in the redline with every
  row marked deleted rather than being dropped. Column-count changes, header-row
  changes and the legacy `{ headers, rows }` shape stay on the block-replace path
  and are reported in `summary.untracked`.

  **Not included**, and reported as untracked: cell merging (the schema has no
  merge state for a revision to describe) and the `*PrChange` family, which would
  require the differ to synthesise a fully-resolved old-version options object.

  `rows` is excluded from `componentDefaults.table`: `Type.Partial` is shallow and
  `rows` is optional on a table, so a theme could otherwise mark the same row of
  every table inserted or deleted. `columns` is deliberately left alone — theme
  defaults replace arrays wholesale rather than merging them element-wise, and
  `columns` is required on every table, so a theme's `columns` (and any comment or
  revision inside it) can never reach one.

- baf0fc8: Add `between` to the theme border schema.

  A style's `borders` now accepts `between` alongside `top`/`bottom`/`left`/
  `right`, mapping to OOXML `w:between` — the rule Word draws between consecutive
  paragraphs that share the border set, in place of their adjoining bottom and top
  edges. Same shape as the per-side definitions, including theme colour tokens.

  This is the theme border schema only; the paragraph component has no `border`
  prop and this does not add one.

  Needs docx 9.7.1: `IBordersOptions.between` does not exist in 9.5.1.

- ed9ba39: Write TOC fields with their entries already cached, so a headless PDF renders a
  real table of contents.

  `updateFields: true` asks Word to repopulate every TOC on open, and Word
  obliges — but headless LibreOffice does not, so a TOC field with no cached
  content exported as just the word "Contents". The rasterizer path goes through
  soffice, so this was the case that bit.

  A new pre-pass collects the entries before rendering and `renderTocComponent`
  passes them to docx as `cachedEntries`. The collector walks the layout the way
  the renderer does:

  - headings, including those nested in a `text-box`;
  - paragraphs whose `themeStyle` a TOC maps through `props.styles` — Word
    includes those via the `\t` switch, so a heading-only pass would have made the
    cached entries disagree with Word's own refresh;
  - never headers or footers (a heading there renders as nothing);
  - disabled subtrees pruned.

  Entries are filtered per TOC by depth range, style mapping and — for a
  section-scoped TOC — the section bookmark. Titles have their markdown
  decorators stripped the same way `createHeading` does. Page numbers and entry
  hyperlinks are deliberately omitted: nothing in generation paginates, and Word
  fills real numbers in on refresh.

  Existing TOC-bearing documents change from a two-empty-paragraph field block to
  N styled entries.

### Patch Changes

- 4bfe683: Reject `revision` together with `footnotes`/`endnotes` on a paragraph.

  Tracked-change text renders from its segments as literal runs, so a `[^id]`
  marker inside them never resolves and the declared note body was dropped. The
  combination is not merely unimplemented — it is not expressible: docx's
  `InsertedTextRun` and `DeletedTextRun` each wrap exactly one `TextRun` built
  from their own options, so there is no way to place a footnote reference inside
  `w:ins`/`w:del` without reaching past the library's public API.

  Warning about it was not enough, since the schema still advertised a
  combination the renderer could not honour. It is now a validation error, added
  as a semantic rule (`collectNoteRevisionConflicts`) alongside the existing
  image-source and indent mutual-exclusivity walks, so the exported JSON Schema
  gains no conditional and editor completions are unchanged. The renderer keeps
  its warning for callers that disable validation.

  `diffDocuments` no longer emits the pair either: a paragraph it marks as a
  tracked change has its notes stripped and reported in `summary.untracked`.
  Without that, redlining a document whose paragraphs carry footnotes would
  produce a redline that fails the new validation — the notes could never have
  survived it anyway.

  The same rule covers a table cell whose own `revision` drives the runs of a
  paragraph inside it, and the table differ now keeps a component cell a
  component — it previously replaced the content with a bare string when it
  revised the cell, silently discarding the paragraph's font and other props.

- bae9e20: Review follow-ups on the docx issue batch:

  - **Comments survive two paths that dropped them.** A comment on a paragraph
    whose text is markdown list syntax reached `createList` without it, and a
    comment on a table cell with no content was lost to the empty-cell early
    return. Both now anchor — the empty cell as a zero-length range plus its
    reference, which is what Word writes for a comment on an empty selection.
    Footnotes and endnotes now resolve on the markdown-list path too.
  - **Notes alongside `revision` are announced, not swallowed.** Tracked-change
    text renders literally, so a `[^id]` marker inside it cannot resolve; the
    combination now warns and names the notes that will be dropped.
  - **Duplicate note ids resolve first-declaration-wins**, within one array as
    well as across `footnotes` and `endnotes`, and warn. Previously a duplicate
    inside one array silently replaced the earlier body.
  - **Cached TOC entries match a style mapping written either way.** `themeStyle`
    carries the theme key while `toc.styles[].styleId` may name the Word display
    name the `\t` switch needs; both forms are now indexed and looked up, so the
    cached entries no longer omit a row Word adds on refresh.
  - **The table differ keeps authored row properties.** `cantSplit`,
    `tableHeader` and the rest travelled by index, which the diff invalidates by
    reinserting deleted rows; they now travel with their row and the diff's
    revision mark merges on top.
  - **The table differ reports markdown-only edits**, matching the paragraph and
    list paths: a cell whose raw text changed but whose rendered text did not, and
    markdown flattened inside a revised cell, are both surfaced in
    `summary.untracked` instead of passing silently.
  - **`includeComments` is restored as a deprecated no-op** rather than deleted.
    It never did anything, but `GenerateDocumentRequest` is a published type and
    removing the field narrowed it under callers that still pass it.
  - Fixed the cross-process determinism test on Windows: it resolved the
    `node_modules/.bin/tsx` shell shim, which exists but cannot be spawned there,
    and embedded a bare Windows path as an ESM specifier.

## 0.33.0

### Patch Changes

- 2ae9268: Exported component unions are now canonical if/then discriminated unions —
  fixing both component-name autocomplete and union diagnostics.

  Monaco / VS Code resolve a partially-typed node against a flat `anyOf` by
  keeping the single best-matching branch. While typing `{ "name": | }`, every
  branch requiring `props` failed validation, so its name never reached
  autocomplete (a section's children suggested only `image`, `text-box`, `toc`),
  and diagnostics reported one arbitrary branch's complaints — `Missing property
"props"` plus `Value must be "heading"` — instead of the real problem.

  `restructureNameDiscriminatedUnions` (new export from `@json-to-office/shared`,
  applied inside both `convertToJsonSchema` implementations, JSON-Schema export
  only — runtime TypeBox validation is untouched) rewrites each
  name-discriminated union into `properties.name` (the discriminator enum, with
  per-component descriptions) plus `allOf[].if/then` dispatch. The accepted
  document set is exactly the same — verified by parity tests and ajv over all
  shipped templates — but editors now behave deterministically:

  - completing `name` offers every legal component, with its description
  - an empty component reports only `Missing property "name"`
  - an empty or wrong name reports only `Value is not accepted. Valid values: …`
  - a valid name activates exactly its branch for keys, props and errors

  `unionBranches` (also exported) iterates branch objects shape-agnostically for
  consumers that post-process them. Standard component branches additionally
  carry their registry `description`. Versioned plugin branches stay grouped in
  a small `anyOf` inside their `then`.

  Plugin toggles also round-trip exactly: the playground sends its selection as
  an explicit `plugins=` query (empty means "no plugins") and the discovery
  endpoint honors it, instead of treating an empty selection as "all registered
  plugins". Only a missing param still falls back to everything.

- Updated dependencies [2ae9268]
  - @json-to-office/shared@0.33.0

## 0.32.0

### Minor Changes

- b2b0bd3: BREAKING (DOCX): `section` no longer accepts `title`/`level` props. They
  conflated naming with content — a section title silently synthesized a
  heading component at the top of the section (and bent TOC scoping and
  pageBreak handling around it).

  Sections now take `meta.title` instead: a pure authoring label, never
  rendered, shown by editors and outlines (the playground sidebar uses it as
  the section's outline label). For a visible title, add an explicit `heading`
  child — what the synthesized heading was doing anyway, now stated in the
  document.

  Migration: `"props": { "title": "X", "level": 2 }` becomes
  `"props": { "meta": { "title": "X" } }` plus, if the rendered heading was
  wanted, a `{ "name": "heading", "props": { "text": "X", "level": 2 } }`
  first child. Section-scoped TOCs still work via section bookmarks; they no
  longer skip a synthesized title level. No stock template or example used
  `title`.

## 0.31.1

### Patch Changes

- 3dac998: Export `props` as optional for components that do not require it.

  Every component variant in the generated JSON Schema listed `props` in
  `required`, including `section`, `toc`, `image` and `text-box`, whose props
  carry no required field. The runtime disagrees: it treats an omitted `props` as
  `{}` and lets the props schema decide. Schema-driven editors trusted the export
  and reddened documents that build — the playground reported 23 errors on the
  shipped `tech-report` template, one per propless `section`. The root `docx` node
  already carried this fix locally; it now applies to every component.

  Root `children` moves into the schema as a required field. It was enforced only
  by the deep validator, which runs on the fallback path taken when the TypeBox
  check has already failed — so it fired only as a side effect of `props` being
  required. CI now validates the stock playground templates against the generated
  schemas, which is what would have caught the drift: the previous step only
  checked two examples that write `props` on every node.

## 0.29.0

### Patch Changes

- Updated dependencies [b536bb6]
  - @json-to-office/shared@0.29.0

## 0.28.0

### Patch Changes

- Updated dependencies [a033a8b]
  - @json-to-office/shared@0.28.0

## 0.25.0

### Minor Changes

- 96c30b3: Capabilities needed to reproduce professionally designed Office templates.

  **PPTX** — `text.runs[]` for per-run styling and `lineSpacingMultiple` for
  percent line spacing; `shape.fill.gradient` (linear/radial) and
  `shape.fill.pattern` (OOXML preset hatches), both injected into slide XML at
  package time since pptxgenjs exposes neither; `shape.angleRange` for
  arc/pie/blockArc/chord plus `flipH`/`flipV`; chart passthrough for
  `dataBorder`, grid lines, axis label fonts and sizes, axis line visibility,
  marker size and bar overlap.

  **DOCX** — paragraph/heading `indent`; paragraph `tabStops` with leaders and
  literal tab runs; `font.scale` for glyph width; `font.size` now accepts up to
  120pt for display typography; and root `props.themeOverrides`, a partial theme
  deep-merged over the named theme so palette tokens, font roles and named styles
  can be defined in-document rather than in an external theme file. `boldColor`
  resolves theme tokens like every other color prop.

  DOCX also gains a single shared generation prologue, so the plain and
  plugin-aware entry points can no longer disagree about theme resolution.

### Patch Changes

- 2801ec4: Fix the playground JSON editor having no schema bound to its models: the
  editor now builds a model URI carrying the format's double extension so it
  matches the schema's `fileMatch`, restoring schema-driven completions,
  validation and hovers. Root `children` in the exported document schema also
  now accepts `section` plus everything a section accepts, matching what the
  validator and generator have always taken.
- Updated dependencies [96c30b3]
  - @json-to-office/shared@0.25.0

## 0.24.0

### Minor Changes

- 5e6f5df: Say "component" everywhere; drop the last traces of the old `modules` format.

  The JSON tree has one node kind — `{ name, props, children? }` — in two
  flavours, base and custom. But an earlier format nested `modules` inside
  `modules`, and its vocabulary outlived it. The README and the architecture guide
  both opened by describing documents as "a tree of **modules**, each module
  containing base components", a hierarchy that no longer exists and that the code
  sample directly beneath contradicted. Schema descriptions called section
  header/footer arrays "modules", and a validation hint told authors to check
  their "module type" — a phrase they would find nowhere in the schema. All of
  these now say component, matching what the validator actually reports.

  Two dead things went with it. `DOC_LINKS` is **removed** from the
  `@json-to-office/shared-docx` public surface: it was consumed nowhere, and all
  three of its URLs pointed at a `json-to-docx.com` docs domain the project no
  longer uses. `core-docx`'s `examples/test-spacing-debug.ts` is deleted — it was
  written in the superseded `type`/`config`/`modules` shape, so it could not
  render against the current parser, yet still compiled as part of the package.

  The error-message change is behavioural, not just cosmetic: the generic
  union catch-all detector in both deep validators matched
  `/invalid (component|module) configurations?/`, and the union-array hint
  branched on `path?.includes('modules')`. No message producer has emitted
  "module" for some time and no path segment is named `modules`, so both branches
  were unreachable; they now match only what is actually emitted.

## 0.23.0

### Minor Changes

- cd2f5f4: fix: gate every shipped JSON asset on the schema, and stop themes failing silently

  CI validated `examples/` and nothing else, so anything outside it drifted unchecked: all five bundled DOCX themes had shipped `componentDefaults.table` props the schema rejects (fixed by hand in the previous release, with nothing to stop it recurring), and the playground's "new theme" scaffold was born with 28 validation errors. This adds the missing gate and removes the fallbacks that hid the failures.

  **`pnpm validate:assets` validates every shipped asset, and CI runs it.** Every `*.docx.json`, `*.pptx.json`, `*.docx.theme.json` and `*.pptx.theme.json` under `packages/` and `examples/` — bundled themes, document templates, playground decks — plus every full document sample in `docs/**/*.md`. Docs snippets that are deliberately invalid opt out with `<!-- jto-validate: skip -- reason -->` on the line above the fence; a theme snippet opts in with `<!-- jto-validate: docx-theme -->`. Skipped samples are listed in the output rather than passing quietly.

  **`createMinimalTheme()` moved to `@json-to-office/shared-docx` and is now schema-valid.** It sat next to the parser in `core-docx` and emitted colours without the `#` prefix that `HexColorSchema` requires, so the one helper meant to produce a valid starting theme produced an invalid one. It now lives beside `ThemeConfigSchema`, returns `Static<typeof ThemeConfigSchema>` so a new required property breaks the build, and takes an optional name: `createMinimalTheme('house-style')` sets both `name` and a title-cased `displayName`. `core-docx` re-exports it, so `import { createMinimalTheme } from '@json-to-office/core-docx'` is unchanged.

  **The playground scaffolds new DOCX themes from it.** Creating a theme used to write a hardcoded literal with 5 colours, 2 font roles and no metadata — 28 errors the moment the editor opened it. New themes are now valid on creation. PPTX scaffolding is unchanged; it already matched its schema.

  **A failed template copy no longer falls back to the scaffold.** If `/api/discovery/…/content` failed or had not resolved, the create dialog wrote the default scaffold with only a `console.error`, producing a file named after the template you picked and containing none of it. It now reports the failure and leaves the dialog open. Switching templates also clears the previous one's content, so submitting mid-fetch can no longer write the theme you just navigated away from.

  **`apex` and `devportal` are statically imported like the other three themes.** They existed only via a filesystem scan of `dist/`, so which themes were available depended on build state: a stale `dist` served the old broken copies, and a missing one degraded to `minimal` without a word. The scan remains for genuinely external themes, but now validates before registering instead of trusting whatever it reads.

  **An unresolvable theme name warns instead of silently rendering as `minimal`.** `props.theme` is an unconstrained string and unknown names fell back to `minimal` with no signal — a typo, or a `--theme-path` file whose internal `name` differs from its filename, produced a plausible document in the wrong theme. Generation now emits a `theme_not_found` warning naming what was requested and what is available, and the CLI prints it. The fallback itself is unchanged: a bad name still renders rather than failing. `validateTheme` also stops casting unregistered theme names straight through, and rejects them with the list of valid names.

  The CLI now forwards structured generation warnings from the DOCX pipeline to the terminal generally, not just this one — they were collected and dropped before.

## 0.22.0

### Minor Changes

- e311268: feat(themes): one chart palette vocabulary for DOCX and PPTX

  The default chart palette was declared twice with two different token lists: PPTX resolved `primary, secondary, accent, accent4, accent5, accent6`, while the DOCX `highcharts` component resolved only `primary, secondary, accent` — and the DOCX theme schema had no way to spell the other three, so a document could not reach them even deliberately.

  - `DEFAULT_CHART_THEME_COLORS` moves to `@json-to-office/shared` and is exported from its root. `@json-to-office/core-pptx`'s `utils/color` re-exports it, so every PPTX call site keeps importing colours from the module it already used.
  - The DOCX `ThemeConfigSchema` gains optional `accent4`, `accent5`, and `accent6`, named to match the PPTX theme. The schema is strictly more permissive: a theme JSON carrying those keys used to be rejected at load and is now accepted, and every theme that validated before still validates.
  - The DOCX `highcharts` component resolves all six tokens, in the same order PPTX does. A theme that fills every slot with a hex value now produces the same palette in a document and in a deck, letter case included.
  - **Both** chart palettes resolve each token through the theme's own recursive name resolution instead of prefixing a `#` to the raw value. `"accent4": "primary"` used to post the literal string `"#primary"` to the export server and now posts the colour `primary` holds; a value that resolves to nothing (a typo'd token name, or a reference cycle) is skipped instead of being handed to the renderer verbatim. A token whose value is literal hex — every bundled theme and the overwhelming majority of custom ones — produces a byte-identical payload, original letter case included.

    On the PPTX side this was the same defect with a worse symptom: `"accent4": "primary"` reached pptxgenjs as the literal token name, which it answered by painting the series **black** and logging to the console while the generation `warnings` array stayed empty and the exit code stayed 0. Both the native `chart` and the `highcharts` paths were affected. A PPTX theme colour that is defined but resolves to nothing now raises an `UNKNOWN_COLOR` warning and falls back to `primary` instead of being passed through unvalidated — and because that lives in `resolveColor`, it applies to **every** PPTX colour prop (text, shape, table, image, template), not only charts. Callers counting warnings on a broken theme will see one more; nothing changes for a theme whose colours are all literal hex, which is every bundled PPTX theme.

    Note the asymmetry in what the two schemas will even accept: a DOCX theme colour may be `#RRGGBB` or another colour's name, while a PPTX theme colour must be strict hex, so a PPTX reference chain only arrives through a theme the schema never validates — a `customThemes` object, a `--theme-path` file (parsed as plain JSON), or an inline `props.theme` in a run that never calls the validator. Those are exactly the paths where the black series showed up.

    When _no_ token resolves — a hand-written theme whose colours are all CSS names, say — the native `chart` now leaves `chartColors` unset instead of passing an empty array. pptxgenjs indexes `chartColors[i % 0]`, gets `undefined`, and paints every series black without warning; omitting the option hands it its own default palette. The `highcharts` paths already guarded this.

    One deliberate divergence: a reference cycle is "unresolvable" on the PPTX side (dropped from the implicit palette, `UNKNOWN_COLOR` when named explicitly), because `chainToHex` carries a `seen` guard. DOCX's `resolveColor` has no cycle guard; the chart palette catches the resulting stack overflow and drops the slot, but naming a cycled token from an ordinary colour prop still blows the stack.

  **Charts recolour only where a theme actually defines the new tokens.** The five bundled DOCX themes define none, so their charts keep the three-colour palette they had. A theme handed to the library as an object — through `customThemes`, or the `theme` option on `createDocumentGenerator` — that already carried `accent4`–`accent6` bypassed schema validation and was silently ignored by DOCX charts; those charts now pick the extra colours up. Explicit `options.colors` still wins everywhere.

  **Both formats now treat a slot the theme leaves unset the same way: they skip it.** The implicit palette is only as long as the theme has tokens defined, no warning is emitted, and the chart library reuses the shorter list. Skipping compacts rather than leaving a gap — a theme with `accent5` but no `accent4` yields `[primary, secondary, accent, accent5]`, so `accent5` paints the fourth series. An explicit palette is unaffected: a `highcharts` `options.colors` is still forwarded untouched in both formats, and a PPTX `chartColors` entry naming an unset token still resolves to `primary` with a `THEME_COLOR_FALLBACK` warning, because naming a token you never defined is an authoring error rather than a partially filled theme.

  That unification is the PPTX-side behaviour change: a PPTX theme leaving `accent4`–`accent6` unset used to get a six-entry palette with `primary` repeated in slots 4–6, plus three `THEME_COLOR_FALLBACK` warnings per chart. It now gets a shorter palette and no warnings, so series 4+ cycle the theme's colours instead of all painting `primary`. All three bundled PPTX themes fill every slot, so decks on a bundled theme are unchanged; custom PPTX themes with holes will see charts recolour and pipeline warning counts drop. DOCX already skipped and is unchanged in this respect.

  `resolveColor`, `isValidColorName` and `getAvailableColorNames` in core-docx also stopped keying off `in`: an optional colour slot that is present but `undefined` counts as unset everywhere. `resolveColor` raises the same strict `Invalid color value` error as for an absent slot rather than a `TypeError`, `isValidColorName` returns `false` for that slot, and `getAvailableColorNames` omits it.

- e311268: feat(docx): write `props.metadata` into the document properties

  `metadata` was accepted, validated, and then dropped: `new Document({…})` was constructed without any core properties, so nothing the author wrote reached the `.docx`. Word showed an empty Properties panel and the fields were invisible to search and DMS indexing.

  The generated package now carries them: `title`, `subtitle` → `dc:subject`, `description`, `author` → `dc:creator` and `cp:lastModifiedBy`, `tags` → `cp:keywords`, and `company` plus `version` as `Company` / `Version` entries in `docProps/custom.xml` (Word has no core-property slot for either). Documents that set `metadata` therefore produce different bytes than before, and generation stays deterministic.

  **`metadata.created` and `metadata.modified` are removed from the schema.** They could not be honoured: docx stamps `dcterms:created` / `dcterms:modified` with the wall clock and exposes no override, so the values were silently discarded on every build. Because `metadata` is `additionalProperties: false`, a document that still sets them now fails validation with `Document validation failed` instead of being accepted and ignored — the rendered bytes are identical either way. Delete the two keys; set the package timestamps through the `generatedAt` generation option, which is what controls them. `validation.allowUnknownFields: true` strips them if you need a stopgap.

  `metadata.date` is unaffected: it drives `{DATE}` / `{DATETIME}` placeholder resolution, not the package timestamps. The schema descriptions now say where each field lands.

- e311268: fix(docx): stop the schema promising things the renderer does not do

  **`text-box` `style.shading.fill` is now typed as a colour.** It was a bare `Type.String()`, but the value goes to `resolveColor`, which accepts `#RRGGBB` or a theme colour name and throws on everything else. Malformed fills therefore passed validation and blew up mid-render. `fill` now shares `HexColorSchema` with the border colours next to it, so those values are rejected up front — by `jto docx validate` and in the playground — instead of at generation time. Nothing that used to render stops rendering: `resolveColor` never accepted the newly rejected shapes (`rgb(…)`, `#abc`, digit-leading bare hex like `0F0FDF`) in the first place. If a document of yours starts failing validation here, it was already failing to generate.

  **`toc` `numberingStyle` is documented as the no-op it is.** Word's table-of-contents field carries no numbering switch — entries inherit numbering from the heading styles they point at — so the renderer has never been able to apply this prop. It stays in the schema for compatibility, its description now says so, and setting it logs a warning during generation rather than being silently swallowed. Remove it from your documents; control TOC numbering through the heading styles instead.

  `resolveColor` also accepts a bare 6-digit hex (`F0FDF4`). The shared colour pattern admits a letter-leading bare hex through its theme-name branch, so that shape used to validate and then throw mid-render; table cells and the chart palette already special-cased it. No theme colour name is six hex characters, so there is no ambiguity. `isValidColorName` / `getAvailableColorNames` now follow the reference chain too, so a token aliased to an unset slot is no longer reported as usable.

### Patch Changes

- e311268: fix(docx): repeat table headers by default, and resolve cell colours through the theme

  Two table fixes that change how already-shipped documents render.

  **Header rows now repeat across page breaks.** `repeatHeaderOnPageBreak` has carried `default: true` in the exported JSON Schema since it was introduced, but `createTable` forwarded the raw prop to docx, so an omitted value meant "do not repeat" — the schema and the renderer disagreed. Any table that spans a page break and never set the prop explicitly will now show its header row at the top of each page. Set `"repeatHeaderOnPageBreak": false` on the table to keep the old rendering. The prop description (which said "Defaults to false") now matches the schema.

  **Cell `color` / `backgroundColor` accept theme colour names.** Both were handed to docx verbatim, so only a 6-digit hex (with or without `#`) and `"auto"` ever produced a file: a theme colour name such as `"primary"`, a CSS keyword, or a typo aborted generation with docx's internal `Invalid hex value 'x'. Expected 6 digit hex value`. They now resolve the same way paragraph and heading colours do — theme colour name or `#RRGGBB` — with bare 6-digit hex and `"auto"` still accepted. Bare hex is normalised to uppercase on the way through, as `#RRGGBB` values already were, so a cell written `"backgroundColor": "abc123"` now reaches docx as `ABC123`. An unresolvable value still stops generation, but with a message that names the offending prop and lists what it accepts.

  `"transparent"` is a `backgroundColor`-only sentinel (it is consumed at the shading site and has no `w:color` meaning). On `backgroundColor` it behaves as before; on `color` it used to abort generation inside docx and is now ignored, with a `TABLE_CELL_COLOR_INVALID` warning, so the cell's text takes the table style's colour. Documents that set `color: "transparent"` on a cell previously failed to build and will now build — check those cells if you were relying on the failure.

- Updated dependencies [e311268]
  - @json-to-office/shared@0.22.0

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
  - @json-to-office/shared@0.21.0

## 0.20.0

### Patch Changes

- Updated dependencies [bc15ebf]
- Updated dependencies [de4d21c]
  - @json-to-office/shared-pptx@0.20.0

## 0.19.1

### Patch Changes

- 2dff712: fix(docx): validate component props in every nested container and in header/footer regions

  The CLI/library document validator (`validate.jsonDocument` / `validate.document`) only re-validated the root's direct children and one level of `section` children. Component props nested inside `text-box`/`columns` children (any depth) and inside section `header`/`footer` regions — which the section schema types loosely as an array of `Type.Any()` (or the `'linkToPrevious'` literal) — were never deep-checked. As a result a document could pass `jto docx validate` (even `--strict`) while still violating the schema (e.g. `boldColor` placed inside `font`, `font.size` above the 72 pt cap, a scalar `characterSpacing`), whereas the in-editor (Monaco) validator — which runs the generated JSON Schema over the whole tree — flagged all of them.

  The deep validator now walks the entire component tree: every container's shared `children` field to any depth, the `header`/`footer` paragraph regions under `props`, and the component content nested inside `table` cells and column headers. A non-array `children` on any nested container (`section`/`columns`/`text-box`) is now reported at its own path too — previously only a `section`'s was, so a deeper malformed subtree could slip through as valid. `header`/`footer` entries are also checked for component structure (not just props), matching the editor's whole-tree schema, which resolves those regions to the component union even though the static section schema types them as `Type.Any()`. No schema or rule changed — only validation coverage.

  This closes the table-cell gap as well: the static cell-content schema types cell `props` as `additionalProperties: true`, so a capped prop deep in a `table` cell (e.g. `font.size` over the cap) used to pass the CLI while the editor's recursive schema rejected it; the walk now re-validates each cell/header content component against its real schema, to any nesting depth (e.g. a table inside a table cell). `list` props (including item formatting) were already covered by the list's own props schema. The CLI and the playground now report the same errors at the same paths.

## 0.19.0

### Minor Changes

- a332658: feat(docx,pptx): document-level default language with per-component overrides

  Documents and presentations can now declare a default proofing/spell-check language, with local overrides on the components where it makes sense.

  - **docx**: `props.language` (BCP-47, e.g. `"en-US"`) sets Word's document default via `docDefaults` (`w:docDefaults/w:rPrDefault/w:lang`). `paragraph` and `heading` gain a `language` override (emits a run-level `w:lang`) and a `noProof` toggle (emits `w:noProof`) to skip spell/grammar checking on code snippets, identifiers, etc. Runs without an override inherit the document default.
  - **docx `noProofWords`**: a "known words" allowlist on the document (`props.noProofWords`) — and per `paragraph`/`heading`, merged with the document list. Every whole-word, case-insensitive occurrence is split into its own `w:noProof` run so Word never flags it (brand names, technical terms), while the surrounding text stays spell-checked. A portable, document-embedded stand-in for a custom dictionary, since Word's real dictionaries can't be shipped inside a `.docx`. Applies across decorated text, hyperlinks and placeholders. (docx-only.)
  - **pptx**: `props.language` sets the default language for every text run (pptxgenjs `lang`), and `text` gains a `language` override. `noProof` is docx-only — PowerPoint's text runs don't expose a no-proof flag through pptxgenjs.

  Threaded through the shared schemas, the docx style/run pipeline (`createWordStyles`, `createText`, `createHeading`, the markdown/placeholder text-run builders) and the pptx slide context, so the language survives decorators, hyperlinks and placeholders.

### Patch Changes

- Updated dependencies [a332658]
  - @json-to-office/shared-pptx@0.19.0

## 0.18.0

### Minor Changes

- a079015: feat: forward `resources` from the highcharts component to the export server, and accept raw inline SVG markup as an image source (docx + pptx)

  **Highcharts `resources` (docx + pptx).** The `highcharts` component gains an optional `resources` prop (`{ css?, js?, files? }`) that is passed through verbatim to the Highcharts Export Server's `/export` payload. This unlocks the server's native `resources` contract — notably `@font-face` rules in `css` pointing at web-hosted `.woff2` files, so charts can render in custom fonts (e.g. Manrope, Carlito). Fully backward compatible: when `resources` is omitted the request body is byte-identical to before (no `resources` key sent). The object is forwarded as-is — no transform, re-serialize, or key stripping. In docx, `resources` is part of the component props, so it is already part of the render cache key — two charts differing only by `resources` are not deduped to the same image.

  **Inline SVG image source (docx + pptx).** The `image` component gains an `svg` prop alongside `path`/`base64`, so callers can drop raw `<svg>…</svg>` markup straight into the JSON instead of encoding it as a data URI or pointing at a file. Source precedence is `svg > base64 > path`; the markup is wrapped into an `image/svg+xml` data URI and flows through the existing pipeline. In docx it renders as a true vector (Word 2016+, with the usual PNG fallback) and honors width/height (intrinsic viewBox size when omitted), `%` widths, alignment, caption, floating, and table-cell placement; resolution is centralized in a shared `resolveImageSource()` helper used by every image render path (block, table cell, column layout), and document validation rejects an image that sets more than one of `path`/`base64`/`svg` with a path-aware error. In pptx the same `svg` source is embedded as a vector (PowerPoint 2016+, with pptxgenjs's PNG fallback) and participates in intrinsic-aspect auto-sizing (e.g. width-only → height derived from the viewBox) via the same precedence helper. Adds an `eldermoor-census` example custom component (docx) demonstrating how to expose structured data props and render them via the inline `svg` image source.

### Patch Changes

- Updated dependencies [a079015]
- Updated dependencies [71faefc]
  - @json-to-office/shared-pptx@0.18.0

## 0.17.0

### Minor Changes

- 542f8ad: fix(docx): surface invalid props on generation instead of silently dropping them

  Closes a correctness gap where the object/buffer generation path accepted malformed input and emitted a silently-wrong document. A typo'd prop such as `lineSpacing: { name: 'single' }` (should be `{ type: 'single' }`) used to be quietly discarded, shipping a document with the property missing. Generation now validates by default — the same check the playground already performs — and reports the error instead of producing corrupt output.

  - **Validation on generation (default on).** `generateDocumentFromJson` / `generateBufferFromJson` validate both string and object input and throw `JsonValidationError` on invalid documents. The plugin generator (`createDocumentGenerator().generate/generateBuffer/generateFile`) validates plugin-aware (standard + registered custom components) and throws `ComponentValidationError`. Need the old pass-through behavior? Set `validation: { enabled: false }`.
  - **Clearer messages for typo'd keys.** Component prop objects reject unknown properties, so a misspelled key surfaces as `Unexpected property "<key>"` rather than being ignored. Highcharts `options` stays an open passthrough.
  - **`allowUnknownFields` opt-out.** `validation: { allowUnknownFields: true }` strips unknown properties instead of rejecting them — a one-line migration aid for documents carrying stray keys. Required and typed fields are still enforced.
  - **Plugin validation fixes.** The plugin generator previously computed validation and discarded the result (so it never reported anything), and `generator.validate()` always returned `{ valid: true }`. Both now work, and registered custom components are no longer mistakenly rejected.

  The playground JSON Schema and the runtime validator both derive from the same TypeBox definitions, so they stay in sync. If a document relied on invalid props being silently dropped, pass `validation: { allowUnknownFields: true }` (strip unknown keys) or `validation: { enabled: false }` (skip validation) to keep the prior behavior.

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
  - @json-to-office/shared-pptx@0.16.0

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

## 0.13.1

### Patch Changes

- 938bdda: fix(validate): recognize `docx` (and any registered root) in deep validator

  The CLI `validate` command emitted false-negatives — `root: Invalid component
configuration for 'docx'` plus `/name: Unknown component "docx"` — on documents
  that `generate` accepts cleanly. The deep validator's component-schema lookup
  was hardcoded with a stale `report` entry and no `docx` entry, so the root
  `name: "docx"` was reported as unknown.

  The lookup table now comes from `STANDARD_COMPONENTS_REGISTRY` (the single
  source of truth), and the comprehensive validator strips TypeBox's generic
  discriminated-union catch-all so it never appears alongside the precise,
  path-aware diagnostics the deep validator already produces.

## 0.13.0

### Patch Changes

- Updated dependencies [8744ad2]
  - @json-to-office/shared@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [c4a57aa]
  - @json-to-office/shared@0.12.0

## 0.9.0

### Minor Changes

- 58c0fb6: Font system across the stack.

  - **shared**: font catalog, registry, and resolver with Google / URL / file / data / variable sources; font validation; substitution tables.
  - **core-docx / core-pptx**: new `fonts` generator option with `custom` (default, keeps references as-is) and `substitute` (rewrites non-safe families to safe equivalents) export modes. Optional `strict` flag throws on unresolved non-safe references. Font-weight synthesis via `fontFace` / `bold` / `fontWeight` aliasing.
  - **shared-docx / shared-pptx**: new optional font fields on text / shape / table / theme schemas (backward compatible).
  - **jto CLI**: `--font`, `--fonts-dir` flags and a `fonts` subcommand.
  - **jto server**: `/api/fonts` catalog, auto-Google resolution, per-platform font staging (macOS / Windows / fontconfig) for LibreOffice preview.
  - **jto client**: font picker dialog (Safe / Google / Uploads), Monaco CodeLens for font fields, live `@font-face` injection in the playground preview.

### Patch Changes

- Updated dependencies [58c0fb6]
  - @json-to-office/shared@0.9.0

## 0.8.0

### Minor Changes

- b1af6ef: Centralize component-defaults resolution into a single tree walk (`resolveComponentTree`) before rendering, removing per-component resolve calls from individual renderers. Support document-level `componentDefaults` override in report/presentation props. Extract shared `deepMerge` utility.

### Patch Changes

- Updated dependencies [b1af6ef]
  - @json-to-office/shared@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [c0bd927]
  - @json-to-office/shared@0.7.0

## 0.6.0

### Minor Changes

- 84299d3: Remove placeholder header/footer component types and exports. Centralize image type detection and ImageRun construction. Support percentage strings (e.g., "50%") for floating position offsets and wrap margins, resolved against page or available dimensions. Fix table cell backgroundColor defaulting to transparent when unset.

## 0.5.3

### Patch Changes

- a89a7cc: feat: use Monaco built-in JSON schema validation for theme editor

  Replace custom `validateThemeJson` marker-setting with Monaco's native `onValidate`, add ValidationPanel/StatusBar UI, and tighten theme schemas with `additionalProperties: false`.

## 0.3.0

### Minor Changes

- de674e0: feat(schema): per-container narrowed children validation for DOCX and PPTX

  Each container component now declares its `allowedChildren`, and the schema
  generator builds per-container children unions instead of one flat recursive
  union. Monaco immediately flags invalid nesting (e.g. heading inside docx).

  Also skips auto-builds when JSON is syntactically invalid or has schema
  validation errors, preventing wasted server roundtrips during typing.

## 0.2.0

### Patch Changes

- 1db99a3: Extract shared plugin infrastructure from core-docx into shared package and add plugin system for PPTX generation
- Updated dependencies [1db99a3]
  - @json-to-office/shared@0.2.0

## 0.1.2

### Patch Changes

- 4c7fadd: Fix docx dependency version: 9.0.4 doesn't exist on npm, aligned to 9.5.1

## 0.1.1

### Patch Changes

- 8175b59: Fix docx dependency version: 9.0.4 doesn't exist on npm, aligned to 9.5.1
