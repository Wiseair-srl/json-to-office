# @json-to-office/mcp-server

## 7.13.0

### Minor Changes

- 34fabfa: `jto_docx_import`: start from an existing Word file over MCP.

  The tool reads a `.docx` by `path` (or `base64`, for a small file from a client that cannot share one) and opens a workspace on its authoring JSON. It writes the theme derived from the file's styles to the output root as `<themeName>.docx.theme.json` and returns the handle, the theme path and the import's coverage report; the document itself stays behind the handle.

  - Images are written under the output root and named by path by default, so a report of photographs fits the workspace limit and no picture travels through `jto_workspace_inspect`. `images: "inline"` keeps them in the JSON.
  - `jto_validate` takes `themePath`, like `jto_generate` and `jto_preview`: the document is judged on that theme, and a `props.theme` the file supplies is no longer reported as `W_UNKNOWN_THEME`.
  - `JTO_MCP_MAX_IMPORT_BYTES` caps the file read from a path (25 MiB by default); `base64` is held to the 4 MiB inline artifact ceiling. `jto_info.import` reports both.

## 7.11.0

### Minor Changes

- 24ec024: A new `signature-line` component draws Word's line for a digital signature: an X, the line, and the signer's name and title under it. It takes `signer`, `signerTitle`, `signerEmail`, `showSignDate`, `allowComments`, `alignment` and `spacing`, and the document is written unsigned, to be signed in Word for Windows. Only the default `docxjs` renderer draws it; `office-open` refuses it by name.

### Patch Changes

- Updated dependencies [8ab14c6]
- Updated dependencies [fb3d846]
- Updated dependencies [f8e10fb]
- Updated dependencies [89d78a2]
- Updated dependencies [45b199f]
- Updated dependencies [24ec024]
  - @json-to-office/shared-docx@7.11.0

## 7.10.6

### Patch Changes

- 1d7f720: Publish through npm trusted publishing. No code change: this release is built and published by the repository's release workflow with an OIDC token instead of a stored npm token, and carries npm provenance.
- Updated dependencies [1d7f720]
  - @json-to-office/jto-ops@7.10.6
  - @json-to-office/quality@7.10.6
  - @json-to-office/shared@7.10.6
  - @json-to-office/shared-pptx@7.10.6

## 7.10.2

### Patch Changes

- 5388d22: Fix high-severity advisories in runtime dependencies: bump `@modelcontextprotocol/server` to 2.4.0 (cross-client message delivery, unbounded request size), `adm-zip` to 0.6.1 (decompression bombs, SUID bits preserved on extract) and `probe-image-size` to 7.5.0 (SVG parser DoS). Pin the transitive `fast-uri` 3.1.9, `image-size` 2.1.0, `lodash` 4.18.1 and `zod` 4.6.7.

## 7.10.0

### Patch Changes

- d9157a5: DOCX authoring fixes. A `list` now accepts `footnotes` and `endnotes`, declared once for the whole list, so a `[^id]` marker can sit in any item — the compiler already handled them, only validation refused them. A paragraph whose text starts `1.<tab>` is no longer turned into a markdown list: only spaces separate a markdown marker from its text, so a paragraph numbered by hand against a tab stop keeps its own number and formatting; and a paragraph that is a markdown list now passes its `font`, `keepNext` and `keepLines` on to the items instead of dropping them. Braces are a `{PLACEHOLDER}` only around an identifier name (`{PAGE}`, `{SEQ:figure}`): text such as `{0, 1}` stays plain prose, so note markers and links in the same paragraph keep working.
- Updated dependencies [d9157a5]
  - @json-to-office/shared-docx@7.10.0

## 7.9.0

### Minor Changes

- b47990b: DOCX equations. A new `equation` component draws a display formula written in LaTeX — `{ "name": "equation", "props": { "latex": "x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}" } }`, with optional `alignment` (default `center`) and `spacing` — and a `paragraph`, a `list` item and a table cell's text take inline formulas between `\(` and `\)`. Both become Word's own equations (`m:oMath`), editable in Word's equation editor: the `docxjs` renderer converts the LaTeX with docx's `latexToMath` and draws it with docx's `Math*` components, behind a new `math` renderer feature. `$…$` is not math, so prices stay prices. Whether a formula converts is asked of the renderer through a new optional `DocxRenderer.checkFormula`: `checkDocxFormulas(document, renderer?)` reports each one that will not as `invalid_latex` at its path, generation refuses it, `FormatAdapter.rendererDiagnostics` carries it to hosts, and `jto_validate` returns it as `E_INVALID_LATEX`. `office-open` reads no LaTeX, so its schema has no `equation` and any formula under it is refused by name. `@json-to-office/shared-docx` exports `collectFormulas`, `inlineMathSpans` and `INLINE_MATH_PATTERN`.

### Patch Changes

- Updated dependencies [b47990b]
  - @json-to-office/shared-docx@7.9.0
  - @json-to-office/jto-ops@7.9.0

## 7.6.4

### Patch Changes

- a239f0b: New `font-embedding` playground template: Tangerine registered from local TTF files in `props.fontRegistry`, used as the theme heading font through `themeOverrides` and as an explicit paragraph font. It checks that a custom font reaches the preview and, with the Embed export mode, the `.docx`. Shipped in the MCP gallery as well.

## 7.6.0

### Minor Changes

