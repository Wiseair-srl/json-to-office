# @json-to-office/quality

## 7.10.6

### Patch Changes

- 1d7f720: Publish through npm trusted publishing. No code change: this release is built and published by the repository's release workflow with an OIDC token instead of a stored npm token, and carries npm provenance.

## 7.2.0

### Minor Changes

- 8f09402: A DOCX table cell's `content` now takes a string or one of `paragraph`, `image`, `visual` and `highcharts`, and validation refuses anything else. The schema typed cell content as any component, but a cell renders one paragraph: a `statistic`, `heading`, `list`, nested `table` or any other component came out as the grey text `[Unsupported component type: statistic]`, and nothing told the author. Three statistics set in a table as a KPI row shipped that way.

  - Validation reports `unsupported_cell_content` at the cell's `content`, once per cell, naming what a cell takes; `jto_validate` returns it as `E_UNSUPPORTED_CELL_CONTENT` with the fix in `suggestion`. A block whose output puts one in a cell is refused at the slot the author wrote. To set statistics side by side, use a `columns` component with one `statistic` per column.
  - The published schema narrows cell content the same way, so an editor offers only those four and `jto_describe_component` names them. `TABLE_CELL_COMPONENTS` exports the list.
  - A document that still reaches generation with one — a plugin's output, a caller that turned validation off — renders as before, but generation now warns `W_UNSUPPORTED_CELL_CONTENT` for each such cell, naming where it is.
  - The rendered pass gains `rendered/placeholder` (`W_QUALITY_RENDERED_PLACEHOLDER`): the placeholder on a page is reported at the cell that holds the component, or on its page when nothing in the document accounts for it. The text inventory expects the placeholder at such a cell rather than the component's own text, so the statistic's number and label are no longer reported missing. `unrenderedComponentText` and `unrenderedComponentName` in `@json-to-office/quality` spell the placeholder for the renderer and the pass alike.
  - The design evals count the new code as an integrity defect and a placeholder leak.

## 7.0.0

### Minor Changes

