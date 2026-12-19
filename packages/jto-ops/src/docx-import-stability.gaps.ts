/**
 * Corpus documents that do not yet come back unchanged from a save in
 * LibreOffice: importing the saved file proposes a correction nobody made.
 *
 * The stability harness fails when a document outside this list proposes
 * one, and when a listed document has stopped doing so, so the list can
 * only shrink. Each entry says what moves.
 */
export const DOCX_IMPORT_UNSTABLE: Record<string, string> = {
  // LibreOffice keeps the first section's headers and footers only when the
  // sections that follow continue on the same page: the text is gone from
  // the saved file.
  'structure/header-footer-empty': 'later sections lose their header',
  'structure/header-footer-link-to-previous':
    'later sections lose their header',
  'structure/header-footer-implicit-reset': 'later sections lose their header',
  'structure/footer-page-numbers': 'later sections lose their footer',
  'blocks/report-chrome-consulting': 'later sections lose their header',
  'blocks/report-chrome-fallback': 'later sections lose their header',
  'theme/example-practice-note': 'later sections lose their header',
  // A heading of spaces only is saved without them.
  'headings/level-default-and-empty-text': 'whitespace-only heading',
  // The entry's page number is saved inside the entry's own run.
  'headings/toc-page-numbers': 'cached TOC entry gains its page number',
  // The paragraph before a table in an endnote is dropped on save.
  'annotations/endnote-table': 'endnote loses its first paragraph',
  // One note referenced three times is saved as three notes.
  'annotations/footnote-repeated-marker': 'a repeated note is duplicated',
  // Tracked rows, cells and list items are saved as different revisions.
  'lists/item-revisions': 'tracked list items',
  'tables/row-revisions': 'tracked table rows',
  'annotations/revision-segment-kinds': 'tracked paragraph insertion',
  'annotations/revision-list-items': 'tracked list items',
  'annotations/revision-table-rows-and-cells': 'tracked table rows and cells',
  'blocks/report-data-fallback': 'a statistic inside a table cell',
};
