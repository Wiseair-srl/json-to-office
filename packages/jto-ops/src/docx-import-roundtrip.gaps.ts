/**
 * Corpus documents whose import does not yet regenerate pixel for pixel.
 *
 * Each entry is a floor: the score measured when the entry was written,
 * rounded down. The round-trip harness fails when a document falls below its
 * floor, and when a listed document has become perfect, so this list can
 * only shrink. The comment says what the import report gave as the reason;
 * an empty one is a difference the importer did not notice.
 */
export const DOCX_IMPORT_KNOWN_GAPS: Record<string, number> = {
  // table-cell-blocks:approximate×1
  'annotations/comment-in-nested-containers': 0.15,
  // not reported
  'annotations/footnote-body-multiline': 0.3,
  // note-placement:drop×1
  'annotations/notes-in-nested-components': 0.7,
  // tracked-change:approximate×2
  'annotations/revision-literal-markdown-and-placeholder': 0.55,
  // tracked-change:approximate×8
  'annotations/revision-table-rows-and-cells': 0.9,
  // tracked-change:approximate×4,comment:approximate×1
  'annotations/track-revisions-redline': 0.85,
  // run-formatting:approximate×1
  'blocks/chart-figure-native': 0.95,
  // not reported
  'blocks/divider-styled': 0,
  // run-formatting:approximate×2,table-cell-blocks:approximate×2
  'blocks/figures-consulting': 0.85,
  // not reported
  'blocks/figures-fallback': 0.95,
  // not reported
  'blocks/image-floating-with-caption': 0.8,
  // not reported
  'blocks/key-takeaways-fallback': 0,
  // paragraph-border:approximate×6,run-formatting:approximate×3,nested-table:approximate×1,table-cell-blocks:approximate×1,table-layout:approximate×1
  'blocks/report-chrome-consulting': 0.85,
  // paragraph-border:approximate×5,nested-table:approximate×1,table-layout:approximate×1
  'blocks/report-chrome-fallback': 0.55,
  // table-cell-blocks:approximate×4,run-formatting:approximate×1
  'blocks/report-data-consulting': 0,
  // run-formatting:approximate×3,table-cell-blocks:approximate×3
  'blocks/report-data-fallback': 0,
  // table-layout:approximate×2
  'blocks/text-box-floating-table': 0,
  // not reported
  'blocks/text-box-inline-styled': 0.9,
  // run-formatting:approximate×3,inline-object:approximate×1,table-cell-blocks:approximate×1
  'blocks/text-box-mixed-children': 0.05,
  // nested-table:approximate×1,table-cell-blocks:approximate×1
  'blocks/text-box-nested-columns': 0.3,
  // nested-table:approximate×1,table-cell-blocks:approximate×1,table-layout:approximate×1
  'blocks/text-box-nested-columns-floating': 0,
  // nested-table:approximate×1,table-cell-blocks:approximate×1
  'blocks/text-box-nested-columns-widths': 0.1,
  // not reported
  'blocks/text-box-shape': 0.5,
  // not reported
  'blocks/text-box-shape-conflicting-borders': 0.4,
  // not reported
  'blocks/text-box-shape-fill-and-padding': 0.95,
  // inline-object:approximate×1
  'chart/in-text-box': 0,
  // drawing-group:drop×1
  'drawings/native-visual-basic': 0,
  // drawing-group:drop×1
  'drawings/native-visual-no-background': 0,
  // drawing-group:rasterize×1
  'drawings/native-visual-pictures': 0.4,
  // drawing-group:drop×3
  'drawings/native-visual-placed': 0,
  // field:approximate×8
  'headings/cross-reference-formats': 0.9,
  // field:approximate×4
  'headings/cross-reference-list-item': 0.9,
  // field:approximate×3
  'headings/cross-reference-unresolved': 0.95,
  // run-formatting:approximate×3
  'headings/decorators-in-text': 0.95,
  // not reported
  'headings/fields-page-numbers': 0.95,
  // not reported
  'headings/header-footer-link-to-previous': 0.95,
  // not reported
  'headings/internal-link-in-heading-and-list': 0.5,
  // not reported
  'headings/level-default-and-empty-text': 0.45,
  // field:approximate×1
  'headings/links-mixed-inline': 0.95,
  // not reported
  'headings/toc-cached-numbered-entries': 0.95,
  // not reported
  'headings/toc-depth-ranges': 0.95,
  // run-formatting:approximate×1,table-cell-blocks:approximate×1
  'headings/toc-in-nested-container': 0.15,
  // table-cell-blocks:approximate×1
  'headings/toc-in-text-box': 0.55,
  // not reported
  'headings/toc-numbering-style-legacy': 0.95,
  // toc-options:approximate×1
  'headings/toc-page-numbers': 0.95,
  // not reported
  'links/in-heading': 0.15,
  // field:approximate×4
  'lists/item-cross-references': 0.95,
  // not reported
  'lists/marker-font': 0.9,
  // tracked-change:approximate×4
  'tables/row-revisions': 0.95,
  // not reported
  'text/decorators-edge-cases': 0.95,
  // text-frame:approximate×2
  'text/floating-frame': 0,
  // not reported
  'text/line-spacing': 0.8,
  // not reported
  'text/placeholders': 0.95,
  // not reported
  'theme/example-field-review': 0.95,
  // run-formatting:approximate×4,table-cell-blocks:approximate×4
  'theme/example-practice-note': 0.75,
};
