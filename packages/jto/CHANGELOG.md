# @json-to-office/jto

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
  - @json-to-office/jto-cli@7.12.0

## 7.10.6

### Patch Changes

- 1d7f720: Publish through npm trusted publishing. No code change: this release is built and published by the repository's release workflow with an OIDC token instead of a stored npm token, and carries npm provenance.
- Updated dependencies [1d7f720]
  - @json-to-office/core-pptx@7.10.6
  - @json-to-office/jto-cli@7.10.6
  - @json-to-office/quality@7.10.6
  - @json-to-office/shared@7.10.6
  - @json-to-office/shared-pptx@7.10.6

## 7.10.4

### Patch Changes

- d8cbc14: Keep the original error as `cause` when a custom component's render fails. The message is unchanged, but error trackers such as Sentry can now group failures by the error that actually happened instead of lumping them all under the generator's rethrow.
- Updated dependencies [d8cbc14]
- Updated dependencies [ca1f8bf]
  - @json-to-office/core-docx@7.10.4
  - @json-to-office/core-pptx@7.10.4
  - @json-to-office/shared-docx@7.10.4

## 7.6.4

### Patch Changes

- a239f0b: New `font-embedding` playground template: Tangerine registered from local TTF files in `props.fontRegistry`, used as the theme heading font through `themeOverrides` and as an explicit paragraph font. It checks that a custom font reaches the preview and, with the Embed export mode, the `.docx`. Shipped in the MCP gallery as well.
- Updated dependencies [749d82e]
  - @json-to-office/core-docx@7.6.4

## 7.6.3

### Patch Changes

- 5142371: Font picker: the Custom tab no longer dead-ends on a theme. It takes a custom family name (with shortcuts for families registered in open documents) and sets it at the target field, or as heading/body font.

## 7.6.2

### Patch Changes

- 9f83f61: Dev server: `kind:"file"` font sources in a discovered document or its theme now resolve against the document's directory instead of the server's cwd, so they reach the preview and embed in `embed` export mode.
- Updated dependencies [e14efba]
  - @json-to-office/jto-cli@7.6.2

## 7.6.1

### Patch Changes

- dcadd1c: Playground: the Fonts dialog's Custom tab now lists the fonts registered in the active document's `props.fontRegistry`, so an uploaded or embedded font shows up as soon as it is saved.

## 7.6.0

### Minor Changes

