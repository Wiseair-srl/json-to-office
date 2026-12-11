# @json-to-office/shared-pptx

## 7.10.6

### Patch Changes

- 1d7f720: Publish through npm trusted publishing. No code change: this release is built and published by the repository's release workflow with an OIDC token instead of a stored npm token, and carries npm provenance.
- Updated dependencies [1d7f720]
  - @json-to-office/shared@7.10.6

## 7.5.0

### Minor Changes

- b6175bb: A theme now carries Highcharts options in `componentDefaults.highcharts.options`, in both formats: the theme's `Highcharts.setOptions`, written beneath every chart's own options, key by key. Precedence is the chart's own options, then the theme's `options`, then the theme's palette and typography for whatever is still empty; `props.componentDefaults.highcharts` on the document merges over the theme's block as for every other component. Per series type, use `plotOptions.<type>` inside `options`, as Highcharts itself does. Any Highcharts option goes and is posted as it is; the library does not judge the content. A theme without the key posts exactly the request it posted before.

  The PPTX `componentDefaults.highcharts` keeps its placement and `resources` defaults and takes the same `options`, which no longer have to state `chart.width` and `height`. The key appears in the generated theme and presentation JSON schemas, in `jto_describe_component` under the root component's `componentDefaults`, and in the design guide, which says when a theme states chart options.

### Patch Changes

- Updated dependencies [b6175bb]
  - @json-to-office/shared@7.5.0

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

- 7143379: Replace PPTX slide templates with document-local JSON blocks on the shared contract. The root `templates` array, the slide `template`, `placeholders` and `layout` props, the `MISSING_TEMPLATE`, `UNKNOWN_PLACEHOLDER` and `PLACEHOLDER_NO_POSITION` warnings and the `masters`/`placeholders` renderer capabilities are removed without aliases. A deck defines blocks in `props.blocks` and invokes them with `name: "block"`; a block expands into a transparent `group` of positioned primitives with a source map.

  New engine operations: `group` frames (nested coordinates), `direction`/`gap`/`weights` distribution, `gridConfig`, bounded text `fit` (`maxLines`, `shrink`; `text_fit_overflow` at the authored slot), definition `slide` effects (background, notes, grid) and component-slot `props` merged beneath slot content. Slot `role`s feed the new `pptx/required-chrome`, `pptx/action-title` and `pptx/slot-budget` rules; the `consulting-deck` profile requires takeaway and source and bounds the title at two lines.

  The `consulting` PPTX theme twins the DOCX house theme. The three shipped playground decks are converted; the new `consulting-deck-blocks` template carries the `action-chart` definition and `jto://blocks` lists both formats. Starters adopt the house theme. Corpus template cases are replaced by block cases with new goldens.

### Minor Changes

- 4807d5d: PPTX blocks in the editor. The exported presentation schema names each renderer's component definition stably, derives binding-aware block-body completion from it (as the DOCX export does), lays versioned plugin branches flat so the if/then dispatch sees them, and dispatches the root on `renderer` so diagnostics come from the profile the deck names. Every PPTX schema producer routes through `@json-to-office/shared-pptx`.

  The playground completes block invocations against the document being edited: `ref` offers the defined names, `slots` the selected block's slots with descriptions, defaults and constraints, a component slot the renderer's slide content, and invalid slots, bindings and smuggled placement are flagged inline. Reference blocks from every discovered document (`GET /api/discovery/blocks`) are offered as snippets that insert the definition and its dependencies with the invocation. The AI assistant's PPTX prompts are rewritten around blocks and carry the reference catalog; the chat scope `templates` becomes `blocks`. `@json-to-office/shared` gains `applyDocumentBlocksToSchema`, `blockInvocationExample`, `blockDependencies` and `blockReferencesFromDocument`.

### Patch Changes

- Updated dependencies [1812512]
- Updated dependencies [4807d5d]
- Updated dependencies [7143379]
  - @json-to-office/shared@3.0.0

## 2.5.0

### Minor Changes

- 99b6ac8: Add shared palette, typography and canvas-spacing theme layers for DOCX and PPTX. Named roles compile into native styles, ordered chart palettes reach both chart paths, and quality checks recognize the extended colors. Fix DOCX theme font weights and support case formatting. Preserve existing theme defaults; chrome/motif recipes are schema contracts for later consumers.