- bb4b352: A DOCX can now carry its fonts. The new `embed` export mode (`fonts.mode: 'embed'`, `--font-mode embed`, `fonts.mode` on `jto_generate`, or **Embed fonts in the file** in the playground's export dialog) keeps the font references as `custom` does and writes the resolved TTF/OTF files of every non-safe family into the document, so Word, LibreOffice and Google Docs show the typeface on a machine that does not have it installed. It is opt-in: `custom` stays the default, and `custom` and `substitute` build exactly the bytes they did before.

  Each family embeds up to four faces, the four Word's font table addresses: regular and italic from weight 400, bold and bold italic from 700, or from 500 and 600 when those are missing. Other weights stay references, with a `FONT_EMBED_WEIGHT_DROPPED` warning, because Word for Mac silently substitutes a face it cannot address by bold and italic. WOFF, WOFF2, EOT and Type 1 sources are skipped (`FONT_EMBED_SKIPPED_FORMAT`); the `OS/2.fsType` licence bits are honoured, skipping a restricted face (`FONT_EMBED_SKIPPED_LICENSE`) and flagging one licensed for preview & print, which Word opens read-only (`FONT_EMBED_READ_ONLY`). One `FONT_MODE_EMBED` warning summarises what embedded. Whole font files are embedded, not subsets. Deterministic builds derive each font's obfuscation key from its bytes, so the same JSON still builds the same file.

  Embedding needs the default `docxjs` renderer (docx 9.10). On `office-open` the mode falls back to `custom` with `FONT_EMBED_UNSUPPORTED_RENDERER`, and a PPTX falls back the same way with `FONT_EMBED_UNSUPPORTED_FORMAT`. `toEmbeddedFontFaces` (face selection) is exported from `@json-to-office/shared/fonts/node`.

### Patch Changes

- Updated dependencies [bb4b352]
  - @json-to-office/shared@7.6.0

## 7.5.0

### Minor Changes

- b6175bb: A theme now carries Highcharts options in `componentDefaults.highcharts.options`, in both formats: the theme's `Highcharts.setOptions`, written beneath every chart's own options, key by key. Precedence is the chart's own options, then the theme's `options`, then the theme's palette and typography for whatever is still empty; `props.componentDefaults.highcharts` on the document merges over the theme's block as for every other component. Per series type, use `plotOptions.<type>` inside `options`, as Highcharts itself does. Any Highcharts option goes and is posted as it is; the library does not judge the content. A theme without the key posts exactly the request it posted before.

  The PPTX `componentDefaults.highcharts` keeps its placement and `resources` defaults and takes the same `options`, which no longer have to state `chart.width` and `height`. The key appears in the generated theme and presentation JSON schemas, in `jto_describe_component` under the root component's `componentDefaults`, and in the design guide, which says when a theme states chart options.

### Patch Changes

- Updated dependencies [b6175bb]
  - @json-to-office/shared@7.5.0
  - @json-to-office/shared-docx@7.5.0
  - @json-to-office/shared-pptx@7.5.0

## 7.2.0

### Minor Changes

- 8f09402: A DOCX table cell's `content` now takes a string or one of `paragraph`, `image`, `visual` and `highcharts`, and validation refuses anything else. The schema typed cell content as any component, but a cell renders one paragraph: a `statistic`, `heading`, `list`, nested `table` or any other component came out as the grey text `[Unsupported component type: statistic]`, and nothing told the author. Three statistics set in a table as a KPI row shipped that way.

  - Validation reports `unsupported_cell_content` at the cell's `content`, once per cell, naming what a cell takes; `jto_validate` returns it as `E_UNSUPPORTED_CELL_CONTENT` with the fix in `suggestion`. A block whose output puts one in a cell is refused at the slot the author wrote. To set statistics side by side, use a `columns` component with one `statistic` per column.
  - The published schema narrows cell content the same way, so an editor offers only those four and `jto_describe_component` names them. `TABLE_CELL_COMPONENTS` exports the list.
  - A document that still reaches generation with one — a plugin's output, a caller that turned validation off — renders as before, but generation now warns `W_UNSUPPORTED_CELL_CONTENT` for each such cell, naming where it is.
  - The rendered pass gains `rendered/placeholder` (`W_QUALITY_RENDERED_PLACEHOLDER`): the placeholder on a page is reported at the cell that holds the component, or on its page when nothing in the document accounts for it. The text inventory expects the placeholder at such a cell rather than the component's own text, so the statistic's number and label are no longer reported missing. `unrenderedComponentText` and `unrenderedComponentName` in `@json-to-office/quality` spell the placeholder for the renderer and the pass alike.
  - The design evals count the new code as an integrity defect and a placeholder leak.

### Patch Changes

- Updated dependencies [8f09402]
- Updated dependencies [e7b1389]
  - @json-to-office/shared-docx@7.2.0
  - @json-to-office/quality@7.2.0
  - @json-to-office/jto-ops@7.2.0

## 7.0.1

### Patch Changes

- fc0b9a0: Radial gradient fills and slide backgrounds now look the same in PowerPoint as in LibreOffice and the preview: they ship as a picture of the gradient instead of a DrawingML path gradient, which PowerPoint stretched into a slide-wide ellipse. A center-focus radial gradient (the default) is now also sampled about the middle by the text-contrast check.
- 830da13: A DOCX section that changes the paper size or orientation now starts on a new page, as Word already did and LibreOffice did not, and warns `W_SECTION_PAGE_BREAK_FORCED` when it was set to continue. Tables, images, charts, columns and shapes inside a section with its own page are sized to that section's text width instead of the theme's, and the office-open backend writes table widths as whole twips.

  The shipped `client-report-blocks` example no longer switches its third section to Letter paper mid-document — a house client report stays on one paper size — so the report is three A4 pages again. Per-section page overrides keep working; they are covered by tests rather than by the example.

- Updated dependencies [fa854ef]
- Updated dependencies [eec8b55]
  - @json-to-office/shared@7.0.1
  - @json-to-office/jto-ops@7.0.1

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
- Updated dependencies [b822c89]
  - @json-to-office/shared@7.0.0
  - @json-to-office/shared-docx@7.0.0
  - @json-to-office/shared-pptx@7.0.0
  - @json-to-office/jto-ops@7.0.0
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
  - @json-to-office/jto-ops@6.8.0
  - @json-to-office/quality@6.8.0
  - @json-to-office/shared@6.8.0
  - @json-to-office/shared-docx@6.8.0
  - @json-to-office/shared-pptx@6.8.0

## 6.7.0

### Minor Changes

- 8b1d67f: `jto_critique record` refuses a ship verdict that says nothing about the integrity findings the inspection showed.

  **Why.** In headless runs of two client reports and two decks, three runs each, every delivered deck carried rendered clip and spill findings; on one, a slide text was "cut off: about 95% of it". The agent saw them in `jto_preview` and in the `jto_critique inspect` evidence, recorded `ship` at level 5 with a rationale that never mentioned them, and `record` accepted it. A hard refusal is not the answer either: the rendered matcher can be wrong about a document, and in a blind review findings of the same kind held four reports the reviewer would have sent.

  **What changes.** `inspect` keeps, on the run, the integrity findings it put in front of the model — category `integrity`, severity warning or worse: text clipped, spilled, overlapping or missing on the rendered page — and says in its `W_CRITIQUE_STOP` note which a ship verdict will have to answer for. `record` with `verdict: "ship"` is refused with `E_CRITIQUE_OPEN_FINDINGS`, listing each finding by code, page and pointer, while one is neither repaired nor accepted; nothing is filed and no round is spent. The new `accept` input takes the selectors a quality policy suppression takes — `code`, `ruleId` or `path` (with `pathMatch`) and a required `reason` — and is matched the same way. A ship filed over accepted findings keeps them on `record.accepted` with their reasons and answers with a `W_CRITIQUE_FINDINGS_ACCEPTED` warning; an acceptance that matched nothing is reported. `iterate` verdicts, retries of a filed verdict, and `jto_generate` are unchanged.

- c207dc4: **`JTO_MCP_JOURNAL` records a measured session (#422).** Claude Desktop's own log names each `tools/call` and none of its arguments, so a Desktop session could not be compared with a headless run: nothing said how many repairs it took, whether it previewed, or which revision the delivered file came from. With the variable set, the server appends a session line per connection and one JSON line per tool call — tool, order, duration, the options the agent chose, documents as a digest and size, patches as operations and pointers, the result's identity (handle, revision, artifact path and size) and its diagnostic codes — and keeps the exact document each successful `jto_generate` delivered in `<file>.documents/`, read from the generating revision, with a digest of the delivered file. Each session line names the server script and a digest of it, so a journalled session can be matched to a headless run of the same build. Document text never reaches the journal line itself. Off by default; a journal that cannot be written never fails a tool call.

## 6.6.0

### Patch Changes

- 35cff95: An image that cannot be read is classified by the error's name, not by its English.

  **The cores name the failure.** `@json-to-office/shared` exports `ASSET_UNREADABLE`, the `Error.name` of an image the document names that could not be read, and `assetUnreadableError(source, cause)`, which builds one carrying the path or URL it tried (`source`) and what the read threw (`cause`). The DOCX compiler throws it for a body, header or footer image its loader tried and could not load — the loader used to drop why — and the office-open PPTX renderer throws it for a file it cannot read or a URL that does not answer with the picture, where it used to throw the raw `fs` error or `failed to fetch image …`. The message keeps its `Failed to load image from …` opening and now ends with the reason, such as `HTTP 404 Not Found`; a DOCX download failure no longer repeats the URL inside it. The default PPTX renderer, pptxgenjs, reads images itself and is unchanged.

  **The MCP server stops calling them its own bugs.** An image `jto_validate`'s check cannot see — a URL that does not answer, a path fed through a block's string slot — failed `jto_generate` as `E_INTERNAL`, and `jto_preview` as a generic `E_PREVIEW_RENDER_FAILED` whose suggestion, `jto_validate`, found nothing. Where a core names the failure, both now answer `E_ASSET_UNREADABLE`, with the path or URL in `context.source` and no pointer. `jto_docx_diff`, whose redline failed over a missing local image as `E_INTERNAL`, now checks both documents and answers at the pointer in whichever one names the file, tagged `context.side`. When `jto_preview`'s build fails over an image the check does report at its pointer, that finding is the whole answer; the stage failure no longer follows it.

- Updated dependencies [35cff95]
  - @json-to-office/shared@6.6.0

## 6.5.0

### Minor Changes

- ce09bf5: `jto_validate` checks what a document points at — the two defects that used to surface only at generation.

  **A `props.theme` that names no theme** is `W_UNKNOWN_THEME` at `/props/theme`, in both formats, with the themes that exist in the suggestion. It advises rather than blocks: generation falls back to the built-in default and renders. An inline pptx theme object names nothing and is never reported. The pptx `jto_generate` warning for the same defect now carries the `/props/theme` pointer too, and stops suggesting a path to a theme file — `props.theme` is only ever looked up by name; a theme file arrives as `themePath`.

  **An image file that cannot be read** is `E_ASSET_UNREADABLE` at the image's `props/path` (slide and visual backgrounds included). `jto_validate` now takes `baseDir` and resolves relative paths against it, or the server working directory, exactly as generation does; URLs and data URIs are not checked. The verdict follows what generation does with the image: a DOCX table cell draws a text placeholder instead of failing, so there it is `W_ASSET_UNREADABLE`; PPTX never reads a file outside `baseDir` or the working directory and drops the image, so there it is the `W_IMAGE_PATH_OUTSIDE_ROOTS` warning generation itself reports.

  **`jto_generate` blames the image, not itself.** A render that failed over a missing image came back as `E_INTERNAL` "Failed to load image from …", the code reserved for bugs in this server. It now answers with the same `E_ASSET_UNREADABLE` diagnostics `jto_validate` gives, at the image's pointer, in both formats and on every renderer; `jto_preview`'s build failure leads with them as well.

## 6.4.0

### Patch Changes

- 8c69315: A `text-box` holds what a section holds. The published DOCX schema narrowed it to headings, paragraphs, images and dividers — the renderer compiles the box as a one-cell table and takes any flow content, so the cover block's metadata band (a table inside a floating box) built and rendered while the editor and the published schema flagged `table` as not accepted.

  Flow content — what a section body holds — is now one shared recursive definition (`FlowContent_<renderer>`) that `section`, `group` and `text-box` reference, instead of a copy inlined per container. That is what lets the containers in flow nest each other (a text-box holding a columns holding a text-box), which the inlining pass could not express and the `group` special case only approximated: inside a group the editor used to report a bad component name twice, once against every component and once against the allowed ones. `columns` keeps its narrower list (everything but another `columns`).

  The block-authoring schema no longer loses a component branch that is inlined while it is still being built, which the now-cyclic definition graph exposed.

  Two guards: every bundled playground template validates without a marker through the editor's own JSON language service, and every gallery template satisfies the JSON Schema the MCP server publishes.

- Updated dependencies [8c69315]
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
  - @json-to-office/jto-ops@6.2.0

## 6.0.0

### Major Changes

- f9b6c20: Theme chrome recipes and the motif now reach the page in both formats (#361), and the report cover is a masthead (#407).

  **Every recipe has a consumer, and the inventory says which.** `docs/reference/theme-schema.md` now carries a table of `chrome` recipe × format × the composition that paints it, with a reason beside each field a format does not draw. `runningHead`, `tracker`, `actionTitle`, `keyTakeaways`, `sourceLine`, `confidentialFooter`, `logoSlot` and `cover` are read by the report and deck blocks; `motif` marks the top edge of the cover in both formats, and `kind: "none"` resolves to no motif at all so a composition can ask for it and draw nothing. `fill` is the one field nothing paints — no shipped block has a filled surface behind text — and that is stated rather than left as a gap.

  **A composition names the type role it paints in.** A block paragraph carried `font.family` pinned to `fonts.body.family`, so a theme's `display` role went on saying `face: "heading"` while the cover title rendered in the body face, and `tracker`'s `case: "upper"` and tracking never reached the running head. Paragraphs now name the role and let the style carry face, case, tracking, weight and spacing; the visible effect on the bundled themes is a running head set in tracked capitals, a cover title in the heading face, and section numbers and memo labels in the eyebrow role's own case.

  **Recipes layer over roles through a `$theme` pointer chain.** `{ "$theme": ["/chrome/sourceLine/color", "/styles/source/color"], "default": "textMuted" }` reads "the recipe's colour, else the role's, else this" — so a theme that states no chrome renders exactly as before, and one that states some overrides only what it names. `$if`, `$each` and `$count` also accept a `{ "$theme": … }` operand, which is how an optional recipe field draws nothing on a theme that omits it.

  **A `themeStyle` naming a style the theme does not define no longer emits `w:pStyle`.** The paragraph used to reference a style that is not in `styles.xml`; Word ignores that, LibreOffice drops the paragraph's direct spacing along with it. The paragraph's own run and spacing props are the documented fallback.

  **The report cover is a masthead.** The theme's motif marks the top edge, the client sits under it in the eyebrow role, the cover rule and the title fall a third of the way down, and a `Prepared for / Date / Classification` band is pinned to the foot of the text area under a hairline — so a one-line and a three-line title leave the page equally balanced. A label whose value is missing is omitted with it. Chosen with Paolo from three rendered proposals across the four bundled DOCX themes at short, long and three-line titles.

  Breaking: the cover's `date`, `confidentiality` and `client` slots are bounded tighter (3, 4 and 6 words) so the metadata band cannot overflow the page — a document with longer values is now rejected at validation. `vermilion`'s `chrome.cover.color` and `chrome.actionTitle.color` become `accent`, matching the display and heading colours those recipes now paint. Every `blocks/*` corpus golden moved, with the reasons recorded in `docs/architecture/office-renderer-ir.md`.

### Patch Changes

- Updated dependencies [f9b6c20]
  - @json-to-office/shared@6.0.0
  - @json-to-office/jto-ops@6.0.0
  - @json-to-office/shared-docx@6.0.0
  - @json-to-office/shared-pptx@6.0.0

## 5.3.2

### Patch Changes

- 27e76b1: Three known defects of the report workflow, each verified on the rendered page rather than on the XML.

  **A section number now reads as part of its heading (#410).** The section gap sat on the heading, leaving the number above it in the space that separates two sections, so it read as a footnote to the section that had ended. Both report templates' `section-opener` definitions state the theme's `heading1` space-before on the number and none on the heading below it, keeping the number/heading pair together; an unnumbered opener keeps the heading style's own gap. No forced page breaks return — the sections still flow. Fixed examples measure the gap on the page across all four bundled DOCX themes, at a page top, mid-page and over a heading of more than one line, and a new drift guard pins the two templates' shared definitions to each other.

  **Rendered table cells no longer read as missing (#420).** Three false positives in the rendered pass, all from reading order. A row is now parted into cells at any gap the row's own word spacing cannot account for, not only at gaps wider than half a line: within a row a word space holds to its median within a hundredth, while a cell boundary poppler ran together at tight padding is close to twice it — so a wrapped cell's text stopped merging into its neighbour's. A run of rows that resolves into more than one column reads column by column even when no single row holds two cells, so a figure centred between the two lines of the label beside it no longer interrupts it. And a bare-digits row inside a page band counts as the page number only when it stands alone and its height recurs on another page, so a table's numeric row that flowed into the band keeps its own occurrence. Across the 24-document checkpoint set this clears nine false findings and adds none; genuinely missing and clipped cells still report. The issue named the second failure as the cell `1.05` losing its occurrence to the body text `£1.05m`; measured against the geometry that document actually rendered, `£1.05m` never claimed it — the numeric row had flowed into the bottom fifth of the page and was taken for the page number. The three documents that showed all this are now regression inputs.

  **A stub last page names the move that repairs it (#408).** The finding for a last page holding only the tail of the document now points at the section that closes the document — not at whatever section cited the source its notes were painted from — and its advice names the repair: `pageBreak: true` on that section, or on the one before it when the closing section already starts a page. That was chosen by measuring every page-break position in the last two sections of the four documents that showed the defect; a break on a section was the only move that cleared all four, and the recorded documents are now regression inputs. The finding's `mapping` still says whether the page's own words were owned, so the redirected pointer does not claim a match that was not made.

- Updated dependencies [27e76b1]
  - @json-to-office/jto-ops@5.3.2

## 5.3.0

### Minor Changes

- fc71ed0: The `consulting-deck` blueprint and PPTX scaffolding (#342). `core-pptx` exports `PPTX_BLUEPRINTS`, `pptxBlueprint` and `instantiatePptxBlueprint`; the blueprint's two variants (data-heavy: cover, KPI row, three action-charts, a two-column table, a statement; narrative: cover, a statement, two two-column chart slides, an action-chart, a two-column table, a statement) invoke the five deck blocks of `consulting-deck-blocks.pptx.json` and are judged by the `consulting-deck` profile. What instantiating means — carrying the invoked definitions and their dependencies, listing every `{{…}}` marker with its slot budget — now lives in `shared` (`instantiateBlueprint`, `registerBlueprints`, `slotAt`, `valueAt`); each core keeps only the shape of its root, so a deck's metadata sits under `props` and a document's under `props.metadata`. `jto_scaffold` takes `format: "pptx"`: brief facts fill the deck's `title`, `author` and `company` and the cover's slots; each `##` of an outline fills the next content slide's title (an action title or a statement's assertion, never the cover's) and its paragraphs the slide's `text`, `support` or `takeaway` slots. `jto_discover` and `jto://blueprints` list the deck blueprint beside the report ones.

### Patch Changes

- Updated dependencies [fc71ed0]
  - @json-to-office/shared@5.3.0

## 5.2.0

### Minor Changes

- 624a57a: `vermilion` and `devportal` in both formats, on the extended theme layers (#330). The two DOCX alternates now carry what `consulting` carried alone: `palette` roles with an ordered chart series, every type role and a per-canvas scale, a spacing base and safe area, the chrome recipes the report blocks paint from, and a motif — so a client or technical report scaffolded on either theme gets its own eyebrows, key-takeaways rule, cover rule and running head rather than the house defaults. Each gains a PPTX twin, `vermilion.pptx.theme.json` and `devportal.pptx.theme.json`, sharing its palette, chart series, chrome recipes, motif and font families with the report theme; the twin agreement test that held `consulting` to its report now holds all three pairs, and the consulting deck template renders warning-clean on every registered theme. Every family the four themes name is in SAFE_FONTS, so none needs a font registry, and the block matrix renders the report blocks on all of them with the design faces and with the DejaVu fallback. The themes guide shows both alternates in both formats beside the house theme.
- c6f8686: Four more consulting deck blocks as JSON definitions in `consulting-deck-blocks.pptx.json` (#341): `cover` (client and date in the eyebrow, the title in the title role over the theme's cover rule, subtitle, optional logo, confidentiality), `kpi-row` (an action title over two to four figures in equal cells, value and unit in the stat role with the delta and label beneath), `two-column` (prose or up to five bullets beside a chart, table or image at a 1.1 : 1 split) and `statement` (one assertion in the display role with thirty words of support). Every slide of the deck now invokes a block; the definitions own their geometry as percentage frames, bind every size to a theme role with a safe default, and render warning-clean in both pipelines and both renderers on every bundled theme and canvas. The block catalogue, the playground's completions and the design guide pick them up from the template; nothing is registered.

## 5.1.0

### Minor Changes

- ded58d9: `vermilion` and `devportal` in both formats, on the extended theme layers (#330). The two DOCX alternates now carry what `consulting` carried alone: `palette` roles with an ordered chart series, every type role and a per-canvas scale, a spacing base and safe area, the chrome recipes the report blocks paint from, and a motif — so a client or technical report scaffolded on either theme gets its own eyebrows, key-takeaways rule, cover rule and running head rather than the house defaults. Each gains a PPTX twin, `vermilion.pptx.theme.json` and `devportal.pptx.theme.json`, sharing its palette, chart series, chrome recipes, motif and font families with the report theme; the twin agreement test that held `consulting` to its report now holds all three pairs, and the consulting deck template renders warning-clean on every registered theme. Every family the four themes name is in SAFE_FONTS, so none needs a font registry, and the block matrix renders the report blocks on all of them with the design faces and with the DejaVu fallback. The themes guide shows both alternates in both formats beside the house theme.

## 5.0.0

### Major Changes

- 3e7ad98: **Breaking (`@json-to-office/core-docx`, `@json-to-office/mcp-server`)**: the DOCX quality profile `technical-report` is now an archetype profile with requirements, and the format default is the new `general` profile. A document that names no profile is judged by `general` and reports `profileId: "general"` where it reported `technical-report`; a document that names `technical-report` now gets the archetype's findings: a running head with page numbers on every section after the cover, a source wherever a block declares one, heading skips as warnings, the three theme-consistency rules with at most nine sizes, rendered empty and under-filled pages as warnings, and at least one chart or table. Nothing blocks by default; the findings advise. Kept as one id rather than a second: a technical-report profile that asked nothing of a technical report was the format default under the wrong name.

  The `technical-report` blueprint (#338): a data-heavy report (summary, scope and method, results with a chart and two sub-headed findings and a runs table, recommendations, a readiness statement, references), a narrative one (summary, context, an analysis table, options and risks, a recommendation) and a memo (To, From, Date and Subject in place of a cover, the recommendation first, the options in one table, what would change the answer), all under a running head that numbers the pages and, in the reports, a contents list that LibreOffice renders from cached entries. Its definitions come from a new gallery template, `technical-report-blocks.docx.json`, a load-test report on the house theme that also defines `memo-header`; a test holds a definition shared by name across templates to one shape. `jto_scaffold` fills `memo-header` slots from the brief (`to`, `from`, `date`, and `title` as the subject), maps `###` headings to a section's level-2 heading markers, and writes outline paragraphs only into the body text between one opener and the next, so a memo's single section fills in order.

### Patch Changes

- Updated dependencies [3e7ad98]
  - @json-to-office/shared-docx@5.0.0
  - @json-to-office/jto-ops@5.0.0

## 4.5.0

### Minor Changes

- 0ce7b12: Sections under one running head now continue on the page. A section that inherits a block's header and footer no longer inherits its page break; only the declaring section (the first body section, after the cover) starts a new page, and an authored `pageBreak: true` still breaks. The `running-head` block in `client-report-blocks.docx.json` heads every page with the document title alone and drops its `tracker` slot; `section-opener` drops its `tracker` slot and section effect (the tracker was only ever read by the header, which can change only at a page boundary and so forced one section per page). The `client-report` blueprint no longer scaffolds `{{Tracker}}` markers.

### Patch Changes

- Updated dependencies [e0b45f4]
  - @json-to-office/quality@4.5.0
  - @json-to-office/jto-ops@4.5.0

## 4.4.4

### Patch Changes

- 8f23523: The rendered pass gains `rendered/page-underfilled` (`W_QUALITY_RENDERED_PAGE_UNDERFILLED`): a docx page, other than the first and the last, whose ink stops less than halfway down the body area before the next page begins, mapped to the section that owns the page with the measured share on `context.fill`. Ink, not words, so a chart or a table fills a page. The preview now samples each page in grayscale at 24 dpi with pdftoppm and caches the row profile beside the text geometry (preview cache version 2). The `client-report` profile reports the rule at `warning`.
- Updated dependencies [8f23523]
  - @json-to-office/quality@4.4.4
  - @json-to-office/jto-ops@4.4.4

## 4.4.0

### Patch Changes

- efd7c6b: Block boundary matrix (#343, report portion): every JSON block the client-report template embeds, at the edges of its slot schema on every bundled DOCX theme, in design and fallback fonts, on A4 and Letter, held warning-clean by the static rules and by the rendered pass through LibreOffice. The matrix found and this release fixes a `columns` table rendering at half the measure after any paragraph (a nested `columns` no longer makes its section multi-column, and the table now carries its grid), and tightens the report block budgets the layout could not hold: running-head title 6 words and tracker 3, section-opener tracker 3, cover title 12 and subtitle 20 words with their own line spacing, KPI value 7 and unit 5 characters with the figures a size smaller at four, data-table columns 1–5 with headers of 14 and cells of 10 characters, rows that never split and the block's own cell padding. Scaffold markers are no longer measured against slot budgets or choices, by the one predicate `@json-to-office/quality` exports (`isScaffoldMarker`), and the playground editor schema agrees. design-evals gains `--set` and the committed `client-report-checkpoint` brief set for #360. The rendered pass now reads a page in geometric order — a table row cell by cell, a rotated axis title as poppler gave it — so a wrapped cell maps on every poppler version, not only the one that already emits cells whole.
- Updated dependencies [efd7c6b]
  - @json-to-office/jto-ops@4.4.0

## 4.2.0

### Minor Changes

- 829e982: Rendered pass (#344) under the quality contract. The pass is now a rule pack (`RENDERED_QUALITY_RULES`) run through the quality engine, so profiles, suppressions, severity overrides and gates apply to rendered findings; `jto_preview` takes the same `quality` option as `jto_validate`, judges by the document's declared profile or the format default otherwise, and reports `rendered.suppressed`, `rendered.blocked` and `rendered.profileId`. The design guide lists the rendered rules. A rendered preview prepares the document once and both generates from and maps through that prepared model. The DOCX text inventory covers a contents field (optional entries where it renders, scoped and depth-limited as the field is) and a native chart's title and axis titles, so neither steals a heading's first occurrence. A labelled mapping corpus (duplicates, contents page, ligatures, chrome around a split paragraph, a declared font that cannot load, chart titles, a truncated frame) scores mapping precision and recall at 1.0 against the ≥0.95 / ≥0.90 targets.

### Patch Changes

- Updated dependencies [829e982]
  - @json-to-office/jto-ops@4.2.0

## 4.1.0

### Minor Changes

- c507e21: Rendered-certainty pass (#344, report prototype). `jto_preview` gains `renderedFindings: true`: the PDF LibreOffice produced is read for word geometry (`pdftotext -bbox-layout`) and embedded fonts (`pdffonts`), and `jto-ops` turns them into quality findings with `certainty: "rendered"` — text cut off or truncated (`W_QUALITY_RENDERED_CLIP`), a framed paragraph or text box drawn past its declared box (`W_QUALITY_RENDERED_SPILL`), words drawn over each other (`W_QUALITY_RENDERED_OVERLAP`), authored text that never rendered (`W_QUALITY_RENDERED_TEXT_MISSING`), substituted families (`W_QUALITY_RENDERED_FONT_SUBSTITUTED`, information unless the document declared a source), empty pages, stranded headings and split paragraphs. Findings map to authored pointers through a new `docx/text` inventory fact (every painted string with its role, through the block source maps) and reading-order matching that handles duplicate strings, ligatures, page-broken paragraphs and partial clipping; each carries `context.mapping` and unmapped findings stay visible at the document root. Geometry is cached beside the page count. The design-evals scorecard counts rendered findings by mapping outcome and includes the rendered integrity codes in its defect rate.

### Patch Changes

- Updated dependencies [c507e21]
  - @json-to-office/jto-ops@4.1.0
  - @json-to-office/quality@4.1.0

## 4.0.0

### Major Changes

- e29475b: **Breaking (`@json-to-office/mcp-server`)**: `jto_discover`'s `formats[].themes` is now an array of theme objects rather than of names. A client that read it as `string[]` — `themes.includes(name)`, or passing an entry straight to the `theme` option — must read `themes[].name` instead. The names are unchanged and the tools still take a name. Kept as one field rather than added beside the old one: a theme an agent cannot describe is a theme it picks at random, which is what this release exists to stop.

  Discovery describes themes and a generated design guide (#333). Every built-in theme states `whenToUse` beside its voice; `jto_discover` lists themes as `{name, displayName, description, whenToUse, extended}` instead of bare names, and `jto://themes` carries each theme's typefaces, palette and, for an extended theme, its resolved type roles, scale, spacing, chrome recipes and motif. New `jto://guide/design/<format>` resources render the themes, quality profiles, rule pack, block catalogue and blueprints into one page from the registries `jto_validate` enforces; a drift test holds the guide, the catalogue and the resources together. `QualityRule` gains an optional `description`, set on every built-in rule, printed by the guide and pinned against the playground mirror. Server instructions point to the guide.

### Patch Changes

- Updated dependencies [e29475b]
- Updated dependencies [102ab50]
  - @json-to-office/quality@4.0.0
  - @json-to-office/shared-docx@4.0.0
  - @json-to-office/shared-pptx@4.0.0
  - @json-to-office/shared@4.0.0
  - @json-to-office/jto-ops@4.0.0

## 3.3.0

### Minor Changes

- 8866586: Blueprints: document archetypes as data. A blueprint names a recommended theme, the quality profile that judges the result, the playground template whose JSON blocks it invokes, and structural variants whose every slot holds a `{{…}}` scaffold marker carrying the guidance for filling it. The first is `client-report` for DOCX, with a `data-heavy` and a `narrative` variant; `instantiateDocxBlueprint` turns one into a schema- and semantic-valid document that carries the definitions it invokes and their dependencies, plus a fill map listing every marker with its pointer, kind, budget and guidance. `jto_discover` lists the bundled blueprints as summaries.

  Profiles, not themes, own required chrome. Two DOCX rules, off by default: `docx/required-chrome` reports a block slot with a role the profile requires — a takeaway, a source — left empty, at the slot; `docx/running-head` reports a section from `fromSection` on without the header, footer or page-number field the profile expects. The new `client-report` profile turns both on and promotes heading skips to warnings. Both formats gain an optional root `qualityProfile`: the shipped profile validation judges the document by when the caller names none, a caller's profile winning and an unknown name falling back to the default — so a scaffold is judged against its archetype's bar from the first `jto_validate`.

  Fixes: an authored invocation was recorded twice when its definition invoked another block, doubling its slot-budget facts; a `metadata.date` the Date parser rejects — a scaffold marker, "Q3 2026" — no longer fails generation and leaves the package timestamps to the generation date.

- 08bbe35: `jto_scaffold`: a blueprint, a theme and the facts of a brief become a draft workspace. The tool instantiates a bundled blueprint with the block definitions of the template it names, writes the brief into the metadata and chrome slots of the same name and a markdown outline into the section openers and body text, opens the result as a workspace at revision 1, and returns a fill map listing every `{{…}}` marker still owed — its JSON pointer, kind, budget and guidance, each resolving at that revision. What matches nothing is reported (`W_BRIEF_UNUSED`, `W_OUTLINE_UNMAPPED`), never dropped. `jto://blueprints` serves the plans in full; `jto_discover` keeps the summaries; the server instructions make the scaffold the first move for a report.

  `jto_validate` gains `generationReady` and `scaffoldMarkers`: a draft is `valid` with advisory marker findings and not yet ready; once every marker is patched it is. `jto_generate` still refuses any marker, and a repeated diagnostic collapsed under the budget now keeps every path it sat at under `context.paths`, so each marker stays addressable.

### Patch Changes

- Updated dependencies [8866586]
  - @json-to-office/shared@3.3.0
  - @json-to-office/shared-docx@3.3.0
  - @json-to-office/shared-pptx@3.3.0
  - @json-to-office/jto-ops@3.3.0

## 3.2.0

### Minor Changes

- 28f180d: The report's figures as JSON blocks in the `client-report-blocks` playground template: `chart-figure` (a `highcharts` chart — or a native `chart` on office-open — with a caption, an optional takeaway and a required source), `figure` (an image or visual with caption and source) and `footnotes` (a "Notes and sources" list of every distinct source the document's blocks cite; nothing when there is none). Figures and charts number together.

  Two engine capabilities carry them. `{SEQ:name}` in paragraph text is a Word `SEQ` field the compiler also counts, so `Figure {SEQ:figure}.` reads 1, 2, 3 in document order in Word, headless LibreOffice and the preview PDF alike; both renderers write it. A DOCX block context exposes `/sources`, the ordered, de-duplicated `source`-role slot values across the document, each mapped back to the slot it was written in. A chart a block places is annotated by that block's `takeaway`/`source` slots, so `W_QUALITY_CHART_ANNOTATION` no longer asks for a caption inside it; chart findings keep authored paths.

  Chart data leaves the process only on purpose. A Highcharts export server the address does not prove private (loopback, RFC 1918, link-local or unique-local literals, `localhost`, `.local`, `.internal`, `.home.arpa`) is refused at generation time until `services.highcharts.allowRemote` — `HIGHCHARTS_ALLOW_REMOTE=1` on the CLI, playground and MCP server — and once allowed every generation reports `W_HIGHCHARTS_REMOTE_EXPORT` with the URL, in both formats. The charts guide documents exactly what the export request carries.

  The jto-ops format adapters now honour `services` passed to `createGenerator`/`generateBuffer`, service by service over the environment; before, an explicit export server URL was silently dropped in favour of `HIGHCHARTS_SERVER_URL` or the default.

### Patch Changes

- Updated dependencies [28f180d]
  - @json-to-office/shared@3.2.0
  - @json-to-office/jto-ops@3.2.0

## 3.1.0

### Minor Changes

- 6f894bc: Three more DOCX report blocks as JSON definitions in the `client-report-blocks` playground template, on the shared contract: `kpi-row` (two to four `statistic` metrics with unit, signed delta and direction glyph, over a sourced hairline; replaces the `metric-row` example), `callout` (a label over up to sixty words of text, set off by one hairline on the left, no fill) and `data-table` (a title, a label column, one to six data columns right-aligned by construction, notes and a source line; 24 rows keep it on one page with its header), sharing a `source-line` definition with `kpi-row`. Every size and colour binds to a theme role with a safe default, so the three render warning-clean on every bundled theme; `jto://blocks` lists them.

  `$if`, `$each` and `$count` now take an operand: a slot pointer as before, or one reference — `{ "$item": "/cells" }`, `{ "$slot": ... }`, `{ "$context": ... }` — so a repeat can walk the current item's own array and a condition can test one of its fields. A repeated element maps back to the item that produced it, and a DOCX table-design finding on a column a block compiled lands on that column's slot and offers no patch against nodes the author never wrote.

### Patch Changes

- Updated dependencies [6f894bc]
  - @json-to-office/shared@3.1.0

## 3.0.0

### Major Changes

- 1812512: Replace named DOCX report components with document-local JSON blocks. Definitions live in `props.blocks`; invoke with `name: "block"`, `props.ref` and `props.slots`. Remove the four old component schemas and composition compilers without aliases. Support typed slots, bounded repetition, optional regions, theme bindings, section effects and registered plugin composition with authored source maps.

  Ship complete playground examples and a derived MCP authoring-reference catalog. Workspace inspection exposes local definitions, derived slot schemas and fill pointers. Catalog names are never implicit runtime blocks. The report examples deliberately change typography/spacing; content budgets now fail validation before rendering. PPTX migration follows separately.

  Block definitions inherit their format from the document. Generated authoring schemas provide component, plugin-property and binding completion inside block bodies, nested compositions and section chrome, with descriptions for directives, options and slot constraints. Component and plugin property descriptions are preserved through binding wrappers. Repeated omission, nested budget metadata, plugin validation errors and partial gallery regeneration are covered by regression tests.

  Binding completion follows the expected value type through references, unions, defaults, conditionals and repetition. Directive options narrow after selection, and normal properties exclude whole-object directive alternatives. Ordinary document schemas remain unchanged.

### Minor Changes

- 7143379: Replace PPTX slide templates with document-local JSON blocks on the shared contract. The root `templates` array, the slide `template`, `placeholders` and `layout` props, the `MISSING_TEMPLATE`, `UNKNOWN_PLACEHOLDER` and `PLACEHOLDER_NO_POSITION` warnings and the `masters`/`placeholders` renderer capabilities are removed without aliases. A deck defines blocks in `props.blocks` and invokes them with `name: "block"`; a block expands into a transparent `group` of positioned primitives with a source map.

  New engine operations: `group` frames (nested coordinates), `direction`/`gap`/`weights` distribution, `gridConfig`, bounded text `fit` (`maxLines`, `shrink`; `text_fit_overflow` at the authored slot), definition `slide` effects (background, notes, grid) and component-slot `props` merged beneath slot content. Slot `role`s feed the new `pptx/required-chrome`, `pptx/action-title` and `pptx/slot-budget` rules; the `consulting-deck` profile requires takeaway and source and bounds the title at two lines.

  The `consulting` PPTX theme twins the DOCX house theme. The three shipped playground decks are converted; the new `consulting-deck-blocks` template carries the `action-chart` definition and `jto://blocks` lists both formats. Starters adopt the house theme. Corpus template cases are replaced by block cases with new goldens.

### Patch Changes

- 4807d5d: PPTX blocks in the editor. The exported presentation schema names each renderer's component definition stably, derives binding-aware block-body completion from it (as the DOCX export does), lays versioned plugin branches flat so the if/then dispatch sees them, and dispatches the root on `renderer` so diagnostics come from the profile the deck names. Every PPTX schema producer routes through `@json-to-office/shared-pptx`.

  The playground completes block invocations against the document being edited: `ref` offers the defined names, `slots` the selected block's slots with descriptions, defaults and constraints, a component slot the renderer's slide content, and invalid slots, bindings and smuggled placement are flagged inline. Reference blocks from every discovered document (`GET /api/discovery/blocks`) are offered as snippets that insert the definition and its dependencies with the invocation. The AI assistant's PPTX prompts are rewritten around blocks and carry the reference catalog; the chat scope `templates` becomes `blocks`. `@json-to-office/shared` gains `applyDocumentBlocksToSchema`, `blockInvocationExample`, `blockDependencies` and `blockReferencesFromDocument`.

- Updated dependencies [1812512]
- Updated dependencies [4807d5d]
- Updated dependencies [7143379]
  - @json-to-office/shared@3.0.0
  - @json-to-office/shared-docx@3.0.0
  - @json-to-office/shared-pptx@3.0.0
  - @json-to-office/quality@3.0.0
  - @json-to-office/jto-ops@3.0.0

## 2.7.0

### Minor Changes

- 2569f34: Three DOCX blocks give a report its architecture, styled from the theme's chrome recipes: `cover` (title, subtitle, client, date, confidentiality, logo — put it in a section of its own), `section-opener` (number as an eyebrow, title as a level-1 heading, and the tracker label the running head shows) and `running-head` (header with document title and section tracker, footer with confidentiality, page `n / N` and date). A running head is declared once and fills its section and every later one that authors no chrome; each section's opener changes the tracker; authored `header`/`footer` always win. Every slot is one line by schema and word-budgeted by `W_QUALITY_SLOT_BUDGET`; generated chrome maps back to the slot that produced it; a `running-head` anywhere but directly under a top-level section is a validation error (`invalid_placement`), and a cover logo must name exactly one source.

  The header/footer compile path now honours a paragraph's `themeStyle`, `tabStops`, `indent` and `characterSpacing` (the `practice-note` example's running head gains the tracking it authored). Run properties stay explicit on every run so LibreOffice paints page fields in the role's face.

### Patch Changes

- Updated dependencies [2569f34]
  - @json-to-office/shared-docx@2.7.0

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

- Updated dependencies [22a9f62]
- Updated dependencies [20e7cf2]
  - @json-to-office/shared-docx@2.6.0
  - @json-to-office/quality@2.6.0
  - @json-to-office/shared@2.6.0

## 2.4.2

### Patch Changes

- e005374: A pairwise comparison is only counted when it survives swapping the two documents around.

  The first pairwise run returned 25 against 13 in the assisted set's favour, p = 0.073, and it was mostly seating. The check built into it for exactly this reason says the judge picked whichever document it saw **second** in 68% of comparisons, and the per-brief hash meant to balance the orders happened to put the assisted set second 23 times out of 38. Within the orientation that disfavoured it, the same set won 7 of 15 — a coin.

  So every pair is now judged twice, once in each order, and a brief counts only when both showings name the same winner. A document that wins from the second slot and loses from the first has not won; it is recorded as `inconsistent`, which is a pair the judge could not rank rather than a pair anyone lost. The scorecard prints the second-shown win rate before it prints any claim about the documents, because that number is the instrument and it belongs above the result.

  Two calls per brief instead of one, still no re-authoring. `--single-order` retains individual showings for a smoke run, but contributes no decided comparisons or comparative conclusion. CLI options work before or between the input directories, and significant results name the actual winning side. The superseded run is kept in `baselines/` under its own name, as the evidence for why the design changed.

- 8c51d5d: Comparisons between two run sets no longer go through the judge's zero.

  Absolute verdicts drift, and today's measurement showed the drift has a direction: the same 39 documents scored 8 shippable one day and 12 the next, with every change in the same direction and none coming back. The cold-to-assisted difference the spec reports is one document. An effect a quarter the size of the instrument's zero-shift is not an effect, and re-judging each side again does not fix it — it only makes the two zeroes recent instead of distant.

  `pnpm pairwise <a-dir> <b-dir>` shows the judge both answers to the same brief and asks which is better. There is no zero to move: a lenient session, a fuller context, a different mood in the rubric moves both documents together and neither side of the comparison. Both sets already have contact sheets on disk, so the default two-order comparison costs two calls per brief and no authoring.

  Each pair is shown in both orders; only verdicts that agree after the swap contribute to the sign test. A seeded single-order mode is available for smoke checks, but produces no comparative conclusion. The winner is translated back out of the shown order and the orientation is recorded, so a reader can check the un-flipping.

  The result is reported with an exact two-sided sign test, because the paired shape this programme keeps producing — nine against four — reads as convincing and is not.

- 5290108: Compared pairwise, the prose skill wins and never loses — and the metric the spec led with could not see it.

  Each brief's two documents were shown to the judge twice, once in each order, counting only the briefs whose verdict survives the swap: **assisted 6, cold 0**, with thirty pairs where the two orders disagreed and four not compared. Six against nil is p = 0.031, and eleven of the twelve showings behind them called the margin "clear".

  The shipping metric reported 20% against 22.5% and read as a null result. It was not a result at all: re-judging the same 39 documents a day later moved 8 shippable to 12, every change in the same direction, so the instrument's zero shifts by four documents while the difference being claimed is one.

  So the honest statement is narrower than either previous draft of §1. Prose guidance does produce better documents; the effect is real, one-directional, detectable on about one brief in six, and below the resolution of a binary ship verdict on the rest. That sharpens the programme's first principle rather than weakening it: taste as data is not needed because prose fails, but because prose buys an improvement this small, at 82 KB and one brief in six, while a rule applies every time.

  The thirty disagreements are resolution, not ties — pairs whose difference is smaller than the judge's 64% pull towards whatever it saw second. Any phase whose effect is smaller than the skill's will be invisible to this instrument, which makes #321 a gate on reading a phase result rather than on starting one.

- d4b5c6d: The judge's repeatability has a number now, and the earlier alarm was overstated.

  A four-document spot check had changed three verdicts and suggested the shipping metric was mostly noise. Over all 39 uncontaminated cold-baseline documents, re-judged a day later with the same rubric and model, it is not: 90% agreement and a kappa of 0.73 on `wouldShip`, which is substantial. By kappa the binary verdict is the best-behaved field on the rubric, not the worst — `level` agrees exactly only 62% of the time (kappa 0.45), though just one document moved by more than a single step.

  What survives is worse than noise, because it has a direction. All four verdicts that changed moved the same way, no to yes: the same corpus scored 8 shippable one day and 12 the next, with nothing moving back. The instrument does not wobble around a stable centre, it drifts, and the drift between two sessions is four documents. The cold-to-assisted difference §1 reports is one document, and the two sets were judged on different days.

  So the paired cold-versus-assisted analysis is neither evidence for the skill nor against it: its zero moved by more than the effect it was measuring. Re-judging both sets in a single pass costs one call per document and no authoring, and is the minimum a comparison needs. `judgePair` is the version that survives drift outright.

  `rejudge` also now skips contaminated runs. The raw cold scorecard on disk and the committed baseline reported 9 shippable and 8 for the same forty runs, because one of them still carried the brief that had called into an unrelated MCP server.

## 2.4.1

### Patch Changes

- 8716401: A run set now knows whether the product moved underneath it.

  The manifest was assembled after the last brief, so it described the tree the scorecard was written against rather than the tree any brief actually ran on. A variance run shared a working tree with another session that landed a feature and rebuilt at minute 58 of 76: the twelve runs already finished were measuring the old build, the six that followed died with `does not provide an export named ...` because the process still held the previous `@json-to-office/quality` in its module graph, and the manifest recorded one clean final SHA. The only surviving evidence that anything had happened was a file mtime.

  So the tree is captured before the first brief and compared after the last, and a set that straddles a change says so on its own first line. Git alone is not enough — runs import the built packages, so `pnpm build` on an unchanged commit changes the product and leaves no trace in git. The fingerprint covers each package's compiled entry point.

- 1f759bb: The judge can now be measured against itself, and the first look is not reassuring.

  Every taste number this programme reports rests on one absolute verdict per document, which is worth exactly as much as its repeatability — a quantity nobody had measured. Four stored contact sheets from the cold baseline, re-judged a day later with the same rubric and the same model, changed three of four `wouldShip` answers. One of the three flipped to "would not ship" while the same call scored the document level 4 and genericness 1, its two best marks.

  `pnpm rejudge <run-dir>` re-judges a recorded set from the contact sheets already on disk, so a full corpus costs one judge call per document and no authoring at all, and reports Cohen's kappa per rubric field. Kappa rather than agreement: on a corpus where four in five documents are unshippable, a judge that says no to everything agrees with itself 80% of the time and has said nothing.

  If the spot check holds at n=40, the cold-versus-assisted comparison in §1 measures the judge and not the product, and the graded fields — which moved far less, none by more than one step — are the part worth keeping. The recorded baselines now carry that caveat.

## 2.4.0

### Minor Changes

- a2d5563: The nine designed templates now ship inside the package, discoverable with no network.

  They were reachable only from the playground that serves them, which meant the cold path — an agent on Claude Desktop with the server and nothing else — never saw a designed document at all. Now `jto_discover` lists every template with a manifest: archetype, theme, a **measured** page count, a component inventory, a slot inventory saying how many text properties an author actually fills, and a sentence on when to reach for it. `jto://templates/<name>` returns the document; `jto://templates/<name>/thumbnail` returns every page tiled into one low-DPI image, which is what to look at before pulling several hundred kilobytes of JSON into a context window.

  The manifest is generated from the documents by `pnpm generate:gallery` and re-derived by `pnpm validate:assets`, which fails when a document has changed since its manifest was written, when a template has no "when to use" note, or when a bundled document or thumbnail is missing. A manifest that drifts from its document is worse than no manifest: an agent picks a template on what the manifest claims and finds out afterwards.

  Two things are deliberately absent. The **photographs** are not shipped — each manifest lists the image paths its template expects, so an agent copying one knows to supply its own rather than send a client someone else's stock imagery. And **fonts are listed separately** from images, because they are a different problem: a missing photograph is a gap the author fills, a missing typeface silently changes what the whole document looks like.

  **Package size**: 470 KB → 3.71 MB packed, 1.82 MB → 5.09 MB unpacked. The documents contribute 247 KB — they are gzipped, which takes 3.4 MB of coordinate compositions down by a factor of fourteen and is the difference between a bundle worth shipping and one that is not; they are decompressed on read, so a client that never opens a template never pays for one. The remaining ~3 MB is the nine thumbnails, at 180 px per page. That is the whole increase, and it buys the thing the bundle is for: at that size a page render is still legible enough to choose a template by, and below it the sheet only tells you a page exists.

- a6d8532: Server instructions v2, and a design note on every component.

  The instructions used to say how to call the tools. They now also name the design workflow — theme, structure, fill, check, ship — because the failure they were losing to was never a wrong call: it was an agent left to decide look, structure and layout alone at every node, and picking the safe generic option each time. Steps that do not exist yet (blueprints, `jto_scaffold`) are named and marked as such, so an agent knowing the shape of the path takes the parts that are built instead of inventing a route around the gap. The design findings it has to repair are listed by name rather than left to be discovered one validation at a time.

  Every component in both formats now carries a `designNote` in `jto_discover` and `jto_describe_component`: one sentence about what good use looks like, where the description says only what the component accepts. Right-align numeric columns and keep the decimals consistent. Say what the section concludes, not what it contains. One idea per slide. Set chart series colours from theme tokens, because the library default palette is not this document.

  The notes live in one table inside the package, which is the point. This advice previously existed only in prose outside the product — a skill file, a playground prompt — where it drifted from the schema release after release, until it named components the schema did not define. A drift test now fails the build in both directions: a component with no note, and a note for a component that no longer exists.

- c22a911: A document can no longer ship with its slots unfilled.

  Both formats gain `placeholder-text`, one rule answering one question — is this text real yet? — over two codes, because the two answers have different consequences. `W_QUALITY_SCAFFOLD_MARKER` is a slot still holding the `{{…}}` marker a scaffold wrote into it: `jto_validate` lists the markers and still answers `ok: true`, because a draft is a legitimate thing to hold, while `jto_generate` now refuses the document with one path-addressed `E_SCAFFOLD_MARKER` error per remaining slot. `W_QUALITY_PLACEHOLDER_TEXT` is leftover filler — lorem ipsum, "Your title here", "Click to add title", a whole-string `[bracketed placeholder]`, bare `TODO`/`XXX` — and only ever advises: nobody put it there on purpose, and nobody but the author can be sure it is not the real copy.

  The scan visits every string in the authored document rather than a list of text-bearing properties. An allowlist is the tidier thing to write and the wrong thing to ship: it drifts silently as components gain properties, and a marker it misses is a marker generation lets through. The patterns are narrow enough that a colour, a font family or a file path never matches one, and deliberate values authors do write — `TBD`, `N/A`, a citation like `[1]` — are not placeholders. Subtrees with `enabled: false` are skipped; they never reach the page. Neither code carries a fix, because only the author knows what the sentence was meant to say.

  Measured against the eight reference stock templates the finding is exact: 171 true placeholders (lorem ipsum, "Your Subtitle Text Here", "YOUR NAME HERE") and no false positives. Those are demonstration documents whose body copy is filler by design, so the calibration suite records the count per template — copying one and shipping it unedited is precisely what the rule exists to catch, which is a reason to keep it visible rather than to suppress it.

- cb00b1f: `jto_preview` gains `contactSheet: true` — one labelled image tiling every selected page.

  Cross-page consistency is a question about the set: does every section opener look like the others, does the rhythm hold, is the running head on all of them. Asked one page at a time it costs twenty images and answers none of them; asked as a contact sheet it is a single look. The sheet renders at 72 DPI unless `dpi` says otherwise, and each cell carries its page number, so a finding on the sheet can be followed up with a full-resolution preview of that page.

  The composition is plain Node — decode the 8-bit PNGs poppler writes, box-average them down, paste them into a grid, encode one PNG back out. Shelling out to an image tool would have been shorter and would have added a third way for preview to be unavailable on a host that has LibreOffice and poppler. Averaging rather than sampling matters: a page of 9pt text sampled at one pixel in five is speckle, and the sheet exists so that the text still reads as text.

  Delivery follows the same contract as an over-budget page set — inline when it fits, written to the output root with an `info` diagnostic when it does not, refused only when `outputMode: "images"` demanded inlining. The ceiling is bytes _and_ pixels, because bytes alone let the useless case through: forty near-empty pages tile into a nine-megapixel sheet that still deflates under two megabytes, and a client scales an image that large down to roughly 1500px before a model ever sees it, taking every thumbnail below the size at which its text reads. Past four megapixels the sheet is written at full size instead, where it can be opened and zoomed.

  Overlap with the per-page path is deliberate: the pages are still listed with their sizes and cache state, so a caller that spots something on the sheet can ask for that page alone at full resolution.

### Patch Changes

- 0cf9f84: The assisted baseline is recorded, and it does not say what the plan assumed.

  Skill 3.2.0, 40 briefs, judged on renders, no failures and nothing contaminated. The skill was meant to be "today's ceiling" — the level the product should be trying to reach. On the headline metric it reaches 22.5% against the product's own 20%, and the paired comparison shows that is not a small gain but a reshuffle: 6 briefs shipped cold and stopped shipping with the skill, 7 did the reverse, and only 2 of 40 shipped in both. Eighty-two kilobytes of curated taste prose moves shippability by an amount indistinguishable from noise at this sample size.

  What it does move is craft: rubric level improved on 19 briefs and worsened on 6, genericness improved on 18 and worsened on 7, off-palette findings roughly halved. So the guidance works on what a reader notices and not on the decision to send the document — which is the strongest evidence this programme has for its own first principle, and which resets the target. ≥50% is not "catch up with the skill"; it is territory neither the product nor its best prose guidance has reached.

  Two findings for the phases that follow. The skill introduces a regression the Phase 0 rules caught: `W_QUALITY_TEXT_TIGHT` goes from 17 findings across 5 documents to 110 across 7. And across the 25 briefs that ship in neither condition the judges agree on the blockers — generic containers, and charts and tables without units, sources or takeaways, with `table` appearing 117 times in those verdicts against `chart` 53 and `source` 22. Content is not the problem; the same verdicts praise titles that state conclusions.

  Also recorded: before the shipping metric gates a phase, its run-to-run variance needs measuring. Two of forty stable against thirteen flipping is consistent with documents sitting near the boundary and equally consistent with variance large enough to swamp a phase delta.

- 27f188a: Documents the whole design loop on Claude Desktop, and pins the chart paths with tests.

  A new guide covers the configuration that makes preview, durable workspaces and real charts work on one machine — `LIBREOFFICE_PATH` and `PDFTOPPM_PATH` (Claude Desktop does not inherit your shell's `PATH`, which is the usual reason preview reports a missing dependency on a machine that plainly has LibreOffice), `JTO_OUTPUT_DIR`, `JTO_WORKSPACE_DIR`, `HIGHCHARTS_SERVER_URL` — and how to verify each one through `jto_info` rather than assume it.

  It is explicit about what leaves the machine. The `highcharts` component POSTs the complete chart configuration, every data point included, to whatever URL is configured. A local server is the default and stays the default for client work; a private server on your own network is the same posture at team scale; a hosted endpoint is a decision to make deliberately, knowing what it retains, for how long, and who else can reach it.

  An outage fails generation outright rather than dropping the chart, which the guide states and a new test pins: a document that quietly lost its figures is worse than one that was not produced, because only the second is obvious. The same test proves the two fallbacks need nothing — native `chart` and a native `visual` both generate with no export server reachable at all.

  `examples/highcharts-report.docx.json` is committed and was rendered to check what the theme actually reaches. The palette carries: with no `options.colors` the series are painted from the theme in token order, and the fourth series is coloured because the example adds `accent4` through `themeOverrides`, which is what the built-in DOCX themes leave unset. The fonts do not: axis labels, titles and legend come out in the export server's own face at Highcharts' own sizes, so a chart is visibly set in a different typeface from the prose around it. That is a real level-3 coherence defect, documented here with its two workarounds and filed as #354.

- d40df00: The cold baseline is measured and recorded. Spec §1's "today" column was a hypothesis; it now carries numbers.

  Forty briefs, server 2.0.0, `claude-sonnet-5`, judged on renders, no failures and nothing contaminated. Two of the five estimates were pessimistic by roughly 4x — a quarter of cold outputs already reach rubric level 4 and a fifth would be sent to a client unchanged, against estimates of ~5% for both. The rubric median of 3 says where the wall actually is: visual coherence is met, communicative effectiveness is not.

  The integrity row is recorded as **not yet measurable** rather than as 0%. The static rules found no integrity defect in any of the forty documents, but the row asks about _rendered_ defects, the rendered pass does not exist yet, and the spec's own diagnosis puts the static estimator's ceiling at about half of real spills. A 0% there would mean "nothing looked", and would read as a target already beaten.

  The two numbers that carry the most signal are not in the table. Median genericness is 3 of 4 — the documents build, do not break, and read as interchangeable, which is the programme's thesis measured instead of asserted. And 611 `W_QUALITY_OFF_PALETTE` findings across forty documents, about fifteen apiece: the cold agent writes hex by hand and ignores the theme palette entirely, which is the direct case for Phase 1.

  `median 1 iteration` beats its target of 2 for the wrong reason. Split by archetype, `client-report` iterates a median of zero times: the docx runs open no workspace and one never previews at all. They do not iterate because they do not look.

  Baselines live in `packages/design-evals/baselines/` with a README on how to read and reproduce one. Also fixed here: the manifest probed LibreOffice and poppler only from env vars, so the first baseline recorded both as `unavailable` while every page count in it came from a real render — `pdftoppm` reports its version on stderr, which the old probe discarded.

- 34c2851: Adds `packages/design-evals`, the instrument every phase of the design-quality programme is accepted on. Private to the repo; the published server is unchanged apart from the changeset that carries it.

  One command takes briefs from a committed 40-brief corpus — 24 docx and 16 pptx across the three v1 archetypes, with format, archetype, language and data-density metadata — drives a headless Claude agent against the real MCP server over stdio, keeps every artifact, and writes one scorecard. `--briefs` runs a subset; `--sealed-corpus` points at an acceptance set supplied from outside the repo and keeps its text out of everything the run writes, identifying it by hash and stratification instead.

  Three decisions do the work. **Cold by default**: the agent gets the server's instructions and the json-to-office tools, and nothing else — no skill, no project settings, no file or shell access — because the target is what the product alone gets you. **The harness measures; the agent does not report**: every number is recomputed from the document last handed to `jto_generate`, read passively out of the tool call rather than out of a summary, since an author that declares itself finished with a broken document is exactly what this exists to catch. **Failures stay in the denominator**: a run that errored, ran out of turns or ended without generating anything counts as a run and as not shippable, because a denominator that shrinks when the agent gives up is one that improves by giving up.

  Every scorecard carries a reproducibility manifest: git SHA and whether the tree was dirty, package and SDK versions, the exact model and its parameters, hashes of the instructions and of any skill, OS, Node, LibreOffice and poppler versions, the host's font inventory by family, the export-server endpoint class, and the retry budget. A field that could not be read is recorded as `unavailable` rather than dropped — a manifest with a hole is still a manifest; one that quietly shrank is a comparison waiting to mislead.

  The headless runner is a proxy for Claude Desktop, so `agreement()` reports paired ship/no-ship verdicts as raw agreement _and_ Cohen's kappa: on a corpus where most runs fail both ways, raw agreement is what chance would have produced.

  Every deterministic part is tested without a model — corpus parsing, brief selection, metric folding, scorecard denominators, the manifest, agreement statistics, and the runner itself against a scripted agent. A live run needs `ANTHROPIC_API_KEY` and spends money, which is why nothing runs it for you and no PR is gated on it.

- 00bf6e9: The design-evals harness gains a judge, pairwise comparison and calibration. Private to the repo; the published server gains only the preview pipeline as a library export, which the harness renders through so that what a judge looks at is identical to what an author would have looked at.

  `--judge <model>` renders the produced document the way `jto_preview` does, composes one contact sheet, and scores it against the five-level rubric — rendered, never from the JSON, because every question above level 3 is about what a reader sees. It answers the shipping question and rates genericness separately: moving design decisions into a house theme risks making every document look the same, and the scorecard should be able to see that rather than celebrate it as consistency. The rubric prompt is generated from the same table `taste-system.md` defines, so the judge and the rules cannot drift into measuring different things.

  The verdict is evaluative and lives in its own object on the scorecard, so a taste change and a defect change stay distinguishable. A failed run is judged unshippable rather than left out — otherwise a phase improves its rate by producing fewer documents. A judge that throws loses the opinion and keeps the hard numbers.

  Pairwise comparison exists because absolute scores drift: a judge that has seen forty mediocre decks grades the forty-first generously, and a delta made of two absolute scores inherits all of it. Which document is shown first is derived from the pair id rather than from which is newer, because a rater shown the new work in the same position every time learns the position.

  Calibration assembles development-corpus pairs into a rating sheet with the human column blank and the judge's own answer beside it, then reports raw agreement, Cohen's kappa and a percentile bootstrap interval from a seeded PRNG — so "run it again" is not an argument against the number. Unrated pairs are dropped and counted rather than averaged towards whichever answer is convenient. Kappa is reported because agreeing 90% of the time on a corpus that is 90% unshippable is what chance would have done anyway; it comes back as NaN when a rater never varies, rather than as a flattering zero.

  `--repeat <n>` runs each brief more than once, which is how run variance at final acceptance becomes visible instead of averaged.

  Recording the two baselines — server 2.0.0 cold and skill 3.1.0 assisted — and replacing the spec's estimated "today" column with measured values needs a live run with an API key, and is the one step of this ticket that cannot be done from the repo.

- b771b7a: The "cold" eval runs were not cold.

  `allowedTools` waives the permission prompt; it does not restrict what exists. The SDK says so in as many words — "to restrict which tools are available, use the `tools` option instead" — and the first smoke run that worked proved it: the agents called `Bash` eight times, wrote a document to disk with `Write`, read it back, spawned a subagent with `Agent`, and called `ScheduleWakeup`. A baseline taken that way would have measured a full Claude Code session that happens to have an MCP server attached, which is not what any of the programme's targets are about — and none of it showed in the scorecard, whose numbers looked clean.

  Cold is now enforced with `tools: []`. Every run also records the tools it used from outside the server, the scorecard counts how many runs were contaminated, and a set with any of them prints a warning above everything else, because a contaminated set is not a baseline no matter how good its numbers look.

  This is the third harness defect the smoke runs have caught before the corpus ran, and the most expensive one to have missed: the first two produced obviously wrong output, while this one produced plausible output that measured the wrong thing.

- 56b557c: Require a matching successful `jto_generate` response with an artifact before an eval run counts as completed. Record tool results, and recover the workspace revision named by generation rather than a later edited head.

  Sum author usage, tool calls, turns and contamination across retries, retaining failed-session usage and attempt transcripts. Interrupted attempts without final usage mark `cost.usageComplete: false`; their recorded costs are a lower bound.

- 819550a: Three scorecard numbers did not mean what they said. Caught by the first smoke run that worked, and fixed before a baseline could bake the definitions in.

  **"3/3 shippable (100%)"** was a mechanical floor wearing the programme's headline metric's name. It asked only whether the file built, stopped blocking generation and carried no leftover placeholder text — questions with mechanical answers — while the target it appeared to beat by 2x belongs to the judge, which had not looked at anything. It is now `buildsClean`, a test forbids any field in the totals matching `/ship/i`, and a run without a judge prints "no judge: nothing here says whether a document is worth sending".

  **"median 18 iterations"** was the SDK's conversational turn count, roughly equal to the tool-call count, reported under a metric whose target is 2. Iterations now counts edit-and-recheck rounds after the first draft — workspace patches, plus re-drafts past the first — so a run that got it right first time scores 0. The turn count survives beside it as `turns`, because it prices the run.

  **"6 pages"** was the section count of a six-section report, against a metric that compares pages to a blueprint budget. Pages are now measured by rendering the document at 36 DPI where LibreOffice and poppler are present, and every run records whether its count was `rendered` or `structural`, so a corpus measured across two hosts cannot average the two and report a number belonging to neither.

  For the record, that smoke run: 3/3 built clean, no failures, no integrity defects, $2.24 and 11.7 minutes for three briefs. The `W_QUALITY_OFF_PALETTE` and `W_QUALITY_TEXT_TIGHT` findings are Phase 0's own rules firing on real cold-path output, which is the first evidence they work outside a fixture.

- 0ad0498: The assisted eval run would have measured a fifth of the skill.

  `--skill` read one file and appended it to the system prompt. A skill is not a file: `json-to-office` 3.1.0 is an 18 KB `SKILL.md` plus 62 KB of taste and reference documents it refers to — typography, layout, chart design, tables, gotchas, two cheatsheets — which the agent reads on demand. Loading only the first would have captured the workflow and none of the taste, and the assisted run is the programme's _ceiling_: understating a ceiling makes every later phase look better than it is, which is the one direction an eval must never be wrong in.

  `--skill` now takes the skill's directory and inlines the bundle, `SKILL.md` first and each document tagged with its path. That is an approximation — real skill loading is progressive, and the agent decides what to open — so the manifest records `skillMode`, along with the skill's name, version and file list, and a single file still works but is recorded as `file` and warns. The manifest hashes the whole bundle rather than one document.

  Cold runs now also set `skills: []` explicitly. `tools: []` had already removed the Skill tool so nothing could load one, and the recorded baseline is sound — but the SDK is explicit that omitting the option is "not skills off", and a baseline should not rest on one setting happening to imply another.

- ec1c793: An assisted run now records what the skill ships and the agent never got.

  `json-to-office` 3.2.0 turns out to differ from 3.1.0 in exactly one way: it adds a 4 MB bundled template library, which its own workflow says every document starts from. The prose — `SKILL.md` and the taste and reference documents — is the same eleven files, 80 KB to 82 KB.

  That matters for how the assisted baseline is read. With no file tools the agent gets the skill's guidance and cannot open its templates or run its scripts, so the run measures the ceiling of what the skill _says_, not of what it _does_. For this programme that is arguably the right comparison — the templates are already in the server since #322, and the thing being moved into the product is the taste — but it is a distinction the number cannot carry on its own. The loader now counts the files and bytes it left out, the manifest records them as `skillExcluded`, and the run prints the count with the reason.

- d96b842: An eval run reached the operator's company finance server.

  `settingSources: []` keeps a run's _settings_ out — it does not keep other MCP servers out. A project `.mcp.json`, the user's own settings and any installed plugin all still contribute servers, so in the first full cold baseline a pricing-workshop brief called `list-b2b-contracts`, `list-clients` and `revenues-summary` against a real company finance server, pulling contract and revenue data into an eval session. One run in forty. No figures reached the produced document and run output is gitignored, but that path had no business existing: it is a contaminated measurement and a place company data has no reason to be.

  Runs now set `strictMcpConfig`, which restricts the session to the servers the harness passes. The foreign-tool guard added a commit earlier is what made this visible at all, and it now has a test for an unexpected MCP server rather than only for a built-in tool.

  Separately, `analyzeDocument` gained `measurePages`. Counting pages by rendering made a pure function launch LibreOffice, which turned a unit test into a five-second timeout; callers that only want diagnostics can now say so.

- 3b53ddc: The eval harness reported a dollar figure as if it were a bill, and put its headline metric behind an API key nobody on a subscription has.

  `total_cost_usd` is, in the SDK's own words, "an estimate, not a billing statement" — what the tokens would cost at API rates, reported identically whether or not anything was charged. On a claude.ai subscription login the SDK reports `apiKeySource: 'none'` and the run consumes subscription allowance, not money. Every run now records where its credential came from, the scorecard carries the set of credential sources, and a subscription session prints "~$9.89 of model work at API rates (subscription session — not billed)" instead of a number that reads as spend. The costs that actually bite — wall-clock time, since runs are serial, and the credential's own allowance — are what the summary leads with.

  The judge had a worse version of the same problem: it went through the Anthropic SDK directly, which needs `ANTHROPIC_API_KEY`. A subscription has none, so the programme's headline metric — "would you send this to a client unchanged?" — was unreachable on exactly the setup it exists to measure, and the obstacle looked like a budget decision rather than a wiring one. It now runs through the agent SDK on whatever credential the author used, in one turn with no tools. `--judge-api` opts back into the direct SDK for a host that has a key and would rather spend it.

- 152362b: Two settings the documentation named and the server never read.

  The Claude Desktop guide told readers to set `JTO_OUTPUT_DIR` and `JTO_WORKSPACE_DIR`. The server reads `JTO_MCP_OUTPUT_DIR` and `JTO_MCP_WORKSPACE_DIR`. An unknown variable is not an error — it is a setting that silently never applies — so anyone following the guide got durable workspaces and a chosen output directory that quietly did neither.

  The design-evals harness had the same names, invented the same way, and paid for it. It makes a workspace directory and reads the agent's final document out of it; with the variable ignored, the server kept workspaces in memory while the harness searched the disk. Every agent that authored through a handle — which is what the server's own instructions tell it to do — was recorded as having generated nothing. The first smoke run threw away two complete sessions of 19 and 16 turns, both ending in a successful `jto_generate`.

  Both are corrected, and the harness now imports `OUTPUT_DIR_ENV` and `WORKSPACE_DIR_ENV` from the server rather than spelling them out, because spelling them out is what broke it. Verified by spawning the real server over stdio and watching `meta.json` and `rev-1.json` appear where the harness looks.

  A new drift test scans the setup guides for `JTO_*` names and fails on any the source does not read, so documentation cannot invent a setting again.

  Separately, the harness now tells the two failures apart. A session that generated nothing is an authoring failure and a real product result; a session whose document it could not recover is its own, and says so with a `HARNESS:` prefix. Conflating them meant the runs following the recommended path were the ones scored worst — which would have read as a product problem for as long as anyone believed the number.

- 4526e5a: Three defects found reviewing this branch.

  **An off-palette fix could not repair its own finding.** `palette-adherence` emitted `{ op: 'add' }`, which is the same as `replace` on an object member and very different on an array element: RFC 6902 `add` at `/chartColors/0` _splices_, so applying the fix inserted the theme token and left the off-palette hex behind at index 1. The finding survived the patch that was supposed to remove it. Now `replace`, which is always legal here because the value was read from that exact pointer.

  **A truncated PNG decoded to a plausible-looking image.** The contact-sheet decoder's bounds check required both halves of an `&&` that could not be true together, so a short final scanline copied fewer bytes than a row and left the previous row's pixels in the buffer — the bottom of the page silently repeated instead of a refusal.

  **Judge evidence went to a directory that does not exist under `--repeat`.** The eval harness's judge derived its output path from the brief id while the runner writes to `runs/<id>#2`, so every verdict after the first pass failed on the write and was swallowed by the runner's catch. The judge is now handed its own run directory. In the same pass: a run that completed but could not be judged no longer counts as a level-1 document in the median, which reported a judge outage as a quality regression.

- Updated dependencies [ed3a991]
- Updated dependencies [22f6f3e]
- Updated dependencies [c22a911]
- Updated dependencies [4526e5a]
- Updated dependencies [102d8a2]
  - @json-to-office/quality@2.4.0
  - @json-to-office/shared-pptx@2.4.0
  - @json-to-office/jto-ops@2.4.0

## 2.0.0

### Patch Changes

- Updated dependencies [2d1a10b]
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

- Updated dependencies [3bfa61f]
  - @json-to-office/jto-ops@1.11.0

## 1.10.0

### Patch Changes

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

- Updated dependencies [d76f59c]
  - @json-to-office/shared-docx@1.10.0

## 1.9.0

### Patch Changes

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

- Updated dependencies [aaab6ee]
- Updated dependencies [6bfe784]
  - @json-to-office/shared-docx@1.9.0
  - @json-to-office/quality@1.9.0

## 1.8.1

### Patch Changes

- e7f9fd8: Serialize the durable side of MCP workspaces, so concurrent tool calls cannot
  undo each other (follow-up to #290, shipped in 1.8.0).

  Tool calls are independent async tasks and agents pipeline them, which left two
  orderings broken. A `jto_workspace_close` that deleted the directory while a
  `jto_workspace_patch` was still writing could have the write recreate it, so a
  workspace the agent had been told was destroyed came back on the next use of
  the handle. And two workspaces opened at once each counted the root before
  either had created its directory, so both saw room under `maxWorkspaces` — and
  one could delete the other's half-written directory, which sorts stalest
  precisely because its metadata is not there yet.

  Every durable operation for a connection now runs through one queue, and a
  close performs its delete and its eviction in a single critical section. A
  write that reaches the front of the queue after its workspace is gone declines
  to recreate it and reports `persisted: false`, rather than claiming durability
  for a revision that was never written. The queue is root-scoped rather than
  per-handle on purpose: the count-then-prune sequence is about the root, so a
  per-handle lock would not have covered it.

  Also fixes a hazard found while tracing those: rehydrating a workspace deleted
  the whole directory whenever the head revision file was missing, which a
  concurrent prune causes benignly — a read that picked up revision N's metadata
  a moment before a save committed N+1 and pruned N. It now re-reads the metadata
  before treating a directory as torn.

## 1.8.0

### Minor Changes

- 31ee1de: MCP workspaces can now be disk-backed, so a lost client session no longer
  destroys the revisions it was holding (#290). Workspaces were memory-only:
  `entries`, `tombstones` and every pinned snapshot lived in `Map`s built per
  connection, so a host session reset, a client restart or a crash silently
  discarded all of it — in the field report this came from, five revisions of
  authoring went while the server process itself stayed alive and idle.

  Start the server with `--workspace-dir` (or `JTO_MCP_WORKSPACE_DIR`) and each
  committed revision is mirrored under that root before the tool answers. Memory
  stays the fast path; disk is durability. A reconnecting client calls
  `jto_workspace_list`, gets back every handle under the root — including ones
  this connection never opened — and reads or patches them as usual, with the
  document loaded on demand. The idle TTL still releases memory but no longer
  loses anything, and `jto_workspace_close` still destroys the work, on disk too.

  Off by default, so nothing changes for a connection that does not configure a
  root: handles stay memory-only and end with the connection.

  The root is bounded — 32 workspaces (least-recently-updated evicted first), 9
  revision files each (the head plus its pins), 16 MiB per revision — and a
  revision that cannot be written comes back as a `W_WORKSPACE_NOT_PERSISTED`
  warning with the edit applied, so durability degrades loudly rather than
  silently. Writes are atomic and ordered so the metadata never names a revision
  file that is not there, and a close that cannot delete the durable copy fails
  with `E_WORKSPACE_NOT_CLOSED` and releases nothing, rather than reporting a
  destruction that did not happen. A `workspace` record gains `persisted`,
  `jto_workspace_list` gains `persistence`, and `jto_info.workspaces` gains
  `persistent` and `root`.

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
  - @json-to-office/quality@1.5.0
  - @json-to-office/shared@1.5.0
  - @json-to-office/shared-pptx@1.5.0
  - @json-to-office/shared-docx@1.5.0
  - @json-to-office/jto-ops@1.5.0

## 1.4.0

### Minor Changes

- 5dc65ef: The `office-open` renderer is installed rather than advertised, and every surface
  that offers a renderer now says whether it can run.

  `@office-open/docx` and `@office-open/pptx` were optional peer dependencies, so on
  any install that did not opt in — `npx` above all, where there is no project to
  `pnpm add` into — the renderer was listed by `jto_info`, listed per component by
  `jto_discover`, validated against by `jto_validate`, and then failed every render.
  The `visual` component's `renderMode: "native"` went with it, since that mode is
  documented as requiring the backend. They are ordinary dependencies now: ESM-only,
  no native code, no install scripts, 7.4 MB.

  Availability is reported as well as fixed, because an `--omit=optional` install or
  a broken tree can still produce the same gap:

  - `RendererRegistry.statuses()` loads each registered renderer once, memoized, and
    reports `{ id, default, available, reason, installHint }`. Exposed as
    `docxRendererStatuses()` / `pptxRendererStatuses()` and as `rendererStatuses()`
    on the format adapters.
  - `jto_info` returns `formats[].renderers[]` beside the existing `rendererIds`,
    and warns with the install line for any renderer that cannot load.
  - `jto_discover` marks each renderer profile `available`.
  - `jto_validate` warns when the profile a document will actually build with has no
    backend, instead of returning a clean result that the next call contradicts.

  Two error-reporting fixes alongside it:

  - `jto_preview` classified a missing backend as a generic build failure and
    suggested "a build failure is a defect in the JSON, not in the renderer" —
    sending the caller to validate a document that was never at fault. It now
    returns `E_DEPENDENCY_MISSING`, as `jto_generate` already did, and skips the
    validation pass that only added noise.
  - An internal failure no longer puts `error.stack` — absolute filesystem paths and
    module layout — into the tool result, where it reached whatever transcript the
    client keeps. Set `JTO_MCP_DEBUG_STACKS=1` to restore it.

### Patch Changes

- Updated dependencies [47bd0af]
- Updated dependencies [5dc65ef]
- Updated dependencies [f6476d3]
- Updated dependencies [47bd0af]
  - @json-to-office/shared-docx@1.4.0
  - @json-to-office/shared@1.4.0
  - @json-to-office/jto-ops@1.4.0

## 1.2.0

### Minor Changes

- ad35065: Add `@json-to-office/mcp-server`: a local stdio Model Context Protocol server, runnable with `pnpm dlx @json-to-office/mcp-server` or `npx -y @json-to-office/mcp-server`, that lets an agent author, inspect, validate, preview, diff and generate `.docx` and `.pptx` as JSON.

  Tools: `jto_info` (versions, formats and their renderer ids, output root, size limits, and whether the optional preview dependencies are installed); `jto_discover` and `jto_describe_component` for progressive discovery of components, renderer profiles, themes and starters; `jto_validate`, `jto_generate` and `jto_docx_diff` for the authoring loop; `jto_preview` to render selected pages to PNG; and `jto_workspace_*` for connection-scoped documents an agent edits with RFC 6902 patches instead of resending the whole tree. The same catalogues are also published as `jto://` MCP resources for clients that read them.

  Every document-taking tool accepts either inline JSON or `{handle, revision?}`, with identical behaviour. Files are written only under a configured output root (`--output-dir`, `JTO_MCP_OUTPUT_DIR`, else a per-connection temp directory); document defects come back as path-addressed diagnostics rather than protocol errors; stdout carries protocol frames only. `jto_preview` needs LibreOffice and poppler on the host and degrades to a structured, actionable error when either is missing.

### Patch Changes

- ad35065: Make the published PPTX schema and the PPTX validator ask for the same `props`. The generated document schema marked `props` required on every component, including `slide`, whose props are all optional — so `{ "name": "slide", "children": [...] }`, a slide that validates and renders, was flagged by every editor and agent reading that schema. In the other direction the deep validator accepted a bare `{ "name": "text" }`: `text` and `runs` are both optional fields, so an empty props object passed and a missing one passed with it, and the component that exists to draw content was allowed to carry none.

  Requiredness is now one answer per component, held in the registry and read by the schema generator and the deep walk alike: `slide` may omit `props`; every other PPTX component — the `pptx` root, `text`, `image`, `shape`, `table`, `highcharts`, `chart` — must carry it, and its absence is reported as `required_property` at that node's `/props` pointer instead of passing silently.

  **Behaviour change.** Documents that already write `props` everywhere are unaffected. Documents that omitted it on a `text` or an `image` are not: generation runs the deep validator, so those used to produce a file — a slide with nothing drawn on it — and now fail validation with a pointer to the node. That is the intended outcome for `text`, whose whole purpose is the content the key carries; `image` follows because the published schema has required `props` there since it was first generated, and reading the schema's own answer instead would have loosened that contract rather than fixed the disagreement. `image` remains half enforced: the missing key is caught, an empty `"props": {}` is not, since a sourceless image is an `IMAGE_NO_SOURCE` warning at generation rather than an error.

  Three smaller divergences on the same key close with it. `"props": null` was read as an omission by the nested walk — in both formats — while the schema typed the key as an object; it is now reported as a type error at the key it was written on. A slide's `placeholders` record accepted the whole component union, so a `slide`, or the `pptx` root, could sit in a title slot: placeholder values are narrowed to what a slide's `children` accept, in the schema and the walk together, and `jto_describe_component` now names those six components in the slot's schema instead of every component there is. And a registered plugin component may no longer omit `props`, which the published plugin branch has always required — the walk checks the key's presence and leaves its contents to the plugin layer, so the failure arrives as `required_property` at the node rather than as "expected object" from inside the plugin check.

  The generated schemas also declare `$schema` as `http://json-schema.org/draft-07/schema#`, draft-07's own `$id`. The previous `https://` spelling read as an unknown dialect, so a consumer had to rewrite the field or pass `validateSchema: false` before a stock Ajv would compile the schema at all.

  Released as a minor rather than a major deliberately: every document the validator starts rejecting was already invalid against the published JSON Schema for that component, so this brings the runtime into line with the contract it documents rather than changing that contract. The one contract that does change — `slide`'s `props` becoming optional — only accepts more.

- ad35065: Prefix core generation-warning codes into the published `W_` namespace.

  The cores raise warnings under bare names (`FONT_UNRESOLVED`, `CHART_NO_DATA`),
  and `jto_generate` promoted them to a diagnostic's `code` verbatim — so
  `code.startsWith('W_')`, the test that tells an agent a diagnostic does not
  block, was false for the one class of diagnostic that never does. The codeless
  fallback was worse: it read `E_GENERATION_WARNING`, an `E_` prefix on something
  that had not stopped the render, and a code the README never listed. Warnings
  now arrive as `W_FONT_UNRESOLVED` and friends, or `W_GENERATION` when the core
  named nothing, with the core's own spelling kept on `context.code`. Unknown
  named theme fallbacks likewise use `W_UNKNOWN_THEME` rather than an `E_` code.

- Updated dependencies [ad35065]
- Updated dependencies [ad35065]
  - @json-to-office/jto-ops@1.2.0
  - @json-to-office/shared-pptx@1.2.0
  - @json-to-office/shared-docx@1.2.0
  - @json-to-office/shared@1.2.0
