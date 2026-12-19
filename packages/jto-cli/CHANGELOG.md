# @json-to-office/jto-cli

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
  - @json-to-office/jto-ops@7.12.0

## 7.10.6

### Patch Changes

- 1d7f720: Publish through npm trusted publishing. No code change: this release is built and published by the repository's release workflow with an OIDC token instead of a stored npm token, and carries npm provenance.
- Updated dependencies [1d7f720]
  - @json-to-office/core-pptx@7.10.6
  - @json-to-office/jto-ops@7.10.6
  - @json-to-office/shared@7.10.6
  - @json-to-office/shared-pptx@7.10.6

## 7.9.0

### Minor Changes

- b47990b: DOCX equations. A new `equation` component draws a display formula written in LaTeX — `{ "name": "equation", "props": { "latex": "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}" } }`, with optional `alignment` (default `center`) and `spacing` — and a `paragraph`, a `list` item and a table cell's text take inline formulas between `\(` and `\)`. Both become Word's own equations (`m:oMath`), editable in Word's equation editor: the `docxjs` renderer converts the LaTeX with docx's `latexToMath` and draws it with docx's `Math*` components, behind a new `math` renderer feature. `$…$` is not math, so prices stay prices. Whether a formula converts is asked of the renderer through a new optional `DocxRenderer.checkFormula`: `checkDocxFormulas(document, renderer?)` reports each one that will not as `invalid_latex` at its path, generation refuses it, `FormatAdapter.rendererDiagnostics` carries it to hosts, and `jto_validate` returns it as `E_INVALID_LATEX`. `office-open` reads no LaTeX, so its schema has no `equation` and any formula under it is refused by name. `@json-to-office/shared-docx` exports `collectFormulas`, `inlineMathSpans` and `INLINE_MATH_PATTERN`.

### Patch Changes

- Updated dependencies [b47990b]
  - @json-to-office/shared-docx@7.9.0
  - @json-to-office/core-docx@7.9.0
  - @json-to-office/jto-ops@7.9.0

## 7.6.2

### Patch Changes

- e14efba: Theme files: relative `kind:"file"` font sources in a theme loaded with `--theme-path` (or `--theme <file>.json`) now resolve against the theme file's own directory, so a theme that ships its fonts beside it works from any cwd. `jto generate` also forwards the document directory as `fonts.baseDir`, so a document's own relative font files no longer resolve against the cwd.
- Updated dependencies [e14efba]
  - @json-to-office/jto-ops@7.6.2

## 7.6.0

### Minor Changes