### Patch Changes

- Updated dependencies [99b6ac8]
  - @json-to-office/shared@2.5.0

## 2.4.0

### Patch Changes

- 102d8a2: Three theme-loading defects, all of the same kind: a theme that validates, renders, and quietly is not what the file said.

  **DOCX theme layers were deleted between validation and the renderer.** `ensureThemeDefaults` rebuilt the theme from a hand-written literal of the ten root keys it knew about, so everything else the schema allows was dropped — `fontRegistry` and `noProofWords` on every bundled theme and every `--theme-path` render. Nothing failed: the file validated, generation succeeded, and the styling was simply absent, with no error to search for. It now spreads what it was given and backfills defaults after, at the root and inside `fonts`. `theme-round-trip.test.ts` walks `ThemeConfigSchema` and fails the day a property is added and forgotten here, which is the only moment that is cheap to fix. No shipped theme declares either key, so nothing renders differently today — this stops the next layer from vanishing the same way.

  **The PPTX theme guard checked nothing.** `isValidThemeConfig` was `typeof data === 'object' && data !== null`: `{}` came back `true`, and the caller carried on with a `ThemeConfigJson` the compiler trusted and could not read. It is now `Value.Check` against the schema, the same contract the DOCX twin has always had.

  **A PPTX `--theme-path` file was parsed but never validated.** The DOCX branch calls `loadThemeFromFile`; the PPTX branch did bare `readFileSync` + `JSON.parse` and handed the result to a compiler that reads `theme.defaults.fontSize` unguarded — so a malformed theme surfaced as a TypeError in the IR instead of a diagnostic naming the field. It now goes through `validatePptxTheme` and refuses with the first three errors, keeping the document's own theme.

## 1.7.0

### Minor Changes

- dc13fa7: pptx validation gets the #292 hardening the docx side shipped. The deep walk
  (the only pptx validator — there is no whole-document stage behind it, so a
  blind spot was accepted AND rendered) now types the component-object sibling
  keys it previously only checked for presence: `enabled: "yes"`, `id: 7` and a
  non-string `$schema` — at the root, on nested components, in placeholder
  values, and a non-string `version` on plugin components — are rejected with
  path-addressed errors instead of silently rendering.

  The slide `placeholders` walk and props-strip are driven by the registry's
  `hasPlaceholders` flag instead of a hardcoded `'slide'`, so a future component
  whose published schema accepts placeholders is walked automatically. A new
  guard test mirrors the docx one: every closed object position of every
  component's props is swept with an unknown key, and every embedding position
  with prop, sibling-key and wrong-typed-sibling defects, asserting validate,
  validateStrict and generation agree on rejecting with localized errors.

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

- Updated dependencies [96c30b3]
  - @json-to-office/shared@0.25.0

## 0.24.0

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

## 0.22.0

### Patch Changes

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

### Minor Changes

- bc15ebf: feat(pptx): real validation for `pptx validate` — deep, path-aware checking of whole presentations

  `jto pptx validate` previously returned valid unconditionally: unknown component names, dead props (e.g. `fontColor` on `text`), and malformed trees all passed. shared-pptx now ships a unified validation facade (`validate` / `validateStrict`) mirroring shared-docx: a deep walk validates every component's props against its registry schema with precise JSON-pointer paths, enforces container narrowing (`pptx` → `slide` → content), rejects children on leaf components and unknown top-level fields, validates slide `placeholders` values, checks image source mutual exclusivity, and validates themes against `ThemeConfigSchema`. The CLI wires both `pptx` document and theme validation to it, and a missing/broken validation module now reports an error instead of silently passing the file.

- de4d21c: feat(pptx): `props.theme` accepts an inline theme config object

  A presentation can now embed its theme directly (`props.theme: { name, colors, fonts, defaults, ... }`) instead of naming a built-in or `--theme-path` theme, keeping the document fully self-contained. Both generators normalize the inline object to a named customThemes entry, so font-mode scoping and name-keyed theme re-resolution work unchanged. Validation checks the inline object against `ThemeConfigSchema`.

## 0.19.0

### Minor Changes

