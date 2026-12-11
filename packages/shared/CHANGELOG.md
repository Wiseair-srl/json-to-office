# @json-to-office/shared

## 7.10.6

### Patch Changes

- 1d7f720: Publish through npm trusted publishing. No code change: this release is built and published by the repository's release workflow with an OIDC token instead of a stored npm token, and carries npm provenance.
- Updated dependencies [1d7f720]
  - @json-to-office/quality@7.10.6

## 7.8.0

### Minor Changes

- 5a1eeeb: `services.highcharts.acceptImage` lets a host refuse a chart image the export server returned with a 2xx, and have it retried like a failure the server could not answer. It is called with `{ image, mediaType: 'png', options, scale?, attempt }` — the decoded PNG bytes, the Highcharts options that were posted (the request's `infile`) and the post number — and may return a promise. `false` re-posts the same request from the same `retries` budget with the same backoff; a throw fails the generation with that error. When the budget runs out on a refused image, the last one is embedded and a `W_CHART_IMAGE_REJECTED` warning names the chart and the attempts: in docx `context: { code, standardPath, kind, id?, attempts, serverUrl }`, matching the render manifest's `standardPath`; in pptx `slide` and `context: { path, id?, attempts, serverUrl }`. A refused image is never cached or shared with an identical chart in the same document. `getChartRequestStats()` gains `rejectedRetries`; `PipelineWarning` gains an optional `context`. The library ships no check of its own: without `acceptImage`, requests, retries and output are unchanged. Docx and pptx now post charts through one shared `exportChartImage`.

## 7.6.0

### Minor Changes

- bb4b352: A DOCX can now carry its fonts. The new `embed` export mode (`fonts.mode: 'embed'`, `--font-mode embed`, `fonts.mode` on `jto_generate`, or **Embed fonts in the file** in the playground's export dialog) keeps the font references as `custom` does and writes the resolved TTF/OTF files of every non-safe family into the document, so Word, LibreOffice and Google Docs show the typeface on a machine that does not have it installed. It is opt-in: `custom` stays the default, and `custom` and `substitute` build exactly the bytes they did before.

  Each family embeds up to four faces, the four Word's font table addresses: regular and italic from weight 400, bold and bold italic from 700, or from 500 and 600 when those are missing. Other weights stay references, with a `FONT_EMBED_WEIGHT_DROPPED` warning, because Word for Mac silently substitutes a face it cannot address by bold and italic. WOFF, WOFF2, EOT and Type 1 sources are skipped (`FONT_EMBED_SKIPPED_FORMAT`); the `OS/2.fsType` licence bits are honoured, skipping a restricted face (`FONT_EMBED_SKIPPED_LICENSE`) and flagging one licensed for preview & print, which Word opens read-only (`FONT_EMBED_READ_ONLY`). One `FONT_MODE_EMBED` warning summarises what embedded. Whole font files are embedded, not subsets. Deterministic builds derive each font's obfuscation key from its bytes, so the same JSON still builds the same file.

  Embedding needs the default `docxjs` renderer (docx 9.10). On `office-open` the mode falls back to `custom` with `FONT_EMBED_UNSUPPORTED_RENDERER`, and a PPTX falls back the same way with `FONT_EMBED_UNSUPPORTED_FORMAT`. `toEmbeddedFontFaces` (face selection) is exported from `@json-to-office/shared/fonts/node`.

## 7.5.0

### Minor Changes

- b6175bb: A theme now carries Highcharts options in `componentDefaults.highcharts.options`, in both formats: the theme's `Highcharts.setOptions`, written beneath every chart's own options, key by key. Precedence is the chart's own options, then the theme's `options`, then the theme's palette and typography for whatever is still empty; `props.componentDefaults.highcharts` on the document merges over the theme's block as for every other component. Per series type, use `plotOptions.<type>` inside `options`, as Highcharts itself does. Any Highcharts option goes and is posted as it is; the library does not judge the content. A theme without the key posts exactly the request it posted before.

  The PPTX `componentDefaults.highcharts` keeps its placement and `resources` defaults and takes the same `options`, which no longer have to state `chart.width` and `height`. The key appears in the generated theme and presentation JSON schemas, in `jto_describe_component` under the root component's `componentDefaults`, and in the design guide, which says when a theme states chart options.

## 7.3.0

### Minor Changes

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

- 9c3724d: The `office-open` renderers now run on `@office-open/docx` and
  `@office-open/pptx` 0.14.6 (from 0.11.0), pinned exactly. 0.14 renamed most of
  the option vocabulary; both adapters are migrated and typed against the
  backends' own option types, so a renamed option fails the build instead of
  dropping content.

  What changes in the files:

  - A native chart in a Word header or footer now opens in Word and draws in
    LibreOffice; with 0.11 the header pointed at no chart part (#485).
  - On `office-open` pptx, a shape's outline takes its authored colour (it was
    dropped), and struck-through text is written as `sngStrike` (the invalid
    `single` made PowerPoint hang).
  - An image a .docx draws at several sizes is one media part, not a marked
    copy per size.
  - Everything else moves only in spelling: `off` for a false on/off value, no
    empty `docProps/custom.xml`, part, relationship and namespace order, chart
    booleans written `val="1"`, Office's own defaults no longer repeated in pptx
    masters, slides and view properties. Pages draw as before in Word,
    PowerPoint and LibreOffice. `docxjs` and `pptxgenjs` output does not change.

  Charts are now built from options (`chartLook` in
  `@json-to-office/shared/rendering`, replacing `spliceChartXml`) rather than
  spliced into the emitted part, and on docx the backend embeds the chart
  workbook itself.

  Each `office-open` renderer refuses to load when another `@office-open`
  version is installed, with an error named `RendererBackendVersionError` that
  names both versions: the options are data, and a different version can drop
  content without an error.

## 7.0.1

### Patch Changes

- fa854ef: Native chart axis titles now state a size, face and colour instead of falling back to Word's and PowerPoint's large built-in defaults. DOCX charts take the theme body font and text colour at up to 10pt, also as the chart-wide text default; PPTX axis titles follow their tick labels and can be overridden with `catAxisTitleFontSize`, `catAxisTitleFontFace`, `catAxisTitleColor`, `catAxisTitleRotate` and the `valAxisTitle*` equivalents.
- eec8b55: A PNG or JPEG whose bytes would not decode (bad chunk CRCs, pixel data that does not inflate, a missing end marker) now fails generation as `ASSET_UNREADABLE` naming the image, instead of shipping a document that Word and PowerPoint open with "The picture can't be displayed". The block matrix's own test image, which was one such file, is now a valid PNG.

## 7.0.0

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

- 6425617: Deck layout checks judge what the slide shows (#451, #452). `pptx/title-drift` compares each title's estimated first baseline and aligned edge (vertical anchor, fit size, insets, alignment) across blocks and hand-placed titles, keeps far placements apart, and names the titles that agree; certainty is now `estimated`. New `pptx/slide-footer` lets a profile require a page number or footer on block-built slides; `consulting-deck` requires the page number after the cover. Slots gain the `logo` role, chrome the safe area exempts; the consulting cover's logo takes it. Rule evidence names the layer that set what a finding measures (`profile`, `policy` or `rule`): `ResolvedQualityRuleConfiguration` carries `enabledSource` and `parameterSources`, `configurationSource`/`configurationLabel` are exported, and `sizeCountFinding` takes who set the ceiling instead of a profile id. Image-aspect findings in both formats and `pptx/safe-area` findings carry fixes where the repair is mechanical. Unstyled deck text in role drift and inline SVG aspect in decks are recorded as out of scope, with measurements.
- b822c89: Quality analysis sees what registered code components emit (#453). Both generators gain `prepareQuality`, which expands blocks and plugins the way generation does and returns the prepared quality model; the format adapters take `plugins` in their options, and the CLI and playground pass their loaded plugins. A finding inside plugin output reports at the invocation (the block evaluator records `pluginOutputs`, and `toAuthoredBlockPointer` collapses pointers under them). `pptx/minimum-font-size` no longer offers a fontSize patch on text a block or plugin generated.

### Patch Changes

- Updated dependencies [6425617]
  - @json-to-office/quality@7.0.0

## 6.8.0

### Minor Changes

- dbbf33e: **Node.js 22 or later is required.** Node 20 reached end of life in April 2026, and every package's `engines` range is now `>=22.0.0`. CI tests Node 22, 24 and 26 on Linux and Windows, the CLI, operations and MCP server bundles target Node 22, and the types are `@types/node` 22. Nothing else changes: upgrade the runtime and install as before.

### Patch Changes

- Updated dependencies [dbbf33e]
  - @json-to-office/quality@6.8.0

## 6.6.0

### Minor Changes

- 35cff95: An image that cannot be read is classified by the error's name, not by its English.

  **The cores name the failure.** `@json-to-office/shared` exports `ASSET_UNREADABLE`, the `Error.name` of an image the document names that could not be read, and `assetUnreadableError(source, cause)`, which builds one carrying the path or URL it tried (`source`) and what the read threw (`cause`). The DOCX compiler throws it for a body, header or footer image its loader tried and could not load — the loader used to drop why — and the office-open PPTX renderer throws it for a file it cannot read or a URL that does not answer with the picture, where it used to throw the raw `fs` error or `failed to fetch image …`. The message keeps its `Failed to load image from …` opening and now ends with the reason, such as `HTTP 404 Not Found`; a DOCX download failure no longer repeats the URL inside it. The default PPTX renderer, pptxgenjs, reads images itself and is unchanged.

  **The MCP server stops calling them its own bugs.** An image `jto_validate`'s check cannot see — a URL that does not answer, a path fed through a block's string slot — failed `jto_generate` as `E_INTERNAL`, and `jto_preview` as a generic `E_PREVIEW_RENDER_FAILED` whose suggestion, `jto_validate`, found nothing. Where a core names the failure, both now answer `E_ASSET_UNREADABLE`, with the path or URL in `context.source` and no pointer. `jto_docx_diff`, whose redline failed over a missing local image as `E_INTERNAL`, now checks both documents and answers at the pointer in whichever one names the file, tagged `context.side`. When `jto_preview`'s build fails over an image the check does report at its pointer, that finding is the whole answer; the stage failure no longer follows it.

## 6.4.0

### Patch Changes

- 8c69315: A `text-box` holds what a section holds. The published DOCX schema narrowed it to headings, paragraphs, images and dividers — the renderer compiles the box as a one-cell table and takes any flow content, so the cover block's metadata band (a table inside a floating box) built and rendered while the editor and the published schema flagged `table` as not accepted.

  Flow content — what a section body holds — is now one shared recursive definition (`FlowContent_<renderer>`) that `section`, `group` and `text-box` reference, instead of a copy inlined per container. That is what lets the containers in flow nest each other (a text-box holding a columns holding a text-box), which the inlining pass could not express and the `group` special case only approximated: inside a group the editor used to report a bad component name twice, once against every component and once against the allowed ones. `columns` keeps its narrower list (everything but another `columns`).

  The block-authoring schema no longer loses a component branch that is inlined while it is still being built, which the now-cyclic definition graph exposed.

  Two guards: every bundled playground template validates without a marker through the editor's own JSON language service, and every gallery template satisfies the JSON Schema the MCP server publishes.

## 6.3.0

### Minor Changes

- 1b3e52d: Complete the authoring workflow: an outline that decides a deck's slides, a critique loop that keeps its own count honestly, and three prompts into the loop (#421, #345, #348).

  **An outline can now shape a deck, in three ways and no others.** A section whose bullets all read `Label: figure` — `Churn: 3.1%`, `Margin: 41 pts (+3.2)` — becomes rows of measurements, split evenly at the KPI block's own item ceiling so no slide carries a lone number. A section with more bullets than a slide's list holds becomes as many slides as it needs, in order, the later ones titled "(cont.)". A markdown table fills the evidence column of a two-column slide, with the columns whose body cells are all numbers right-aligned, and a `Source:` line fills the source of every slide the section became. Each is reported as `W_OUTLINE_TRANSFORMED`. Nothing is invented, nothing is reordered, and every slide is a structural clone of one the variant already drew — so the block definitions, their dependencies and the fill map still describe the document that exists. Where the variant draws no slide of the shape a section asks for, the section is filled as the variant's own slide and `W_OUTLINE_UNMAPPED` names the shape that was wanted. The outline parser now reads bullets, tables and wrapped list items in both formats; a bullet is another line of body in a document.

  **`jto_critique` makes the review step part of the product.** `inspect` renders the exact workspace revision and returns a contact sheet of the whole document, full-resolution pages where the rendered pass found something, that pass's findings, the rubric as data and a run id; `record` files the verdict formed against that run. The server does not judge — the model in the conversation does — but it owns the count, and it owns it strictly: only `record` creates a round, re-sending the same `runId` returns the round already filed (`W_CRITIQUE_DUPLICATE`), and a verdict about a revision the workspace has since moved past is refused with `E_STALE_REVISION` rather than filed against a document nobody saw. Three recorded `iterate` rounds is the limit and the third recommends stopping. None of it gates `jto_generate`.

  **The rubric is one table.** It moves beside the blueprints in `@json-to-office/shared`, so the evaluation judge's prompt, `jto_critique`'s rubric and the generated design guide are all rendered from the same five levels and the same shipping question, with a drift test that fails if the guide stops stating them.

  **Three prompts** — `design-brief`, `report-from-notes`, `deck-from-outline` — give a prompts-capable client an entry point that lands on `jto_scaffold` and walks fill → validate → look → judge → ship. They name the blueprints and themes the cores actually ship rather than a copy of them, and they restate no design rule: that stays in `jto://guide/design/<format>` and the diagnostics.

## 6.1.0

### Minor Changes

- 2b520c7: Follow-ups to the bounded chart export work in 5.4.0, from review.

  **The request timeout now covers the response body.** It previously stopped at the headers: `postJsonToService` disarmed the abort and handed back a `Response`, and every caller read the body afterwards with nothing left to interrupt it. A service that answered `200` and then stalled its stream hung the render — the failure the timeout exists to prevent. A failed response's body is now cancelled rather than left undrained, so a document's worth of failures cannot hold that many connections open.

  **Duplicate charts no longer occupy the concurrency gate.** The gate sat outside the per-document memo, so copies of one chart held slots while awaiting a render they were not performing: forty repeats of a figure could fill the pool and hold up distinct charts with real work. `maxInFlight` now counts requests open against the server rather than charts waiting their turn.

  **The batch rasterize call no longer retries.** Its timeout scales with the chunk (`30000 + 10000 × slides`), so a full 32-slide chunk could spend three 350-second windows — over seventeen minutes — before falling back to per-visual calls. That fallback is the better retry: it degrades to smaller work instead of repeating the same large request.

  **API.** These correct plumbing that 5.4.0 exposed from `@json-to-office/shared` rather than a host-facing surface, but the exports did change:

  - `postJsonToService` takes a `decode` callback and returns the decoded body instead of a `Response`. The timeout can only cover the body if the client reads it.
  - `limitChartRequest`, `dedupeChartRequest` and `chartRequestKey` are replaced by `sendChartRequest`, which composes memo → gate → counter in that order. Composing them by hand in any other order is the bug above, so there is one entry point instead of three primitives.

  `services.highcharts` options, defaults, warnings and the `SERVICE_UNAVAILABLE` contract are unchanged.

## 6.0.0

### Minor Changes

- f9b6c20: Theme chrome recipes and the motif now reach the page in both formats (#361), and the report cover is a masthead (#407).

  **Every recipe has a consumer, and the inventory says which.** `docs/reference/theme-schema.md` now carries a table of `chrome` recipe × format × the composition that paints it, with a reason beside each field a format does not draw. `runningHead`, `tracker`, `actionTitle`, `keyTakeaways`, `sourceLine`, `confidentialFooter`, `logoSlot` and `cover` are read by the report and deck blocks; `motif` marks the top edge of the cover in both formats, and `kind: "none"` resolves to no motif at all so a composition can ask for it and draw nothing. `fill` is the one field nothing paints — no shipped block has a filled surface behind text — and that is stated rather than left as a gap.

  **A composition names the type role it paints in.** A block paragraph carried `font.family` pinned to `fonts.body.family`, so a theme's `display` role went on saying `face: "heading"` while the cover title rendered in the body face, and `tracker`'s `case: "upper"` and tracking never reached the running head. Paragraphs now name the role and let the style carry face, case, tracking, weight and spacing; the visible effect on the bundled themes is a running head set in tracked capitals, a cover title in the heading face, and section numbers and memo labels in the eyebrow role's own case.

  **Recipes layer over roles through a `$theme` pointer chain.** `{ "$theme": ["/chrome/sourceLine/color", "/styles/source/color"], "default": "textMuted" }` reads "the recipe's colour, else the role's, else this" — so a theme that states no chrome renders exactly as before, and one that states some overrides only what it names. `$if`, `$each` and `$count` also accept a `{ "$theme": … }` operand, which is how an optional recipe field draws nothing on a theme that omits it.

  **A `themeStyle` naming a style the theme does not define no longer emits `w:pStyle`.** The paragraph used to reference a style that is not in `styles.xml`; Word ignores that, LibreOffice drops the paragraph's direct spacing along with it. The paragraph's own run and spacing props are the documented fallback.

  **The report cover is a masthead.** The theme's motif marks the top edge, the client sits under it in the eyebrow role, the cover rule and the title fall a third of the way down, and a `Prepared for / Date / Classification` band is pinned to the foot of the text area under a hairline — so a one-line and a three-line title leave the page equally balanced. A label whose value is missing is omitted with it. Chosen with Paolo from three rendered proposals across the four bundled DOCX themes at short, long and three-line titles.

  Breaking: the cover's `date`, `confidentiality` and `client` slots are bounded tighter (3, 4 and 6 words) so the metadata band cannot overflow the page — a document with longer values is now rejected at validation. `vermilion`'s `chrome.cover.color` and `chrome.actionTitle.color` become `accent`, matching the display and heading colours those recipes now paint. Every `blocks/*` corpus golden moved, with the reasons recorded in `docs/architecture/office-renderer-ir.md`.

## 5.4.0

### Minor Changes

- 2000f88: Bound, retry and deduplicate Highcharts export-server requests.

  Chart rendering used to fan out: the docx document walk and the pptx slide expansion both resolve siblings with `Promise.all`, so every chart in a document was posted to the export server at once. Against a self-hosted server with a single Puppeteer worker that queued every request behind the first while all of them counted down their own 30s abort.

  **Behaviour change for every caller.** Chart requests are now bounded at four in flight per export server URL — process-wide, so several documents generated together share the cap — and a request the server could not answer (timeout, refused connection, 429, 5xx) is retried twice with jittered exponential backoff. Any other 4xx still fails on the first attempt with the message it always had. A chart identical to one already rendered in the same document is requested once and its PNG reused.

  New `services.highcharts` options, all optional and all defaulting to the previous behaviour where there was one:

  - `concurrency` (default `4`)
  - `timeoutMs` (default `30000`, previously hard-coded)
  - `retries` (default `2`)

  The pptx chart path now uses the same HTTP client as docx, so it finally has a request timeout; its `SERVICE_UNAVAILABLE` code and message are unchanged. `getChartRequestStats()` / `resetChartRequestStats()` report charts collected, unique requests, retries spent and peak in-flight. The `W_HIGHCHARTS_REMOTE_EXPORT` notice is now recorded once per export server rather than once per chart.

## 5.3.0

### Minor Changes

- fc71ed0: The `consulting-deck` blueprint and PPTX scaffolding (#342). `core-pptx` exports `PPTX_BLUEPRINTS`, `pptxBlueprint` and `instantiatePptxBlueprint`; the blueprint's two variants (data-heavy: cover, KPI row, three action-charts, a two-column table, a statement; narrative: cover, a statement, two two-column chart slides, an action-chart, a two-column table, a statement) invoke the five deck blocks of `consulting-deck-blocks.pptx.json` and are judged by the `consulting-deck` profile. What instantiating means — carrying the invoked definitions and their dependencies, listing every `{{…}}` marker with its slot budget — now lives in `shared` (`instantiateBlueprint`, `registerBlueprints`, `slotAt`, `valueAt`); each core keeps only the shape of its root, so a deck's metadata sits under `props` and a document's under `props.metadata`. `jto_scaffold` takes `format: "pptx"`: brief facts fill the deck's `title`, `author` and `company` and the cover's slots; each `##` of an outline fills the next content slide's title (an action title or a statement's assertion, never the cover's) and its paragraphs the slide's `text`, `support` or `takeaway` slots. `jto_discover` and `jto://blueprints` list the deck blueprint beside the report ones.

## 4.4.1

### Patch Changes

- 22cbcff: Two defects the client-report checkpoint baseline surfaced. A DOCX section no longer ends in a bare paragraph holding its bookmark end: the anchors ride inside the section's first and last paragraphs (a one-point paragraph only beside a table), so a section whose last page is full no longer spills an empty page carrying only the running head and footer. Highcharts charts in both formats are rendered with `credits.enabled: false` beneath the author's options, so the `highcharts.com` credit never lands in a document's plot area unless the author enables it.

## 4.0.0

### Minor Changes

- 102ab50: Theme-aware consistency rules for DOCX (#332): `docx/type-scale` reports an authored size the theme never paints and snaps it to the nearest size on the theme's scale; `docx/size-count` caps the distinct sizes a document paints, blocks included; `docx/role-drift` reports a heading level or paragraph style painted at two sizes and restores the theme's size. All three are off on the default profile and enabled by `client-report`. Evidence names the expected value and whether it came from the theme or the profile. `QualityRule` gains `defaultEnabled`; the docx theme fact carries `typeScalePt` and `roleSizesPt`; `typeScaleSizes` lists a scale's steps.

### Patch Changes

- Updated dependencies [e29475b]
- Updated dependencies [102ab50]
  - @json-to-office/quality@4.0.0

## 3.3.0

### Minor Changes

- 8866586: Blueprints: document archetypes as data. A blueprint names a recommended theme, the quality profile that judges the result, the playground template whose JSON blocks it invokes, and structural variants whose every slot holds a `{{…}}` scaffold marker carrying the guidance for filling it. The first is `client-report` for DOCX, with a `data-heavy` and a `narrative` variant; `instantiateDocxBlueprint` turns one into a schema- and semantic-valid document that carries the definitions it invokes and their dependencies, plus a fill map listing every marker with its pointer, kind, budget and guidance. `jto_discover` lists the bundled blueprints as summaries.

  Profiles, not themes, own required chrome. Two DOCX rules, off by default: `docx/required-chrome` reports a block slot with a role the profile requires — a takeaway, a source — left empty, at the slot; `docx/running-head` reports a section from `fromSection` on without the header, footer or page-number field the profile expects. The new `client-report` profile turns both on and promotes heading skips to warnings. Both formats gain an optional root `qualityProfile`: the shipped profile validation judges the document by when the caller names none, a caller's profile winning and an unknown name falling back to the default — so a scaffold is judged against its archetype's bar from the first `jto_validate`.

  Fixes: an authored invocation was recorded twice when its definition invoked another block, doubling its slot-budget facts; a `metadata.date` the Date parser rejects — a scaffold marker, "Q3 2026" — no longer fails generation and leaves the package timestamps to the generation date.

## 3.2.0

### Minor Changes

- 28f180d: The report's figures as JSON blocks in the `client-report-blocks` playground template: `chart-figure` (a `highcharts` chart — or a native `chart` on office-open — with a caption, an optional takeaway and a required source), `figure` (an image or visual with caption and source) and `footnotes` (a "Notes and sources" list of every distinct source the document's blocks cite; nothing when there is none). Figures and charts number together.

  Two engine capabilities carry them. `{SEQ:name}` in paragraph text is a Word `SEQ` field the compiler also counts, so `Figure {SEQ:figure}.` reads 1, 2, 3 in document order in Word, headless LibreOffice and the preview PDF alike; both renderers write it. A DOCX block context exposes `/sources`, the ordered, de-duplicated `source`-role slot values across the document, each mapped back to the slot it was written in. A chart a block places is annotated by that block's `takeaway`/`source` slots, so `W_QUALITY_CHART_ANNOTATION` no longer asks for a caption inside it; chart findings keep authored paths.

  Chart data leaves the process only on purpose. A Highcharts export server the address does not prove private (loopback, RFC 1918, link-local or unique-local literals, `localhost`, `.local`, `.internal`, `.home.arpa`) is refused at generation time until `services.highcharts.allowRemote` — `HIGHCHARTS_ALLOW_REMOTE=1` on the CLI, playground and MCP server — and once allowed every generation reports `W_HIGHCHARTS_REMOTE_EXPORT` with the URL, in both formats. The charts guide documents exactly what the export request carries.

  The jto-ops format adapters now honour `services` passed to `createGenerator`/`generateBuffer`, service by service over the environment; before, an explicit export server URL was silently dropped in favour of `HIGHCHARTS_SERVER_URL` or the default.

## 3.1.0

### Minor Changes

- 6f894bc: Three more DOCX report blocks as JSON definitions in the `client-report-blocks` playground template, on the shared contract: `kpi-row` (two to four `statistic` metrics with unit, signed delta and direction glyph, over a sourced hairline; replaces the `metric-row` example), `callout` (a label over up to sixty words of text, set off by one hairline on the left, no fill) and `data-table` (a title, a label column, one to six data columns right-aligned by construction, notes and a source line; 24 rows keep it on one page with its header), sharing a `source-line` definition with `kpi-row`. Every size and colour binds to a theme role with a safe default, so the three render warning-clean on every bundled theme; `jto://blocks` lists them.

  `$if`, `$each` and `$count` now take an operand: a slot pointer as before, or one reference — `{ "$item": "/cells" }`, `{ "$slot": ... }`, `{ "$context": ... }` — so a repeat can walk the current item's own array and a condition can test one of its fields. A repeated element maps back to the item that produced it, and a DOCX table-design finding on a column a block compiled lands on that column's slot and offers no patch against nodes the author never wrote.

## 3.0.0

### Minor Changes

- 1812512: Replace named DOCX report components with document-local JSON blocks. Definitions live in `props.blocks`; invoke with `name: "block"`, `props.ref` and `props.slots`. Remove the four old component schemas and composition compilers without aliases. Support typed slots, bounded repetition, optional regions, theme bindings, section effects and registered plugin composition with authored source maps.

  Ship complete playground examples and a derived MCP authoring-reference catalog. Workspace inspection exposes local definitions, derived slot schemas and fill pointers. Catalog names are never implicit runtime blocks. The report examples deliberately change typography/spacing; content budgets now fail validation before rendering. PPTX migration follows separately.

  Block definitions inherit their format from the document. Generated authoring schemas provide component, plugin-property and binding completion inside block bodies, nested compositions and section chrome, with descriptions for directives, options and slot constraints. Component and plugin property descriptions are preserved through binding wrappers. Repeated omission, nested budget metadata, plugin validation errors and partial gallery regeneration are covered by regression tests.

  Binding completion follows the expected value type through references, unions, defaults, conditionals and repetition. Directive options narrow after selection, and normal properties exclude whole-object directive alternatives. Ordinary document schemas remain unchanged.

- 4807d5d: PPTX blocks in the editor. The exported presentation schema names each renderer's component definition stably, derives binding-aware block-body completion from it (as the DOCX export does), lays versioned plugin branches flat so the if/then dispatch sees them, and dispatches the root on `renderer` so diagnostics come from the profile the deck names. Every PPTX schema producer routes through `@json-to-office/shared-pptx`.

  The playground completes block invocations against the document being edited: `ref` offers the defined names, `slots` the selected block's slots with descriptions, defaults and constraints, a component slot the renderer's slide content, and invalid slots, bindings and smuggled placement are flagged inline. Reference blocks from every discovered document (`GET /api/discovery/blocks`) are offered as snippets that insert the definition and its dependencies with the invocation. The AI assistant's PPTX prompts are rewritten around blocks and carry the reference catalog; the chat scope `templates` becomes `blocks`. `@json-to-office/shared` gains `applyDocumentBlocksToSchema`, `blockInvocationExample`, `blockDependencies` and `blockReferencesFromDocument`.

- 7143379: Replace PPTX slide templates with document-local JSON blocks on the shared contract. The root `templates` array, the slide `template`, `placeholders` and `layout` props, the `MISSING_TEMPLATE`, `UNKNOWN_PLACEHOLDER` and `PLACEHOLDER_NO_POSITION` warnings and the `masters`/`placeholders` renderer capabilities are removed without aliases. A deck defines blocks in `props.blocks` and invokes them with `name: "block"`; a block expands into a transparent `group` of positioned primitives with a source map.

  New engine operations: `group` frames (nested coordinates), `direction`/`gap`/`weights` distribution, `gridConfig`, bounded text `fit` (`maxLines`, `shrink`; `text_fit_overflow` at the authored slot), definition `slide` effects (background, notes, grid) and component-slot `props` merged beneath slot content. Slot `role`s feed the new `pptx/required-chrome`, `pptx/action-title` and `pptx/slot-budget` rules; the `consulting-deck` profile requires takeaway and source and bounds the title at two lines.

  The `consulting` PPTX theme twins the DOCX house theme. The three shipped playground decks are converted; the new `consulting-deck-blocks` template carries the `action-chart` definition and `jto://blocks` lists both formats. Starters adopt the house theme. Corpus template cases are replaced by block cases with new goldens.

### Patch Changes

- Updated dependencies [7143379]
  - @json-to-office/quality@3.0.0

## 2.6.0

### Minor Changes

- 20e7cf2: `highcharts` output now inherits the document's typography (#354). The
  theme's body family goes on the chart, the heading family on the title, the
  `chartLabel` and `source` type roles (or a size one step under the body when
  the theme declares none) on axes, legend, data labels and credits, and the
  theme's text colours on all of them — beneath whatever the chart sets itself,
  property by property, so an explicit author value keeps winning exactly as
  `options.colors` does. Sizes are scaled to the width the image is placed at.
  A registered non-safe theme family is inlined as `@font-face` from the
  document's own font bytes ahead of any `resources.css`; a chart set in safe
  fonts posts the same request it always did.

### Patch Changes

- Updated dependencies [22a9f62]
  - @json-to-office/quality@2.6.0

## 2.5.0

### Minor Changes

- 99b6ac8: Add shared palette, typography and canvas-spacing theme layers for DOCX and PPTX. Named roles compile into native styles, ordered chart palettes reach both chart paths, and quality checks recognize the extended colors. Fix DOCX theme font weights and support case formatting. Preserve existing theme defaults; chrome/motif recipes are schema contracts for later consumers.

## 1.11.2

### Patch Changes

- bb01482: Corrupt or truncated font bytes are now diagnosed instead of resolving
  silently.

  `detectFontFormat` classifies a buffer by its four magic bytes, so a download
  truncated anywhere after byte four is still 'ttf' and flows on as if it were a
  font. Nothing downstream noticed. `validateFontMetadata` had no name records to
  check and usually no readable OS/2 either, so it stayed silent by design; the
  family stamp found no declared family to contradict and no-opped; and the bytes
  staged as a `.ttf` that fontconfig and Core Text refuse. The document rendered
  in a fallback face with nothing anywhere saying why.

  `FontRegistry` now runs a structural check first — valid sfnt header, table
  directory within the buffer, `name` and `head` present, glyph outlines present
  as `glyf` + `loca` or `CFF `, and a `name` table that actually yields records —
  and reports the first failure as `FONT_UNREADABLE`, naming the face and what
  about the file is wrong. On failure the family stamp and the metadata checks
  are skipped rather than run against rubble; the source is still returned, since
  this diagnoses the file rather than deciding for the caller whether to ship it.

  Deliberately not a full sfnt parser: it answers "will a font system load this",
  not "is this well-formed". Checksums, table contents and glyph data stay out of
  scope, so a failure is always something that stops a face being indexed at all.

  Raised in review of #307, which proposed reporting it through `FAMILY_MISMATCH`
  instead. That was declined: a font with no family record isn't misnamed, it is
  unusable, and reporting a file-integrity problem through the family-name
  comparison would mislabel it — and would contradict the validator's documented
  contract of staying quiet when it cannot substantiate a defect.

## 1.11.1

### Patch Changes

- bbb46fc: Resolved font bytes now declare the family they were resolved as.

  `ResolvedFont.family` was a claim about the bytes that nothing enforced. A host
  — Core Text, fontconfig, GDI — finds a face by the family in its `name` table,
  never by the registry entry or the filename, so a source whose name table says
  something else is unreachable from every run that references it. It fails
  silently: on a machine that has the real family installed the reference lands
  there instead, and only a host without it shows the fallback.

  Inter is the case that surfaced it. It resolves through an upstream override
  that instances `InterVariable.ttf` per weight, and harfbuzz keeps the master's
  name table — so every instance called itself "Inter Variable". The preview
  stager renames a face only when the weight synthesizes a family of its own, so
  "Inter Medium" and "Inter SemiBold" were saved on the way out while weights 400
  and 700 — which ride the run's bold/italic toggles on the base family — were
  staged under a name nothing asks for. In the preview container, which ships no
  Inter, every paragraph without an explicit `fontWeight` rendered in a fallback
  while the weighted ones came out correct.

  `FontRegistry` now stamps each materialized source with the entry's family,
  before validation and after the cache, so instanced bytes stay shareable across
  families and no cached font is invalidated. Bytes that already answer to the
  family — on either nameID 1 or nameID 16 — are passed through untouched.
  Full and PostScript names take the face's RIBBI style as a suffix, so the four
  faces of one family stay individually addressable rather than colliding on
  "Inter" (two fonts sharing a PostScript name is malformed, and Core Text may
  refuse the second registration).

  `validateFontMetadata` gained a `FAMILY_MISMATCH` diagnostic for the same
  mismatch, which now fires only when the repair could not run — a font with no
  name table, a format-1 one, or non-sfnt bytes.

## 1.6.0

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
  - @json-to-office/quality@1.5.0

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

- f6476d3: A named PPTX text style now carries a place on the slide, and a table looks like a
  table before anyone styles one.

  **Named styles land in a band.** `title`, `subtitle`, `heading1`–`3`, `body` and
  `caption` described type and nothing else, while every text box that stated no
  `x`/`y` resolved to (0, 0). A slide with a `title` and a `subtitle` therefore drew
  both blocks on top of each other in the top-left corner — the exact shape of the
  shipped `pptx-deck` starter. Each style now has a default band expressed as
  fractions of the slide extent, so it holds at any aspect ratio. Each axis is
  decided on its own, so a stated `x` still wins for `x`, and a text box with no
  `style` keeps the origin it has always had.

  Two positionless boxes can still share a band — two of the same style — so that
  case is reported as `TEXT_OVERLAP_UNPOSITIONED` rather than silently drawn.
  Moving one of them is a layout engine's job and belongs with the coordinate-free
  layout work, not with a default.

  **Tables get a border and a header row.** No bundled theme defined
  `componentDefaults.table`, so a table rendered as bare text in columns: no rule
  between cells, nothing marking the first row. The themes now state a border, and
  `headerRow` — a new optional prop on the PPTX table — defaults on through them. It
  is a compile-time treatment of row 0, so nothing new reaches either renderer, and
  every part of it yields to something the author said: a cell's own `fill`, `bold`
  or `color`, or a table-wide `fill`, `color` or `fontWeight`. A stated
  `fontWeight` aliases the family to a real sub-family rather than setting `bold`,
  so the header leaves the weight alone there — otherwise an explicit `400` would
  be overruled, and a Light table would get a header synthesised bolder than the
  body under it.

  No `margin` default: cell insets are a capability the `office-open` renderer
  refuses, and a theme default every table inherited would have turned a working
  backend into one that fails every table.

  The two table components are also described honestly for the first time. The DOCX
  table is column-major (`columns[]`, each with its own `header` and `cells[]`); the
  PPTX table is row-major (`rows[][]`, no structural header). Both descriptions now
  say which they are and name the other, so an agent that has just written one does
  not get the other wrong on the first try.

## 1.3.0

### Minor Changes

- efd9982: The pptx `office-open` renderer draws native charts.

  It used to refuse them, for a specific reason: `@office-open` writes chart XML
  whose `<c:f>` references are empty and ships no workbook behind them, so the
  chart drew and **Edit Data** failed. A chart you cannot edit is not the chart
  that was asked for. The adapter now writes that missing half itself, the same
  way the docx side does, so both pptx backends produce an editable native chart
  and the `chart` component is no longer pruned from the `office-open` schema
  branch.

  The repairs are now shared between the two formats — a `c:chartSpace` is
  DrawingML and reads the same in a .docx and a .pptx — and live in
  `@json-to-office/shared/rendering`. Each core keeps its own packaging, because
  `core-docx` zips with adm-zip and `core-pptx` with jszip; the shared module
  deals only in strings and adds no dependency.

  The two backends omit **different amounts** of a chart, so every repair is
  guarded on what the XML actually lacks: `@office-open/pptx` keeps the legend
  position where `@office-open/docx` loses it. Everything else — the cell
  references, the series colours, the axis titles, the bar grouping and
  `c:externalData` — is missing from both and written by the same pass.

  Three of those repairs are shape-dependent. A pie or doughnut is coloured per
  data point, so one `c:dPt` is written per slice; a series fill would paint every
  slice the same colour. A scatter chart has no category axis — both of its axes
  are `c:valAx` — so its axis titles are placed by position rather than by tag.
  And bar grouping has no `ChartSpaceOptions` field at all, so a `stacked` or
  `percentStacked` chart used to come out as side-by-side bars that sum to
  nothing.

  Two details are load-bearing rather than cosmetic:

  - The embedded workbook is named `Microsoft_Excel_Worksheet{N}.xlsx`, matching
    pptxgenjs, because `canonicalizeChartIds` renumbers that exact token — and the
    splice therefore has to run before finalization, not after.
  - Axis titles are spliced into the backend's own axes rather than passed as
    `axes`. Supplying that option replaces the default axis pair wholesale and
    requires ids the adapter cannot allocate; doing so emitted literal
    `<undefined>` elements, which LibreOffice tolerates and PowerPoint offers to
    repair.

  A ragged chart — series of differing lengths, which the pptx compiler accepts
  and the docx one refuses — now writes only the cells it actually has. Padding
  the rectangle put a data point in the workbook the author never wrote and
  claimed a cell range longer than the cached values behind it.

  One chart type stays `pptxgenjs`-only: `bubble`. `@office-open` spells a bubble
  series as x/y/size triples rather than categories and values, and no reading of
  a category label as a numeric x is unambiguous, so it is refused by name at
  validation rather than guessed at or crashed into.

  `isPptxComponentSupported` is removed from `@json-to-office/shared-pptx`; it was
  internal, and with charts supported it returned true unconditionally.

## 1.2.0

### Minor Changes

- ad35065: Make the published PPTX schema and the PPTX validator ask for the same `props`. The generated document schema marked `props` required on every component, including `slide`, whose props are all optional — so `{ "name": "slide", "children": [...] }`, a slide that validates and renders, was flagged by every editor and agent reading that schema. In the other direction the deep validator accepted a bare `{ "name": "text" }`: `text` and `runs` are both optional fields, so an empty props object passed and a missing one passed with it, and the component that exists to draw content was allowed to carry none.

  Requiredness is now one answer per component, held in the registry and read by the schema generator and the deep walk alike: `slide` may omit `props`; every other PPTX component — the `pptx` root, `text`, `image`, `shape`, `table`, `highcharts`, `chart` — must carry it, and its absence is reported as `required_property` at that node's `/props` pointer instead of passing silently.

  **Behaviour change.** Documents that already write `props` everywhere are unaffected. Documents that omitted it on a `text` or an `image` are not: generation runs the deep validator, so those used to produce a file — a slide with nothing drawn on it — and now fail validation with a pointer to the node. That is the intended outcome for `text`, whose whole purpose is the content the key carries; `image` follows because the published schema has required `props` there since it was first generated, and reading the schema's own answer instead would have loosened that contract rather than fixed the disagreement. `image` remains half enforced: the missing key is caught, an empty `"props": {}` is not, since a sourceless image is an `IMAGE_NO_SOURCE` warning at generation rather than an error.

  Three smaller divergences on the same key close with it. `"props": null` was read as an omission by the nested walk — in both formats — while the schema typed the key as an object; it is now reported as a type error at the key it was written on. A slide's `placeholders` record accepted the whole component union, so a `slide`, or the `pptx` root, could sit in a title slot: placeholder values are narrowed to what a slide's `children` accept, in the schema and the walk together, and `jto_describe_component` now names those six components in the slot's schema instead of every component there is. And a registered plugin component may no longer omit `props`, which the published plugin branch has always required — the walk checks the key's presence and leaves its contents to the plugin layer, so the failure arrives as `required_property` at the node rather than as "expected object" from inside the plugin check.

  The generated schemas also declare `$schema` as `http://json-schema.org/draft-07/schema#`, draft-07's own `$id`. The previous `https://` spelling read as an unknown dialect, so a consumer had to rewrite the field or pass `validateSchema: false` before a stock Ajv would compile the schema at all.

  Released as a minor rather than a major deliberately: every document the validator starts rejecting was already invalid against the published JSON Schema for that component, so this brings the runtime into line with the contract it documents rather than changing that contract. The one contract that does change — `slide`'s `props` becoming optional — only accepts more.

## 1.1.0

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

## 1.0.0

### Major Changes

- d145c9c: Remove the retired generic component-cache subpath and its unused public
  helpers. Renderer generation remains stateless; only document-output, asset,
  font and rasterizer caches remain.

  Rename the format-adapter reset hook from `clearComponentCache` to
  `resetCacheStats`, matching its remaining responsibility, and update the
  playground cache-clear message.

### Minor Changes

- 39b2ced: PPTX generation now compiles to a renderer-neutral intermediate representation

  Presentations are compiled to `PptxIR` — plain, serialisable data describing a
  finished deck in PowerPoint terms — and a renderer adapter turns that into
  bytes. PptxGenJS is now one backend behind that seam rather than the pipeline
  itself.

  **Output is unchanged.** Every case in the parity corpus produces a
  identical package, part for part, checked against digests recorded from the previous
  implementation (`src/__tests__/corpus-goldens.test.ts`).

  **New**

  - `renderer` option on every PPTX generation entry point and on the plugin
    generator: `'pptxgenjs'` (default) or `'office-open'` (experimental, opt-in).
    An unsupported feature fails before any bytes are produced, with the feature
    name and the IR path that needed it.
  - An experimental `@office-open/pptx` backend, declared as an optional peer
    dependency. It covers text, shapes, images, fills, lines, shadows, plain
    tables, backgrounds, notes, hidden slides, transitions, groups and
    hyperlinks; SVG, native charts, image rotation, vertical flips, masters and
    merged table cells are verified gaps and are rejected up front rather than
    rendered incorrectly.
  - `PptxRendererId`, `DEFAULT_PPTX_RENDERER_ID`, `pptxRendererIds()`,
    `isPptxRendererId()`, `UncompiledComponentError`.
  - `@json-to-office/shared` gains `@json-to-office/shared/rendering`: the
    format-independent renderer contract, capability diffing and structured
    renderer diagnostics.

  **Breaking**

  - `generatePresentation()` — returned a `PptxGenJS` instance — is removed.
    Use `generateBufferFromJson` / `generateBufferWithWarnings`.
  - `savePresentation(pptx, path)` is removed. Use `generateAndSaveFromJson`, or
    write the buffer from `generateBufferFromJson` yourself.
  - `PresentationGenerator.generate` and `PresentationGenerator.save` are removed;
    the remaining members are buffer- and file-oriented.
  - The component renderer exports (`renderTextComponent`, `renderImageComponent`,
    `renderShapeComponent`, `renderTableComponent`, `renderHighchartsComponent`,
    `renderComponent`) are removed — they were the PptxGenJS writer layer.
  - `packagePresentationBuffer` is removed from `@json-to-office/core-pptx`.
    Packaging is split along the seam it was straddling: the PptxGenJS repairs
    (gradient/pattern fill splice, table-style GUID, SVG preview) belong to that
    adapter, and generic OOXML finalization — canonical chart ids, pinned
    timestamps, stable zip encoding — is what every backend gets. Both halves
    share one open zip, so the package is still read once and written once.
  - `PresentationPackagingOptions` no longer carries `pendingFills` or
    `warnings`. Both were adapter plumbing that had leaked into the public
    generation options; what a caller can say is `deterministic` and
    `generatedAt`.

  No public type now references PptxGenJS.

  **Fixed**

  - Image `sizing` (`contain` / `cover`) and aspect-ratio auto-fill are resolved
    in one place with the intrinsic size, rather than partly in the writer.
  - Post-render repairs — the SVG preview fix in particular — report into the
    same structured warning list as the rest of the pipeline on every path,
    including the plugin generator.
  - `underline: false` no longer underlines. Any boolean used to turn underline
    on, so saying `false` switched it on.
  - `bullet: { type: 'bullet' }` now produces a bullet. The object form was
    passed through in a shape the backend ignored; the boolean form always
    worked.
  - `bullet: false` no longer produces a bullet. Every boolean lowered to an
    enabled bullet, so an explicit "no bullet" could not override one inherited
    from a style. `bullet: { type: 'number' }` with no other field now numbers
    rather than clearing the bullet, and a custom glyph reaches both backends
    instead of being dropped by each in its own way.
  - A four-value `margin` keeps the `[top, right, bottom, left]` order the schema
    documents. PptxGenJS's text path reads those four numbers as
    `[left, right, bottom, top]` — disagreeing with its own table path — and the
    office-open adapter read them as `[left, top, right, bottom]`; both are
    corrected in the adapter, so an asymmetric text box is no longer rotated by a
    side.
  - Slide transitions survive processing. `transition` was accepted by the schema
    and dropped before the IR, so `office-open` could not emit one and PptxGenJS —
    which has no transition API — could not refuse it.
  - A rounded table positioned with percentages now gets its rounded backdrop,
    which was previously drawn only when `x` and `y` were plain numbers.
  - The `office-open` backend honours `deterministic` and `generatedAt`. It
    stamped core metadata with the wall clock and numbered drawings from a
    process-global counter, so the same deck rendered twice produced different
    bytes.
  - The `office-open` backend writes the authored theme (`theme1.xml` carries the
    heading and body faces and the resolved palette, where it used to carry
    Office defaults), the `company` document property, and a table's border and
    fill. Five further gaps are now declared rather than silently dropped —
    `image-crop`, `image-rounding`, `table-insets`, `table-rounded-corners` and
    `table-auto-page` — so a deck using them fails with the feature name and the
    IR path instead of losing a crop, a rounded corner or half a table.
  - The parity goldens record what each package _contains_ rather than a hash of
    the file. A golden over raw bytes also asserts that the deflate stream is
    identical, and deflate is the runtime's rather than this pipeline's, so a Node
    release with a different zlib fails every case at once while changing nothing
    about any deck. Byte stability within one runtime is still asserted, by
    rendering twice, and CI now covers both ends of the advertised `>=20` range.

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

## 0.33.0

### Minor Changes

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

## 0.28.0

### Minor Changes

- a033a8b: Relative image/media paths now resolve against the document's own directory instead of `process.cwd()` (#142). New `baseDir` option on core generation (`generateBufferFromJson` et al.), plugin builders (constructor + per-call), CLI `generate` (auto-set to the input file's directory), the playground server (via `options.sourceName` mapped through discovery), and the pptx rasterizer request (docx `visual` components forward it). cwd stays the fallback when no baseDir is provided. Stock template media paths shrunk to document-relative `media/...`; stale `templates` entry dropped from `packages/jto` package `files`.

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

## 0.13.2

### Patch Changes

- f6f1f4a: fix(shared): unref `MemoryCache` cleanup timer so the CLI exits promptly

  The component-cache cleanup `setInterval` (5-minute period) kept the Node
  event loop alive after work finished, making `jto-cli docx generate` hang
  for up to 5 minutes per run. The interval is now `.unref()`-ed so it no
  longer blocks process exit.

## 0.13.0

### Minor Changes

- 8744ad2: feat(core-docx): per-call `preserveCustomComponents` option on `generate` / `generateBuffer` / `generateFile`. Listed component names are kept verbatim (un-expanded) in a new `preservedDefinition` field on the result; `standardDefinition` and the rendered DOCX are unchanged. `generateFile` also writes a JSON sidecar (default `<out>-preserved.json`, override via `preservedOutputPath`). Unknown names throw `UnknownPreservedComponentError` (exported from `@json-to-office/shared` and `@json-to-office/core-docx`).

## 0.12.0

### Minor Changes

- c4a57aa: feat(highcharts): allow `services.highcharts.headers` to be a function of the request body, enabling per-request signing/auth derived from payload. Adds `HighchartsHeaders` and `HighchartsHeadersResolver` exports from `@json-to-office/shared`. Static-object form remains supported.

## 0.9.0

### Minor Changes

- 58c0fb6: Font system across the stack.

  - **shared**: font catalog, registry, and resolver with Google / URL / file / data / variable sources; font validation; substitution tables.
  - **core-docx / core-pptx**: new `fonts` generator option with `custom` (default, keeps references as-is) and `substitute` (rewrites non-safe families to safe equivalents) export modes. Optional `strict` flag throws on unresolved non-safe references. Font-weight synthesis via `fontFace` / `bold` / `fontWeight` aliasing.
  - **shared-docx / shared-pptx**: new optional font fields on text / shape / table / theme schemas (backward compatible).
  - **jto CLI**: `--font`, `--fonts-dir` flags and a `fonts` subcommand.
  - **jto server**: `/api/fonts` catalog, auto-Google resolution, per-platform font staging (macOS / Windows / fontconfig) for LibreOffice preview.
  - **jto client**: font picker dialog (Safe / Google / Uploads), Monaco CodeLens for font fields, live `@font-face` injection in the playground preview.

## 0.8.0

### Minor Changes

- b1af6ef: Centralize component-defaults resolution into a single tree walk (`resolveComponentTree`) before rendering, removing per-component resolve calls from individual renderers. Support document-level `componentDefaults` override in report/presentation props. Extract shared `deepMerge` utility.

## 0.7.0

### Minor Changes

- c0bd927: Add generator-level services config for Highcharts export server endpoint and auth headers

## 0.2.0

### Minor Changes

- 1db99a3: Extract shared plugin infrastructure from core-docx into shared package and add plugin system for PPTX generation