- 6425617: Deck layout checks judge what the slide shows (#451, #452). `pptx/title-drift` compares each title's estimated first baseline and aligned edge (vertical anchor, fit size, insets, alignment) across blocks and hand-placed titles, keeps far placements apart, and names the titles that agree; certainty is now `estimated`. New `pptx/slide-footer` lets a profile require a page number or footer on block-built slides; `consulting-deck` requires the page number after the cover. Slots gain the `logo` role, chrome the safe area exempts; the consulting cover's logo takes it. Rule evidence names the layer that set what a finding measures (`profile`, `policy` or `rule`): `ResolvedQualityRuleConfiguration` carries `enabledSource` and `parameterSources`, `configurationSource`/`configurationLabel` are exported, and `sizeCountFinding` takes who set the ceiling instead of a profile id. Image-aspect findings in both formats and `pptx/safe-area` findings carry fixes where the repair is mechanical. Unstyled deck text in role drift and inline SVG aspect in decks are recorded as out of scope, with measurements.

## 6.8.0

### Minor Changes

- dbbf33e: **Node.js 22 or later is required.** Node 20 reached end of life in April 2026, and every package's `engines` range is now `>=22.0.0`. CI tests Node 22, 24 and 26 on Linux and Windows, the CLI, operations and MCP server bundles target Node 22, and the types are `@types/node` 22. Nothing else changes: upgrade the runtime and install as before.

## 6.2.0

### Minor Changes

- 1a9b769: Complete the design checks: theme and profile consistency in PPTX, the content hierarchy and integrity inventory in both formats, and the last rendered detector (#332, #347, #344, #334).

  **PPTX is judged against its theme's sizes.** `pptx/type-scale`, `pptx/size-count` and `pptx/role-drift` are the twins of the DOCX rules, reading the resolved theme's named styles, its type roles projected onto them, the deck default and the canvas's type scale — so a custom theme is judged by its own values. `pptx/title-drift` has no theme value to read, because no theme states where a title goes: it compares each title with the deck's other titles of the same kind, block by block, so a statement slide that centres its assertion is not drift. All four are off until a profile turns them on; `consulting-deck` does.

  **Ten content and integrity rules close the bounded inventory.** DOCX: the measure body copy runs at, a section that renders nothing, a section carrying prose under no heading, a heading a page break can strand (with the `keepNext` patch that binds it), a figure with neither caption nor alt text, and a document with more headings than the profile allows without a contents page. PPTX: bullets past the profile's count or length, content outside the theme's safe area that is neither chrome nor a full bleed, and a content slide nothing names. Both formats gain `image-aspect`, which reads the asset where the document carries it — a data URI, or an inline SVG's viewBox — and says nothing when one side is left for the asset to supply or when PPTX `sizing` fits the image to its box.

  **`rendered/table-split`** names a table broken badly across a page: its header alone at a page foot, or one row alone on either side of the break, reported at the row's leftmost cell. The labelled mapping corpus gains the case and scores precision and recall of 1.000 over 51 entries.

  **Two reference documents were wrong and are fixed.** The report template's LETTER demo section ran 123 characters a line at half-inch margins; its margins are now three-quarters of an inch. The deck cover stretched any logo that was not 18:10; the frame now states a width and lets the height follow the asset, as the report cover already did.

  Every new rule names the value it expected and whether the theme, the profile or the asset asked for it, and appears in the generated design guide.

  **API.** `@json-to-office/quality` gains the shared implementations the two formats now call: `offScaleFindings`, `sizeCountFinding`, `roleDriftFindings`, `driftingSizes` and `SIZE_TOLERANCE_PT` for type consistency, and `imageAspectFinding` with `DEFAULT_IMAGE_ASPECT_TOLERANCE`. Nothing was removed; the format packs keep the same rule ids, codes and parameters, and `role` is the key on `context` and `evidence.values` in both.

## 4.5.0

### Patch Changes

- e0b45f4: A new docx rule, `docx/exhibit-required` (`W_QUALITY_EXHIBIT_MISSING`, off by default), reports a document with fewer charts or tables of two or more columns than `minimumExhibits`; the `client-report` profile enables it at one, and the blueprint's narrative variant now scaffolds a data table in its analysis section so a fresh scaffold satisfies it. `rendered/page-underfilled` now also judges the last page, at a quarter instead of half, so a stub page holding only the notes and sources is reported (`context.kind` is `middle-page` or `last-page`).

## 4.4.4

### Patch Changes

- 8f23523: The rendered pass gains `rendered/page-underfilled` (`W_QUALITY_RENDERED_PAGE_UNDERFILLED`): a docx page, other than the first and the last, whose ink stops less than halfway down the body area before the next page begins, mapped to the section that owns the page with the measured share on `context.fill`. Ink, not words, so a chart or a table fills a page. The preview now samples each page in grayscale at 24 dpi with pdftoppm and caches the row profile beside the text geometry (preview cache version 2). The `client-report` profile reports the rule at `warning`.

## 4.1.0

### Minor Changes

- c507e21: Rendered-certainty pass (#344, report prototype). `jto_preview` gains `renderedFindings: true`: the PDF LibreOffice produced is read for word geometry (`pdftotext -bbox-layout`) and embedded fonts (`pdffonts`), and `jto-ops` turns them into quality findings with `certainty: "rendered"` — text cut off or truncated (`W_QUALITY_RENDERED_CLIP`), a framed paragraph or text box drawn past its declared box (`W_QUALITY_RENDERED_SPILL`), words drawn over each other (`W_QUALITY_RENDERED_OVERLAP`), authored text that never rendered (`W_QUALITY_RENDERED_TEXT_MISSING`), substituted families (`W_QUALITY_RENDERED_FONT_SUBSTITUTED`, information unless the document declared a source), empty pages, stranded headings and split paragraphs. Findings map to authored pointers through a new `docx/text` inventory fact (every painted string with its role, through the block source maps) and reading-order matching that handles duplicate strings, ligatures, page-broken paragraphs and partial clipping; each carries `context.mapping` and unmapped findings stay visible at the document root. Geometry is cached beside the page count. The design-evals scorecard counts rendered findings by mapping outcome and includes the rendered integrity codes in its defect rate.

## 4.0.0

### Minor Changes

- e29475b: **Breaking (`@json-to-office/mcp-server`)**: `jto_discover`'s `formats[].themes` is now an array of theme objects rather than of names. A client that read it as `string[]` — `themes.includes(name)`, or passing an entry straight to the `theme` option — must read `themes[].name` instead. The names are unchanged and the tools still take a name. Kept as one field rather than added beside the old one: a theme an agent cannot describe is a theme it picks at random, which is what this release exists to stop.

  Discovery describes themes and a generated design guide (#333). Every built-in theme states `whenToUse` beside its voice; `jto_discover` lists themes as `{name, displayName, description, whenToUse, extended}` instead of bare names, and `jto://themes` carries each theme's typefaces, palette and, for an extended theme, its resolved type roles, scale, spacing, chrome recipes and motif. New `jto://guide/design/<format>` resources render the themes, quality profiles, rule pack, block catalogue and blueprints into one page from the registries `jto_validate` enforces; a drift test holds the guide, the catalogue and the resources together. `QualityRule` gains an optional `description`, set on every built-in rule, printed by the guide and pinned against the playground mirror. Server instructions point to the guide.

- 102ab50: Theme-aware consistency rules for DOCX (#332): `docx/type-scale` reports an authored size the theme never paints and snaps it to the nearest size on the theme's scale; `docx/size-count` caps the distinct sizes a document paints, blocks included; `docx/role-drift` reports a heading level or paragraph style painted at two sizes and restores the theme's size. All three are off on the default profile and enabled by `client-report`. Evidence names the expected value and whether it came from the theme or the profile. `QualityRule` gains `defaultEnabled`; the docx theme fact carries `typeScalePt` and `roleSizesPt`; `typeScaleSizes` lists a scale's steps.

## 3.0.0

### Minor Changes

- 7143379: Replace PPTX slide templates with document-local JSON blocks on the shared contract. The root `templates` array, the slide `template`, `placeholders` and `layout` props, the `MISSING_TEMPLATE`, `UNKNOWN_PLACEHOLDER` and `PLACEHOLDER_NO_POSITION` warnings and the `masters`/`placeholders` renderer capabilities are removed without aliases. A deck defines blocks in `props.blocks` and invokes them with `name: "block"`; a block expands into a transparent `group` of positioned primitives with a source map.

  New engine operations: `group` frames (nested coordinates), `direction`/`gap`/`weights` distribution, `gridConfig`, bounded text `fit` (`maxLines`, `shrink`; `text_fit_overflow` at the authored slot), definition `slide` effects (background, notes, grid) and component-slot `props` merged beneath slot content. Slot `role`s feed the new `pptx/required-chrome`, `pptx/action-title` and `pptx/slot-budget` rules; the `consulting-deck` profile requires takeaway and source and bounds the title at two lines.

  The `consulting` PPTX theme twins the DOCX house theme. The three shipped playground decks are converted; the new `consulting-deck-blocks` template carries the `action-chart` definition and `jto://blocks` lists both formats. Starters adopt the house theme. Corpus template cases are replaced by block cases with new goldens.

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

## 2.4.0

### Minor Changes

- ed3a991: Adds information-design rules for charts and tables in both formats (#346).

  The baseline runs said what holds documents back, and it was not integrity: across the 25 briefs that shipped in neither condition, the judges kept returning to charts and tables with no units, no sources and no takeaways. `table` appears 117 times in those verdicts, `chart` 53. Ten new codes cover that ground, written once in `@json-to-office/quality` and translated by each format, so a slide chart, a document chart and a Highcharts config are judged by one standard rather than three.

  Charts: `W_QUALITY_CHART_3D` (a perspective projection distorts the comparison the chart exists for), `W_QUALITY_CHART_OVERLOADED` (past six slices or four series), `W_QUALITY_CHART_AXIS_BASELINE` (a bar axis off zero — only where the chart encodes with length, since zooming a line's axis is standard practice), `W_QUALITY_CHART_SERIES_COLORS` (the renderer's default palette belongs to no document; the fix names one theme token per series), `W_QUALITY_CHART_UNITS` and `W_QUALITY_CHART_ANNOTATION`, both advisory. The last is asked only of a chart that has somewhere to put the answer — a DOCX `caption`, a Highcharts `caption.text` — never of a native slide chart, which carries no such slot.

  Tables: `W_QUALITY_TABLE_NUMERIC_ALIGN` (digits line up by place value only when flush right; the fix right-aligns the column, header included), `W_QUALITY_TABLE_MIXED_DECIMALS`, `W_QUALITY_TABLE_GRID` and `W_QUALITY_TABLE_ROW_COUNT`. A column counts as numeric when at least two body cells parse as numbers and nothing else in it is text; blanks, dashes and `n/a` are gaps rather than text, and number parsing is positional rather than locale-aware, since `1.234` is one thousand two hundred and thirty-four in Milan and one-point-two-three-four in Chicago.

  Two decisions are worth stating because they are what keeps the rules quiet on documents that are already right. Alignment is read through each format's own cascade rather than off the cell, so a table that sets the alignment once for every cell in it is not reported as if every cell were silent. And the grid question is asked of the table's own declaration, not of the resolved borders: Word's baseline is a box around every cell and every PPTX theme draws a rule between them, so a resolved-border test would report every table that never mentioned its borders — one finding per table for a decision the theme took once, for the whole document.

  The eight reference stock templates stay warning-clean. A new `quality-fixes` suite applies every emitted patch to a private copy of its document, re-analyzes, and asserts the finding is gone and no new warning took its place — a fix that leaves its own finding standing turns a repair loop into a loop.

- 22f6f3e: Three brand and integrity rules: box overlap in PPTX, font-family count and palette adherence in both formats.

  `box-overlap` reports two opaque boxes on one slide that land on each other. Opacity carries the whole claim — an image, a chart, a table or a filled rectangle paints its entire box, so two of them intersecting really do hide each other. A _text_ box supports no such claim, and measuring against the reference decks is what settled it: every candidate finding over text was a legitimate design — an 80pt title whose generous box swallows a 12pt label beside it, a value centred in the hole of a donut chart, a corner badge inside the declared frame of a two-line heading. Text-on-text needs the ink, not the box, and belongs to the rendered pass. Transparency disqualifies a fill and only `rect`/`roundRect` count, because the decks stack tinted discs and pie wedges whose bounding boxes cross by design and whose ink never does.

  Intersecting is not the same as wrong, so the verdict is split. Two opaque boxes crossing is `info` — an accent strip along the top of a card, a badge over a photograph, both of which the reference decks do deliberately. Two cases are warnings, because neither is ever a design: a box whose geometry matches another to within two points is a leftover duplicate, and anything covering a chart or a table covers data. A box fully inside a larger one is layering and is not reported; two equal rectangles are the duplicate case and are.

  `font-count` counts the families a document can paint — the theme's `heading` and `body` plus every family named in the document — and warns past three. `mono` and `light` are excluded: they paint nothing until a component asks for them, and counting an unused `Courier New` flagged a report that uses a single typeface.

  `palette-adherence` reports a colour written as a literal that the resolved theme, overrides included, does not define, and emits an RFC 6902 fix naming the nearest token. Nearest is the "redmean" approximation, which ranks near-neighbours roughly as an eye does; ties break on token name so a document always emits the same fix. It is `info` because an off-palette colour is often deliberate — a client's brand red inside an otherwise on-theme report — and the finding exists to make the choice visible. A colour is recognised by where it sits, so a hex inside a sentence stays prose.

  Across the eight reference stock templates the three rules produce no unexplained warnings. The one that remains is true and now recorded: `standard-annual-report` really does carry four font families.

- c22a911: A document can no longer ship with its slots unfilled.

  Both formats gain `placeholder-text`, one rule answering one question — is this text real yet? — over two codes, because the two answers have different consequences. `W_QUALITY_SCAFFOLD_MARKER` is a slot still holding the `{{…}}` marker a scaffold wrote into it: `jto_validate` lists the markers and still answers `ok: true`, because a draft is a legitimate thing to hold, while `jto_generate` now refuses the document with one path-addressed `E_SCAFFOLD_MARKER` error per remaining slot. `W_QUALITY_PLACEHOLDER_TEXT` is leftover filler — lorem ipsum, "Your title here", "Click to add title", a whole-string `[bracketed placeholder]`, bare `TODO`/`XXX` — and only ever advises: nobody put it there on purpose, and nobody but the author can be sure it is not the real copy.

  The scan visits every string in the authored document rather than a list of text-bearing properties. An allowlist is the tidier thing to write and the wrong thing to ship: it drifts silently as components gain properties, and a marker it misses is a marker generation lets through. The patterns are narrow enough that a colour, a font family or a file path never matches one, and deliberate values authors do write — `TBD`, `N/A`, a citation like `[1]` — are not placeholders. Subtrees with `enabled: false` are skipped; they never reach the page. Neither code carries a fix, because only the author knows what the sentence was meant to say.

  Measured against the eight reference stock templates the finding is exact: 171 true placeholders (lorem ipsum, "Your Subtitle Text Here", "YOUR NAME HERE") and no false positives. Those are demonstration documents whose body copy is filler by design, so the calibration suite records the count per template — copying one and shipping it unedited is precisely what the rule exists to catch, which is a reason to keep it visible rather than to suppress it.

### Patch Changes

- 4526e5a: Three defects found reviewing this branch.

  **An off-palette fix could not repair its own finding.** `palette-adherence` emitted `{ op: 'add' }`, which is the same as `replace` on an object member and very different on an array element: RFC 6902 `add` at `/chartColors/0` _splices_, so applying the fix inserted the theme token and left the off-palette hex behind at index 1. The finding survived the patch that was supposed to remove it. Now `replace`, which is always legal here because the value was read from that exact pointer.

  **A truncated PNG decoded to a plausible-looking image.** The contact-sheet decoder's bounds check required both halves of an `&&` that could not be true together, so a short final scanline copied fewer bytes than a row and left the previous row's pixels in the buffer — the bottom of the page silently repeated instead of a refusal.

  **Judge evidence went to a directory that does not exist under `--repeat`.** The eval harness's judge derived its output path from the brief id while the runner writes to `runs/<id>#2`, so every verdict after the first pass failed on the write and was swallowed by the runner's catch. The judge is now handed its own run directory. In the same pass: a run that completed but could not be judged no longer counts as a level-1 document in the median, which reported a judge outage as a quality regression.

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

## 1.6.0

### Minor Changes

- 40ceaa4: New `docx/frame-collision` rule (`W_QUALITY_FRAME_COLLISION`): page-anchored
  floating frames whose estimated text blocks land on the same page region are
  reported as painting over each other — the text-on-text defect the text-fit
  rule could not see, since it never compared two frames.

  Frame rects come from authored offsets/width plus estimated wrapped height.
  Consecutive paragraphs with identical frame properties collapse into one
  flowing OOXML frame first (the stock stat-card idiom), overlaps inside one
  line height are noise by construction, and slivers of shared width under
  240 twips are ignored. Calibrated warning-clean on the stock reference
  templates and the all-floating vermilion annual report; frame-text facts gain
  resolved anchors, frame-chain identity, and page-flow grouping to carry it.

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