- a332658: feat(docx,pptx): document-level default language with per-component overrides

  Documents and presentations can now declare a default proofing/spell-check language, with local overrides on the components where it makes sense.

  - **docx**: `props.language` (BCP-47, e.g. `"en-US"`) sets Word's document default via `docDefaults` (`w:docDefaults/w:rPrDefault/w:lang`). `paragraph` and `heading` gain a `language` override (emits a run-level `w:lang`) and a `noProof` toggle (emits `w:noProof`) to skip spell/grammar checking on code snippets, identifiers, etc. Runs without an override inherit the document default.
  - **docx `noProofWords`**: a "known words" allowlist on the document (`props.noProofWords`) — and per `paragraph`/`heading`, merged with the document list. Every whole-word, case-insensitive occurrence is split into its own `w:noProof` run so Word never flags it (brand names, technical terms), while the surrounding text stays spell-checked. A portable, document-embedded stand-in for a custom dictionary, since Word's real dictionaries can't be shipped inside a `.docx`. Applies across decorated text, hyperlinks and placeholders. (docx-only.)
  - **pptx**: `props.language` sets the default language for every text run (pptxgenjs `lang`), and `text` gains a `language` override. `noProof` is docx-only — PowerPoint's text runs don't expose a no-proof flag through pptxgenjs.

  Threaded through the shared schemas, the docx style/run pipeline (`createWordStyles`, `createText`, `createHeading`, the markdown/placeholder text-run builders) and the pptx slide context, so the language survives decorators, hyperlinks and placeholders.

## 0.18.0

### Minor Changes

- a079015: feat: forward `resources` from the highcharts component to the export server, and accept raw inline SVG markup as an image source (docx + pptx)

  **Highcharts `resources` (docx + pptx).** The `highcharts` component gains an optional `resources` prop (`{ css?, js?, files? }`) that is passed through verbatim to the Highcharts Export Server's `/export` payload. This unlocks the server's native `resources` contract — notably `@font-face` rules in `css` pointing at web-hosted `.woff2` files, so charts can render in custom fonts (e.g. Manrope, Carlito). Fully backward compatible: when `resources` is omitted the request body is byte-identical to before (no `resources` key sent). The object is forwarded as-is — no transform, re-serialize, or key stripping. In docx, `resources` is part of the component props, so it is already part of the render cache key — two charts differing only by `resources` are not deduped to the same image.

  **Inline SVG image source (docx + pptx).** The `image` component gains an `svg` prop alongside `path`/`base64`, so callers can drop raw `<svg>…</svg>` markup straight into the JSON instead of encoding it as a data URI or pointing at a file. Source precedence is `svg > base64 > path`; the markup is wrapped into an `image/svg+xml` data URI and flows through the existing pipeline. In docx it renders as a true vector (Word 2016+, with the usual PNG fallback) and honors width/height (intrinsic viewBox size when omitted), `%` widths, alignment, caption, floating, and table-cell placement; resolution is centralized in a shared `resolveImageSource()` helper used by every image render path (block, table cell, column layout), and document validation rejects an image that sets more than one of `path`/`base64`/`svg` with a path-aware error. In pptx the same `svg` source is embedded as a vector (PowerPoint 2016+, with pptxgenjs's PNG fallback) and participates in intrinsic-aspect auto-sizing (e.g. width-only → height derived from the viewBox) via the same precedence helper. Adds an `eldermoor-census` example custom component (docx) demonstrating how to expose structured data props and render them via the inline `svg` image source.

### Patch Changes

- 71faefc: fix(pptx): reject images that set more than one source (path/base64/svg)

  `path`, `base64`, and `svg` are mutually exclusive on the image component, but all three are optional fields on one object schema — so a multi-source payload passed the structural check and was silently resolved by runtime precedence. PPTX now collects these conflicts in an unconditional tree walk (`collectImageSourceConflicts`, mirroring core-docx) and fails generation with a `mutually_exclusive` error pointing at the offending component anywhere in the tree (slides, grids, containers, table cells). This brings pptx to full parity with docx, where the same conflict is already a hard error.

## 0.16.0

### Patch Changes

- Updated dependencies [95cc7c4]
  - @json-to-office/shared@0.16.0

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

- Updated dependencies [1db99a3]
  - @json-to-office/shared@0.2.0