- bb4b352: A DOCX can now carry its fonts. The new `embed` export mode (`fonts.mode: 'embed'`, `--font-mode embed`, `fonts.mode` on `jto_generate`, or **Embed fonts in the file** in the playground's export dialog) keeps the font references as `custom` does and writes the resolved TTF/OTF files of every non-safe family into the document, so Word, LibreOffice and Google Docs show the typeface on a machine that does not have it installed. It is opt-in: `custom` stays the default, and `custom` and `substitute` build exactly the bytes they did before.

  Each family embeds up to four faces, the four Word's font table addresses: regular and italic from weight 400, bold and bold italic from 700, or from 500 and 600 when those are missing. Other weights stay references, with a `FONT_EMBED_WEIGHT_DROPPED` warning, because Word for Mac silently substitutes a face it cannot address by bold and italic. WOFF, WOFF2, EOT and Type 1 sources are skipped (`FONT_EMBED_SKIPPED_FORMAT`); the `OS/2.fsType` licence bits are honoured, skipping a restricted face (`FONT_EMBED_SKIPPED_LICENSE`) and flagging one licensed for preview & print, which Word opens read-only (`FONT_EMBED_READ_ONLY`). One `FONT_MODE_EMBED` warning summarises what embedded. Whole font files are embedded, not subsets. Deterministic builds derive each font's obfuscation key from its bytes, so the same JSON still builds the same file.

  Embedding needs the default `docxjs` renderer (docx 9.10). On `office-open` the mode falls back to `custom` with `FONT_EMBED_UNSUPPORTED_RENDERER`, and a PPTX falls back the same way with `FONT_EMBED_UNSUPPORTED_FORMAT`. `toEmbeddedFontFaces` (face selection) is exported from `@json-to-office/shared/fonts/node`.

### Patch Changes

- Updated dependencies [bb4b352]
  - @json-to-office/core-docx@7.6.0
  - @json-to-office/shared@7.6.0
  - @json-to-office/jto-cli@7.6.0
  - @json-to-office/core-pptx@7.6.0

## 7.1.0

### Patch Changes

- 6311e12: Calibrate the PPTX fit estimator against rendered output, and bound the deck blocks' slots in characters as well as words.

  The width model wrapped by character count, which assumes each line is cut at the margin, so it under-counted the ragged edge — worst at display sizes, where a line holds fewest words. It also gave the first line a glyph's height instead of a line's, and set display sizes on a tighter line pitch than the renderer uses. Against 1,680 rendered boxes (twelve faces, seven sizes, five widths, four lengths) the model now wraps at word boundaries, takes a flat 1.2 line pitch, counts every line's leading, and measures each face by its own advance with an allowance for bold. Under-estimates fall from 19% of boxes to about 2%, none by more than a line.

  The consulting deck's slots now bound characters too, because that is what wrapping depends on: sixteen ordinary words fit an action title, sixteen compound nouns do not. Cover title ≤ 110 characters (and a 20pt final step), cover subtitle ≤ 150, action titles ≤ 110, takeaway ≤ 28 words and 240 characters, kpi-row label ≤ 48, statement support ≤ 24 words and 150 characters in a box grown to hold them.

  The deck's widest cases now render clean: the cover title no longer prints over the subtitle, and the statement support and action-chart takeaway no longer run past their boxes.

- Updated dependencies [6311e12]
  - @json-to-office/core-pptx@7.1.0

## 7.0.1

### Patch Changes

- 830da13: A DOCX section that changes the paper size or orientation now starts on a new page, as Word already did and LibreOffice did not, and warns `W_SECTION_PAGE_BREAK_FORCED` when it was set to continue. Tables, images, charts, columns and shapes inside a section with its own page are sized to that section's text width instead of the theme's, and the office-open backend writes table widths as whole twips.

  The shipped `client-report-blocks` example no longer switches its third section to Letter paper mid-document — a house client report stays on one paper size — so the report is three A4 pages again. Per-section page overrides keep working; they are covered by tests rather than by the example.

- Updated dependencies [fa854ef]
- Updated dependencies [eec8b55]
- Updated dependencies [fc0b9a0]
- Updated dependencies [830da13]
- Updated dependencies [57ecc76]
  - @json-to-office/shared@7.0.1
  - @json-to-office/core-docx@7.0.1
  - @json-to-office/core-pptx@7.0.1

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

- 6425617: Deck layout checks judge what the slide shows (#451, #452). `pptx/title-drift` compares each title's estimated first baseline and aligned edge (vertical anchor, fit size, insets, alignment) across blocks and hand-placed titles, keeps far placements apart, and names the titles that agree; certainty is now `estimated`. New `pptx/slide-footer` lets a profile require a page number or footer on block-built slides; `consulting-deck` requires the page number after the cover. Slots gain the `logo` role, chrome the safe area exempts; the consulting cover's logo takes it. Rule evidence names the layer that set what a finding measures (`profile`, `policy` or `rule`): `ResolvedQualityRuleConfiguration` carries `enabledSource` and `parameterSources`, `configurationSource`/`configurationLabel` are exported, and `sizeCountFinding` takes who set the ceiling instead of a profile id. Image-aspect findings in both formats and `pptx/safe-area` findings carry fixes where the repair is mechanical. Unstyled deck text in role drift and inline SVG aspect in decks are recorded as out of scope, with measurements.
- f0cd057: A DOCX `statistic` paints in the theme's type roles (#454): on a theme with roles the figure takes the `stat` role's size, face, weight and colour (`small`/`large` a step of the theme scale either side) and the unit, trend and caption the `label` size; themes without roles keep the built-in sizes. The consulting `stat` role is now 22pt regular in the accent, so the house kpi-row reads lighter, and the `client-report` size ceiling comes down from 11 to 9, measured on 155 client reports.
- b822c89: Quality analysis sees what registered code components emit (#453). Both generators gain `prepareQuality`, which expands blocks and plugins the way generation does and returns the prepared quality model; the format adapters take `plugins` in their options, and the CLI and playground pass their loaded plugins. A finding inside plugin output reports at the invocation (the block evaluator records `pluginOutputs`, and `toAuthoredBlockPointer` collapses pointers under them). `pptx/minimum-font-size` no longer offers a fontSize patch on text a block or plugin generated.

### Patch Changes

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

- bcc66d6: Fix the six rendered layout defects in the stock deck templates: the data-report title breaks where its label expects, the management-plan boxes hold their lines, and the pitch-deck caption fits under its photograph (#455).
- Updated dependencies [a599c3f]
- Updated dependencies [105b936]
- Updated dependencies [6425617]
- Updated dependencies [f0cd057]
- Updated dependencies [b822c89]
  - @json-to-office/shared@7.0.0
  - @json-to-office/shared-docx@7.0.0
  - @json-to-office/shared-pptx@7.0.0
  - @json-to-office/core-docx@7.0.0
  - @json-to-office/core-pptx@7.0.0
  - @json-to-office/jto-cli@7.0.0
  - @json-to-office/quality@7.0.0

## 6.8.0

### Minor Changes

- 02e10f2: Close the design checks: the rendered pass reads decks, and the consistency and content rules count and point where they should (#344, #332, #347, #334).

  **Deck clip and spill findings were the matcher's, and are gone.** Every clip and spill the rendered pass reported on the 20 decks of the #409/#422 verification sets that render — 91 findings — came from matching, not layout: a chart's rotated axis title read between two lines of the takeaway beside it, a section tracker took the word the title under it opens with, and a figure on one slide folded into a delta on another. Re-mapped, each of those strings rendered whole, on its own slide, inside its box. Slide text is now looked for only on the page its slide exports to (hidden slides are left out) and inside the box the deck put it in; a claim holds every word it matched; rotated text reads as a run of its own; prose over a row of cells no longer merges the cells into one column; a word joins a row only beside a word of about its size; and text that overflowed onto other text is matched down its box's column, so it reports as a spill and an overlap rather than as never rendered. Spill and overlap are judged on a word's ink rather than its font-metric box, which took the stock deck templates from 100 rendered findings to 6, each confirmed on the page. On the ground-truth harness's mutated decks the pass flags every spill of more than a line, including all those the static estimator leaves below `W_QUALITY_TEXT_OVERFLOW`. The labelled mapping corpus gains deck cases — among them text placed off the slide, the fully clipped text a report cannot produce portably — and scores 1.000 over 59 entries. `renderedInventoryFromFacts` and `requestedFontsFromFacts` move from `mcp-server` to `jto-ops`.

  **Size counts count what the page shows.** PPTX counts rich-text runs and leaves hidden slides out; DOCX counts statistics, lists and styled contents entries. `pptx/size-count` also holds each slide to `maximumSizesPerSlide`, a slide being the page a deck is read by; `docx/size-count` stays document-wide by decision, recorded in its description. The profile ceilings are measured on the house blocks and the verification documents: `consulting-deck` nine in the deck and six on a slide, `client-report` eleven, `technical-report` nine. A size the theme's component defaults or the fit pass wrote is never offered as a patch to a member the author does not have.

  **Content rules point where the author can act.** `pptx/figure-label` asks for alt text on an image under `consulting-deck`, at the slot an image filled. A single long bullet is checked; bullets report at the slot a block filled them from; the safe area judges every box of a block on its own, with source lines exempt as chrome; a title written as rich-text runs counts as a title; `pptx/off-canvas` is `estimated`, as a width-model check. A contents field or a heading alone no longer reads as an empty section; a `Figure …` paragraph captions only the image right beside it; `docx/heading-hierarchy` offers no fix on a heading a block compiled, where the patch would have replaced the block; chrome requirements name what they expected, and a slot of whitespace counts as empty.

  **Block previews are generated.** `pnpm generate:block-previews` renders the reference page's pictures from the invocation each template authors, deck blocks included, and `pnpm validate:assets` fails when a definition, an example or the theme changes under a preview. The catalog stays pictureless by decision, recorded in the blocks reference.

- dbbf33e: **Node.js 22 or later is required.** Node 20 reached end of life in April 2026, and every package's `engines` range is now `>=22.0.0`. CI tests Node 22, 24 and 26 on Linux and Windows, the CLI, operations and MCP server bundles target Node 22, and the types are `@types/node` 22. Nothing else changes: upgrade the runtime and install as before.

### Patch Changes

- Updated dependencies [02e10f2]
- Updated dependencies [dbbf33e]
  - @json-to-office/core-docx@6.8.0
  - @json-to-office/core-pptx@6.8.0
  - @json-to-office/jto-cli@6.8.0
  - @json-to-office/quality@6.8.0
  - @json-to-office/shared@6.8.0
  - @json-to-office/shared-docx@6.8.0
  - @json-to-office/shared-pptx@6.8.0

## 6.4.0

### Patch Changes

- 8c69315: A `text-box` holds what a section holds. The published DOCX schema narrowed it to headings, paragraphs, images and dividers — the renderer compiles the box as a one-cell table and takes any flow content, so the cover block's metadata band (a table inside a floating box) built and rendered while the editor and the published schema flagged `table` as not accepted.

  Flow content — what a section body holds — is now one shared recursive definition (`FlowContent_<renderer>`) that `section`, `group` and `text-box` reference, instead of a copy inlined per container. That is what lets the containers in flow nest each other (a text-box holding a columns holding a text-box), which the inlining pass could not express and the `group` special case only approximated: inside a group the editor used to report a bad component name twice, once against every component and once against the allowed ones. `columns` keeps its narrower list (everything but another `columns`).

  The block-authoring schema no longer loses a component branch that is inlined while it is still being built, which the now-cyclic definition graph exposed.

  Two guards: every bundled playground template validates without a marker through the editor's own JSON language service, and every gallery template satisfies the JSON Schema the MCP server publishes.

- Updated dependencies [8c69315]
- Updated dependencies [8c69315]
  - @json-to-office/jto-cli@6.4.0
  - @json-to-office/shared-docx@6.4.0
  - @json-to-office/shared@6.4.0

## 6.3.0

### Minor Changes

- 1b3e52d: Complete the authoring workflow: an outline that decides a deck's slides, a critique loop that keeps its own count honestly, and three prompts into the loop (#421, #345, #348).

  **An outline can now shape a deck, in three ways and no others.** A section whose bullets all read `Label: figure` — `Churn: 3.1%`, `Margin: 41 pts (+3.2)` — becomes rows of measurements, split evenly at the KPI block's own item ceiling so no slide carries a lone number. A section with more bullets than a slide's list holds becomes as many slides as it needs, in order, the later ones titled "(cont.)". A markdown table fills the evidence column of a two-column slide, with the columns whose body cells are all numbers right-aligned, and a `Source:` line fills the source of every slide the section became. Each is reported as `W_OUTLINE_TRANSFORMED`. Nothing is invented, nothing is reordered, and every slide is a structural clone of one the variant already drew — so the block definitions, their dependencies and the fill map still describe the document that exists. Where the variant draws no slide of the shape a section asks for, the section is filled as the variant's own slide and `W_OUTLINE_UNMAPPED` names the shape that was wanted. The outline parser now reads bullets, tables and wrapped list items in both formats; a bullet is another line of body in a document.

  **`jto_critique` makes the review step part of the product.** `inspect` renders the exact workspace revision and returns a contact sheet of the whole document, full-resolution pages where the rendered pass found something, that pass's findings, the rubric as data and a run id; `record` files the verdict formed against that run. The server does not judge — the model in the conversation does — but it owns the count, and it owns it strictly: only `record` creates a round, re-sending the same `runId` returns the round already filed (`W_CRITIQUE_DUPLICATE`), and a verdict about a revision the workspace has since moved past is refused with `E_STALE_REVISION` rather than filed against a document nobody saw. Three recorded `iterate` rounds is the limit and the third recommends stopping. None of it gates `jto_generate`.

  **The rubric is one table.** It moves beside the blueprints in `@json-to-office/shared`, so the evaluation judge's prompt, `jto_critique`'s rubric and the generated design guide are all rendered from the same five levels and the same shipping question, with a drift test that fails if the guide stops stating them.

  **Three prompts** — `design-brief`, `report-from-notes`, `deck-from-outline` — give a prompts-capable client an entry point that lands on `jto_scaffold` and walks fill → validate → look → judge → ship. They name the blueprints and themes the cores actually ship rather than a copy of them, and they restate no design rule: that stays in `jto://guide/design/<format>` and the diagnostics.

### Patch Changes

- Updated dependencies [1b3e52d]
  - @json-to-office/shared@6.3.0

## 6.2.0

### Minor Changes

- 1a9b769: Complete the design checks: theme and profile consistency in PPTX, the content hierarchy and integrity inventory in both formats, and the last rendered detector (#332, #347, #344, #334).

  **PPTX is judged against its theme's sizes.** `pptx/type-scale`, `pptx/size-count` and `pptx/role-drift` are the twins of the DOCX rules, reading the resolved theme's named styles, its type roles projected onto them, the deck default and the canvas's type scale — so a custom theme is judged by its own values. `pptx/title-drift` has no theme value to read, because no theme states where a title goes: it compares each title with the deck's other titles of the same kind, block by block, so a statement slide that centres its assertion is not drift. All four are off until a profile turns them on; `consulting-deck` does.

  **Ten content and integrity rules close the bounded inventory.** DOCX: the measure body copy runs at, a section that renders nothing, a section carrying prose under no heading, a heading a page break can strand (with the `keepNext` patch that binds it), a figure with neither caption nor alt text, and a document with more headings than the profile allows without a contents page. PPTX: bullets past the profile's count or length, content outside the theme's safe area that is neither chrome nor a full bleed, and a content slide nothing names. Both formats gain `image-aspect`, which reads the asset where the document carries it — a data URI, or an inline SVG's viewBox — and says nothing when one side is left for the asset to supply or when PPTX `sizing` fits the image to its box.

  **`rendered/table-split`** names a table broken badly across a page: its header alone at a page foot, or one row alone on either side of the break, reported at the row's leftmost cell. The labelled mapping corpus gains the case and scores precision and recall of 1.000 over 51 entries.

  **Two reference documents were wrong and are fixed.** The report template's LETTER demo section ran 123 characters a line at half-inch margins; its margins are now three-quarters of an inch. The deck cover stretched any logo that was not 18:10; the frame now states a width and lets the height follow the asset, as the report cover already did.

  Every new rule names the value it expected and whether the theme, the profile or the asset asked for it, and appears in the generated design guide.

  **API.** `@json-to-office/quality` gains the shared implementations the two formats now call: `offScaleFindings`, `sizeCountFinding`, `roleDriftFindings`, `driftingSizes` and `SIZE_TOLERANCE_PT` for type consistency, and `imageAspectFinding` with `DEFAULT_IMAGE_ASPECT_TOLERANCE`. Nothing was removed; the format packs keep the same rule ids, codes and parameters, and `role` is the key on `context` and `evidence.values` in both.

### Patch Changes

- Updated dependencies [1a9b769]
  - @json-to-office/quality@6.2.0
  - @json-to-office/core-docx@6.2.0
  - @json-to-office/core-pptx@6.2.0

## 6.0.0

### Patch Changes

- f9b6c20: Theme chrome recipes and the motif now reach the page in both formats (#361), and the report cover is a masthead (#407).

  **Every recipe has a consumer, and the inventory says which.** `docs/reference/theme-schema.md` now carries a table of `chrome` recipe × format × the composition that paints it, with a reason beside each field a format does not draw. `runningHead`, `tracker`, `actionTitle`, `keyTakeaways`, `sourceLine`, `confidentialFooter`, `logoSlot` and `cover` are read by the report and deck blocks; `motif` marks the top edge of the cover in both formats, and `kind: "none"` resolves to no motif at all so a composition can ask for it and draw nothing. `fill` is the one field nothing paints — no shipped block has a filled surface behind text — and that is stated rather than left as a gap.

  **A composition names the type role it paints in.** A block paragraph carried `font.family` pinned to `fonts.body.family`, so a theme's `display` role went on saying `face: "heading"` while the cover title rendered in the body face, and `tracker`'s `case: "upper"` and tracking never reached the running head. Paragraphs now name the role and let the style carry face, case, tracking, weight and spacing; the visible effect on the bundled themes is a running head set in tracked capitals, a cover title in the heading face, and section numbers and memo labels in the eyebrow role's own case.

  **Recipes layer over roles through a `$theme` pointer chain.** `{ "$theme": ["/chrome/sourceLine/color", "/styles/source/color"], "default": "textMuted" }` reads "the recipe's colour, else the role's, else this" — so a theme that states no chrome renders exactly as before, and one that states some overrides only what it names. `$if`, `$each` and `$count` also accept a `{ "$theme": … }` operand, which is how an optional recipe field draws nothing on a theme that omits it.

  **A `themeStyle` naming a style the theme does not define no longer emits `w:pStyle`.** The paragraph used to reference a style that is not in `styles.xml`; Word ignores that, LibreOffice drops the paragraph's direct spacing along with it. The paragraph's own run and spacing props are the documented fallback.

  **The report cover is a masthead.** The theme's motif marks the top edge, the client sits under it in the eyebrow role, the cover rule and the title fall a third of the way down, and a `Prepared for / Date / Classification` band is pinned to the foot of the text area under a hairline — so a one-line and a three-line title leave the page equally balanced. A label whose value is missing is omitted with it. Chosen with Paolo from three rendered proposals across the four bundled DOCX themes at short, long and three-line titles.

  Breaking: the cover's `date`, `confidentiality` and `client` slots are bounded tighter (3, 4 and 6 words) so the metadata band cannot overflow the page — a document with longer values is now rejected at validation. `vermilion`'s `chrome.cover.color` and `chrome.actionTitle.color` become `accent`, matching the display and heading colours those recipes now paint. Every `blocks/*` corpus golden moved, with the reasons recorded in `docs/architecture/office-renderer-ir.md`.

- Updated dependencies [f9b6c20]
  - @json-to-office/core-docx@6.0.0
  - @json-to-office/core-pptx@6.0.0
  - @json-to-office/shared@6.0.0
  - @json-to-office/jto-cli@6.0.0
  - @json-to-office/shared-docx@6.0.0
  - @json-to-office/shared-pptx@6.0.0

## 5.3.2

### Patch Changes

- 27e76b1: Three known defects of the report workflow, each verified on the rendered page rather than on the XML.

  **A section number now reads as part of its heading (#410).** The section gap sat on the heading, leaving the number above it in the space that separates two sections, so it read as a footnote to the section that had ended. Both report templates' `section-opener` definitions state the theme's `heading1` space-before on the number and none on the heading below it, keeping the number/heading pair together; an unnumbered opener keeps the heading style's own gap. No forced page breaks return — the sections still flow. Fixed examples measure the gap on the page across all four bundled DOCX themes, at a page top, mid-page and over a heading of more than one line, and a new drift guard pins the two templates' shared definitions to each other.

  **Rendered table cells no longer read as missing (#420).** Three false positives in the rendered pass, all from reading order. A row is now parted into cells at any gap the row's own word spacing cannot account for, not only at gaps wider than half a line: within a row a word space holds to its median within a hundredth, while a cell boundary poppler ran together at tight padding is close to twice it — so a wrapped cell's text stopped merging into its neighbour's. A run of rows that resolves into more than one column reads column by column even when no single row holds two cells, so a figure centred between the two lines of the label beside it no longer interrupts it. And a bare-digits row inside a page band counts as the page number only when it stands alone and its height recurs on another page, so a table's numeric row that flowed into the band keeps its own occurrence. Across the 24-document checkpoint set this clears nine false findings and adds none; genuinely missing and clipped cells still report. The issue named the second failure as the cell `1.05` losing its occurrence to the body text `£1.05m`; measured against the geometry that document actually rendered, `£1.05m` never claimed it — the numeric row had flowed into the bottom fifth of the page and was taken for the page number. The three documents that showed all this are now regression inputs.

  **A stub last page names the move that repairs it (#408).** The finding for a last page holding only the tail of the document now points at the section that closes the document — not at whatever section cited the source its notes were painted from — and its advice names the repair: `pageBreak: true` on that section, or on the one before it when the closing section already starts a page. That was chosen by measuring every page-break position in the last two sections of the four documents that showed the defect; a break on a section was the only move that cleared all four, and the recorded documents are now regression inputs. The finding's `mapping` still says whether the page's own words were owned, so the redirected pointer does not claim a match that was not made.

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

- Updated dependencies [46b60e4]
  - @json-to-office/shared-pptx@5.3.1
  - @json-to-office/shared-docx@5.3.1

## 5.2.0

### Minor Changes

- 624a57a: `vermilion` and `devportal` in both formats, on the extended theme layers (#330). The two DOCX alternates now carry what `consulting` carried alone: `palette` roles with an ordered chart series, every type role and a per-canvas scale, a spacing base and safe area, the chrome recipes the report blocks paint from, and a motif — so a client or technical report scaffolded on either theme gets its own eyebrows, key-takeaways rule, cover rule and running head rather than the house defaults. Each gains a PPTX twin, `vermilion.pptx.theme.json` and `devportal.pptx.theme.json`, sharing its palette, chart series, chrome recipes, motif and font families with the report theme; the twin agreement test that held `consulting` to its report now holds all three pairs, and the consulting deck template renders warning-clean on every registered theme. Every family the four themes name is in SAFE_FONTS, so none needs a font registry, and the block matrix renders the report blocks on all of them with the design faces and with the DejaVu fallback. The themes guide shows both alternates in both formats beside the house theme.
- c6f8686: Four more consulting deck blocks as JSON definitions in `consulting-deck-blocks.pptx.json` (#341): `cover` (client and date in the eyebrow, the title in the title role over the theme's cover rule, subtitle, optional logo, confidentiality), `kpi-row` (an action title over two to four figures in equal cells, value and unit in the stat role with the delta and label beneath), `two-column` (prose or up to five bullets beside a chart, table or image at a 1.1 : 1 split) and `statement` (one assertion in the display role with thirty words of support). Every slide of the deck now invokes a block; the definitions own their geometry as percentage frames, bind every size to a theme role with a safe default, and render warning-clean in both pipelines and both renderers on every bundled theme and canvas. The block catalogue, the playground's completions and the design guide pick them up from the template; nothing is registered.

### Patch Changes

- Updated dependencies [624a57a]
- Updated dependencies [c6f8686]
  - @json-to-office/core-docx@5.2.0
  - @json-to-office/core-pptx@5.2.0

## 5.1.0

### Minor Changes

- ded58d9: `vermilion` and `devportal` in both formats, on the extended theme layers (#330). The two DOCX alternates now carry what `consulting` carried alone: `palette` roles with an ordered chart series, every type role and a per-canvas scale, a spacing base and safe area, the chrome recipes the report blocks paint from, and a motif — so a client or technical report scaffolded on either theme gets its own eyebrows, key-takeaways rule, cover rule and running head rather than the house defaults. Each gains a PPTX twin, `vermilion.pptx.theme.json` and `devportal.pptx.theme.json`, sharing its palette, chart series, chrome recipes, motif and font families with the report theme; the twin agreement test that held `consulting` to its report now holds all three pairs, and the consulting deck template renders warning-clean on every registered theme. Every family the four themes name is in SAFE_FONTS, so none needs a font registry, and the block matrix renders the report blocks on all of them with the design faces and with the DejaVu fallback. The themes guide shows both alternates in both formats beside the house theme.

### Patch Changes

- Updated dependencies [ded58d9]
  - @json-to-office/core-docx@5.1.0
  - @json-to-office/core-pptx@5.1.0

## 5.0.0

### Major Changes

- 3e7ad98: **Breaking (`@json-to-office/core-docx`, `@json-to-office/mcp-server`)**: the DOCX quality profile `technical-report` is now an archetype profile with requirements, and the format default is the new `general` profile. A document that names no profile is judged by `general` and reports `profileId: "general"` where it reported `technical-report`; a document that names `technical-report` now gets the archetype's findings: a running head with page numbers on every section after the cover, a source wherever a block declares one, heading skips as warnings, the three theme-consistency rules with at most nine sizes, rendered empty and under-filled pages as warnings, and at least one chart or table. Nothing blocks by default; the findings advise. Kept as one id rather than a second: a technical-report profile that asked nothing of a technical report was the format default under the wrong name.

  The `technical-report` blueprint (#338): a data-heavy report (summary, scope and method, results with a chart and two sub-headed findings and a runs table, recommendations, a readiness statement, references), a narrative one (summary, context, an analysis table, options and risks, a recommendation) and a memo (To, From, Date and Subject in place of a cover, the recommendation first, the options in one table, what would change the answer), all under a running head that numbers the pages and, in the reports, a contents list that LibreOffice renders from cached entries. Its definitions come from a new gallery template, `technical-report-blocks.docx.json`, a load-test report on the house theme that also defines `memo-header`; a test holds a definition shared by name across templates to one shape. `jto_scaffold` fills `memo-header` slots from the brief (`to`, `from`, `date`, and `title` as the subject), maps `###` headings to a section's level-2 heading markers, and writes outline paragraphs only into the body text between one opener and the next, so a memo's single section fills in order.

### Patch Changes

- Updated dependencies [3e7ad98]
  - @json-to-office/core-docx@5.0.0
  - @json-to-office/shared-docx@5.0.0
  - @json-to-office/jto-cli@5.0.0

## 4.5.0

### Minor Changes

- 0ce7b12: Sections under one running head now continue on the page. A section that inherits a block's header and footer no longer inherits its page break; only the declaring section (the first body section, after the cover) starts a new page, and an authored `pageBreak: true` still breaks. The `running-head` block in `client-report-blocks.docx.json` heads every page with the document title alone and drops its `tracker` slot; `section-opener` drops its `tracker` slot and section effect (the tracker was only ever read by the header, which can change only at a page boundary and so forced one section per page). The `client-report` blueprint no longer scaffolds `{{Tracker}}` markers.

### Patch Changes

- e0b45f4: A new docx rule, `docx/exhibit-required` (`W_QUALITY_EXHIBIT_MISSING`, off by default), reports a document with fewer charts or tables of two or more columns than `minimumExhibits`; the `client-report` profile enables it at one, and the blueprint's narrative variant now scaffolds a data table in its analysis section so a fresh scaffold satisfies it. `rendered/page-underfilled` now also judges the last page, at a quarter instead of half, so a stub page holding only the notes and sources is reported (`context.kind` is `middle-page` or `last-page`).
- Updated dependencies [e0b45f4]
- Updated dependencies [0ce7b12]
  - @json-to-office/quality@4.5.0
  - @json-to-office/core-docx@4.5.0

## 4.4.0

### Patch Changes

- efd7c6b: Block boundary matrix (#343, report portion): every JSON block the client-report template embeds, at the edges of its slot schema on every bundled DOCX theme, in design and fallback fonts, on A4 and Letter, held warning-clean by the static rules and by the rendered pass through LibreOffice. The matrix found and this release fixes a `columns` table rendering at half the measure after any paragraph (a nested `columns` no longer makes its section multi-column, and the table now carries its grid), and tightens the report block budgets the layout could not hold: running-head title 6 words and tracker 3, section-opener tracker 3, cover title 12 and subtitle 20 words with their own line spacing, KPI value 7 and unit 5 characters with the figures a size smaller at four, data-table columns 1–5 with headers of 14 and cells of 10 characters, rows that never split and the block's own cell padding. Scaffold markers are no longer measured against slot budgets or choices, by the one predicate `@json-to-office/quality` exports (`isScaffoldMarker`), and the playground editor schema agrees. design-evals gains `--set` and the committed `client-report-checkpoint` brief set for #360. The rendered pass now reads a page in geometric order — a table row cell by cell, a rotated axis title as poppler gave it — so a wrapped cell maps on every poppler version, not only the one that already emits cells whole.
- Updated dependencies [efd7c6b]
  - @json-to-office/core-docx@4.4.0

## 4.0.0

### Patch Changes

- 102ab50: Theme-aware consistency rules for DOCX (#332): `docx/type-scale` reports an authored size the theme never paints and snaps it to the nearest size on the theme's scale; `docx/size-count` caps the distinct sizes a document paints, blocks included; `docx/role-drift` reports a heading level or paragraph style painted at two sizes and restores the theme's size. All three are off on the default profile and enabled by `client-report`. Evidence names the expected value and whether it came from the theme or the profile. `QualityRule` gains `defaultEnabled`; the docx theme fact carries `typeScalePt` and `roleSizesPt`; `typeScaleSizes` lists a scale's steps.
- Updated dependencies [e29475b]
- Updated dependencies [102ab50]
  - @json-to-office/quality@4.0.0
  - @json-to-office/shared-docx@4.0.0
  - @json-to-office/shared-pptx@4.0.0
  - @json-to-office/core-docx@4.0.0
  - @json-to-office/core-pptx@4.0.0
  - @json-to-office/shared@4.0.0
  - @json-to-office/jto-cli@4.0.0

## 3.3.0

### Minor Changes

- 8866586: Blueprints: document archetypes as data. A blueprint names a recommended theme, the quality profile that judges the result, the playground template whose JSON blocks it invokes, and structural variants whose every slot holds a `{{…}}` scaffold marker carrying the guidance for filling it. The first is `client-report` for DOCX, with a `data-heavy` and a `narrative` variant; `instantiateDocxBlueprint` turns one into a schema- and semantic-valid document that carries the definitions it invokes and their dependencies, plus a fill map listing every marker with its pointer, kind, budget and guidance. `jto_discover` lists the bundled blueprints as summaries.

  Profiles, not themes, own required chrome. Two DOCX rules, off by default: `docx/required-chrome` reports a block slot with a role the profile requires — a takeaway, a source — left empty, at the slot; `docx/running-head` reports a section from `fromSection` on without the header, footer or page-number field the profile expects. The new `client-report` profile turns both on and promotes heading skips to warnings. Both formats gain an optional root `qualityProfile`: the shipped profile validation judges the document by when the caller names none, a caller's profile winning and an unknown name falling back to the default — so a scaffold is judged against its archetype's bar from the first `jto_validate`.

  Fixes: an authored invocation was recorded twice when its definition invoked another block, doubling its slot-budget facts; a `metadata.date` the Date parser rejects — a scaffold marker, "Q3 2026" — no longer fails generation and leaves the package timestamps to the generation date.

### Patch Changes

- 6a61aee: An unreachable Highcharts export server is reported as what it is. Both cores tag the error with `code: 'SERVICE_UNAVAILABLE'`, and the playground's generate route answers 503 with the message that says how to start the server — before, the playground showed "Internal server error during document generation" while the log alone carried the fix.
- Updated dependencies [8866586]
- Updated dependencies [6a61aee]
  - @json-to-office/shared@3.3.0
  - @json-to-office/shared-docx@3.3.0
  - @json-to-office/shared-pptx@3.3.0
  - @json-to-office/core-docx@3.3.0
  - @json-to-office/core-pptx@3.3.0

## 3.2.0

### Minor Changes

- 28f180d: The report's figures as JSON blocks in the `client-report-blocks` playground template: `chart-figure` (a `highcharts` chart — or a native `chart` on office-open — with a caption, an optional takeaway and a required source), `figure` (an image or visual with caption and source) and `footnotes` (a "Notes and sources" list of every distinct source the document's blocks cite; nothing when there is none). Figures and charts number together.

  Two engine capabilities carry them. `{SEQ:name}` in paragraph text is a Word `SEQ` field the compiler also counts, so `Figure {SEQ:figure}.` reads 1, 2, 3 in document order in Word, headless LibreOffice and the preview PDF alike; both renderers write it. A DOCX block context exposes `/sources`, the ordered, de-duplicated `source`-role slot values across the document, each mapped back to the slot it was written in. A chart a block places is annotated by that block's `takeaway`/`source` slots, so `W_QUALITY_CHART_ANNOTATION` no longer asks for a caption inside it; chart findings keep authored paths.

  Chart data leaves the process only on purpose. A Highcharts export server the address does not prove private (loopback, RFC 1918, link-local or unique-local literals, `localhost`, `.local`, `.internal`, `.home.arpa`) is refused at generation time until `services.highcharts.allowRemote` — `HIGHCHARTS_ALLOW_REMOTE=1` on the CLI, playground and MCP server — and once allowed every generation reports `W_HIGHCHARTS_REMOTE_EXPORT` with the URL, in both formats. The charts guide documents exactly what the export request carries.

  The jto-ops format adapters now honour `services` passed to `createGenerator`/`generateBuffer`, service by service over the environment; before, an explicit export server URL was silently dropped in favour of `HIGHCHARTS_SERVER_URL` or the default.

### Patch Changes

- Updated dependencies [28f180d]
  - @json-to-office/shared@3.2.0
  - @json-to-office/core-docx@3.2.0
  - @json-to-office/core-pptx@3.2.0

## 3.1.0

### Minor Changes

- 6f894bc: Three more DOCX report blocks as JSON definitions in the `client-report-blocks` playground template, on the shared contract: `kpi-row` (two to four `statistic` metrics with unit, signed delta and direction glyph, over a sourced hairline; replaces the `metric-row` example), `callout` (a label over up to sixty words of text, set off by one hairline on the left, no fill) and `data-table` (a title, a label column, one to six data columns right-aligned by construction, notes and a source line; 24 rows keep it on one page with its header), sharing a `source-line` definition with `kpi-row`. Every size and colour binds to a theme role with a safe default, so the three render warning-clean on every bundled theme; `jto://blocks` lists them.

  `$if`, `$each` and `$count` now take an operand: a slot pointer as before, or one reference — `{ "$item": "/cells" }`, `{ "$slot": ... }`, `{ "$context": ... }` — so a repeat can walk the current item's own array and a condition can test one of its fields. A repeated element maps back to the item that produced it, and a DOCX table-design finding on a column a block compiled lands on that column's slot and offers no patch against nodes the author never wrote.

### Patch Changes

- Updated dependencies [6f894bc]
  - @json-to-office/shared@3.1.0
  - @json-to-office/core-docx@3.1.0

## 3.0.0

### Major Changes

- 1812512: Replace named DOCX report components with document-local JSON blocks. Definitions live in `props.blocks`; invoke with `name: "block"`, `props.ref` and `props.slots`. Remove the four old component schemas and composition compilers without aliases. Support typed slots, bounded repetition, optional regions, theme bindings, section effects and registered plugin composition with authored source maps.

  Ship complete playground examples and a derived MCP authoring-reference catalog. Workspace inspection exposes local definitions, derived slot schemas and fill pointers. Catalog names are never implicit runtime blocks. The report examples deliberately change typography/spacing; content budgets now fail validation before rendering. PPTX migration follows separately.

  Block definitions inherit their format from the document. Generated authoring schemas provide component, plugin-property and binding completion inside block bodies, nested compositions and section chrome, with descriptions for directives, options and slot constraints. Component and plugin property descriptions are preserved through binding wrappers. Repeated omission, nested budget metadata, plugin validation errors and partial gallery regeneration are covered by regression tests.

  Binding completion follows the expected value type through references, unions, defaults, conditionals and repetition. Directive options narrow after selection, and normal properties exclude whole-object directive alternatives. Ordinary document schemas remain unchanged.

### Minor Changes

- 4807d5d: PPTX blocks in the editor. The exported presentation schema names each renderer's component definition stably, derives binding-aware block-body completion from it (as the DOCX export does), lays versioned plugin branches flat so the if/then dispatch sees them, and dispatches the root on `renderer` so diagnostics come from the profile the deck names. Every PPTX schema producer routes through `@json-to-office/shared-pptx`.

  The playground completes block invocations against the document being edited: `ref` offers the defined names, `slots` the selected block's slots with descriptions, defaults and constraints, a component slot the renderer's slide content, and invalid slots, bindings and smuggled placement are flagged inline. Reference blocks from every discovered document (`GET /api/discovery/blocks`) are offered as snippets that insert the definition and its dependencies with the invocation. The AI assistant's PPTX prompts are rewritten around blocks and carry the reference catalog; the chat scope `templates` becomes `blocks`. `@json-to-office/shared` gains `applyDocumentBlocksToSchema`, `blockInvocationExample`, `blockDependencies` and `blockReferencesFromDocument`.

- 7143379: Replace PPTX slide templates with document-local JSON blocks on the shared contract. The root `templates` array, the slide `template`, `placeholders` and `layout` props, the `MISSING_TEMPLATE`, `UNKNOWN_PLACEHOLDER` and `PLACEHOLDER_NO_POSITION` warnings and the `masters`/`placeholders` renderer capabilities are removed without aliases. A deck defines blocks in `props.blocks` and invokes them with `name: "block"`; a block expands into a transparent `group` of positioned primitives with a source map.

  New engine operations: `group` frames (nested coordinates), `direction`/`gap`/`weights` distribution, `gridConfig`, bounded text `fit` (`maxLines`, `shrink`; `text_fit_overflow` at the authored slot), definition `slide` effects (background, notes, grid) and component-slot `props` merged beneath slot content. Slot `role`s feed the new `pptx/required-chrome`, `pptx/action-title` and `pptx/slot-budget` rules; the `consulting-deck` profile requires takeaway and source and bounds the title at two lines.

  The `consulting` PPTX theme twins the DOCX house theme. The three shipped playground decks are converted; the new `consulting-deck-blocks` template carries the `action-chart` definition and `jto://blocks` lists both formats. Starters adopt the house theme. Corpus template cases are replaced by block cases with new goldens.

### Patch Changes

- Updated dependencies [1812512]
- Updated dependencies [4807d5d]
- Updated dependencies [7143379]
  - @json-to-office/shared@3.0.0
  - @json-to-office/shared-docx@3.0.0
  - @json-to-office/core-docx@3.0.0
  - @json-to-office/shared-pptx@3.0.0
  - @json-to-office/jto-cli@3.0.0
  - @json-to-office/core-pptx@3.0.0
  - @json-to-office/quality@3.0.0

## 2.4.0

### Patch Changes

- 97ebe60: Fixes the playground's quality-rule table, which had drifted sixteen rules behind the engine, and adds the guard its header had been asking for.

  `quality-rules.ts` mirrors the shipped rules so the policy editor can complete and validate them. It listed 6 of 22: everything added since the original five — contrast, box overlap, placeholder text, the SVG and line-box checks, font count, palette adherence, and the new chart and table rules — was absent from both formats.

  Its header called that "a wrong hint, never a wrong analysis", and that was true of a wrong entry and wrong about a missing one. `parseQualityPolicy` refuses any rule id the table does not list, so a policy naming one of the sixteen came back `Unknown rule "pptx/box-overlap"` and never reached the server, which would have run it happily. The header now says so.

  Every rule is mirrored, in its own pack's order so the two files read side by side, with each rule's real `defaultParameters` — the WCAG ratios behind `pptx/text-contrast`, the overlap floors, the 1.08 width tolerance that is the measured error of the DOCX width model, and the chart and table limits.

  A new test compares the table against `DOCX_QUALITY_RULES` and `PPTX_QUALITY_RULES` on ids and order, category and default severity, and parameter names and default values, and checks that a policy naming any shipped rule parses. A parameter of a type the mirror cannot describe fails it too, rather than going quietly undocumented.

- Updated dependencies [ed3a991]
- Updated dependencies [22f6f3e]
- Updated dependencies [c22a911]
- Updated dependencies [4526e5a]
- Updated dependencies [102d8a2]
  - @json-to-office/quality@2.4.0
  - @json-to-office/core-docx@2.4.0
  - @json-to-office/core-pptx@2.4.0
  - @json-to-office/shared-pptx@2.4.0

## 2.3.1

### Patch Changes

- 1b070a9: The editor stops flagging a browser plugin's component as an unknown `name`.

  Every event that can change the component set fires its own schema refresh: each plugin that finishes compiling, each disk-plugin toggle, the editor mounting. On a page holding a few browser plugins that is several requests in flight at once, each carrying a different view of the plugins — and each answering with megabytes of JSON, so they do not come back in the order they were sent. Whichever answer arrived last was installed, newest or not. When an older one arrived late, Monaco was left validating against a schema built before the newest plugin existed, and the component the sidebar showed as Ready read as `Value is not accepted. Valid values: …` in the document — permanently, until a toggle or an edit forced another refresh. The margin was routinely single-digit milliseconds, so which plugins survived a page load was luck. Renaming a component is the reliable way to lose the race: the recompile it triggers refreshes on top of whatever is still in flight.

  A refresh now installs its result only if no newer refresh has started since, on the failure path as well — a request that fails late no longer rolls a newer schema back to the plugin-free defaults. Identical requests that are still in flight also share one response, which is what the schema cache behind them could never do: it is empty until the first answer lands, and the duplicates all start before that.

  That sharing needed the two reasons a schema is re-fetched to stop being the same call. Wanting an answer that is not a stored one — which every Monaco refresh wants, because the cache key cannot see a plugin rebuilt on disk under an unchanged name — is now `bypassCache`, and a request already on the wire for that exact key is still the answer being asked for. Declaring the server's answer stale stays `clearPluginSchemaCache`, and now reaches requests in flight as well: they were sent against the state just declared stale, so they are no longer handed to callers that ask after that point, and their answers no longer reach the cache.

## 2.3.0

### Patch Changes

- b73f62f: `/validate` knows the plugin components the rest of the server knows.

  The dev server's `POST /api/<format>/validate` validated against the standard components alone, so a document naming a registered plugin came back `Unknown component "weather"` — the same name the schema route had just offered for completion and the generator would have expanded happily. The route now hands the registered components to the plugin-aware validator, which defers those nodes from the standard walk and checks each one's props against the version it resolves to. With no plugins registered nothing changes: `weather` is still unknown, which is the honest answer from a server that cannot build it either.

  Doing that exposed a second defect, in `core-docx`'s plugin validator itself: its walk returned at the first node that was not a custom component instead of descending, so it only ever checked components at the top level. A plugin component inside a `section` — every real document — was never validated against its props schema, by this route or by the pre-generation gate; `city: 123` passed both and failed later inside the component's own render. It now descends whatever the node is, matching what `core-pptx` already did. Custom components carried in props rather than `children` (a header, a table cell) are still outside this pass.

  `FormatAdapter` gains an optional `validateDocumentWithPlugins(doc, plugins)`, async because the core that owns the plugin-aware validators is imported on demand. Callers with an empty registry keep using the sync `validateDocument`.

- Updated dependencies [b73f62f]
  - @json-to-office/core-docx@2.3.0

## 2.2.0

### Minor Changes

- de08c13: Disk plugins reach hosted playgrounds again, behind `PLUGIN_AUTOLOAD`.

  Loading a plugin means importing code the server found by walking its own filesystem, so in production no request may trigger it: the load route wants an API key, and a public playground — running `API_AUTH_MODE=disabled` precisely because a browser cannot keep one — has none to send. The rail listed the bundled plugins anyway, with a switch that changed nothing: `weather` completed, validated and rendered locally, and on the deployment the same document came back `Unknown component "weather"`, with no completion for the name.

  `PLUGIN_AUTOLOAD=true` is the operator granting it once, at boot, for the image's own filesystem — a different act from a caller provoking a filesystem scan, which stays refused however the flag is set. The server now preloads what it finds before it takes its first request, so nothing a request carries has to reach the disk: on-demand schema generation and the keyless `POST /discovery/load-plugins` bootstrap remain local-only, as they were. The flag defaults to on in `development` and `test` and off otherwise — a mislabelled `staging` gets the hardened default, like every other setting here — so local development is unchanged. Both hosted playgrounds in `render.yaml` set it.

  The playground no longer fires that bootstrap POST at all. Its work is the preload's now, and firing it only gave a keyless deployment a 401 to log and the first schema fetch a race to lose.

  Where it is off, the rail says so: disk plugins are still listed and still open their details — the name, the description and the props are worth reading — but their switches are disabled under a line explaining that this server does not load plugins from disk. Browser plugins are unaffected either way; their schemas are composed from what the client sends, and the server never runs them.

  Also fixes the plugin count in that eyebrow. It read `active/total` where `active` came from a persisted selection nothing ever pruned, so names of plugins the project no longer has kept counting — three of them against one discovered plugin read `3/1`. Both halves are now counted over the plugins that actually exist, and over all of them rather than the ones a filter left standing.

## 2.1.0

### Minor Changes

- 4a5c33f: Playground: a browser plugin editor and a visual theme editor, for both DOCX and PPTX.

  **Custom plugins in the browser.** `Plugins ▸ +` creates a `*.component.ts` file next to your documents, seeded with a starter component (or a renamed copy of a plugin on disk). It opens in a TypeScript editor wired to the real `@sinclair/typebox` and plugin API declarations, recompiles on every pause, and once ready joins the document schema (completions, validation) and every build. Plugin code is compiled in the page and run in a Web Worker inside a sandboxed, opaque-origin `<iframe>` with a Content Security Policy — no page, no cookies, no storage, hard time and size limits, and no network beyond the hosts you list against that plugin (the switch alone grants nothing; `connect-src` names those hosts and refuses everything else) — and expanded into standard components before any document leaves the browser; the server never executes it. Applies to Run, the quality analysis (findings are mapped back to the authored document), Compare, "Copy standard components" and downloads. Run waits for pending compiles; a document that names a disabled or broken plugin fails with a message naming the file.

  **Visual theme editor.** A theme tab opens as a form generated from the format's theme schema: colours through a picker (saturation square, hue rail, eyedropper, and the theme's own tokens as one-click references) with contrast ratios; a searchable font combobox over the safe and Google families, with the full picker one click further; page geometry in real units (DOCX); every named style with its fields, booleans as **Unset · Off · On** so an inherited value is distinct from an overridden `false`. The whole tab is form: the **Visual · JSON** switch sits in the app header while a theme is open, and the sample floats over the preview from a **Theme sample** button in the status row, repainting on each edit without moving the field being typed in. **Run sample**, in that drawer, renders a document exercising the theme through the ordinary generate + preview pipeline (as `Sample · <theme>`; Run on the theme tab refreshes it). Both views edit the same file; keys the form does not cover are preserved and listed under Advanced. Identity shows which open documents use the theme and flags a duplicate name.

  Server: `GET /api/discovery/themes/builtin` (built-in themes by value), `POST /api/discovery/schemas/document` (composes browser plugin schemas next to disk plugins; capped, rate-limited, `$id`s namespaced), `GET /api/discovery/plugins/:name/source` (same-site only; start a browser plugin from a disk one).

### Patch Changes

- Updated dependencies [3c290f6]
  - @json-to-office/core-docx@2.1.0
  - @json-to-office/core-pptx@2.1.0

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

- Updated dependencies [2d1a10b]
  - @json-to-office/core-docx@2.0.0
  - @json-to-office/shared-docx@2.0.0
  - @json-to-office/jto-cli@2.0.0

## 1.11.1

### Patch Changes

- bbb46fc: The preview now fetches a bold face for documents that ask for bold with
  `bold: true`.

  `collectReferencedWeights` narrows what the LibreOffice preview fetches to the
  weights a document actually uses, but it only counted numeric `fontWeight`
  values. `bold: true` is shorthand for `fontWeight: 700` — the schema says so and
  the compiler resolves it that way — so a document that mixes the two lost its
  bold face: referencing any numeric weight took it off the "no explicit weights"
  fallback of {400, 700}, and nothing put 700 back. The bold runs then asked the
  host for a face that was never staged, which renders as Inter on a machine with
  Inter installed and as a fallback anywhere else — the preview container ships
  only Liberation/Carlito/Caladea/DejaVu.

  `bold: true` now counts as a reference to 700, with the compiler's own
  precedence: a font that sets both takes the numeric weight, and its `bold` says
  nothing about which face is wanted. `modern-annual-report-1` goes from fetching
  Inter {400, 500, 600} to {400, 500, 600, 700}; that extra face per bold-using
  family and cold cache is the cost of the bold text rendering at all.

- Updated dependencies [bbb46fc]
  - @json-to-office/shared@1.11.1

## 1.11.0

### Minor Changes

- 3bfa61f: Inline SVG no longer dominates the cost of rendering a DOCX, and the raster
  fallback it produces can be turned off.

  Every inline SVG ships twice: the vector, which Word 2016+ and LibreOffice
  draw, and a PNG in the `fallback` slot for readers older than that. The
  fallback was rasterized one image at a time, which cost about 250ms each and
  went unnoticed while a document held a couple of dozen SVGs. Splitting the
  stock templates' page decoration into a component per motif took several of
  them past two hundred, and generation went from six seconds to seventy-seven.

  Two changes, and the second is the one that matters:

  - Rasters are produced through resvg's `renderAsync` and in a bounded batch
    rather than a serial loop. `Resvg.render()` is synchronous native code, so
    awaiting it never yields — a batch started concurrently still ran one at a
    time on the main thread, which is why simply starting them together changed
    nothing. `renderAsync` hands each raster to libuv's threadpool instead, worth
    roughly 30% (`standard-annual-report` 76.5s → 54.6s). Concurrency is capped at
    eight so the peak stays within the hosted container's memory, each raster
    already being held to a megapixel.
  - `svgRasterFallback: false` — `--no-svg-fallback` on the CLI — skips the raster
    altogether. That is the difference between 76.5s and **2.1s**, and it halves
    the package (1.10 MB → 0.57 MB), because the bulk of an artwork-heavy DOCX is
    fallback PNGs nothing modern ever draws. Rendered output is byte-identical
    through LibreOffice with the flag on or off; the vector is what gets drawn
    either way. docx.js requires the slot to be filled, so the vector bytes go in
    it — the same thing already shipped when a raster could not be produced — and
    only readers old enough to need the raster lose the image. Default is
    unchanged, so no existing output moves.

  Both preview paths take the opt-out, because a preview's answer is a PDF or a
  PNG and LibreOffice draws the vector to make it: the playground's
  `/preview/libreoffice-from-json` and the MCP server's `jto_preview`. Measured
  against the running playground, the stock templates went from 47-62s per
  preview to 5-8s, byte-identical PDFs. Downloads keep the fallback, since those
  bytes go to a reader that may be older than Word 2016.

  Corpus goldens digest every byte and none moved, which is also the check that
  `renderAsync` produces the same PNG as `render()`.

- 3bfa61f: Every stock DOCX template now draws its page decoration as one component per
  motif instead of one page-sized rendering.

  Each page carried a single page-sized SVG — or, in the `modern-annual-report-2`
  and `-3` covers, a single page-sized pptx slide rasterized to PNG — with every
  unrelated mark baked into it: a background wash, a diagonal hatch field, a lens
  motif, hairline rules. Those are now separate, individually placed components,
  which is what makes them addressable as data rather than as one opaque asset.

  Four things shaped how far the split could go:

  - `zIndex: 0` is not "unset". docx.js reads it as absent and derives
    `relativeHeight` from the image height, which put the full-page backdrop on
    top of the artwork it backs. Every motif now states an equal, non-zero
    `zIndex`: Word stacks by `relativeHeight`, LibreOffice ignores it and uses
    document order, and equal values are the one arrangement both agree on.
  - Each floating drawing costs an anchor paragraph and the schema exposes no line
    height to zero it, so 269 of them pushed `standard-annual-report` from 20
    pages to 25. Page decoration therefore lives in the section header, which
    holds the same page-relative offsets and takes no part in the body flow. Every
    section needs one — a section without a header inherits the previous
    section's, which painted one page's decoration across the next.
  - A `visual` rasterizes to opaque RGB, so its pieces may not overlap.
    `modern-annual-report-3` splits into non-overlapping clusters.
    `modern-annual-report-2`, whose every page sits on a full-canvas backdrop,
    could not — so its `rect`/`roundRect`/`ellipse`/`line`/`pie` elements are
    reauthored as inline SVG, which is transparent, and 23 of its 25 pages no
    longer need the pptx rasterizer at all. The two visuals carrying text stay
    visuals: SVG has no line wrapping.
  - PPTX has a real shape vocabulary, so `minimalist-pitch-deck`'s laptop mockup
    and chart gridlines are native shapes rather than pictures — editable in
    PowerPoint instead of flattened.

  Verified against a pre-change render of all nine templates: page counts
  unchanged and nothing solid moves. Exact pixel equality is not reachable and was
  not claimed — LibreOffice re-emits each embedded SVG through its own 1/100 mm
  grid, so hairline anti-aliasing lands differently; the check is an eroded diff
  mask, which keeps a mark that moved and discards a hairline that shifted a
  fraction of a pixel.

  Left alone deliberately: `management-plan`'s icons, since a six-path glyph is
  one mark rather than six, and `data-report-presentation`'s funnel, whose five
  polygons are irregular quadrilaterals tiling edge to edge where separate
  rasterizations would seam.

### Patch Changes

- Updated dependencies [5757874]
- Updated dependencies [64b7905]
- Updated dependencies [dd0240c]
- Updated dependencies [3bfa61f]
- Updated dependencies [c6f97a0]
  - @json-to-office/core-docx@1.11.0
  - @json-to-office/jto-cli@1.11.0

## 1.7.0

### Patch Changes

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

- e9c72fc: Hosted playground generation no longer 400s on bundled templates that ship
  their fonts as `fontRegistry` `kind:'file'` sources (vermilion-annual-report:
  "Unsafe outbound source ... local file sources are disabled for HTTP
  requests"). The template-media inliner — which already converted a discovered
  document's relative images to data URLs before safe-mode source validation —
  now also rewrites contained `{kind:'file', path}` font sources to
  `{kind:'data'}`, so the fonts pass the policy and travel to the remote
  rasterizer. Resolved font bytes are identical to the local file path, so the
  LibreOffice preview stages the same faces. A regression suite runs every
  bundled template through inlining + safe-mode validation against the
  render.yaml host allowlist.

  The playground also records template provenance (`templateSource`) when a
  discovered document is added, and sends it as `options.sourceName` instead of
  the display name — renaming a document created from a bundled template no
  longer breaks its media/font resolution.

- Updated dependencies [4b596aa]
- Updated dependencies [dc13fa7]
  - @json-to-office/shared-docx@1.7.0
  - @json-to-office/core-docx@1.7.0
  - @json-to-office/shared-pptx@1.7.0
  - @json-to-office/core-pptx@1.7.0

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

- Updated dependencies [40ceaa4]
- Updated dependencies [40ceaa4]
- Updated dependencies [40ceaa4]
  - @json-to-office/core-docx@1.6.0
  - @json-to-office/shared@1.6.0
  - @json-to-office/shared-docx@1.6.0
  - @json-to-office/quality@1.6.0

## 1.5.0

### Minor Changes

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

### Patch Changes

- Updated dependencies [9870128]
  - @json-to-office/core-pptx@1.5.0
  - @json-to-office/core-docx@1.5.0
  - @json-to-office/quality@1.5.0
  - @json-to-office/shared@1.5.0
  - @json-to-office/shared-pptx@1.5.0
  - @json-to-office/shared-docx@1.5.0
  - @json-to-office/jto-cli@1.5.0

## 1.2.0

### Patch Changes

- ad35065: Make the published PPTX schema and the PPTX validator ask for the same `props`. The generated document schema marked `props` required on every component, including `slide`, whose props are all optional — so `{ "name": "slide", "children": [...] }`, a slide that validates and renders, was flagged by every editor and agent reading that schema. In the other direction the deep validator accepted a bare `{ "name": "text" }`: `text` and `runs` are both optional fields, so an empty props object passed and a missing one passed with it, and the component that exists to draw content was allowed to carry none.

  Requiredness is now one answer per component, held in the registry and read by the schema generator and the deep walk alike: `slide` may omit `props`; every other PPTX component — the `pptx` root, `text`, `image`, `shape`, `table`, `highcharts`, `chart` — must carry it, and its absence is reported as `required_property` at that node's `/props` pointer instead of passing silently.

  **Behaviour change.** Documents that already write `props` everywhere are unaffected. Documents that omitted it on a `text` or an `image` are not: generation runs the deep validator, so those used to produce a file — a slide with nothing drawn on it — and now fail validation with a pointer to the node. That is the intended outcome for `text`, whose whole purpose is the content the key carries; `image` follows because the published schema has required `props` there since it was first generated, and reading the schema's own answer instead would have loosened that contract rather than fixed the disagreement. `image` remains half enforced: the missing key is caught, an empty `"props": {}` is not, since a sourceless image is an `IMAGE_NO_SOURCE` warning at generation rather than an error.

  Three smaller divergences on the same key close with it. `"props": null` was read as an omission by the nested walk — in both formats — while the schema typed the key as an object; it is now reported as a type error at the key it was written on. A slide's `placeholders` record accepted the whole component union, so a `slide`, or the `pptx` root, could sit in a title slot: placeholder values are narrowed to what a slide's `children` accept, in the schema and the walk together, and `jto_describe_component` now names those six components in the slot's schema instead of every component there is. And a registered plugin component may no longer omit `props`, which the published plugin branch has always required — the walk checks the key's presence and leaves its contents to the plugin layer, so the failure arrives as `required_property` at the node rather than as "expected object" from inside the plugin check.

  The generated schemas also declare `$schema` as `http://json-schema.org/draft-07/schema#`, draft-07's own `$id`. The previous `https://` spelling read as an unknown dialect, so a consumer had to rewrite the field or pass `validateSchema: false` before a stock Ajv would compile the schema at all.

  Released as a minor rather than a major deliberately: every document the validator starts rejecting was already invalid against the published JSON Schema for that component, so this brings the runtime into line with the contract it documents rather than changing that contract. The one contract that does change — `slide`'s `props` becoming optional — only accepts more.

- Updated dependencies [ad35065]
- Updated dependencies [ad35065]
- Updated dependencies [ad35065]
  - @json-to-office/core-pptx@1.2.0
  - @json-to-office/jto-cli@1.2.0
  - @json-to-office/shared-pptx@1.2.0
  - @json-to-office/shared-docx@1.2.0
  - @json-to-office/shared@1.2.0

## 1.0.0

### Patch Changes

- d145c9c: Remove the retired generic component-cache subpath and its unused public
  helpers. Renderer generation remains stateless; only document-output, asset,
  font and rasterizer caches remain.

  Rename the format-adapter reset hook from `clearComponentCache` to
  `resetCacheStats`, matching its remaining responsibility, and update the
  playground cache-clear message.

- Updated dependencies [cea7b6b]
- Updated dependencies [767552d]
- Updated dependencies [7319f5f]
- Updated dependencies [39b2ced]
- Updated dependencies [a05a152]
- Updated dependencies [d145c9c]
  - @json-to-office/core-docx@1.0.0
  - @json-to-office/shared@1.0.0
  - @json-to-office/core-pptx@1.0.0
  - @json-to-office/shared-docx@1.0.0
  - @json-to-office/shared-pptx@1.0.0
  - @json-to-office/jto-cli@1.0.0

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

- Updated dependencies [8b73a8d]
  - @json-to-office/core-docx@0.38.1
  - @json-to-office/shared-docx@0.38.1

## 0.38.0

### Patch Changes

- 5ff7bba: Build the hosted playground image on `node:22-trixie-slim`.

  Debian bookworm is frozen at LibreOffice 7.4, which cannot parse a table-of-
  contents field nested in a `w:sdt` and prints the raw field instruction into
  the document instead — visible on every hosted PDF with a TOC. Trixie carries
  LibreOffice 25.2, which renders it correctly, and Node 22.

  The suite is pinned explicitly (`-trixie-slim`, not `-slim`) so the LibreOffice
  version cannot move when Docker retags the default.

- Updated dependencies [5ff7bba]
- Updated dependencies [10d3b4f]
  - @json-to-office/core-docx@0.38.0
  - @json-to-office/shared-docx@0.38.0
  - @json-to-office/jto-cli@0.38.0

## 0.37.0

### Patch Changes

- Updated dependencies [7010348]
  - @json-to-office/shared-docx@0.37.0
  - @json-to-office/core-docx@0.37.0
  - @json-to-office/jto-cli@0.37.0

## 0.36.0

### Patch Changes

- Updated dependencies [c89a2d8]
  - @json-to-office/core-pptx@0.36.0
  - @json-to-office/jto-cli@0.36.0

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
  - @json-to-office/shared-docx@0.35.0
  - @json-to-office/shared-pptx@0.35.0
  - @json-to-office/core-docx@0.35.0
  - @json-to-office/core-pptx@0.35.0
  - @json-to-office/jto-cli@0.35.0

## 0.34.0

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
  - @json-to-office/jto-cli@0.34.0

## 0.33.2

### Patch Changes

- d94be7f: Harden on-demand plugin loading for schema generation (review follow-ups to
  the load-on-demand fix):

  - Production keeps its authorization policy: on-demand loading is a
    dev-playground affordance, so in production `/discovery/schemas/document`
    no longer triggers plugin discovery — loading stays behind the
    authenticated `POST /load-plugins`, and schema generation falls back to
    whatever is already registered.
  - `PluginRegistry.discoverAndLoad()` now coalesces concurrent callers into a
    single discovery pass, so the bootstrap POST and on-demand schema loads
    racing on page load no longer double-walk the project or re-import plugins.

- Updated dependencies [d94be7f]
  - @json-to-office/jto-cli@0.33.2

## 0.33.1

### Patch Changes

- c441087: Plugin components reliably reach editor schemas: the document-schema endpoint
  loads requested plugins on demand instead of depending on the playground's
  bootstrap `POST /load-plugins` having run first.

  The playground fires that bootstrap POST and the first schema fetch in
  parallel on page load. When the schema request won the race — or the POST
  failed — the plugin registry was empty, the requested plugins were silently
  dropped, and Monaco kept (and cached) a plugin-less schema: enabled components
  neither completed under `name` nor validated, until a plugin toggle forced a
  refetch. `/discovery/schemas/document` now ensures the requested plugins are
  registered before generating (in-flight-guarded discover-and-load; the
  registry's load fingerprint makes repeats a no-op), so any schema request is
  correct regardless of client bootstrap order.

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
  - @json-to-office/shared-docx@0.33.0
  - @json-to-office/shared-pptx@0.33.0
  - @json-to-office/core-docx@0.33.0
  - @json-to-office/core-pptx@0.33.0
  - @json-to-office/jto-cli@0.33.0

## 0.32.0

### Minor Changes

- e67aa4e: Playground sidebar gains an Outline section — a semantic table of contents
  for the document in the active editor tab.

  PPTX documents outline as numbered slides labeled by their title text, with
  per-component rows (text, chart, table, image, shape…) carrying type icons
  and content snippets. DOCX documents outline as the heading hierarchy —
  non-heading components nest under their preceding heading, and untitled
  `section` containers borrow their first heading or paragraph as a label.
  Theme files outline as their top-level keys with nested keys and value
  previews one level down.

  The tree is bidirectionally synced with Monaco: clicking a node reveals and
  flashes its JSON range, and moving the cursor highlights (and auto-expands
  to) the node it sits inside. Nodes containing schema validation errors show a
  red dot, propagated to their ancestors. Sibling nodes can be drag-reordered —
  moving a slide, or a whole DOCX heading section with all its content, as a
  single undoable text edit that preserves formatting and keeps collapsed
  long-string chips intact (the collapse controller gained a
  `resyncDecorations()` primitive that re-anchors chips to their sentinels
  after text moves).

  The outline is built with jsonc-parser's error-tolerant `parseTree`, so it
  stays alive while the JSON is temporarily invalid mid-edit.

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

- 0b021e5: PPTX slides accept `meta.title` — an authoring-only label, symmetric to the
  DOCX section `meta.title`: never rendered (generated .pptx is byte-identical
  with or without it), surfaced by editors and the playground outline as the
  slide's label.

  The outline's derived slide labels also got smarter for documents without
  explicit labels: template-driven slides now read their `title`/`subtitle`
  placeholders (previously such decks labeled as "Slide N"), and multi-line
  titles are joined onto one line instead of truncating at the first line
  break. All stock pptx templates ship with curated `meta.title` labels where
  the derived label was weak or duplicated.

### Patch Changes

- d4f93f2: Restructure the modern-annual-report-1/2/3 templates from a single section
  holding ~400 components into one section per page (24 sections each). The
  empty pageBreak-carrying delimiter paragraphs are replaced by explicit
  `section` components with `pageBreak: true`, matching the structure the
  layout engine was already producing internally (the generated documents
  carried 24 sectPr before and after). Rendered output is pixel-identical on
  every page of all three templates; the sidebar outline now shows a navigable,
  reorderable table of contents for them instead of one opaque section.
- Updated dependencies [b2b0bd3]
- Updated dependencies [0b021e5]
  - @json-to-office/shared-docx@0.32.0
  - @json-to-office/core-docx@0.32.0
  - @json-to-office/shared-pptx@0.32.0
  - @json-to-office/jto-cli@0.32.0
  - @json-to-office/core-pptx@0.32.0

## 0.31.1

### Patch Changes

- 0c740b0: Fix "Copy standard components" 400 for documents referencing bundled media.

  In safe mode, `/standard-components` validated the raw definition against the
  outbound-source policy, so any discovered document referencing relative
  `media/...` paths was rejected with a 400 — while `/generate` accepted the same
  document because it inlines discovered media first. The route now mirrors
  `/generate`'s prologue (sourceName → baseDir → inline media before source
  validation) and passes `customThemes` through as a theme registry instead of
  forcing the first custom theme. The playground client now sends
  `options.sourceName` and the current custom themes with the request, and reads
  the server's `error` field so the toast shows the real failure reason instead
  of "Request failed with status 400".

- 8ce36da: Richer, more honest generation loading UI in the playground.

  The full-screen "Generating Document" loader now shows the document's title,
  a summary of what's being built (sections, visuals, images, tables,
  paragraphs…), a live elapsed timer, and — once a build takes more than a few
  seconds — rotating context hints tuned to the document (e.g. how many visuals
  are being rasterized and that later builds reuse the cache). The active stage
  uses an honest indeterminate sweep instead of a fake full progress bar, with
  proper check icons for completed stages. The overlay shown over an existing
  preview during rebuilds gains the stage message and elapsed time. Both
  surfaces get a Cancel button wired to a new store-registered abort that
  cancels the in-flight build quietly (no error banner).

- Updated dependencies [3dac998]
  - @json-to-office/shared-docx@0.31.1

## 0.31.0

### Patch Changes

- 6b0545a: fix: make cache observability truthful and cross-render caching real (#156)

  The Cache Performance modal was structurally blind: component types that
  bypass the cache by design recorded nothing, the visual rasterizer's two
  caches exposed no stats, per-render date keys killed every cross-render
  lookup for date-less documents, repeated `/load-plugins` calls reset the
  stats before they meant anything, and "Clear all caches" wasn't.

  - `core-docx`: design-bypassed renders are counted per type with a reason
    (`getComponentBypassStats`; included in `getComponentCacheStats`). The
    generation date only joins a component's cache key when its props or
    children reference a date-sensitive placeholder (`{DATE}`, `{DATETIME}`,
    `{YEAR}`, custom registrations — `{PAGE}`/`{TOTAL_PAGES}` are field
    codes and excluded), so date-less components hit across renders. The
    visual pre-pass exports cumulative dedupe counters
    (`getVisualPrepassStats`).
  - `jto-cli`: the rasterizer exposes `getRasterizerCacheStats()` (disk
    hits/misses, batch dedupe, rendered/failed, PNG entries and bytes) and
    `clearRasterizerCache()`. `PluginRegistry` fingerprints each loaded set
    (paths + mtimes + sizes): reloading an unchanged set is a no-op — no
    re-import, no cache invalidation — and a changed set invalidates ONCE
    per batch instead of once per plugin.
  - `jto`: `/cache-stats` returns the rasterizer block and bypassed-type
    rows; the modal renders "uncached by design" rows and a Visual
    Rasterizer section. `DELETE /cache` now also clears the component
    render cache and the rasterizer PNG disk cache. The client collapses
    concurrent load-plugins calls into one request.

- Updated dependencies [6b0545a]
  - @json-to-office/core-docx@0.31.0
  - @json-to-office/jto-cli@0.31.0

## 0.30.0

### Patch Changes

- 6f27201: fix: make the playground's "Copy standard components" reliable and cheap (#155)

  The action failed two ways: it was silently disabled until the first Run
  (gated on the generated output instead of the editor document), and when it
  did run, the clipboard write happened after a slow server round trip — the
  click's user activation had expired, so Chromium rejected the write with
  `NotAllowedError` even though the request succeeded. The endpoint was slow
  by construction: it used the deprecated `getStandardComponentsDefinition`,
  which runs a full generation (LibreOffice visual rasterization included)
  just to surface the JSON tree.

  - `core-docx`: new `expandStandardDefinition()` on plugin generators —
    validation, theme resolution, custom-component expansion, and
    normalization only. No fonts, no layout, no rendering, no external
    services. Returns `StandardDefinitionResult`.
  - `jto-cli`: `GeneratorResult.getStandardDefinition` wires the new cheap
    path (replaces the deprecated `getStandardComponentsDefinition`
    pass-through, which no longer had in-repo callers).
  - `jto` server: `/standard-components` uses the expansion-only path and
    maps validation failures to 400 instead of 500.
  - `jto` playground: the clipboard write starts synchronously inside the
    click (promise-payload `ClipboardItem`), so the browser authorizes it
    while the gesture is live and the payload resolves when the fetch lands;
    a denied write falls back to a dialog with the JSON and its own Copy
    button. The menu item is enabled from the editor's active document (works
    before the first Run, themes excluded) and explains itself with a tooltip
    when no document is open.

- Updated dependencies [6f27201]
  - @json-to-office/core-docx@0.30.0
  - @json-to-office/jto-cli@0.30.0

## 0.29.0

### Minor Changes

- b536bb6: feat: coalesce per-document visual rasterization into batched calls (#153)

  A docx render used to rasterize each `visual` component with its own
  `/rasterize` round trip and its own LibreOffice launch — ~25 sequential
  calls for the bundled annual-report templates, which starved the render
  server's rate limit (#152).

  Rendering now runs a per-document pre-pass that collects every enabled
  visual, dedupes identical ones, and rasterizes them together. A batch is N
  independent single-slide decks converted in ONE soffice launch (the launch
  is the amortized cost): each slide keeps its own PDF/PNG, its own size and
  dpi — so nothing is grouped and no page↔visual index mapping exists — and
  its cache key is identical to the single-slide path, so batch and single
  share the disk cache.

  - `shared`: `PptxRasterizeBatch*` types, `PptxBatchRasterizer`,
    `PptxServiceConfig.renderBatch`, `MAX_RASTERIZE_BATCH_SLIDES`.
  - `jto-cli`: `createLibreOfficePptxBatchRasterizer()`; single and batch
    share one engine with per-slide results, and a slide whose PDF is missing
    after a batch launch is retried once in isolation.
  - `core-docx`: `renderDocument` pre-pass seeding a keyed result map;
    `renderVisualComponent` falls back to per-visual rasterization on any
    miss, so old servers (404 on the batch route), transport failures, or
    collection gaps degrade to today's behavior. `flattenVisuals` accepts
    `rasterizeBatch`.
  - `jto`: additive `POST /rasterize/batch` on both surfaces (playground +
    render server) with per-slide validation, source policy, and 200-with-
    item-errors semantics; shares middleware and one rate-limit bucket with
    `/rasterize`. Per-slide errors are stage-tagged: slide-content (`build`)
    errors surface verbatim, tooling errors are sanitized to a generic
    message (raw detail goes to the server log). Both routes enforce an
    estimated pixel budget (64MP/slide, 256MP/batch).

  Robustness bounds: the engine runs against a wall-clock deadline (one
  batch-scaled soffice window + one pdftoppm window), isolated retries for
  missing PDFs are capped at 3, and a batch where nothing converted fails
  fast instead of retrying per slide.

  One document is now ~one request and ~one soffice launch, so public
  rasterize rate limits can come back down.

### Patch Changes

- Updated dependencies [b536bb6]
  - @json-to-office/shared@0.29.0
  - @json-to-office/core-docx@0.29.0
  - @json-to-office/jto-cli@0.29.0
  - @json-to-office/core-pptx@0.29.0
  - @json-to-office/shared-docx@0.29.0
  - @json-to-office/shared-pptx@0.29.0

## 0.28.1

### Patch Changes

- 00a5329: fix(server): inline bundled template media as data URLs in safe mode

  Deployed playgrounds run with `OUTBOUND_SOURCE_MODE=safe`, which rejects the
  relative `media/...` paths every bundled template ships with — and docx
  `visual` components ship their JSON to the remote rasterizer, which has no
  access to those files anyway. When a request's `sourceName` matches a
  server-discovered document, its relative image references (image components,
  `{ image: { path } }` backgrounds, visual elements) are now resolved against
  the document's directory, containment-checked, and inlined as `data:` URLs
  before outbound-source validation. Arbitrary client paths stay blocked;
  development mode keeps filesystem resolution untouched.

## 0.28.0

### Minor Changes

- a033a8b: Relative image/media paths now resolve against the document's own directory instead of `process.cwd()` (#142). New `baseDir` option on core generation (`generateBufferFromJson` et al.), plugin builders (constructor + per-call), CLI `generate` (auto-set to the input file's directory), the playground server (via `options.sourceName` mapped through discovery), and the pptx rasterizer request (docx `visual` components forward it). cwd stays the fallback when no baseDir is provided. Stock template media paths shrunk to document-relative `media/...`; stale `templates` entry dropped from `packages/jto` package `files`.

### Patch Changes

- Updated dependencies [a033a8b]
  - @json-to-office/core-docx@0.28.0
  - @json-to-office/core-pptx@0.28.0
  - @json-to-office/shared@0.28.0
  - @json-to-office/jto-cli@0.28.0
  - @json-to-office/shared-docx@0.28.0
  - @json-to-office/shared-pptx@0.28.0

## 0.27.0

### Patch Changes

- Updated dependencies [43defd5]
  - @json-to-office/core-docx@0.27.0
  - @json-to-office/core-pptx@0.27.0
  - @json-to-office/jto-cli@0.27.0

## 0.26.0

### Patch Changes

- fae67ed: Ship the eight stock templates with the playground.

  They lived in the repo-root `templates/` directory, which the Docker image
  never copies, so the deployed DOCX and PPTX playgrounds listed none of them.
  Moved the documents and their media under
  `packages/jto/src/client/public/templates/`, next to the Company deck
  templates that already reach the deployed playgrounds, and rewrote the image
  paths to match — they resolve against the process CWD, which is the repo root
  locally and `/app` in the container.

- Updated dependencies [df039c1]
- Updated dependencies [6aa719e]
  - @json-to-office/core-pptx@0.26.0
  - @json-to-office/jto-cli@0.26.0

## 0.25.0

### Patch Changes

- 2801ec4: Fix the playground JSON editor having no schema bound to its models: the
  editor now builds a model URI carrying the format's double extension so it
  matches the schema's `fileMatch`, restoring schema-driven completions,
  validation and hovers. Root `children` in the exported document schema also
  now accepts `section` plus everything a section accepts, matching what the
  validator and generator have always taken.
- Updated dependencies [2801ec4]
- Updated dependencies [f3b3674]
- Updated dependencies [96c30b3]
  - @json-to-office/shared-docx@0.25.0
  - @json-to-office/core-docx@0.25.0
  - @json-to-office/core-pptx@0.25.0
  - @json-to-office/shared-pptx@0.25.0
  - @json-to-office/shared@0.25.0
  - @json-to-office/jto-cli@0.25.0

## 0.24.0

### Minor Changes

- 5e6f5df: Rebuild the playground sidebar around the files you have open.

  The rail carried two competing ideas at once. "Active Documents" and "Active
  Themes" were the working set; "Discovered Resources" was the library — but the
  library nested its files two levels deep (Discovered Resources → Project
  Documents → the file), so a 256px column spent roughly 40px of its width on
  chrome before showing a filename. There was no way to search any of it. With a
  dozen documents, themes and plugins in the project, scanning was the slowest
  thing about the panel.

  The library sections are now top level, one indent, one neutral tree guide. A
  single filter across the top narrows open files, project files and plugins
  together, auto-expanding whatever still has matches; `/` focuses it, `Esc`
  clears it, and matched runs are marked with weight rather than a tint, because
  every hue in this rail already means something.

  State reads more precisely and more quietly. The file icon no longer swaps to a
  play glyph when a document is previewing — that swap cost the only cue
  distinguishing a document from a theme. Instead exactly one row carries a filled
  bed and a `--primary` stripe (the one the editor has open), while previewing and
  theme-in-use are marked with a `--data-blue` or `--warning` dot on the trailing
  edge. Decorative left stripes are gone from the library rows, so a stripe now
  only ever means "open in the editor". The collapsed rail shows real file icons
  in place of two-letter monograms, which had rendered both `contract-v1` and
  `contract-v2` as "CO".

  Rows are denser (28px, 13px text, 14px icons) and each one reveals an overflow
  menu on hover — rename, download and delete had been reachable only by
  right-clicking. Empty sections are buttons that create the thing they are empty
  of. Plugin names now label their switch, so toggling a plugin is a 28px row
  target rather than an 18px track.

  Muted text was recalibrated: several rail values sat below WCAG AA (section
  labels at 3.4:1, counts at 2.1:1). Rail text now lives in a documented
  `/65`–`/85` opacity band and takes its hierarchy from size, weight and uppercase
  tracking instead of fading out.

  Two dead paths went with the rewrite: a `SchemaDialog` whose open-state setter
  was never called, and a per-render `JSON.parse` of every open document feeding an
  indicator prop the row component ignored.

- 5e6f5df: Align the playground UI with the Wiseair design system.

  The playground now runs on the Banani tokens from `wiseair-mono/apps/dashboard`.
  Light is the cool-grey enterprise surface (canvas `#f4f6f9`, white panels,
  `#e2e6ed` hairlines, Brand Slate `#383F5D` primary, `#546f9c` secondary text).
  Dark is a surface ramp rather than one flat near-black — canvas `#1D2130` → card
  `#282c3e` → subtle fill `#3b4054` → border `#494e65`, over a recessed `#10141e`
  sidebar rail — so cards, popovers and muted fills stay distinguishable from each
  other. Also: the 2/4/6/10px radius ladder, the dense 11/13/14/16/20/24/30/36
  type scale, and self-hosted Inter in place of Geist (dropping a render-blocking
  Google Fonts request).

  Ad-hoc Tailwind palette colors scattered across the sidebar, warnings panel,
  preview status bar and schema viewer are gone; document and theme states now use
  the system's own vocabulary (`success`, `warning`, `destructive`, `data-blue`,
  `accent2`, `header-bg`, `sidebar-accent`) with the dashboard's soft-wash callout
  recipe, so they read as one system in both themes.

  Components follow the same recipes: flat surfaces separated by hairlines rather
  than shadows, 2px-cornered controls, 4px badges, 6px floating overlays. The
  Monaco editor gets `jto-light` / `jto-dark` themes so the editor pane is painted
  from the same surface tokens as the rest of the shell instead of stock white /
  `#1E1E1E`.

### Patch Changes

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

- Updated dependencies [5e6f5df]
  - @json-to-office/shared-docx@0.24.0
  - @json-to-office/shared-pptx@0.24.0
  - @json-to-office/core-docx@0.24.0
  - @json-to-office/jto-cli@0.24.0
  - @json-to-office/core-pptx@0.24.0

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

### Patch Changes

- Updated dependencies [cd2f5f4]
  - @json-to-office/shared-docx@0.23.0
  - @json-to-office/core-docx@0.23.0
  - @json-to-office/jto-cli@0.23.0

## 0.22.0

### Minor Changes

- e311268: fix(cli): honour `PORT` in `jto dev`, and drop the dev-server config keys nothing read

  `PORT` was parsed in two places and read in neither: the dev server took its port from `-p`, the config file, or a `server.port === 3003` sentinel that stood in for "the user did not choose a port". The sentinel could not tell an untouched default from a deliberate `3003`, so `jto pptx dev` with `PORT=3003` — or with `"server.port": 3003` in the config file — bound 3004 instead.

  - `loadConfig` resolves the port in one place: config file > `PORT` > the caller's default > the packaged `3003`. `dev -p` still outranks all of them.
  - `loadConfig` takes an optional second argument (`{ defaultPort }`), so `dev` supplies the format's port instead of the loader emitting a magic value the caller has to recognise. The parameter is optional and existing call sites keep working.
  - The returned config is a fresh `structuredClone` of the defaults on every load, including the failure path. `dev -p` writes straight into `config.server.port`, which used to mutate the shared module-level `defaultConfig`, leaking one command's port into every later load in the same process.
  - A config file that fails schema validation still falls back to defaults, but the fallback now honours `PORT` and the caller's default rather than always returning `3003`.
  - The dev-server config schema keeps only what the dev server reads (`mode`, `server.port`, `server.host`, `development.hmrPort`). `server.cors.*`, `api.*`, `playground.*`, `paths.*`, and `development.hmr` / `sourceMap` / `verbose` are gone rather than left to imply an effect they never had. Unknown keys still validate, so a config file that still carries them keeps loading and they keep being ignored. CORS is configured through `CORS_ORIGIN`.
  - `jto`'s server config no longer parses `PORT` and `UPLOAD_DIR` into an object nobody consulted; the listener's port comes from the CLI config above.

  **Behaviour changes to expect when upgrading:**

  - **`PORT` now decides the dev-server port** when `-p` is absent and the config file sets no `server.port`. A deployment that exports `PORT` for some other process and previously landed on 3003/3004 will now bind `$PORT`. Pin the port with `-p` or `server.port` if you need the old value.
  - **`PORT=3003 jto pptx dev` binds 3003**, not 3004.

  Port parsing is strict: `Number.parseInt` stops at the first non-digit, so `PORT=8080x` used to bind 8080. Both `PORT` and `--port` now require a complete integer in range, and an invalid `--port` fails with a clear message instead of silently binding elsewhere. `loadConfig` also survives a malformed config file — a top-level `null`, or `"server": null`, previously threw while computing the fallback port and skipped the warn-and-default path that exists for exactly that case.

### Patch Changes

- Updated dependencies [e311268]
- Updated dependencies [e311268]
- Updated dependencies [e311268]
- Updated dependencies [e311268]
- Updated dependencies [e311268]
- Updated dependencies [e311268]
- Updated dependencies [e311268]
- Updated dependencies [e311268]
- Updated dependencies [e311268]
- Updated dependencies [e311268]
  - @json-to-office/shared@0.22.0
  - @json-to-office/shared-docx@0.22.0
  - @json-to-office/core-docx@0.22.0
  - @json-to-office/core-pptx@0.22.0
  - @json-to-office/jto-cli@0.22.0
  - @json-to-office/shared-pptx@0.22.0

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
  - @json-to-office/core-pptx@0.21.0
  - @json-to-office/jto-cli@0.21.0
  - @json-to-office/shared-docx@0.21.0
  - @json-to-office/shared-pptx@0.21.0
  - @json-to-office/shared@0.21.0

## 0.20.0

### Patch Changes

- Updated dependencies [bc15ebf]
- Updated dependencies [bc15ebf]
- Updated dependencies [de4d21c]
  - @json-to-office/core-pptx@0.20.0
  - @json-to-office/core-docx@0.20.0
  - @json-to-office/shared-pptx@0.20.0
  - @json-to-office/jto-cli@0.20.0
  - @json-to-office/shared-docx@0.20.0

## 0.19.0

### Patch Changes

- Updated dependencies [a332658]
  - @json-to-office/shared-docx@0.19.0
  - @json-to-office/shared-pptx@0.19.0
  - @json-to-office/core-docx@0.19.0
  - @json-to-office/core-pptx@0.19.0
  - @json-to-office/jto-cli@0.19.0

## 0.18.0

### Patch Changes

- Updated dependencies [a079015]
- Updated dependencies [71faefc]
  - @json-to-office/core-docx@0.18.0
  - @json-to-office/shared-docx@0.18.0
  - @json-to-office/core-pptx@0.18.0
  - @json-to-office/shared-pptx@0.18.0
  - @json-to-office/jto-cli@0.18.0

## 0.17.2

### Patch Changes

- f379ba0: fix(playground): expand collapsed long-string sentinels before preview/build

  The long-string collapser rewrites the Monaco model text, replacing a value's hidden middle with a `§jtoc:<id>§` sentinel that only `toStorageValue()` restores. The save path called it, but the Run/preview path (`preview:flushAndBuild`) read `editor.getValue()` raw at three points, leaking sentinels into the rendered document (and persisting them back into the store).

  The per-editor `toStorageValue` reconstructor is now exposed on the editor refs store and applied to every live-text read feeding `saveDocument`, `updateTheme`, and `buildDocument`.

  Copy and cut were leaking the sentinel too — the hidden `§jtoc:<id>§` is real model text, so a selection crossing a collapsed chip put the sentinel on the clipboard. `copy`/`cut` are now intercepted in the capture phase and the clipboard is rewritten with the reconstructed value (cut also deletes the selection).

## 0.17.0

### Minor Changes

- 743ee97: feat(playground): collapse very long JSON strings into clickable chips

  Long string values (base64 images, embedded SVGs, big data blobs) wrap into hundreds of rows with wordWrap on, making the editor unusable. The JSON editor now collapses the middle of any value over 200 chars into a hidden sentinel rendered as a clickable chip, keeping a visible head and tail (e.g. `"data:image/png;base64,iVBOR …⟨12.4 KB⟩… AAAA"`). Clicking the chip toggles expand/collapse.

  - In-place, same-line collapse keeps every other line number valid (validation markers, folding, minimap unaffected).
  - Lossless saves: the full document text is reconstructed before persisting; build/preview/export always see the real value.
  - Controlled-value save echoes are ignored so chips and the cursor never thrash while editing.
  - Escape-safe head/tail slicing so non-base64 strings never get cut mid-escape.
  - Validation markers that fall inside a collapsed chip are filtered out.

### Patch Changes

- Updated dependencies [542f8ad]
  - @json-to-office/shared-docx@0.17.0
  - @json-to-office/core-docx@0.17.0
  - @json-to-office/jto-cli@0.17.0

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
  - @json-to-office/jto-cli@0.16.0
  - @json-to-office/core-pptx@0.16.0
  - @json-to-office/shared-pptx@0.16.0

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
  - @json-to-office/jto-cli@0.15.0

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
  - @json-to-office/jto-cli@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [8744ad2]
- Updated dependencies [755d812]
  - @json-to-office/shared@0.13.0
  - @json-to-office/core-docx@0.13.0
  - @json-to-office/core-pptx@0.13.0
  - @json-to-office/jto-cli@0.13.0
  - @json-to-office/shared-docx@0.13.0
  - @json-to-office/shared-pptx@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [c4a57aa]
- Updated dependencies [c4a57aa]
  - @json-to-office/core-docx@0.12.0
  - @json-to-office/shared@0.12.0
  - @json-to-office/core-pptx@0.12.0
  - @json-to-office/jto-cli@0.12.0
  - @json-to-office/shared-docx@0.12.0
  - @json-to-office/shared-pptx@0.12.0

## 0.11.2

### Patch Changes

- 77e3085: Add Alternative deck and Brand template pptx samples; show template title/description on a second line in the playground document picker; allow select trigger to wrap long values.

## 0.11.0

### Minor Changes

- 7f9679b: Introduce `@json-to-office/jto-cli`, a lightweight CLI package containing only the non-playground commands (`generate`, `validate`, `schemas`, `discover`, `init`, `fonts`). Install it instead of `@json-to-office/jto` in CI or scripting contexts to skip the React/Monaco/Vite/AI-SDK playground deps.

  `@json-to-office/jto` is unchanged for users — it now depends on `jto-cli` and adds the `dev` playground command on top, so `jto docx dev` / `jto pptx dev` still work as before.

  Note: the binary in `@json-to-office/jto-cli` is `jto-cli`, not `jto` — update CI scripts that previously invoked `jto` accordingly.

### Patch Changes

- Updated dependencies [7f9679b]
  - @json-to-office/jto-cli@0.11.0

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
  - @json-to-office/shared-docx@0.9.0
  - @json-to-office/shared-pptx@0.9.0
  - @json-to-office/core-docx@0.9.0
  - @json-to-office/core-pptx@0.9.0

## 0.8.3

### Patch Changes

- 6e45a99: fix: sanitize theme key to prevent prototype pollution and guard against undefined themes

## 0.8.2

### Patch Changes

- a5e4e91: Fix Windows build: replace shell-escaped inline Node scripts with cross-platform path.join

## 0.8.1

### Patch Changes

- 2224cfd: Auto-wrap raw document JSON body and include paths in validation errors; replace shell cp with cross-platform Node.js equivalents

## 0.8.0

### Patch Changes

- Updated dependencies [b1af6ef]
  - @json-to-office/core-docx@0.8.0
  - @json-to-office/shared-docx@0.8.0
  - @json-to-office/core-pptx@0.8.0
  - @json-to-office/shared-pptx@0.8.0
  - @json-to-office/shared@0.8.0

## 0.7.0

### Minor Changes

- c0bd927: Add generator-level services config for Highcharts export server endpoint and auth headers

### Patch Changes

- Updated dependencies [c0bd927]
  - @json-to-office/shared@0.7.0
  - @json-to-office/core-docx@0.7.0
  - @json-to-office/core-pptx@0.7.0
  - @json-to-office/shared-docx@0.7.0
  - @json-to-office/shared-pptx@0.7.0

## 0.6.0

### Patch Changes

- 84299d3: Remove placeholder header/footer component types and exports. Centralize image type detection and ImageRun construction. Support percentage strings (e.g., "50%") for floating position offsets and wrap margins, resolved against page or available dimensions. Fix table cell backgroundColor defaulting to transparent when unset.
- Updated dependencies [84299d3]
  - @json-to-office/shared-docx@0.6.0
  - @json-to-office/core-docx@0.6.0

## 0.5.3

### Patch Changes

- a89a7cc: feat: use Monaco built-in JSON schema validation for theme editor

  Replace custom `validateThemeJson` marker-setting with Monaco's native `onValidate`, add ValidationPanel/StatusBar UI, and tighten theme schemas with `additionalProperties: false`.

- Updated dependencies [a89a7cc]
  - @json-to-office/shared-docx@0.5.3

## 0.5.2

### Patch Changes

- 662bef5: feat: default to LibreOffice renderer in both docx and pptx playgrounds, add fidelity warning for docxjs

## 0.5.1

### Patch Changes

- 7ae10c1: Improve sidebar collapsed state UX: faster expand/collapse animation (300ms simultaneous vs 450ms sequential), wider collapsed rail (48px), 2-char doc badges, distinguishable theme badges, tooltip on add buttons, and accessibility attributes.

## 0.5.0

### Minor Changes

- bcd6237: feat(jto): add AI feature flag (AI_ENABLED / VITE_AI_ENABLED env vars), fix prod static serving, respect NODE_ENV for config mode, add Render blueprint for DOCX + PPTX deployment
- b34970d: feat: upgrade JSON template examples to Wiseair-level quality

  - Rewrite proposal (apex theme), technical-guide (devportal theme), invoice (modern table styling)
  - Replace Charts Demo with Lumina Analytics deck (39K, 15 slides, all native chart types, grid + templates + decorative shapes)
  - Rewrite pitch-deck as Meridian Series B (29K, 9 slides, grid + templates + decorative shapes)
  - Add 4 custom themes: apex, devportal (DOCX), lumina, meridian (PPTX)
  - Modern table styling: hide vertical inside borders, cell padding, headerCellDefaults
  - Delete 7 low-quality templates: Sales Deck, Company Branding, Product Launch, Dashboard, Charts Demo, quarterly-report, annual-review
  - Remove quarterlyReportExample export from core-docx

### Patch Changes

- 9972863: fix(jto): reinforce `{ name, props }` component format in all PPTX AI prompts to prevent non-compliant template output
- Updated dependencies [b34970d]
  - @json-to-office/core-docx@0.5.0

## 0.4.1

### Patch Changes

- 5b07742: Auto-detect LibreOffice on Windows default install paths

## 0.3.6

### Patch Changes

- 985ac6c: Add explicit "no tools" instruction to AI system prompt so the model outputs JSON directly instead of complaining about missing file-editing tools.

## 0.3.5

### Patch Changes

- 8e99808: Upgrade ai 6.0.116→6.0.141, @ai-sdk/react 3.0.118→3.0.143, ai-sdk-provider-claude-code 3.4.3→3.4.4 to fix stream validation crash on tool-output-available events with providerMetadata.

## 0.3.4

### Patch Changes

- 411fa3e: Disable filesystem tools (Read, Write, Edit, Glob, Grep, Bash, Agent) in AI chat provider to prevent crash when Claude Code autonomously reads large files. Also disable session persistence and improve error detection for oversized requests.

## 0.3.3

### Patch Changes

- ce2016f: fix(jto): include prompt .md files in published package via tsup onSuccess copy
- 3553ec5: fix(jto): always show add buttons for documents and themes in sidebar

## 0.3.2

### Patch Changes

- e96c957: Upgrade Radix UI dependencies and fix vite manualChunks to scope matching to node_modules

## 0.3.0

### Patch Changes

- de674e0: feat(schema): per-container narrowed children validation for DOCX and PPTX

  Each container component now declares its `allowedChildren`, and the schema
  generator builds per-container children unions instead of one flat recursive
  union. Monaco immediately flags invalid nesting (e.g. heading inside docx).

  Also skips auto-builds when JSON is syntactically invalid or has schema
  validation errors, preventing wasted server roundtrips during typing.

- Updated dependencies [de674e0]
  - @json-to-office/shared-docx@0.3.0
  - @json-to-office/shared-pptx@0.3.0
  - @json-to-office/core-docx@0.3.0
  - @json-to-office/core-pptx@0.3.0

## 0.2.1

### Patch Changes

- 94314f8: Redesign plugin sidebar UX: inline Switch toggles, active/inactive state, split-pane detail modal

## 0.2.0

### Minor Changes

- 1db99a3: Extract shared plugin infrastructure from core-docx into shared package and add plugin system for PPTX generation

### Patch Changes

- Updated dependencies [1db99a3]
  - @json-to-office/shared@0.2.0
  - @json-to-office/core-pptx@0.2.0
  - @json-to-office/core-docx@0.2.0
  - @json-to-office/shared-docx@0.2.0
  - @json-to-office/shared-pptx@0.2.0