- bb4b352: A DOCX can now carry its fonts. The new `embed` export mode (`fonts.mode: 'embed'`, `--font-mode embed`, `fonts.mode` on `jto_generate`, or **Embed fonts in the file** in the playground's export dialog) keeps the font references as `custom` does and writes the resolved TTF/OTF files of every non-safe family into the document, so Word, LibreOffice and Google Docs show the typeface on a machine that does not have it installed. It is opt-in: `custom` stays the default, and `custom` and `substitute` build exactly the bytes they did before.

  Each family embeds up to four faces, the four Word's font table addresses: regular and italic from weight 400, bold and bold italic from 700, or from 500 and 600 when those are missing. Other weights stay references, with a `FONT_EMBED_WEIGHT_DROPPED` warning, because Word for Mac silently substitutes a face it cannot address by bold and italic. WOFF, WOFF2, EOT and Type 1 sources are skipped (`FONT_EMBED_SKIPPED_FORMAT`); the `OS/2.fsType` licence bits are honoured, skipping a restricted face (`FONT_EMBED_SKIPPED_LICENSE`) and flagging one licensed for preview & print, which Word opens read-only (`FONT_EMBED_READ_ONLY`). One `FONT_MODE_EMBED` warning summarises what embedded. Whole font files are embedded, not subsets. Deterministic builds derive each font's obfuscation key from its bytes, so the same JSON still builds the same file.

  Embedding needs the default `docxjs` renderer (docx 9.10). On `office-open` the mode falls back to `custom` with `FONT_EMBED_UNSUPPORTED_RENDERER`, and a PPTX falls back the same way with `FONT_EMBED_UNSUPPORTED_FORMAT`. `toEmbeddedFontFaces` (face selection) is exported from `@json-to-office/shared/fonts/node`.

### Patch Changes

- Updated dependencies [bb4b352]
  - @json-to-office/core-docx@7.6.0
  - @json-to-office/shared@7.6.0
  - @json-to-office/core-pptx@7.6.0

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

- b822c89: Quality analysis sees what registered code components emit (#453). Both generators gain `prepareQuality`, which expands blocks and plugins the way generation does and returns the prepared quality model; the format adapters take `plugins` in their options, and the CLI and playground pass their loaded plugins. A finding inside plugin output reports at the invocation (the block evaluator records `pluginOutputs`, and `toAuthoredBlockPointer` collapses pointers under them). `pptx/minimum-font-size` no longer offers a fontSize patch on text a block or plugin generated.

### Patch Changes

- Updated dependencies [a599c3f]
- Updated dependencies [105b936]
- Updated dependencies [6425617]
- Updated dependencies [f0cd057]
- Updated dependencies [b822c89]
  - @json-to-office/shared@7.0.0
  - @json-to-office/shared-docx@7.0.0
  - @json-to-office/shared-pptx@7.0.0
  - @json-to-office/jto-ops@7.0.0
  - @json-to-office/core-docx@7.0.0
  - @json-to-office/core-pptx@7.0.0

## 6.8.0

### Minor Changes

- dbbf33e: **Node.js 22 or later is required.** Node 20 reached end of life in April 2026, and every package's `engines` range is now `>=22.0.0`. CI tests Node 22, 24 and 26 on Linux and Windows, the CLI, operations and MCP server bundles target Node 22, and the types are `@types/node` 22. Nothing else changes: upgrade the runtime and install as before.

### Patch Changes

- Updated dependencies [02e10f2]
- Updated dependencies [dbbf33e]
  - @json-to-office/core-docx@6.8.0
  - @json-to-office/core-pptx@6.8.0
  - @json-to-office/jto-ops@6.8.0
  - @json-to-office/shared@6.8.0
  - @json-to-office/shared-docx@6.8.0
  - @json-to-office/shared-pptx@6.8.0

## 6.4.0

### Patch Changes

- 8c69315: Document, theme and plugin discovery skip `__tests__/` and `__fixtures__/` directories, and core-docx's bundled example documents. The hosted playground scans the monorepo root and listed seven regression fixtures and the two library examples beside its templates.
- Updated dependencies [8c69315]
  - @json-to-office/shared-docx@6.4.0
  - @json-to-office/shared@6.4.0

## 6.0.0

### Patch Changes

- Updated dependencies [f9b6c20]
  - @json-to-office/core-docx@6.0.0
  - @json-to-office/core-pptx@6.0.0
  - @json-to-office/shared@6.0.0
  - @json-to-office/jto-ops@6.0.0
  - @json-to-office/shared-docx@6.0.0
  - @json-to-office/shared-pptx@6.0.0

## 5.0.0

### Patch Changes

- Updated dependencies [3e7ad98]
  - @json-to-office/core-docx@5.0.0
  - @json-to-office/shared-docx@5.0.0
  - @json-to-office/jto-ops@5.0.0

## 4.0.0

### Patch Changes

- Updated dependencies [e29475b]
- Updated dependencies [102ab50]
  - @json-to-office/shared-docx@4.0.0
  - @json-to-office/shared-pptx@4.0.0
  - @json-to-office/core-docx@4.0.0
  - @json-to-office/core-pptx@4.0.0
  - @json-to-office/shared@4.0.0
  - @json-to-office/jto-ops@4.0.0

## 3.0.0

### Patch Changes

- 4807d5d: PPTX blocks in the editor. The exported presentation schema names each renderer's component definition stably, derives binding-aware block-body completion from it (as the DOCX export does), lays versioned plugin branches flat so the if/then dispatch sees them, and dispatches the root on `renderer` so diagnostics come from the profile the deck names. Every PPTX schema producer routes through `@json-to-office/shared-pptx`.

  The playground completes block invocations against the document being edited: `ref` offers the defined names, `slots` the selected block's slots with descriptions, defaults and constraints, a component slot the renderer's slide content, and invalid slots, bindings and smuggled placement are flagged inline. Reference blocks from every discovered document (`GET /api/discovery/blocks`) are offered as snippets that insert the definition and its dependencies with the invocation. The AI assistant's PPTX prompts are rewritten around blocks and carry the reference catalog; the chat scope `templates` becomes `blocks`. `@json-to-office/shared` gains `applyDocumentBlocksToSchema`, `blockInvocationExample`, `blockDependencies` and `blockReferencesFromDocument`.

- Updated dependencies [1812512]
- Updated dependencies [4807d5d]
- Updated dependencies [7143379]
  - @json-to-office/shared@3.0.0
  - @json-to-office/shared-docx@3.0.0
  - @json-to-office/core-docx@3.0.0
  - @json-to-office/shared-pptx@3.0.0
  - @json-to-office/core-pptx@3.0.0
  - @json-to-office/jto-ops@3.0.0

## 2.5.0

### Patch Changes

- e684078: Validate against an exported JSON Schema on a worker thread with an explicit stack size, and stop asking Ajv for `verbose` errors. The generated DOCX schema compiles to one very large validator function per recursive definition, and its stack frame no longer fit the main thread's stack: validation threw `RangeError: Maximum call stack size exceeded` instead of reporting schema errors. Error paths, messages and values are unchanged.
- Updated dependencies [99b6ac8]
  - @json-to-office/shared@2.5.0
  - @json-to-office/shared-docx@2.5.0
  - @json-to-office/shared-pptx@2.5.0
  - @json-to-office/core-docx@2.5.0
  - @json-to-office/core-pptx@2.5.0

## 2.0.0

### Patch Changes

- Updated dependencies [2d1a10b]
  - @json-to-office/core-docx@2.0.0
  - @json-to-office/shared-docx@2.0.0
  - @json-to-office/jto-ops@2.0.0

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

### Patch Changes

- Updated dependencies [5757874]
- Updated dependencies [64b7905]
- Updated dependencies [dd0240c]
- Updated dependencies [3bfa61f]
- Updated dependencies [c6f97a0]
  - @json-to-office/core-docx@1.11.0
  - @json-to-office/jto-ops@1.11.0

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
  - @json-to-office/shared@1.5.0
  - @json-to-office/shared-pptx@1.5.0
  - @json-to-office/shared-docx@1.5.0
  - @json-to-office/jto-ops@1.5.0

## 1.2.0

### Patch Changes

- ad35065: Extract the host operations layer into `@json-to-office/jto-ops`: format adapters, the LibreOffice pptx rasterizer and the platform font stagers now live in a package with no terminal dependencies, so hosts without a UI can use them without pulling in ink, react, commander or chalk. `@json-to-office/jto-cli` re-exports every moved symbol at the same name, so its API is unchanged.
- Updated dependencies [ad35065]
- Updated dependencies [ad35065]
- Updated dependencies [ad35065]
  - @json-to-office/core-pptx@1.2.0
  - @json-to-office/jto-ops@1.2.0
  - @json-to-office/shared-pptx@1.2.0
  - @json-to-office/shared-docx@1.2.0
  - @json-to-office/shared@1.2.0

## 1.0.0

### Major Changes

- d145c9c: Remove the retired generic component-cache subpath and its unused public
  helpers. Renderer generation remains stateless; only document-output, asset,
  font and rasterizer caches remain.

  Rename the format-adapter reset hook from `clearComponentCache` to
  `resetCacheStats`, matching its remaining responsibility, and update the
  playground cache-clear message.

### Patch Changes

- a05a152: Document JSON can now select its renderer with an optional top-level
  `renderer` discriminator. Omission selects `docxjs` for DOCX and `pptxgenjs`
  for PPTX. Generated schemas, runtime validation, autocomplete and exported
  renderer-profile types derive backend-specific branches from the canonical
  component schemas; compiler capability checks remain authoritative after custom
  component expansion and asset resolution.

  Runtime custom-component schemas are rebuilt from the current plugin
  definitions, so reloading the same component name and version cannot reuse stale
  props or child metadata.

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

## 0.36.0

### Patch Changes

- Updated dependencies [c89a2d8]
  - @json-to-office/core-pptx@0.36.0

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

## 0.33.0

### Patch Changes

- Updated dependencies [2ae9268]
  - @json-to-office/shared@0.33.0
  - @json-to-office/shared-docx@0.33.0
  - @json-to-office/shared-pptx@0.33.0
  - @json-to-office/core-docx@0.33.0
  - @json-to-office/core-pptx@0.33.0

## 0.32.0

### Patch Changes

- Updated dependencies [b2b0bd3]
- Updated dependencies [0b021e5]
  - @json-to-office/shared-docx@0.32.0
  - @json-to-office/core-docx@0.32.0
  - @json-to-office/shared-pptx@0.32.0
  - @json-to-office/core-pptx@0.32.0

## 0.31.0

### Minor Changes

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

### Patch Changes

- Updated dependencies [6b0545a]
  - @json-to-office/core-docx@0.31.0

## 0.30.0

### Minor Changes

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

### Patch Changes

- Updated dependencies [6f27201]
  - @json-to-office/core-docx@0.30.0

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
  - @json-to-office/core-pptx@0.29.0
  - @json-to-office/shared-docx@0.29.0
  - @json-to-office/shared-pptx@0.29.0

## 0.28.0

### Minor Changes

- a033a8b: Relative image/media paths now resolve against the document's own directory instead of `process.cwd()` (#142). New `baseDir` option on core generation (`generateBufferFromJson` et al.), plugin builders (constructor + per-call), CLI `generate` (auto-set to the input file's directory), the playground server (via `options.sourceName` mapped through discovery), and the pptx rasterizer request (docx `visual` components forward it). cwd stays the fallback when no baseDir is provided. Stock template media paths shrunk to document-relative `media/...`; stale `templates` entry dropped from `packages/jto` package `files`.

### Patch Changes

- Updated dependencies [a033a8b]
  - @json-to-office/core-docx@0.28.0
  - @json-to-office/core-pptx@0.28.0
  - @json-to-office/shared@0.28.0
  - @json-to-office/shared-docx@0.28.0
  - @json-to-office/shared-pptx@0.28.0

## 0.27.0

### Patch Changes

- Updated dependencies [43defd5]
  - @json-to-office/core-docx@0.27.0
  - @json-to-office/core-pptx@0.27.0

## 0.26.0

### Patch Changes

- Updated dependencies [df039c1]
- Updated dependencies [6aa719e]
  - @json-to-office/core-pptx@0.26.0

## 0.25.0

### Patch Changes

- Updated dependencies [2801ec4]
- Updated dependencies [f3b3674]
- Updated dependencies [96c30b3]
  - @json-to-office/shared-docx@0.25.0
  - @json-to-office/core-docx@0.25.0
  - @json-to-office/core-pptx@0.25.0
  - @json-to-office/shared-pptx@0.25.0
  - @json-to-office/shared@0.25.0

## 0.24.0

### Patch Changes

- Updated dependencies [5e6f5df]
  - @json-to-office/shared-docx@0.24.0
  - @json-to-office/shared-pptx@0.24.0
  - @json-to-office/core-docx@0.24.0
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

- e311268: fix(cli): make `--theme` / `--theme-path` and the config file's theme keys actually select the theme

  Theme selection was wired up in only half the code paths. Without plugins, `createGenerator`/`generateBuffer` passed `customThemes` and nothing else, so `--theme` was ignored outright and `--theme-path` only worked if the document's `props.theme` happened to name the loaded theme. With plugins, an unknown `--theme` quietly resolved to a built-in default. And in `PluginConfigService.mergeWithOptions`, every CLI option was spread over the config file including the absent ones, so an unset flag overwrote the matching config-file key with `undefined`.

  - A requested theme now applies on **both** paths. It is registered under a reserved `customThemes` key (`jto-cli-theme`) and the document's `props.theme` is rewritten to point at it. With no theme requested, the document is passed through untouched and `props.theme` stays in charge — on the plugin path too, where the generator is now constructed with no `theme` at all rather than a `minimal` default that would have restyled every document.
  - `--theme` also resolves against the supplied `customThemes` map before trying built-in names and file paths.
  - A theme that resolves to nothing — an unknown built-in name, an unreadable file — prints `Unknown theme "X"; keeping the document's own theme` and leaves the document's theme alone. PPTX no longer routes unknown names through `getPptxTheme()`, which answered every one of them with the default theme.
  - The theme is resolved **once per generator**, and `--theme-path` is read exactly once inside that resolution. Without plugins the read moved off the per-document path, so a batch of documents produces one `Failed to load theme from …` warning instead of one per document. With plugins it used to be read twice at `createGenerator()` time — once for the requested theme, once for the `customThemes` registry — and printed that warning twice for a single bad path; one read now feeds both.
  - Absent CLI flags no longer erase config-file values. `theme`, `themePath`, `validation.allowUnknownFields`, `discovery`, and `aliases` from the config file now take effect when the matching flag is not passed.

  **Behaviour changes to expect when upgrading:**

  - **A document's own `props.theme` no longer wins over a requested theme.** If you pass `--theme`/`--theme-path`, or your config file sets `theme`/`themePath`, documents that named their own theme now render with the requested one. Drop the flag and the config keys to go back to per-document themes.
  - **Config-file `theme` / `themePath` now apply to `generate`.** They were previously wiped by the unset flags and had no effect; a config file left over from that period will start changing output.
  - **`theme` and `themePath` merge as one group, not key by key.** Passing either flag supersedes _both_ config-file keys; with neither flag, the config file keeps both and its own `themePath`-before-`theme` order. Previously a config-file `themePath` outranked an explicit `--theme`, which is the case this changes.
  - **A mistyped `--theme` no longer silently swaps in a default theme.** It warns and keeps the document's theme, so a typo now shows up as a warning plus unchanged styling instead of a differently styled file.
  - **The `Theme:` summary line reports the theme that rendered** instead of echoing the `--theme` flag. It previously printed the `--theme` value or, whenever that flag was absent, the literal `default`. Now: `--theme-path` prints the file path (it printed `default`), config-file `theme`/`themePath` print what they resolved to (they printed `default`, since the unset flags wiped them), an unrecognised `--theme` prints the document's own theme or `default` (it printed the misspelling), `--theme` and `--theme-path` together print the path that won (it printed the `--theme` name), and a document-level `props.theme` is named rather than reported as `default`. A resolved plain `--theme` still prints that name. Scripts scraping the line need updating.
  - **A bad `--theme-path` warns once on plugin-loaded runs, not twice.** Anything counting CLI diagnostics sees one fewer.

### Patch Changes

- e311268: fix(cli): forward `--no-google-fonts` to the generator

  `generate` read `options.noGoogleFonts`, a key Commander never sets: a `--no-x` flag is delivered as `options.x === false`. The condition was therefore never true and the flag was inert. It now sets `fonts.googleFonts.enabled: false` on the generator options, alongside `--font-cache-dir`.

  This does not change generated files — `generate` performs no Google Fonts fetching in the first place (fetching happens only in the dev-server preview pipeline) — but the flag now reaches the generator configuration as documented, instead of being dropped before it gets there.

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
  - @json-to-office/shared-docx@0.21.0
  - @json-to-office/shared-pptx@0.21.0
  - @json-to-office/shared@0.21.0

## 0.20.0

### Minor Changes

- bc15ebf: feat(pptx): real validation for `pptx validate` — deep, path-aware checking of whole presentations

  `jto pptx validate` previously returned valid unconditionally: unknown component names, dead props (e.g. `fontColor` on `text`), and malformed trees all passed. shared-pptx now ships a unified validation facade (`validate` / `validateStrict`) mirroring shared-docx: a deep walk validates every component's props against its registry schema with precise JSON-pointer paths, enforces container narrowing (`pptx` → `slide` → content), rejects children on leaf components and unknown top-level fields, validates slide `placeholders` values, checks image source mutual exclusivity, and validates themes against `ThemeConfigSchema`. The CLI wires both `pptx` document and theme validation to it, and a missing/broken validation module now reports an error instead of silently passing the file.

### Patch Changes

- Updated dependencies [bc15ebf]
- Updated dependencies [bc15ebf]
- Updated dependencies [de4d21c]
  - @json-to-office/core-pptx@0.20.0
  - @json-to-office/core-docx@0.20.0
  - @json-to-office/shared-pptx@0.20.0
  - @json-to-office/shared-docx@0.20.0

## 0.19.0

### Patch Changes

- Updated dependencies [a332658]
  - @json-to-office/shared-docx@0.19.0
  - @json-to-office/shared-pptx@0.19.0
  - @json-to-office/core-docx@0.19.0
  - @json-to-office/core-pptx@0.19.0

## 0.18.0

### Patch Changes

- Updated dependencies [a079015]
- Updated dependencies [71faefc]
  - @json-to-office/core-docx@0.18.0
  - @json-to-office/shared-docx@0.18.0
  - @json-to-office/core-pptx@0.18.0
  - @json-to-office/shared-pptx@0.18.0

## 0.17.0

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

### Patch Changes

- Updated dependencies [8744ad2]
- Updated dependencies [755d812]
  - @json-to-office/shared@0.13.0
  - @json-to-office/core-docx@0.13.0
  - @json-to-office/core-pptx@0.13.0
  - @json-to-office/shared-docx@0.13.0
  - @json-to-office/shared-pptx@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [c4a57aa]
- Updated dependencies [c4a57aa]
  - @json-to-office/core-docx@0.12.0
  - @json-to-office/shared@0.12.0
  - @json-to-office/core-pptx@0.12.0
  - @json-to-office/shared-docx@0.12.0
  - @json-to-office/shared-pptx@0.12.0

## 0.11.0

### Minor Changes

- 7f9679b: Introduce `@json-to-office/jto-cli`, a lightweight CLI package containing only the non-playground commands (`generate`, `validate`, `schemas`, `discover`, `init`, `fonts`). Install it instead of `@json-to-office/jto` in CI or scripting contexts to skip the React/Monaco/Vite/AI-SDK playground deps.

  `@json-to-office/jto` is unchanged for users — it now depends on `jto-cli` and adds the `dev` playground command on top, so `jto docx dev` / `jto pptx dev` still work as before.

  Note: the binary in `@json-to-office/jto-cli` is `jto-cli`, not `jto` — update CI scripts that previously invoked `jto` accordingly.
