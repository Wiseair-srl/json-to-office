/**
 * The one place the importer decides what to do with something it cannot
 * carry over as it is.
 *
 * Both halves of the import go through it: the parser, for a Word construct
 * the IR has no node for, and the decompiler, for an IR construct the
 * authoring schema has no prop for. There are three outcomes and no fourth:
 *
 * | Outcome | Appearance | Editable |
 * | --- | --- | --- |
 * | `approximate` | similar: the nearest construct that exists | yes |
 * | `rasterize` | faithful: the picture the file already carries | no |
 * | `drop` | missing | n/a |
 *
 * A fourth outcome, keeping the source XML opaque, would be added here and
 * nowhere else.
 */

export type ImportOutcome = 'approximate' | 'rasterize' | 'drop';

/** The constructs the importer knows it does not carry over exactly. */
const DECISIONS = {
  // Word constructs the IR has no node for.
  'content-control': [
    'approximate',
    'Content control: its content is kept, the control is not',
  ],
  'smart-tag': [
    'approximate',
    'Smart tag or custom XML wrapper: its content is kept',
  ],
  'table-style': [
    'approximate',
    'Table style: its borders are applied, its conditional formatting (first row, banding) is not',
  ],
  equation: ['approximate', 'Equation: converted from Office Math to LaTeX'],
  field: [
    'approximate',
    'Field: its last calculated text is kept, the field is not',
  ],
  'vml-text-box': ['approximate', 'Legacy text box: imported as a text box'],
  'art-border': ['approximate', 'Decorative border: drawn as a single line'],
  symbol: ['approximate', 'Symbol-font character: kept as its character code'],
  chart: ['rasterize', 'Chart'],
  smartart: ['rasterize', 'SmartArt diagram'],
  wordart: ['rasterize', 'WordArt'],
  'ole-object': ['rasterize', 'Embedded (OLE) object'],
  'drawing-group': ['rasterize', 'Grouped drawing'],
  'drawing-shape': ['rasterize', 'Drawn shape'],
  'vml-shape': ['rasterize', 'Legacy (VML) shape'],
  'drawing-canvas': ['rasterize', 'Drawing canvas'],
  ink: ['rasterize', 'Ink'],
  'form-field': ['drop', 'Form field'],
  'linked-image': [
    'drop',
    'Linked image: its file is outside the document and is never fetched',
  ],
  'external-content': [
    'drop',
    'Content linked from outside the document, which is never fetched',
  ],
  'activex-control': ['drop', 'ActiveX control'],
  'unsupported-image': ['drop', 'Image in a format the generator cannot embed'],
  'embedded-font': [
    'drop',
    'Embedded font face: not carried over, so its text falls back to another font',
  ],
  'unknown-element': ['drop', 'Element the importer does not know'],

  // IR constructs the authoring schema has no prop for.
  'contained-break': [
    'drop',
    'Page or column break inside a text box, header or footer',
  ],
  'paragraph-border': [
    'drop',
    'Paragraph border the component has no prop for',
  ],
  'paragraph-shading': ['drop', 'Paragraph shading'],
  'table-cell-merge': [
    'approximate',
    'Merged table cells: the content is kept in the first cell, the merge is not',
  ],
  'nested-table': [
    'approximate',
    'Table inside a table cell: its text is kept as paragraphs',
  ],
  'table-cell-blocks': [
    'approximate',
    'Several paragraphs beside a picture in one table cell: joined with line breaks',
  ],
  'table-layout': [
    'approximate',
    'Table layout detail (floating, row height, cell text direction)',
  ],
  'text-frame': [
    'approximate',
    'Text frame: imported as a paragraph in the text flow',
  ],
  'section-layout': [
    'approximate',
    'Section layout detail (page numbering, page borders, section start)',
  ],
  'header-variant': [
    'approximate',
    'Even-page header or footer: the default one is used',
  ],
  'run-formatting': [
    'approximate',
    'Run formatting the inline syntax has no key for',
  ],
  'paragraph-formatting': [
    'approximate',
    'Paragraph formatting the component has no prop for',
  ],
  'list-numbering': ['approximate', 'List numbering detail'],
  'tracked-change': [
    'approximate',
    'Tracked change: kept as a revision, without the formatting inside it',
  ],
  comment: ['approximate', 'Comment: attached to its paragraph'],
  bookmark: ['drop', 'Bookmark with nothing pointing at it'],
  'floating-shape': ['approximate', 'Floating text box position'],
  'inline-object': [
    'approximate',
    'Picture or text box inside a line of text: placed after the paragraph',
  ],
  'note-placement': [
    'drop',
    'Footnote or endnote outside a paragraph or list, where notes cannot be authored',
  ],
  'toc-options': ['approximate', 'Table of contents option'],
} as const satisfies Record<string, readonly [ImportOutcome, string]>;

export type ImportConstruct = keyof typeof DECISIONS;

/** One thing that was not carried over exactly, and where. */
export interface ImportFinding {
  construct: ImportConstruct;
  /** What was done; `rasterize` falls back to `drop` when no picture exists. */
  outcome: ImportOutcome;
  /** What the construct is, in words. */
  label: string;
  /**
   * Where it was: a part path with an IR path while parsing
   * (`word/document.xml sections[0].children[3]`), a JSON pointer into the
   * produced document while decompiling.
   */
  where: string;
  detail?: string;
}

/** The decision for one construct. The only function that makes one. */
export function decideImport(construct: ImportConstruct): ImportOutcome {
  return DECISIONS[construct][0];
}

export class ImportFindings {
  readonly list: ImportFinding[] = [];

  /**
   * Record a construct and return what to do with it.
   *
   * `fallbackAvailable: false` turns a `rasterize` into a `drop`: there is no
   * picture in the file to stand in.
   */
  record(
    construct: ImportConstruct,
    where: string,
    options: { detail?: string; fallbackAvailable?: boolean } = {}
  ): ImportOutcome {
    let outcome = decideImport(construct);
    let detail = options.detail;
    if (outcome === 'rasterize' && options.fallbackAvailable === false) {
      outcome = 'drop';
      detail = [detail, 'the file carries no fallback picture for it']
        .filter(Boolean)
        .join('; ');
    }
    this.list.push({
      construct,
      outcome,
      label: DECISIONS[construct][1],
      where,
      ...(detail ? { detail } : {}),
    });
    return outcome;
  }
}
