/**
 * DocxIR → authoring JSON.
 *
 * This is where the heuristics live. The parser said what the document is in
 * Office terms; this says how an author would have written it: which
 * paragraphs are headings, which runs of numbered paragraphs are one list,
 * what a row of cells is as a column-major table.
 *
 * Two style resolvers drive every decision. `source` is what the imported
 * document's styles give a paragraph; `generated` is what the derived theme
 * will give the same paragraph when the JSON is generated again. A prop is
 * written exactly when the two disagree, so the JSON carries the difference
 * from its style and nothing else, and a theme that was derived imperfectly
 * costs readability rather than fidelity.
 *
 * Whatever the authoring schema has no prop for goes through the same
 * decision point the parser uses (`ImportFindings`).
 */

import type {
  DocxIR,
  DocxIrBlock,
  DocxIrChartTextFont,
  DocxIrBorder,
  DocxIrBorders,
  DocxIrIndent,
  DocxIrFloating,
  DocxIrImageRun,
  DocxIrInline,
  DocxIrNumberingLevel,
  DocxIrParagraph,
  DocxIrParagraphFormatting,
  DocxIrRunFormatting,
  DocxIrSection,
  DocxIrShapeRun,
  DocxIrTable,
  DocxIrTableFloating,
  DocxIrTableCell,
  DocxIrTableOfContents,
} from '../ir/types';
import { containsCrossReference, containsSpan } from '../ir/inline';
import type { ImportConstruct, ImportFindings } from './findings';
import {
  commonRunFormatting,
  crossReferenceFor,
  escapeInline,
  writeInline,
  type CrossReferenceField,
  type InlineObject,
  type InlineWriterContext,
} from './inlineText';
import { plainText } from './parser';
import {
  isOn,
  mergeParagraphFormatting,
  sameRunValue,
  type RunKey,
  type StyleResolver,
} from './styles';
import {
  lineSpacingProp,
  pageMargins,
  pageSize,
  type DerivedTheme,
  themeBorders,
  type StyleTarget,
} from './theme';

/** A component of the produced document. */
export interface ImportedNode {
  name: string;
  id?: string;
  props: Record<string, any>;
  children?: ImportedNode[];
}

/**
 * Which IR block a produced node came from: the bridge the corrections
 * workflow walks from an edit in a `.docx` back to a node of the JSON.
 */
export interface BlockOrigin {
  /** JSON pointer of the node in the produced document. */
  pointer: string;
  /** The prop (or pointer below the node) that holds the block's text. */
  textPointer: string;
  /** Ids of the IR blocks the text was read from, in order. */
  irIds: string[];
}

/**
 * A private-use character no string of the file holds, to bracket a
 * cross-reference's stand-in with: a literal one in the source text can then
 * never be read as a stand-in.
 */
function unusedPrivateUseCharacter(ir: DocxIR): string {
  const used = new Set<number>();
  const seen = new Set<object>();
  const visit = (value: unknown): void => {
    if (typeof value === 'string') {
      for (const match of value.matchAll(/[\uE000-\uF8FF]/g)) {
        used.add(match[0].charCodeAt(0));
      }
      return;
    }
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return;
    seen.add(value);
    for (const entry of Array.isArray(value) ? value : Object.values(value)) {
      visit(entry);
    }
  };
  visit(ir);
  for (let code = 0xe000; code <= 0xf8ff; code += 1) {
    if (!used.has(code)) return String.fromCharCode(code);
  }
  // Every private-use character in use: none is left to tell apart.
  return '\uE000';
}

const points = (twips: number): number => Math.round(twips * 5) / 100;
const pixels = (emu: number): number => Math.round((emu / 9525) * 100) / 100;
const emuToTwips = (emu: number): number => Math.round(emu / 635);
const hexProp = (hex: string): string => `#${hex.toUpperCase()}`;

/** The bookmark the generator puts around an authored section. */
const SECTION_BOOKMARK = /^_Section_\d+$/;

/** The table a one-cell wrapper table holds, with nothing else beside it. */
function wrappedTable(table: DocxIrTable): DocxIrTable | undefined {
  if (table.rows.length !== 1 || table.rows[0].cells.length !== 1) return;
  const content = table.rows[0].cells[0].children.filter(
    (block) =>
      !(
        block.kind === 'paragraph' &&
        block.children.every(
          (node) =>
            node.kind === 'bookmarkStart' ||
            node.kind === 'bookmarkEnd' ||
            (node.kind === 'text' && !node.text.trim())
        )
      )
  );
  return content.length === 1 && content[0].kind === 'table'
    ? content[0]
    : undefined;
}

/**
 * What a one-cell wrapper table adds around what it holds, as a `text-box`
 * style: padding past Word's default cell margins, a fill, drawn borders.
 * `undefined` when it adds nothing, so the table inside can take its place.
 */
function wrapperBox(table: DocxIrTable): Record<string, any> | undefined {
  const cell = table.rows[0].cells[0];
  const margins = cell.margins ?? table.cellMargins;
  const sides = ['top', 'right', 'bottom', 'left'] as const;
  const marginOf = (side: (typeof sides)[number]): number =>
    margins?.[`${side}Twips`] ??
    (side === 'left' || side === 'right' ? 108 : 0);
  const padded = sides.some(
    (side) => marginOf(side) !== (side === 'left' || side === 'right' ? 108 : 0)
  );
  const borders = { ...table.borders, ...cell.borders };
  const drawnSides = sides.filter((side) => drawn(borders[side]));
  const fill = cell.shading?.fill.hex;
  if (!padded && drawnSides.length === 0 && !fill) return undefined;
  const style: Record<string, any> = {
    padding: Object.fromEntries(
      sides.map((side) => [side, points(marginOf(side))])
    ),
  };
  if (drawnSides.length > 0) {
    style.border = Object.fromEntries(
      sides.map((side) => {
        const border = drawn(borders[side]);
        return [
          side,
          border
            ? {
                style: border.style === 'double' ? 'double' : 'solid',
                width: (border.sizeEighthPoints ?? 4) / 8,
                color: hexProp(border.color?.hex ?? '000000'),
              }
            : { style: 'none' },
        ];
      })
    );
  }
  if (fill && fill !== 'auto') style.shading = { fill: hexProp(fill) };
  return style;
}

/**
 * A floating table's position as the `table` component states it. Word
 * anchors a table to the margin, the page or the text around it; the text
 * becomes the column across and the paragraph down.
 */
function tableFloating(floating: DocxIrTableFloating): Record<string, any> {
  const relative = (anchor: string | undefined, text: string) =>
    anchor === 'margin' || anchor === 'page'
      ? anchor
      : anchor === 'text'
        ? text
        : undefined;
  const axis = (
    anchor: string | undefined,
    text: string,
    offset: number | undefined,
    align: string | undefined,
    aligns: readonly string[]
  ): Record<string, any> | undefined => {
    const out: Record<string, any> = {};
    const from = relative(anchor, text);
    if (from) out.relative = from;
    if (offset !== undefined) out.offset = offset;
    else if (align && aligns.includes(align)) out.align = align;
    return Object.keys(out).length > 0 ? out : undefined;
  };
  const horizontal = axis(
    floating.horizontalAnchor,
    'column',
    floating.absoluteHorizontalPositionTwips,
    floating.relativeHorizontalPosition,
    ['left', 'center', 'right', 'inside', 'outside']
  );
  const vertical = axis(
    floating.verticalAnchor,
    'paragraph',
    floating.absoluteVerticalPositionTwips,
    floating.relativeVerticalPosition,
    ['top', 'center', 'bottom', 'inside', 'outside']
  );
  const margins = {
    ...(floating.topFromTextTwips !== undefined
      ? { top: floating.topFromTextTwips }
      : {}),
    ...(floating.bottomFromTextTwips !== undefined
      ? { bottom: floating.bottomFromTextTwips }
      : {}),
    ...(floating.leftFromTextTwips !== undefined
      ? { left: floating.leftFromTextTwips }
      : {}),
    ...(floating.rightFromTextTwips !== undefined
      ? { right: floating.rightFromTextTwips }
      : {}),
  };
  return {
    ...(horizontal ? { horizontalPosition: horizontal } : {}),
    ...(vertical ? { verticalPosition: vertical } : {}),
    ...(Object.keys(margins).length > 0
      ? { wrap: { type: 'square', margins } }
      : {}),
    ...(floating.overlap === 'never' ? { allowOverlap: false } : {}),
  };
}

/** The font keys a table cell's schema accepts (colour is a cell prop). */
const CELL_FONT_KEYS = new Set([
  'family',
  'size',
  'bold',
  'italic',
  'underline',
  'case',
  'characterSpacing',
  'scale',
  'lineSpacing',
]);
/** What a table cell loses for each font key it cannot state. */
const CELL_FONT_LOSS: Record<string, string> = {
  characterSpacing: 'letter spacing in a table cell',
  case: 'capitals in a table cell',
  scale: 'character scale in a table cell',
};

const IMAGE_MEDIA_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/bmp',
  'image/webp',
]);

/** Bullets that symbol fonts draw from the private use area. */
const SYMBOL_BULLETS: Record<string, string> = {
  '\uF0B7': '•',
  '\uF0A7': '▪',
  '\uF0D8': '➢',
  '\uF0FC': '✓',
  '\uF0A8': '◆',
  '\uF076': '❖',
  '\u00B7': '•',
  '\u00A7': '▪',
};

function alignmentProp(
  alignment: DocxIrParagraphFormatting['alignment']
): 'left' | 'center' | 'right' | 'justify' {
  if (alignment === 'center') return 'center';
  if (alignment === 'right' || alignment === 'end') return 'right';
  if (alignment === 'justified') return 'justify';
  return 'left';
}

/** The visible text of inline nodes as a tracked-change segment has it. */
function literalText(nodes: readonly DocxIrInline[]): string {
  let out = '';
  for (const node of nodes) {
    if (node.kind === 'text') out += node.text;
    else if (node.kind === 'tab') out += '\t';
    else if (node.kind === 'lineBreak') out += '\n';
    else if (node.kind === 'field') out += node.cachedText ?? '';
    else if (node.kind === 'hyperlink') out += literalText(node.children);
  }
  return out;
}

/**
 * A paragraph's insertions and deletions as `revision` segments, or nothing
 * when it has none.
 */
function revisionOf(
  nodes: readonly DocxIrInline[]
): Record<string, any> | undefined {
  const segments: Array<{ type: string; text: string }> = [];
  let author: string | undefined;
  let date: string | undefined;
  let tracked = false;
  const add = (type: string, text: string): void => {
    if (!text) return;
    const last = segments[segments.length - 1];
    if (last?.type === type) last.text += text;
    else segments.push({ type, text });
  };
  for (const node of nodes) {
    if (node.kind === 'revision') {
      tracked = true;
      author ??= node.author || undefined;
      date ??= node.date;
      add(node.type, literalText(node.children));
    } else add('equal', literalText([node]));
  }
  if (!tracked || segments.length === 0) return undefined;
  return { ...(author ? { author } : {}), ...(date ? { date } : {}), segments };
}

const DIVIDER_STYLES: Record<string, string> = {
  single: 'solid',
  thick: 'solid',
  dashed: 'dashed',
  dashSmallGap: 'dashed',
  dotted: 'dotted',
  double: 'double',
};

/**
 * An empty paragraph with nothing but a rule under it is a `divider`: the
 * rule's width and position are the paragraph's indents.
 */
/** A border side that is drawn: present, and not `none`. */
function drawn(border: DocxIrBorder | undefined): DocxIrBorder | undefined {
  return border && border.style !== 'none' && border.style !== 'nil'
    ? border
    : undefined;
}

/** Borders in a form two can be compared by: drawn sides only, in order. */
function bordersKey(borders: DocxIrBorders | undefined): string {
  return JSON.stringify(
    (
      [
        'top',
        'bottom',
        'left',
        'right',
        'between',
        'insideHorizontal',
        'insideVertical',
      ] as const
    ).map((side) => {
      const border = drawn(borders?.[side]);
      return border
        ? [
            border.style,
            border.sizeEighthPoints ?? 4,
            (border.color?.hex ?? '000000').toUpperCase(),
            border.spacePoints ?? 0,
          ]
        : null;
    })
  );
}

const NO_SIDE: DocxIrBorder = {
  style: 'none',
  sizeEighthPoints: 0,
  color: { hex: '000000' },
};

/**
 * How tall a line set in `sizePoints` is under `spacing`, in points: the
 * stated height of an exact line, otherwise at least the font's natural line
 * (about 1.2 times its size, as Office fonts are drawn) times the multiple.
 */
function lineHeightPoints(
  sizePoints: number,
  spacing: DocxIrParagraphFormatting['spacing']
): number {
  const natural = sizePoints * 1.2;
  if (spacing?.lineTwips === undefined) return natural;
  if (spacing.lineRule === 'exact') return spacing.lineTwips / 20;
  if (spacing.lineRule === 'atLeast') {
    return Math.max(natural, spacing.lineTwips / 20);
  }
  return natural * (spacing.lineTwips / 240);
}

/** The tallest empty line a `divider`, drawn on a hairline, stands in for. */
const DIVIDER_LINE_POINTS = 2;

/**
 * An empty paragraph that only draws a bottom border, as a `divider`.
 *
 * A divider is drawn on a hairline, so it stands in only for a paragraph
 * whose empty line is one too (`markPoints` is its mark's size). A paragraph
 * with a line of real height keeps it, as an empty paragraph with its
 * border: as a divider, everything after it moved up by that line.
 */
function dividerOf(
  truth: DocxIrParagraphFormatting,
  measureTwips: number,
  markPoints: number
): ImportedNode | undefined {
  if (lineHeightPoints(markPoints, truth.spacing) > DIVIDER_LINE_POINTS) {
    return undefined;
  }
  const borders = truth.borders;
  const rule = drawn(borders?.bottom);
  if (
    !rule ||
    drawn(borders?.top) ||
    drawn(borders?.left) ||
    drawn(borders?.right)
  )
    return undefined;
  const style = DIVIDER_STYLES[rule.style];
  if (!style) return undefined;
  const thickness = (rule.sizeEighthPoints ?? 4) / 8;
  if (thickness < 0.25 || thickness > 12) return undefined;
  const left = truth.indent?.leftTwips ?? 0;
  const right = truth.indent?.rightTwips ?? 0;
  const props: Record<string, any> = {
    thickness,
    color: hexProp(rule.color?.hex ?? '000000'),
    style,
    spacing: {
      before: points(truth.spacing?.beforeTwips ?? 0),
      after: points(truth.spacing?.afterTwips ?? 0),
    },
  };
  if (left > 0 || right > 0) {
    props.width = points(Math.max(20, measureTwips - left - right));
    props.alignment =
      left > 0 && right > 0 ? 'center' : left > 0 ? 'right' : 'left';
  }
  return { name: 'divider', props };
}

/** A chart's `font`, from the text style it states. */
function chartFontProp(stated: Partial<DocxIrChartTextFont>): {
  font?: Record<string, unknown>;
} {
  const font: Record<string, unknown> = {
    ...(stated.fontFamily ? { family: stated.fontFamily } : {}),
    ...(stated.fontSize ? { size: stated.fontSize } : {}),
    ...(stated.bold ? { bold: true } : {}),
    ...(stated.color ? { color: hexProp(stated.color) } : {}),
  };
  return Object.keys(font).length > 0 ? { font } : {};
}

/** The ids of the section bookmarks that start (or end) among some blocks. */
function sectionBookmarkIds(
  blocks: readonly DocxIrBlock[],
  kind: 'bookmarkStart' | 'bookmarkEnd',
  among?: ReadonlySet<number>
): Set<number> {
  const ids = new Set<number>();
  for (const block of blocks) {
    if (block.kind !== 'paragraph') continue;
    for (const node of block.children) {
      if (node.kind !== kind) continue;
      if (node.kind === 'bookmarkStart' && SECTION_BOOKMARK.test(node.name)) {
        ids.add(node.id);
      } else if (node.kind === 'bookmarkEnd' && among?.has(node.id)) {
        ids.add(node.id);
      }
    }
  }
  return ids;
}

/** A section's column layout as the props of a `columns` component. */
function columnsProps(
  columns: NonNullable<DocxIrSection['properties']['columns']>
): Record<string, any> {
  const widths = columns.widths ?? [];
  // One gap stands for all only when every gap is the same; the last
  // column's space is after the last column, where nothing follows.
  const gaps = widths.slice(0, -1).map((entry) => entry.spaceTwips ?? 0);
  const even =
    widths.length === 0 ||
    (widths.every((entry) => entry.widthTwips === widths[0].widthTwips) &&
      gaps.every((gap) => gap === gaps[0]));
  if (!even) {
    return {
      columns: widths.map((entry) => ({
        width: points(entry.widthTwips),
        ...(entry.spaceTwips ? { gap: points(entry.spaceTwips) } : {}),
      })),
    };
  }
  // The gap between columns of equal width is written on each column.
  const gap = widths[0]?.spaceTwips ?? columns.spaceTwips;
  return {
    columns: columns.count,
    ...(gap !== undefined ? { gap: points(gap) } : {}),
  };
}

interface ParagraphText {
  text: string;
  /** `font`, `language` and `noProof`, when the runs agree on them. */
  props: Record<string, any>;
  objects: InlineObject[];
  /** A page or column break before this paragraph's text. */
  breakBefore?: 'page' | 'column';
  /** A break after the text: it belongs to whatever comes next. */
  breakAfter?: 'page' | 'column';
  bookmarks: string[];
  commentIds: number[];
  footnotes: Array<{ id: string; text: string }>;
  endnotes: Array<{ id: string; text: string }>;
  /** The paragraph's tracked changes, in the authoring shape. */
  revision?: Record<string, any>;
}

interface TextOptions {
  where: string;
  links: boolean;
  math: boolean;
  /** Whether the component that will hold the text can declare notes. */
  notes: boolean;
  /** Whether the component takes `language` and `noProof` props. */
  language?: boolean;
  /**
   * Keys to state on the component whatever the style says, because the
   * generator fills them in itself where they are missing: a table cell's.
   */
  always?: readonly RunKey[];
}

export class Decompiler {
  readonly origins: BlockOrigin[] = [];
  /** Theme styles made for paragraphs with borders of their own, by border. */
  private readonly borderedStyles = new Map<string, string>();
  /** Bookmarks an internal link points at: worth keeping as ids. */
  private readonly linkTargets = new Set<string>();
  /** The marker each note of the file is written under. */
  private readonly noteMarkers = new Map<string, string>();
  /**
   * Cross-references met so far. Whether one can be written as `[@id]` is
   * only known once its target has been written, and the target may come
   * later, so the text carries a stand-in until the whole document is there.
   */
  /** Brackets a cross-reference's stand-in, see `unusedPrivateUseCharacter`. */
  private readonly referenceMark: string;
  private readonly references: Array<{
    reference: CrossReferenceField;
    cachedText: string;
    where: string;
  }> = [];
  private pendingBreak: 'page' | 'column' | undefined;
  /** Width of the text area of the section being written. */
  private measureTwips = 9026;

  constructor(
    private readonly ir: DocxIR,
    private readonly source: StyleResolver,
    private readonly generated: StyleResolver,
    private readonly derived: DerivedTheme,
    private readonly findings: ImportFindings
  ) {
    this.referenceMark = unusedPrivateUseCharacter(ir);
    const collect = (nodes: readonly DocxIrInline[]): void => {
      for (const node of nodes) {
        if (node.kind === 'hyperlink') {
          if (node.target.kind === 'bookmark') {
            this.linkTargets.add(node.target.anchor);
          }
          collect(node.children);
        } else if (node.kind === 'field') {
          const reference = crossReferenceFor(node.instruction);
          if (reference) this.linkTargets.add(reference.id);
        } else if (node.kind === 'revision') collect(node.children);
        // A text box's paragraphs are written too, and may hold a REF.
        else if (node.kind === 'shape') blocks(node.children);
      }
    };
    const blocks = (list: readonly DocxIrBlock[]): void => {
      for (const block of list) {
        if (block.kind === 'paragraph') collect(block.children);
        else if (block.kind === 'table') {
          for (const row of block.rows) {
            for (const cell of row.cells) blocks(cell.children);
          }
        }
      }
    };
    for (const section of ir.sections) {
      blocks(section.children);
      // Only the default header and footer are written (see `chrome`).
      if (section.headers?.default) blocks(section.headers.default.children);
      if (section.footers?.default) blocks(section.footers.default.children);
    }
  }

  private lose(
    construct: ImportConstruct,
    where: string,
    detail?: string
  ): void {
    this.findings.record(construct, where, detail ? { detail } : {});
  }

  /* ---------------------------------------------------------------- *
   * Document and sections
   * ---------------------------------------------------------------- */

  document(): ImportedNode {
    const { ir } = this;
    const metadata: Record<string, string> = {};
    if (ir.metadata.title) metadata.title = ir.metadata.title;
    if (ir.metadata.description) metadata.description = ir.metadata.description;
    if (ir.metadata.author) metadata.author = ir.metadata.author;
    const themePage = ir.sections[0]?.properties.page;
    let hadHeader = false;
    let hadFooter = false;

    const children: ImportedNode[] = [];
    // Where the authored section that opens in each layout section closes.
    const groupEnd = ir.sections.map((section, index) => {
      const opened = sectionBookmarkIds(section.children, 'bookmarkStart');
      if (opened.size === 0) return index;
      for (let at = index; at < ir.sections.length; at += 1) {
        const closed = sectionBookmarkIds(
          ir.sections[at].children,
          'bookmarkEnd',
          opened
        );
        if (closed.size > 0) return at;
      }
      return index;
    });
    let skipUntil = -1;

    ir.sections.forEach((section, index) => {
      if (index <= skipUntil) return;
      const pointer = `/children/${children.length}`;
      const props: Record<string, any> = {};
      const page = section.properties.page;
      if (
        themePage &&
        JSON.stringify([pageSize(page), pageMargins(page)]) !==
          JSON.stringify([pageSize(themePage), pageMargins(themePage)])
      ) {
        props.page = { size: pageSize(page), margins: pageMargins(page) };
      }
      const chrome = (
        kind: 'header' | 'footer',
        set: DocxIrSection['headers'],
        had: boolean
      ): boolean => {
        if (set?.even) {
          this.lose('header-variant', `${pointer}/props/${kind}`);
        }
        // A different first page shows its own, or nothing when it has none
        // (Word's titlePg); without titlePg a first-page part is never shown.
        if (section.properties.titlePage) {
          const key = kind === 'header' ? 'firstPageHeader' : 'firstPageFooter';
          const blocks = set?.first
            ? this.blocks(
                set.first.children,
                `${pointer}/props/${key}`,
                'chrome'
              )
            : [];
          // Word needs a paragraph in an empty part; nothing else is in it.
          props[key] = blocks.every(
            (block) =>
              block.name === 'paragraph' &&
              !block.props?.text &&
              Object.keys(block.props ?? {}).every((prop) =>
                ['text', 'language', 'themeStyle'].includes(prop)
              )
          )
            ? []
            : blocks;
        }
        if (set?.default) {
          props[kind] = this.blocks(
            set.default.children,
            `${pointer}/props/${kind}`,
            'chrome'
          );
          return true;
        }
        // No reference of its own: Word carries the previous section's over.
        if (had && index > 0) props[kind] = 'linkToPrevious';
        return had;
      };
      hadHeader = chrome('header', section.headers, hadHeader);
      hadFooter = chrome('footer', section.footers, hadFooter);
      const continuous = index > 0 && section.properties.type === 'continuous';
      if (section.properties.pageNumbers || section.properties.borders) {
        this.lose('section-layout', pointer);
      }

      // The generator wraps a component written straight under the root in a
      // section of its own, with no section bookmark. A section that came
      // from one is written back the same way, so it generates the same.
      const authoredAsSection = section.children.some(
        (block) =>
          block.kind === 'paragraph' &&
          block.children.some(
            (node) =>
              node.kind === 'bookmarkStart' && SECTION_BOOKMARK.test(node.name)
          )
      );
      const columns = section.properties.columns;
      this.pendingBreak = undefined;
      this.measureTwips = Math.max(
        1,
        page.widthTwips - page.margins.leftTwips - page.margins.rightTwips
      );
      if (
        !authoredAsSection &&
        Object.keys(props).length === 0 &&
        (index === 0 || continuous) &&
        groupEnd[index] === index &&
        section.children.length === 1 &&
        !(columns && columns.count > 1)
      ) {
        const start = this.origins.length;
        const found = this.findings.list.length;
        const lone = this.blocks(
          section.children,
          `${pointer}/children`,
          'flow'
        );
        if (lone.length === 1) {
          // One level up: the node sits where its section would have.
          const prefix = `${pointer}/children/0`;
          for (const origin of this.origins.slice(start)) {
            origin.pointer = pointer + origin.pointer.slice(prefix.length);
            origin.textPointer =
              pointer + origin.textPointer.slice(prefix.length);
          }
          children.push(lone[0]);
          return;
        }
        this.origins.length = start;
        this.findings.list.length = found;
        this.pendingBreak = undefined;
      }
      if (continuous) props.pageBreak = false;
      // One authored section is generated as several layout sections when
      // its column layout changes part-way: every layout section up to the
      // one that closes the section's bookmark is the same authored section.
      const content: ImportedNode[] = [];
      for (let part = index; part <= groupEnd[index]; part += 1) {
        const layout = ir.sections[part];
        const layoutColumns = layout.properties.columns;
        // A layout section that starts a page inside an authored section is
        // a page break someone asked for on the component that starts it.
        if (part > index && layout.properties.type !== 'continuous') {
          this.pendingBreak = 'page';
        }
        if (layoutColumns && layoutColumns.count > 1) {
          // A top-level `columns` is what a column layout is authored as.
          const slot = content.length;
          content.push({
            name: 'columns',
            props: columnsProps(layoutColumns),
            children: this.blocks(
              layout.children,
              `${pointer}/children/${slot}/children`,
              'flow'
            ),
          });
        } else {
          content.push(
            ...this.blocks(
              layout.children,
              `${pointer}/children`,
              'flow',
              content.length
            )
          );
        }
      }
      skipUntil = groupEnd[index];
      children.push({ name: 'section', props, children: content });
    });

    return this.settleReferences({
      name: 'docx',
      props: {
        theme: this.derived.theme.name,
        ...(ir.settings.language ? { language: ir.settings.language } : {}),
        // An older mode lays lines, tables and spacing out differently.
        ...(ir.settings.compatibilityMode !== undefined &&
        ir.settings.compatibilityMode !== 15
          ? { compatibilityMode: ir.settings.compatibilityMode }
          : {}),
        ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
      },
      children,
    });
  }

  /**
   * Replace every cross-reference stand-in with `[@id:format]`, or with the
   * field's last calculated text where the token would not resolve: when no
   * heading or list item of the result declares the id, and inside tracked
   * text, which is generated literally.
   */
  private settleReferences(root: ImportedNode): ImportedNode {
    if (this.references.length === 0) return root;
    const declared = new Set<string>();
    const declare = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(declare);
      else if (value && typeof value === 'object') {
        const node = value as Record<string, any>;
        if (node.name === 'heading' && typeof node.id === 'string') {
          declared.add(node.id);
        }
        if (node.name === 'list' && Array.isArray(node.props?.items)) {
          for (const item of node.props.items) {
            if (typeof item?.id === 'string') declared.add(item.id);
          }
        }
        Object.values(node).forEach(declare);
      }
    };
    declare(root);

    const mark = this.referenceMark;
    const pattern = new RegExp(`${mark}(\\d+)${mark}`, 'g');
    const settle = (value: unknown, literal: boolean): unknown => {
      if (typeof value === 'string') {
        return value.replace(pattern, (mark: string, index: string) => {
          const met = this.references[+index];
          if (!met) return mark;
          const { reference, cachedText, where } = met;
          if (!literal && declared.has(reference.id)) {
            return reference.format === 'relative'
              ? `[@${reference.id}]`
              : `[@${reference.id}:${reference.format}]`;
          }
          this.lose('field', where, 'REF');
          return escapeInline(cachedText);
        });
      }
      if (Array.isArray(value)) {
        return value.map((entry) => settle(entry, literal));
      }
      if (value && typeof value === 'object') {
        const tracked = literal || 'revision' in value;
        return Object.fromEntries(
          Object.entries(value).map(([key, entry]) => [
            key,
            settle(entry, tracked),
          ])
        );
      }
      return value;
    };
    return settle(root, false) as ImportedNode;
  }

  /* ---------------------------------------------------------------- *
   * Blocks
   * ---------------------------------------------------------------- */

  private blocks(
    blocks: readonly DocxIrBlock[],
    pointer: string,
    context: 'flow' | 'chrome' | 'box',
    /** Index the first node will have in the container it is going into. */
    start = 0
  ): ImportedNode[] {
    blocks = this.contextualSpacing(this.groupBorders(blocks));
    const out: ImportedNode[] = [];
    const at = (): string => `${pointer}/${start + out.length}`;
    // A break belongs to the container it is in. A text box or a header has
    // no page or column of its own to end, so a break in one is recorded as
    // lost rather than handed to the flow the container sits in.
    const outer = this.pendingBreak;
    if (context !== 'flow') this.pendingBreak = undefined;
    const settleForeign = (where: string): void => {
      if (context === 'flow' || !this.pendingBreak) return;
      this.lose(
        'contained-break',
        where,
        `${this.pendingBreak} break inside a ${
          context === 'box' ? 'text box' : 'header or footer'
        }`
      );
      this.pendingBreak = undefined;
    };
    /** Whether a block of this container owes the pending break. */
    let owned = false;
    /** Origins recorded since the block being converted started. */
    let mark = this.origins.length;
    /** Put a break owed by an earlier block in its own empty paragraph. */
    const placeholder = (): void => {
      if (!this.pendingBreak || context !== 'flow') return;
      const prop = this.pendingBreak === 'page' ? 'pageBreak' : 'columnBreak';
      out.push({ name: 'paragraph', props: { text: '', [prop]: true } });
      this.pendingBreak = undefined;
    };
    /** Apply a break owed by an earlier block to the node about to go in. */
    const push = (node: ImportedNode): void => {
      if (this.pendingBreak && context === 'flow') {
        if (node.name === 'paragraph' || node.name === 'heading') {
          node.props[
            this.pendingBreak === 'page' ? 'pageBreak' : 'columnBreak'
          ] = true;
          this.pendingBreak = undefined;
        } else {
          // The placeholder takes the slot the node was converted for: the
          // node and every one after it from the same block move down one.
          const slot = start + out.length;
          const shift = (value: string): string => {
            if (!value.startsWith(`${pointer}/`)) return value;
            const rest = value.slice(pointer.length + 1);
            const match = /^(\d+)(.*)$/s.exec(rest);
            if (!match || +match[1] < slot) return value;
            return `${pointer}/${+match[1] + 1}${match[2]}`;
          };
          for (const origin of this.origins.slice(mark)) {
            origin.pointer = shift(origin.pointer);
            origin.textPointer = shift(origin.textPointer);
          }
          placeholder();
        }
      }
      out.push(node);
    };

    const sectionBookmarkIds = new Set<number>();
    for (const block of blocks) {
      if (block.kind !== 'paragraph') continue;
      for (const node of block.children) {
        if (node.kind === 'bookmarkStart' && SECTION_BOOKMARK.test(node.name)) {
          sectionBookmarkIds.add(node.id);
        }
      }
    }
    /** A paragraph the generator adds only to carry a section's bookmark. */
    const carriesOnlySectionBookmark = (block: DocxIrBlock): boolean =>
      block.kind === 'paragraph' &&
      block.children.length > 0 &&
      block.formatting?.spacing?.lineRule === 'exact' &&
      // The generator's is one point tall with no space around it; a taller
      // one is the author's spacer that the bookmark happens to sit on.
      (block.formatting.spacing.lineTwips ?? 0) <= 20 &&
      !block.formatting.spacing.beforeTwips &&
      !block.formatting.spacing.afterTwips &&
      block.children.every(
        (node) =>
          (node.kind === 'bookmarkStart' && SECTION_BOOKMARK.test(node.name)) ||
          (node.kind === 'bookmarkEnd' && sectionBookmarkIds.has(node.id))
      );

    for (let index = 0; index < blocks.length; index += 1) {
      const block = blocks[index];
      mark = this.origins.length;
      if (carriesOnlySectionBookmark(block)) continue;
      if (block.kind === 'table') {
        // A table is never the node a break can sit on: its slot comes after
        // the break's own paragraph.
        placeholder();
        push(this.table(block, at()));
        continue;
      }
      if (block.kind === 'toc') {
        // The paragraph just above that repeats the field's alias is the
        // title the generator writes for a `toc`: it is the toc's own prop.
        const previous = out[out.length - 1];
        let title: string | undefined;
        if (
          block.alias &&
          previous?.name === 'paragraph' &&
          previous.props.text === escapeInline(block.alias)
        ) {
          out.pop();
          title = block.alias;
        }
        const node = this.toc(block, at());
        if (title !== undefined) node.props.title = title;
        if (previous?.props.pageBreak && title !== undefined) {
          node.props.pageBreak = true;
        }
        push(node);
        continue;
      }
      const target = this.derived.styleTarget(block.styleId);

      // A run of paragraphs on one numbering definition is one list.
      if (
        block.numbering &&
        !block.numbering.none &&
        target.kind !== 'heading'
      ) {
        const reference = block.numbering.reference;
        const items: DocxIrParagraph[] = [];
        while (index < blocks.length) {
          const next = blocks[index];
          if (
            next.kind !== 'paragraph' ||
            !next.numbering ||
            next.numbering.none ||
            next.numbering.reference !== reference ||
            this.derived.styleTarget(next.styleId).kind === 'heading'
          ) {
            break;
          }
          items.push(next);
          index += 1;
        }
        index -= 1;
        placeholder();
        const where = at();
        const list = this.list(items, reference, where);
        for (const node of list.nodes) push(node);
        // A break inside the list takes effect after it, not before.
        if (list.breakAfter) {
          this.pendingBreak = list.breakAfter;
          owned = true;
        }
        settleForeign(where);
        continue;
      }

      const where = at();
      const paragraph = this.paragraph(block, target, where, context);
      for (const node of paragraph.nodes) push(node);
      // A break the paragraph ends with starts the block after it.
      if (paragraph.breakAfter) {
        this.pendingBreak = paragraph.breakAfter;
        owned = true;
      }
      settleForeign(where);
    }
    if (context !== 'flow') {
      this.pendingBreak = outer;
      return out;
    }
    // A break with nothing after it in this container still ends the page.
    // One handed in by the caller, such as a layout section's, only goes
    // on a node of this container: on its own it would add an empty page.
    if (this.pendingBreak && (out.length > 0 || owned)) {
      const prop = this.pendingBreak === 'page' ? 'pageBreak' : 'columnBreak';
      out.push({ name: 'paragraph', props: { text: '', [prop]: true } });
      this.pendingBreak = undefined;
    }
    this.stateSpacingByTables(out);
    return out;
  }

  /**
   * The generator puts extra space between a body paragraph and a table
   * unless the paragraph states its own; an imported one already has the
   * space it had, so it states it.
   */
  private stateSpacingByTables(nodes: ImportedNode[]): void {
    const normal = this.generated.paragraph('Normal').paragraph.spacing;
    const body = (node: ImportedNode | undefined) =>
      node?.name === 'paragraph' && !node.props.themeStyle;
    nodes.forEach((node, index) => {
      if (!body(node)) return;
      const spacing = { ...node.props.spacing };
      if (nodes[index - 1]?.name === 'table' && spacing.before === undefined) {
        spacing.before = points(normal?.beforeTwips ?? 0);
      }
      if (nodes[index + 1]?.name === 'table' && spacing.after === undefined) {
        spacing.after = points(normal?.afterTwips ?? 0);
      }
      if (Object.keys(spacing).length > 0) node.props.spacing = spacing;
    });
  }

  /* ---------------------------------------------------------------- *
   * Text
   * ---------------------------------------------------------------- */

  /** Every text run's effective formatting, links and insertions included. */
  private runFormattings(
    paragraphs: readonly DocxIrParagraph[]
  ): DocxIrRunFormatting[] {
    const out: DocxIrRunFormatting[] = [];
    for (const paragraph of paragraphs) {
      const style = this.source.paragraph(paragraph.styleId).run;
      const visit = (nodes: readonly DocxIrInline[]): void => {
        for (const node of nodes) {
          if (node.kind === 'text' && node.text) {
            out.push({
              ...style,
              ...this.source.character(node.styleId),
              ...node.formatting,
            });
          } else if (node.kind === 'hyperlink') visit(node.children);
          else if (node.kind === 'revision' && node.type === 'insert') {
            visit(node.children);
          }
        }
      };
      visit(paragraph.children);
    }
    return out;
  }

  /**
   * The `font` an author would put on the component: what all its runs share
   * and the style does not already give. Returns the props, and the base a
   * run with no markup will have once those props are applied.
   */
  private sharedFont(
    paragraphs: readonly DocxIrParagraph[],
    generatedRun: DocxIrRunFormatting,
    options: TextOptions
  ): { props: Record<string, any>; base: DocxIrRunFormatting } {
    const runs = this.runFormattings(paragraphs);
    const common =
      runs.length > 0
        ? commonRunFormatting(runs)
        : // No text: the paragraph mark still has a size, the style's unless
          // the mark states its own.
          {
            ...this.source.paragraph(paragraphs[0]?.styleId).run,
            ...paragraphs[0]?.markFormatting,
          };
    // Where the runs disagree on a key the generator would fill in itself,
    // the first run's value stands for the component and the rest are spans.
    for (const key of options.always ?? []) {
      if (!(key in common) && runs.length > 0) {
        (common as Record<string, unknown>)[key] = runs[0][key];
      }
    }

    const font: Record<string, any> = {};
    const props: Record<string, any> = {};
    const base: DocxIrRunFormatting = { ...generatedRun };
    const apply = (key: RunKey): void => {
      (base as Record<string, unknown>)[key] = common[key];
    };
    const stated = (key: RunKey): boolean =>
      key in common &&
      (options.always?.includes(key) === true ||
        !sameRunValue(key, common, generatedRun));

    if (stated('fontFamily') && common.fontFamily) {
      font.family = common.fontFamily;
      apply('fontFamily');
    }
    if (stated('sizeHalfPoints') && common.sizeHalfPoints) {
      font.size = common.sizeHalfPoints / 2;
      apply('sizeHalfPoints');
    }
    if (stated('color') && common.color) {
      font.color = hexProp(common.color.hex);
      apply('color');
    }
    if (stated('bold')) {
      font.bold = isOn('bold', common);
      apply('bold');
    }
    if (stated('italic')) {
      font.italic = isOn('italic', common);
      apply('italic');
    }
    if (stated('underline')) {
      if (!isOn('underline', common)) {
        if (options.always?.includes('underline')) font.underline = false;
        else
          this.lose(
            'run-formatting',
            options.where,
            'text without the underline its style has'
          );
      } else if (common.underline?.type === 'single') {
        font.underline = true;
        apply('underline');
      }
    }
    if (stated('allCaps') || stated('smallCaps')) {
      font.case = isOn('allCaps', common)
        ? 'upper'
        : isOn('smallCaps', common)
          ? 'smallCaps'
          : 'none';
      apply('allCaps');
      apply('smallCaps');
    }
    if (
      stated('characterSpacingTwentieths') &&
      common.characterSpacingTwentieths
    ) {
      font.characterSpacing = {
        type: common.characterSpacingTwentieths < 0 ? 'condensed' : 'expanded',
        value: Math.abs(common.characterSpacingTwentieths),
      };
      apply('characterSpacingTwentieths');
    }
    if (stated('scalePercent') && common.scalePercent) {
      font.scale = common.scalePercent;
      apply('scalePercent');
    }
    if (options.language && stated('language') && common.language) {
      props.language = common.language;
      apply('language');
    }
    if (options.language && stated('noProof') && isOn('noProof', common)) {
      props.noProof = true;
      apply('noProof');
    }
    if (Object.keys(font).length > 0) props.font = font;
    return { props, base };
  }

  /** The inline text of one paragraph, against a base already decided. */
  private inline(
    paragraph: DocxIrParagraph,
    base: DocxIrRunFormatting,
    options: TextOptions
  ): Omit<ParagraphText, 'props'> {
    const style = this.source.paragraph(paragraph.styleId).run;
    const result: Omit<ParagraphText, 'props'> = {
      text: '',
      objects: [],
      bookmarks: [],
      commentIds: [],
      footnotes: [],
      endnotes: [],
    };
    const ctx: InlineWriterContext = {
      base,
      effective: (formatting, styleId) => ({
        ...style,
        ...this.source.character(styleId),
        ...formatting,
      }),
      characterStyle: (styleId) => {
        const name = this.derived.characterStyleName(styleId);
        return name
          ? { name, formatting: this.source.character(styleId) }
          : undefined;
      },
      links: options.links,
      math: options.math,
      note: (kind, id) => {
        if (!options.notes) {
          this.lose('note-placement', options.where);
          return undefined;
        }
        const note = (
          kind === 'footnote' ? this.ir.footnotes : this.ir.endnotes
        ).find((entry) => entry.id === id);
        if (!note) return undefined;
        // Numbered by order of appearance, not by the file's own ids, which
        // a word processor renumbers when it saves.
        const key = `${kind}:${id}`;
        const prefix = kind === 'footnote' ? 'fn' : 'en';
        if (!this.noteMarkers.has(key)) {
          const taken = [...this.noteMarkers.keys()].filter((entry) =>
            entry.startsWith(`${kind}:`)
          ).length;
          this.noteMarkers.set(key, `${prefix}${taken + 1}`);
        }
        const marker = this.noteMarkers.get(key)!;
        (kind === 'footnote' ? result.footnotes : result.endnotes).push({
          id: marker,
          text: this.noteText(note.children, options.where),
        });
        return marker;
      },
      onObject: (object) => result.objects.push(object),
      onBreak: (kind, atStart) => {
        if (atStart) result.breakBefore = kind;
        else result.breakAfter = kind;
      },
      onBookmark: (name) => result.bookmarks.push(name),
      crossReference: (reference, cachedText) => {
        this.references.push({ reference, cachedText, where: options.where });
        const mark = this.referenceMark;
        return `${mark}${this.references.length - 1}${mark}`;
      },
      onComment: (id) => {
        if (!result.commentIds.includes(id)) result.commentIds.push(id);
      },
      onLoss: (construct, detail) =>
        this.lose(construct, options.where, detail),
    };
    result.text = writeInline(paragraph.children, ctx);
    const revision = revisionOf(paragraph.children);
    if (revision) result.revision = revision;
    return result;
  }

  /** A note's body as plain inline text: a note is authored as one string. */
  private noteText(blocks: readonly DocxIrBlock[], where: string): string {
    const lines: string[] = [];
    const visit = (list: readonly DocxIrBlock[]): void => {
      for (const block of list) {
        if (block.kind === 'paragraph') {
          lines.push(escapeInline(plainText(block.children).trim()));
        } else if (block.kind === 'table') {
          // A note's body is read as text: a table in it keeps its words,
          // cell by cell, and loses its grid.
          this.lose('nested-table', where, 'a table inside a note');
          for (const row of block.rows)
            for (const cell of row.cells) visit(cell.children);
        }
      }
    };
    visit(blocks);
    return lines.filter(Boolean).join('\n');
  }

  /** The comment a paragraph carries, in the authoring shape. */
  private comment(
    ids: number[],
    where: string
  ): Record<string, any> | undefined {
    if (ids.length === 0) return undefined;
    if (ids.length > 1)
      this.lose('comment', where, 'only the first of several comments');
    const text = (blocks: readonly DocxIrBlock[]): string =>
      blocks
        .map((block) =>
          block.kind === 'paragraph' ? plainText(block.children) : ''
        )
        .filter(Boolean)
        .join('\n');
    const comment = this.ir.comments.find((entry) => entry.id === ids[0]);
    if (!comment) return undefined;
    const body = text(comment.children);
    if (!body) return undefined;
    const replies = this.ir.comments
      .filter((entry) => entry.parentId === comment.id)
      .map((reply) => ({
        text: text(reply.children) || '-',
        ...(reply.author ? { author: reply.author } : {}),
        date: reply.date,
      }));
    return {
      text: body,
      ...(comment.author ? { author: comment.author } : {}),
      ...(comment.initials ? { initials: comment.initials } : {}),
      date: comment.date,
      ...(replies.length > 0 ? { replies } : {}),
      ...(comment.resolved ? { resolved: true } : {}),
    };
  }

  /* ---------------------------------------------------------------- *
   * Paragraphs and headings
   * ---------------------------------------------------------------- */

  /** The paragraph formatting props on which truth and style disagree. */
  private paragraphProps(
    truth: DocxIrParagraphFormatting,
    generated: DocxIrParagraphFormatting,
    options: {
      heading: boolean;
      where: string;
      /** The theme style the paragraph is written with, when it can name one. */
      styleKey?: string;
    }
  ): Record<string, any> {
    const props: Record<string, any> = {};
    const alignment = alignmentProp(truth.alignment);
    // A heading with no stated alignment is generated left-aligned whatever
    // its style says, so a heading is compared with left.
    const generatedAlignment = options.heading
      ? 'left'
      : alignmentProp(generated.alignment);
    if (alignment !== generatedAlignment) props.alignment = alignment;

    const before = truth.spacing?.beforeTwips ?? 0;
    const after = truth.spacing?.afterTwips ?? 0;
    const spacing: Record<string, number> = {};
    if (before !== (generated.spacing?.beforeTwips ?? 0)) {
      spacing.before = points(before);
    }
    if (after !== (generated.spacing?.afterTwips ?? 0)) {
      spacing.after = points(after);
    }
    if (Object.keys(spacing).length > 0) props.spacing = spacing;

    const line = lineSpacingProp(truth.spacing);
    if (
      JSON.stringify(line) !==
      JSON.stringify(lineSpacingProp(generated.spacing))
    ) {
      // A heading states it at the top level, a paragraph inside `font`.
      props.lineSpacing = line ?? { type: 'single' };
    }

    const indentOf = (indent: DocxIrParagraphFormatting['indent']) => ({
      left: indent?.leftTwips ?? 0,
      right: indent?.rightTwips ?? 0,
      firstLine: indent?.firstLineTwips ?? 0,
      hanging: indent?.hangingTwips ?? 0,
    });
    const indent = indentOf(truth.indent);
    if (JSON.stringify(indent) !== JSON.stringify(indentOf(generated.indent))) {
      props.indent = {
        left: indent.left,
        right: indent.right,
        ...(indent.hanging
          ? { hanging: indent.hanging }
          : { firstLine: indent.firstLine }),
      };
    }
    const tabs = (formatting: DocxIrParagraphFormatting) =>
      (formatting.tabStops ?? []).filter((stop) => stop.type !== 'clear');
    if (JSON.stringify(tabs(truth)) !== JSON.stringify(tabs(generated))) {
      // A stop left of the margin is allowed in Word but has no prop here;
      // Word's own stray stops sit there, far off the page, where no text
      // ever reaches them.
      const stops = tabs(truth);
      const kept = stops.filter((stop) => stop.positionTwips >= 0);
      if (kept.length < stops.length) {
        this.lose(
          'paragraph-formatting',
          options.where,
          'tab stop left of the margin'
        );
      }
      props.tabStops = kept.map((stop) => ({
        type: stop.type,
        position: stop.positionTwips,
        ...(stop.leader ? { leader: stop.leader } : {}),
      }));
    }
    if ((truth.keepNext ?? false) !== (generated.keepNext ?? false)) {
      props.keepNext = truth.keepNext ?? false;
    }
    if ((truth.keepLines ?? false) !== (generated.keepLines ?? false)) {
      props.keepLines = truth.keepLines ?? false;
    }
    if (truth.pageBreakBefore) props.pageBreak = true;

    if (bordersKey(truth.borders) !== bordersKey(generated.borders)) {
      // No prop states a paragraph's own border, but a theme style does:
      // the paragraph is written with a copy of its style that has it.
      const key = options.styleKey
        ? this.borderedStyle(options.styleKey, truth.borders)
        : undefined;
      if (key) props.themeStyle = key;
      else this.lose('paragraph-border', options.where);
    }
    if (truth.shading && !generated.shading) {
      this.lose('paragraph-shading', options.where);
    }
    if (truth.bidirectional) {
      this.lose(
        'paragraph-formatting',
        options.where,
        'right-to-left paragraph'
      );
    }
    return props;
  }

  private paragraph(
    paragraph: DocxIrParagraph,
    target: StyleTarget,
    pointer: string,
    context: 'flow' | 'chrome' | 'box'
  ): { nodes: ImportedNode[]; breakAfter?: 'page' | 'column' } {
    const heading = target.kind === 'heading';
    const sourceStyle = this.source.paragraph(paragraph.styleId);
    const generatedStyle = this.generated.paragraph(target.wordId);
    const truth = mergeParagraphFormatting(
      sourceStyle.paragraph,
      paragraph.formatting
    );
    if (
      context !== 'chrome' &&
      paragraph.children.every(
        (node) => node.kind === 'bookmarkStart' || node.kind === 'bookmarkEnd'
      )
    ) {
      const rule = dividerOf(
        truth,
        this.measureTwips,
        (paragraph.markFormatting?.sizeHalfPoints ??
          sourceStyle.run.sizeHalfPoints ??
          20) / 2
      );
      if (rule) return { nodes: [rule] };
    }
    const options: TextOptions = {
      where: pointer,
      // A heading with no decorator is generated character for character,
      // but one that carries a link takes the inline path, where links work.
      links: true,
      math: !heading,
      notes: !heading && context !== 'chrome',
      language: true,
    };
    const shared = this.sharedFont([paragraph], generatedStyle.run, options);
    const inline = this.inline(paragraph, shared.base, options);
    const formatting = this.paragraphProps(truth, generatedStyle.paragraph, {
      heading,
      where: pointer,
      styleKey:
        target.kind === 'themeStyle'
          ? target.key
          : target.kind === 'normal'
            ? 'normal'
            : undefined,
    });
    if (paragraph.frame) this.lose('text-frame', pointer);
    if (paragraph.numbering && !paragraph.numbering.none && heading) {
      formatting.numbering = true;
    }

    const nodes: ImportedNode[] = [];
    const props: Record<string, any> = {};
    const hasText = inline.text.length > 0;

    // A paragraph that only carries a picture or a break is that picture or
    // that break, not an empty line as well.
    const onlyObjects = !hasText && inline.objects.length > 0;
    const breakOnly =
      !hasText &&
      inline.objects.length === 0 &&
      (inline.breakBefore !== undefined || inline.breakAfter !== undefined);
    // A body paragraph holding only a page break is Word's manual page break
    // (Ctrl+Enter), and it is kept as one: an empty paragraph with
    // `pageBreak`, which generation writes back the same way. Its empty mark
    // is a line of its own, which a full page pushes onto a page of its own,
    // and the paragraph after it is not at the top of a page, so it keeps
    // its space before.
    const manualBreak =
      breakOnly &&
      context === 'flow' &&
      !heading &&
      (inline.breakBefore ?? inline.breakAfter) === 'page';
    const onlyBreak = breakOnly && !manualBreak;
    if (manualBreak) props.pageBreak = true;

    if (inline.breakBefore && !onlyBreak) {
      if (context === 'flow') {
        props[inline.breakBefore === 'page' ? 'pageBreak' : 'columnBreak'] =
          true;
      } else {
        // A text box or a header has no page or column of its own to end:
        // the break is recorded as lost, as one at the end would be.
        this.lose(
          'contained-break',
          pointer,
          `${inline.breakBefore} break inside a ${
            context === 'box' ? 'text box' : 'header or footer'
          }`
        );
      }
    }

    if (!onlyObjects && !onlyBreak) {
      const comment = this.comment(inline.commentIds, pointer);
      let text = inline.text;
      // A paragraph whose every line starts like a markdown item is
      // generated as a list; a no-break space after the marker keeps it one
      // paragraph without changing how it reads.
      if (
        !heading &&
        text
          .split('\n')
          .every((line) => !line.trim() || /^\s*([-*]|\d+\.) +\S/.test(line)) &&
        text.trim()
      ) {
        text = text.replace(/^(\s*(?:[-*]|\d+\.)) /gm, '$1\u00A0');
      }
      props.text = heading ? this.headingText(text, paragraph) : text;
      if (heading) {
        props.level = target.level;
        const { lineSpacing, pageBreak, ...rest } = formatting;
        Object.assign(props, rest);
        if (lineSpacing) props.lineSpacing = lineSpacing;
        if (pageBreak) props.pageBreak = true;
        delete props.tabStops;
      } else {
        const { lineSpacing, ...rest } = formatting;
        Object.assign(props, rest);
        if (lineSpacing) {
          shared.props.font = { ...shared.props.font, lineSpacing };
        }
        if (target.kind === 'themeStyle' && !props.themeStyle) {
          props.themeStyle = target.key;
        }
      }
      Object.assign(props, shared.props);
      if (comment) props.comment = comment;
      if (inline.revision) {
        props.revision = inline.revision;
        // Tracked text is generated literally, so a note marker inside it
        // would never resolve: the two cannot be authored together.
        if (inline.footnotes.length + inline.endnotes.length > 0) {
          this.lose('note-placement', pointer, 'a note on a tracked paragraph');
        }
      } else {
        if (inline.footnotes.length > 0) props.footnotes = inline.footnotes;
        if (inline.endnotes.length > 0) props.endnotes = inline.endnotes;
      }

      // A bookmark is kept only where something links to it; a heading is a
      // target under a slug of its text regardless.
      const linked = inline.bookmarks.find((name) =>
        this.linkTargets.has(name)
      );
      const node: ImportedNode = {
        name: heading ? 'heading' : 'paragraph',
        props,
      };
      if (linked) {
        if (heading) node.id = linked;
        else props.id = linked;
      }
      nodes.push(node);
      this.origins.push({
        pointer,
        textPointer: `${pointer}/props/text`,
        irIds: [paragraph.id],
      });
    }

    const alignment = alignmentProp(truth.alignment);
    const spacing = {
      before: points(truth.spacing?.beforeTwips ?? 0),
      after: points(truth.spacing?.afterTwips ?? 0),
    };
    // Each object is a node of its own after the paragraph's: what it holds
    // is addressed from the slot it takes.
    const slot = /^(.*)\/(\d+)$/.exec(pointer);
    const objectPointer = (): string =>
      slot ? `${slot[1]}/${+slot[2] + nodes.length}` : pointer;
    inline.objects.forEach((object, index) => {
      if (!onlyObjects && index === 0) this.lose('inline-object', pointer);
      const node = this.object(object, objectPointer(), { alignment, spacing });
      if (!node) return;
      if (onlyObjects && index === 0 && inline.breakBefore === 'page') {
        this.pendingBreak ??= 'page';
      }
      nodes.push(node);
    });
    this.unfloatClearedPicture(paragraph, nodes, pointer);
    if (onlyBreak) {
      return { nodes, breakAfter: inline.breakBefore ?? inline.breakAfter };
    }
    return { nodes, ...(manualBreak ? {} : { breakAfter: inline.breakAfter }) };
  }

  /**
   * A picture floated at the top of a paragraph that holds nothing else but
   * a break clearing it (a logo above a cover): Word sets the paragraph's
   * next line below the picture. A break cannot clear anything once
   * authored, and the picture, floated in a paragraph of its own, would sit
   * a line lower; inline, on a line of its own, with the cleared line as an
   * empty paragraph after it, it takes the same room.
   */
  private unfloatClearedPicture(
    paragraph: DocxIrParagraph,
    nodes: ImportedNode[],
    pointer: string
  ): void {
    const [text, image] = nodes;
    if (
      nodes.length !== 2 ||
      text.name !== 'paragraph' ||
      !/^\n+$/.test(String(text.props.text ?? '')) ||
      image.name !== 'image' ||
      !paragraph.children.some(
        (node) => node.kind === 'lineBreak' && node.clear === 'all'
      )
    )
      return;
    const floating = image.props.floating as Record<string, any> | undefined;
    const vertical = floating?.verticalPosition;
    const horizontal = floating?.horizontalPosition;
    if (
      !floating ||
      !['paragraph', 'line'].includes(vertical?.relative) ||
      !(vertical?.align === 'top' || !vertical?.offset) ||
      !['square', 'topAndBottom'].includes(floating.wrap?.type) ||
      (horizontal?.offset !== undefined && horizontal.offset !== 0)
    )
      return;
    delete image.props.floating;
    image.props.spacing = { before: 0, after: 0 };
    if (horizontal?.align === 'center' || horizontal?.align === 'right') {
      image.props.alignment = horizontal.align;
    }
    // The break's own line is the paragraph after the picture.
    text.props.text = String(text.props.text).slice(1);
    nodes.splice(0, 2, image, text);
    const slot = /^(.*)\/(\d+)$/.exec(pointer);
    const moved = slot ? `${slot[1]}/${+slot[2] + 1}` : pointer;
    for (const origin of this.origins) {
      if (origin.pointer !== pointer) continue;
      origin.pointer = moved;
      origin.textPointer = moved + origin.textPointer.slice(pointer.length);
    }
  }

  /* ---------------------------------------------------------------- *
   * Pictures and text boxes
   * ---------------------------------------------------------------- */

  private floating(
    floating: DocxIrFloating,
    where: string
  ): Record<string, any> {
    const position = (
      value: DocxIrFloating['horizontal'],
      relatives: string[],
      aligns: string[]
    ): Record<string, any> | undefined => {
      if (!value) return undefined;
      const out: Record<string, any> = {};
      if (value.relativeTo && relatives.includes(value.relativeTo)) {
        out.relative = value.relativeTo;
      } else if (value.relativeTo) this.lose('floating-shape', where);
      if (value.align && aligns.includes(value.align)) out.align = value.align;
      else if (value.offsetEmu !== undefined)
        out.offset = emuToTwips(value.offsetEmu);
      return Object.keys(out).length > 0 ? out : undefined;
    };
    const horizontal = position(
      floating.horizontal,
      ['character', 'column', 'margin', 'page', 'text'],
      ['left', 'center', 'right', 'inside', 'outside']
    );
    const vertical = position(
      floating.vertical,
      ['margin', 'page', 'paragraph', 'line', 'text'],
      ['top', 'center', 'bottom', 'inside', 'outside']
    );
    const margins = floating.margins
      ? {
          top: emuToTwips(floating.margins.topEmu ?? 0),
          bottom: emuToTwips(floating.margins.bottomEmu ?? 0),
          left: emuToTwips(floating.margins.leftEmu ?? 0),
          right: emuToTwips(floating.margins.rightEmu ?? 0),
        }
      : undefined;
    return {
      ...(horizontal ? { horizontalPosition: horizontal } : {}),
      ...(vertical ? { verticalPosition: vertical } : {}),
      ...(floating.wrap
        ? {
            wrap: {
              // `tight` needs a wrap polygon the authoring side reaches as
              // `around`.
              type:
                floating.wrap.type === 'tight' ? 'around' : floating.wrap.type,
              ...(floating.wrap.side ? { side: floating.wrap.side } : {}),
              ...(margins ? { margins } : {}),
            },
          }
        : {}),
      ...(floating.behindDocument ? { behindDocument: true } : {}),
      ...(floating.allowOverlap !== undefined
        ? { allowOverlap: floating.allowOverlap }
        : {}),
      ...(floating.lockAnchor ? { lockAnchor: true } : {}),
      ...(floating.layoutInCell !== undefined
        ? { layoutInCell: floating.layoutInCell }
        : {}),
      zIndex: floating.zIndex,
    };
  }

  private imageSource(
    run: DocxIrImageRun,
    where: string
  ): Record<string, any> | undefined {
    let resource = this.ir.resources.find(
      (entry) => entry.id === run.resourceId
    );
    if (!resource) return undefined;
    if (resource.mediaType === 'image/svg+xml') {
      return { svg: Buffer.from(resource.bytes).toString('utf8') };
    }
    if (!IMAGE_MEDIA_TYPES.has(resource.mediaType)) {
      const fallback = this.ir.resources.find(
        (entry) => entry.id === resource!.fallbackResourceId
      );
      if (!fallback || !IMAGE_MEDIA_TYPES.has(fallback.mediaType)) {
        this.lose('unsupported-image', where, resource.mediaType);
        return undefined;
      }
      resource = fallback;
    }
    return {
      base64: `data:${resource.mediaType};base64,${Buffer.from(resource.bytes).toString('base64')}`,
    };
  }

  private object(
    object: InlineObject,
    where: string,
    placement: { alignment: string; spacing: { before: number; after: number } }
  ): ImportedNode | undefined {
    if (object.kind === 'image') {
      const source = this.imageSource(object, where);
      if (!source) return undefined;
      return {
        name: 'image',
        props: {
          ...source,
          width: pixels(object.widthEmu),
          height: pixels(object.heightEmu),
          ...(object.altText ? { alt: object.altText } : {}),
          ...(object.floating
            ? { floating: this.floating(object.floating, where) }
            : { alignment: placement.alignment, spacing: placement.spacing }),
        },
      };
    }
    if (object.kind === 'shape') return this.textBox(object, where);
    if (object.kind === 'chart') {
      return {
        name: 'chart',
        props: {
          type: object.chartType,
          data: object.series.map((series) => ({
            ...(series.name ? { name: series.name } : {}),
            labels: series.labels,
            values: series.values,
          })),
          ...(object.title ? { title: object.title } : {}),
          showTitle: object.showTitle ?? false,
          showLegend: object.showLegend ?? false,
          ...(object.legendPosition
            ? { legendPos: object.legendPosition }
            : {}),
          ...(object.colors.length > 0
            ? { chartColors: object.colors.map((color) => hexProp(color)) }
            : {}),
          ...(object.categoryAxisTitle
            ? { catAxisTitle: object.categoryAxisTitle }
            : {}),
          ...(object.valueAxisTitle
            ? { valAxisTitle: object.valueAxisTitle }
            : {}),
          // Only what the chart states: one that states nothing keeps the
          // generator's own text style, as its source did.
          ...chartFontProp(object.statedTextFont ?? object.textFont),
          width: Math.round((object.widthEmu / 914400) * 1000) / 1000,
          height: Math.round((object.heightEmu / 914400) * 1000) / 1000,
          ...(object.altText ? { alt: object.altText } : {}),
          ...(object.floating
            ? { floating: this.floating(object.floating, where) }
            : { alignment: placement.alignment, spacing: placement.spacing }),
        },
      };
    }
    return undefined;
  }

  private textBox(shape: DocxIrShapeRun, where: string): ImportedNode {
    const children = this.blocks(shape.children, `${where}/children`, 'box');
    const border = shape.outline
      ? {
          style: 'solid',
          color: hexProp(shape.outline.color.hex),
          ...(shape.outline.widthEmu !== undefined
            ? {
                // A shape's outline is authored in pixels, like its size.
                width: pixels(shape.outline.widthEmu),
              }
            : {}),
        }
      : { style: 'none' };
    return {
      name: 'text-box',
      props: {
        renderAs: 'shape',
        width: Math.max(1, shape.widthPx),
        height: Math.max(1, shape.heightPx),
        style: {
          border: { top: border, bottom: border, left: border, right: border },
          ...(shape.fill ? { shading: { fill: hexProp(shape.fill.hex) } } : {}),
        },
        ...(shape.floating
          ? { floating: this.floating(shape.floating, where) }
          : {}),
      },
      children,
    };
  }

  /* ---------------------------------------------------------------- *
   * Lists
   * ---------------------------------------------------------------- */

  private listLevel(
    level: DocxIrNumberingLevel,
    where: string
  ): Record<string, any> {
    const symbolFont = /symbol|wingdings|webdings/i.test(
      level.run?.fontFamily ?? ''
    );
    let text = level.text;
    if (level.format === 'bullet') {
      text = SYMBOL_BULLETS[text] ?? (symbolFont ? '•' : text) ?? '•';
      if (!text.trim()) text = '•';
    }
    const font: Record<string, any> = {};
    if (level.run?.fontFamily && !symbolFont)
      font.family = level.run.fontFamily;
    if (level.run?.sizeHalfPoints) font.size = level.run.sizeHalfPoints / 2;
    if (level.run?.color) font.color = hexProp(level.run.color.hex);
    if (level.run?.bold !== undefined) font.bold = level.run.bold;
    if (level.run?.italic !== undefined) font.italic = level.run.italic;
    if (level.suffix && level.suffix !== 'tab') {
      this.lose('list-numbering', where, `a ${level.suffix} after the marker`);
    }
    const alignment =
      level.alignment === 'justified' ? undefined : level.alignment;
    return {
      level: level.level,
      format: level.format,
      text,
      ...(alignment ? { alignment } : {}),
      indent: {
        left: points(level.indent?.leftTwips ?? 0),
        hanging: points(level.indent?.hangingTwips ?? 0),
      },
      ...(level.start !== undefined && level.start !== 1
        ? { start: level.start }
        : {}),
      ...(Object.keys(font).length > 0 ? { font } : {}),
    };
  }

  private list(
    items: DocxIrParagraph[],
    reference: string,
    pointer: string
  ): { nodes: ImportedNode[]; breakAfter?: 'page' | 'column' } {
    const definition = this.ir.numbering.find(
      (entry) => entry.reference === reference
    );
    const generatedStyle = this.generated.paragraph('Normal');
    const options: TextOptions = {
      where: pointer,
      links: true,
      math: true,
      notes: true,
    };
    const shared = this.sharedFont(items, generatedStyle.run, options);
    const truths = items.map((item) =>
      mergeParagraphFormatting(
        this.source.paragraph(item.styleId).paragraph,
        item.formatting
      )
    );

    const footnotes: Array<{ id: string; text: string }> = [];
    const endnotes: Array<{ id: string; text: string }> = [];
    const commentIds: number[] = [];
    const after: ImportedNode[] = [];
    let breakAfter: 'page' | 'column' | undefined;
    const listItems: Array<
      string | { text: string; level?: number; id?: string }
    > = [];
    items.forEach((item, index) => {
      const itemPointer = `${pointer}/props/items/${listItems.length}`;
      const inline = this.inline(item, shared.base, {
        ...options,
        where: itemPointer,
      });
      footnotes.push(...inline.footnotes);
      endnotes.push(...inline.endnotes);
      commentIds.push(...inline.commentIds);
      for (const object of inline.objects) {
        this.lose('inline-object', itemPointer);
        const node = this.object(object, itemPointer, {
          alignment: 'left',
          spacing: { before: 0, after: 0 },
        });
        if (node) after.push(node);
      }
      if (inline.breakAfter || inline.breakBefore) {
        breakAfter = inline.breakAfter ?? inline.breakBefore;
      }
      // An item with no text is not generated at all, unless it is a tracked
      // deletion, whose new text is empty by definition.
      if (!inline.text.trim() && !inline.revision) return;
      const level =
        item.numbering && !item.numbering.none ? item.numbering.level : 0;
      // A bookmark is kept only where something refers to it.
      const id = inline.bookmarks.find((name) => this.linkTargets.has(name));
      const bare = level === 0 && !inline.revision && !id;
      this.origins.push({
        pointer,
        textPointer: bare ? itemPointer : `${itemPointer}/text`,
        irIds: [item.id],
      });
      listItems.push(
        bare
          ? inline.text
          : {
              text: inline.text,
              ...(level > 0 || inline.revision ? { level } : {}),
              ...(id ? { id } : {}),
              ...(inline.revision ? { revision: inline.revision } : {}),
            }
      );
      void index;
    });
    if (listItems.length === 0) return { nodes: after, breakAfter };

    const usedLevels = new Set(
      listItems.map((item) => (typeof item === 'string' ? 0 : item.level ?? 0))
    );
    // An indent written on the item itself wins over its level's, as in
    // Word; the first item of each level that states one speaks for it.
    const ownIndent = new Map<number, DocxIrIndent>();
    items.forEach((item) => {
      const indent = item.formatting?.indent;
      const level =
        item.numbering && !item.numbering.none ? item.numbering.level : 0;
      if (
        indent &&
        (indent.leftTwips !== undefined || indent.hangingTwips !== undefined) &&
        !ownIndent.has(level)
      ) {
        ownIndent.set(level, indent);
      }
    });
    const levels = (definition?.levels ?? [])
      .filter((level) => usedLevels.has(level.level))
      .map((level) => {
        const own = ownIndent.get(level.level);
        return this.listLevel(
          own
            ? {
                ...level,
                indent: {
                  ...level.indent,
                  ...(own.leftTwips !== undefined
                    ? { leftTwips: own.leftTwips }
                    : {}),
                  ...(own.hangingTwips !== undefined
                    ? { hangingTwips: own.hangingTwips }
                    : {}),
                },
              }
            : level,
          pointer
        );
      });

    const first = truths[0];
    const last = truths[truths.length - 1];
    const props: Record<string, any> = {
      items: listItems,
      // Lists on one definition continue one numbering sequence.
      reference,
      ...(levels.length > 0 ? { levels } : {}),
      spacing: {
        before: points(first.spacing?.beforeTwips ?? 0),
        after: points(last.spacing?.afterTwips ?? 0),
        // Each item keeps the space after and before it was written with:
        // readers differ on whether two neighbouring spaces add up or the
        // larger wins, and the same values lay out as the source in both.
        item: points(first.spacing?.afterTwips ?? 0),
        ...(truths.length > 1 && (truths[1].spacing?.beforeTwips ?? 0) > 0
          ? { itemBefore: points(truths[1].spacing?.beforeTwips ?? 0) }
          : {}),
      },
      alignment: alignmentProp(first.alignment),
      ...shared.props,
    };
    const line = lineSpacingProp(first.spacing);
    if (
      JSON.stringify(line) !==
      JSON.stringify(lineSpacingProp(generatedStyle.paragraph.spacing))
    ) {
      props.font = { ...props.font, lineSpacing: line ?? { type: 'single' } };
    }
    if (first.keepNext) props.keepNext = true;
    const comment = this.comment(commentIds, pointer);
    if (comment) props.comment = comment;
    if (footnotes.length > 0) props.footnotes = footnotes;
    if (endnotes.length > 0) props.endnotes = endnotes;
    return { nodes: [{ name: 'list', props }, ...after], breakAfter };
  }

  /* ---------------------------------------------------------------- *
   * Table of contents
   * ---------------------------------------------------------------- */

  private toc(toc: DocxIrTableOfContents, pointer: string): ImportedNode {
    const props: Record<string, any> = {};
    if (toc.headingRange) {
      props.depth = {
        from: Math.min(6, toc.headingRange.from),
        to: Math.min(6, toc.headingRange.to),
      };
    }
    const omitted = toc.omitPageNumbersForLevels?.[0];
    if (
      omitted &&
      omitted.from <= 1 &&
      omitted.to >= (toc.headingRange?.to ?? 9)
    ) {
      props.includePageNumbers = false;
    } else if (omitted) {
      this.lose('toc-options', pointer, 'page numbers omitted for some levels');
    }
    if (toc.styleLevels?.length) {
      props.styles = toc.styleLevels
        .filter((entry) => entry.level >= 1 && entry.level <= 6)
        .map((entry) => ({ styleId: entry.styleName, level: entry.level }));
    }
    // A scope the generator did not write itself is a bookmark it cannot
    // reproduce; the whole document is the nearest thing.
    if (!toc.bookmarkScope) props.scope = 'document';
    if (toc.bookmarkScope && !/^_Section_/.test(toc.bookmarkScope)) {
      props.scope = 'document';
      this.lose(
        'toc-options',
        pointer,
        `scoped to bookmark ${toc.bookmarkScope}`
      );
    }
    return { name: 'toc', props };
  }

  /* ---------------------------------------------------------------- *
   * Tables
   * ---------------------------------------------------------------- */

  /** A border as `[size in points, colour]`, with "no border" as size 0. */
  private borderOf(border: DocxIrBorder | undefined): [number, string] {
    if (!border || border.style === 'none' || border.style === 'nil') {
      return [0, '000000'];
    }
    return [
      Math.round(((border.sizeEighthPoints ?? 4) / 8) * 100) / 100,
      (border.color?.hex ?? '000000').toUpperCase(),
    ];
  }

  private cell(
    table: DocxIrTable,
    cell: DocxIrTableCell | undefined,
    position: { row: number; column: number; rows: number; columns: number },
    header: boolean,
    pointer: string
  ): Record<string, any> {
    const paragraphs: DocxIrParagraph[] = [];
    let nested = false;
    const collect = (blocks: readonly DocxIrBlock[]): void => {
      for (const block of blocks) {
        if (block.kind === 'paragraph') paragraphs.push(block);
        else if (block.kind === 'table') {
          nested = true;
          for (const row of block.rows)
            for (const inner of row.cells) collect(inner.children);
        }
      }
    };
    collect(cell?.children ?? []);
    if (nested) this.lose('nested-table', pointer);

    const options: TextOptions = {
      where: pointer,
      links: true,
      math: true,
      notes: false,
      // The generator gives a cell a full font of its own, so every one of
      // these is stated rather than left to a style.
      always: [
        'fontFamily',
        'sizeHalfPoints',
        'color',
        'bold',
        'italic',
        'underline',
      ],
    };
    const shared = this.sharedFont(paragraphs, {}, options);
    const texts: string[] = [];
    const irIds: string[] = [];
    let image: ImportedNode | undefined;
    let revision: Record<string, any> | undefined;
    for (const paragraph of paragraphs) {
      const inline = this.inline(paragraph, shared.base, options);
      for (const object of inline.objects) {
        if (object.kind !== 'image' || image) {
          this.lose('inline-object', pointer);
          continue;
        }
        const source = this.imageSource(object, pointer);
        if (source) {
          image = {
            name: 'image',
            props: {
              ...source,
              width: pixels(object.widthEmu),
              height: pixels(object.heightEmu),
              ...(object.altText ? { alt: object.altText } : {}),
            },
          };
        }
      }
      texts.push(inline.text);
      irIds.push(paragraph.id);
      revision ??= inline.revision;
    }
    // Trailing empty paragraphs are how Word ends a cell, not content.
    while (texts.length > 1 && !texts[texts.length - 1]) texts.pop();
    // Several paragraphs stay several: the cell holds one item each, unless a
    // picture sits beside them, which a cell of several paragraphs cannot.
    const several = texts.filter(Boolean).length > 1;
    if (several && image) this.lose('table-cell-blocks', pointer);
    if (several) {
      // A revision is written for one paragraph and generated instead of
      // the text: kept on several paragraphs it would hide all but the first.
      if (revision) {
        this.lose('tracked-change', pointer, 'in a cell of several paragraphs');
        revision = undefined;
      }
    }
    const text = texts.join('\n');

    const first = paragraphs[0];
    const truth = first
      ? mergeParagraphFormatting(
          this.source.paragraph(first.styleId).paragraph,
          first.formatting
        )
      : {};

    const side = (
      name: 'top' | 'bottom' | 'left' | 'right'
    ): [number, string] => {
      const own = cell?.borders?.[name];
      if (own) return this.borderOf(own);
      const edge =
        (name === 'top' && position.row === 0) ||
        (name === 'bottom' && position.row === position.rows - 1) ||
        (name === 'left' && position.column === 0) ||
        (name === 'right' && position.column === position.columns - 1);
      const fromTable = edge
        ? table.borders?.[name]
        : name === 'top' || name === 'bottom'
          ? table.borders?.insideHorizontal
          : table.borders?.insideVertical;
      return this.borderOf(fromTable);
    };
    const borders = {
      top: side('top'),
      bottom: side('bottom'),
      left: side('left'),
      right: side('right'),
    };
    const margins = cell?.margins ?? table.cellMargins;
    // A cell's font takes fewer keys than a paragraph's: colour is a prop of
    // the cell, and anything else it has no key for is reported.
    const font: Record<string, any> = {};
    for (const [key, value] of Object.entries(shared.props.font ?? {})) {
      if (key === 'color') continue;
      if (CELL_FONT_KEYS.has(key)) font[key] = value;
      else this.lose('run-formatting', pointer, CELL_FONT_LOSS[key] ?? key);
    }
    // One line spacing serves every paragraph the cell joins. Where they
    // state different fixed heights, the tallest clips none of them.
    const lines = paragraphs
      .filter((_, index) => texts[index])
      .map((paragraph) =>
        lineSpacingProp(
          mergeParagraphFormatting(
            this.source.paragraph(paragraph.styleId).paragraph,
            paragraph.formatting
          ).spacing
        )
      );
    let line = lineSpacingProp(truth.spacing);
    if (line?.type === 'exactly' || line?.type === 'atLeast') {
      for (const other of lines) {
        if (other?.type === line.type && (other.value ?? 0) > (line.value ?? 0))
          line = other;
      }
    }
    if (line) font.lineSpacing = line;

    // The theme's tableCell (or tableHeader) style gives every cell the most
    // common spacing; a cell whose paragraph style says otherwise — a dense
    // "Text" style in a table of Normal ones — states its own.
    const themed = (
      this.derived.theme.styles as
        | Record<string, { spacing?: { before?: number; after?: number } }>
        | undefined
    )?.[header ? 'tableHeader' : 'tableCell']?.spacing;
    const spacing: Record<string, number> = {};
    // Several paragraphs joined in one: the first with text opens the cell,
    // the last with text closes it; an empty one around them leaves no line.
    const written = paragraphs.filter((_, index) => texts[index]);
    const formattingOf = (
      paragraph: DocxIrParagraph
    ): DocxIrParagraphFormatting =>
      mergeParagraphFormatting(
        this.source.paragraph(paragraph.styleId).paragraph,
        paragraph.formatting
      );
    /** The tab stops a paragraph's tabs go to, when its text has one. */
    const tabStopsOf = (
      own: DocxIrParagraphFormatting,
      itemText: string
    ): Array<Record<string, unknown>> | undefined => {
      if (!itemText.includes('\t')) return undefined;
      const stops = (own.tabStops ?? []).filter(
        (stop) => stop.type !== 'clear' && stop.positionTwips >= 0
      );
      return stops.length > 0
        ? stops.map((stop) => ({
            type: stop.type,
            position: stop.positionTwips,
            ...(stop.leader ? { leader: stop.leader } : {}),
          }))
        : undefined;
    };
    const opening = written.length > 0 ? formattingOf(written[0]) : truth;
    const closing =
      written.length > 0 ? formattingOf(written[written.length - 1]) : truth;
    const before = points(opening.spacing?.beforeTwips ?? 0);
    const after = points(closing.spacing?.afterTwips ?? 0);
    if (first && before !== (themed?.before ?? 0)) spacing.before = before;
    if (first && after !== (themed?.after ?? 0)) spacing.after = after;

    // A cell of several paragraphs: every paragraph takes the cell's spacing
    // and alignment, so the cell states the first one's, and a paragraph
    // that differs says so itself.
    const severalItems = several && !image;
    if (severalItems) {
      const own = formattingOf(paragraphs[0]).spacing;
      for (const [side, twips] of [
        ['before', own?.beforeTwips],
        ['after', own?.afterTwips],
      ] as const) {
        const value = points(twips ?? 0);
        if (value !== (themed?.[side] ?? 0)) spacing[side] = value;
        else delete spacing[side];
      }
    }
    const items: Array<string | ImportedNode> | undefined = severalItems
      ? texts.map((itemText, index) => {
          const own = formattingOf(paragraphs[index]);
          const cellBefore = spacing.before ?? themed?.before ?? 0;
          const cellAfter = spacing.after ?? themed?.after ?? 0;
          const ownBefore = points(own.spacing?.beforeTwips ?? 0);
          const ownAfter = points(own.spacing?.afterTwips ?? 0);
          const alignment = alignmentProp(own.alignment);
          const props: Record<string, any> = {};
          if (ownBefore !== cellBefore || ownAfter !== cellAfter) {
            props.spacing = { before: ownBefore, after: ownAfter };
          }
          if (alignment !== alignmentProp(truth.alignment)) {
            props.alignment = alignment;
          }
          const tabStops = tabStopsOf(own, itemText);
          if (tabStops) props.tabStops = tabStops;
          // Keeping a paragraph with the next is what holds a boxed example
          // together on one page.
          if (own.keepNext) props.keepNext = true;
          if (own.keepLines) props.keepLines = true;
          // The cell's line spacing is the tallest of its paragraphs'; one
          // set tighter keeps its own.
          const ownLine = lineSpacingProp(own.spacing);
          if (
            ownLine &&
            JSON.stringify(ownLine) !== JSON.stringify(font.lineSpacing)
          ) {
            props.font = { lineSpacing: ownLine };
          }
          return Object.keys(props).length > 0
            ? { name: 'paragraph', props: { text: itemText, ...props } }
            : itemText;
        })
      : undefined;

    if (text && image) this.lose('inline-object', pointer);
    if (items) {
      items.forEach((item, index) =>
        this.origins.push({
          pointer,
          textPointer: `${pointer}/content/${index}${
            typeof item === 'string' ? '' : '/props/text'
          }`,
          irIds: [irIds[index]],
        })
      );
    }
    // One paragraph whose text uses a tab keeps the stops it goes to.
    const singleStops =
      !items && first && (text || !image)
        ? tabStopsOf(formattingOf(first), text)
        : undefined;
    if (!items && (text || !image)) {
      this.origins.push({
        pointer,
        textPointer: `${pointer}/content${singleStops ? '/props/text' : ''}`,
        irIds,
      });
    }
    return {
      content:
        items ??
        (singleStops
          ? { name: 'paragraph', props: { text, tabStops: singleStops } }
          : text || !image
            ? text
            : image),
      ...(revision ? { revision } : {}),
      color: shared.props.font?.color ?? '#000000',
      backgroundColor: cell?.shading
        ? hexProp(cell.shading.fill.hex)
        : 'transparent',
      horizontalAlignment: alignmentProp(truth.alignment),
      verticalAlignment:
        cell?.verticalAlign === 'center'
          ? 'middle'
          : cell?.verticalAlign === 'bottom'
            ? 'bottom'
            : 'top',
      font,
      borderColor: {
        top: borders.top[1],
        bottom: borders.bottom[1],
        left: borders.left[1],
        right: borders.right[1],
      },
      borderSize: {
        top: borders.top[0],
        bottom: borders.bottom[0],
        left: borders.left[0],
        right: borders.right[0],
      },
      padding: {
        top: points(margins?.topTwips ?? 0),
        bottom: points(margins?.bottomTwips ?? 0),
        left: points(margins?.leftTwips ?? 108),
        right: points(margins?.rightTwips ?? 108),
      },
      ...(Object.keys(spacing).length > 0 ? { spacing } : {}),
    };
  }

  /**
   * A heading's text as the generator will read it.
   *
   * A heading goes through the inline parser only when its text carries a
   * decorator, a span or a cross-reference. Any other is generated character
   * for character, where an escape would show its backslash and a link its
   * brackets, so such a heading is written as its plain text.
   */
  private headingText(written: string, paragraph: DocxIrParagraph): string {
    const parsed = (text: string): boolean =>
      /[*_]/.test(text) ||
      containsSpan(text) ||
      containsCrossReference(text) ||
      text.includes(this.referenceMark);
    if (parsed(written)) return written;
    const plain = plainText(paragraph.children);
    return parsed(plain) ? written : plain;
  }

  /**
   * The columns whose width was never stated, when that can be told.
   *
   * An unstated column takes a share of what the stated ones leave of the
   * measure. A share that falls on half a twip is written twice with
   * different rounding, floored in the grid and rounded in every cell, and no
   * stated width gives both numbers back. So columns whose cells all say one
   * twip more than the grid are left unstated again, provided the share they
   * would then be given is exactly that half.
   */
  private unstatedColumns(
    gridTwips: number[],
    cellsOf: (column: number) => DocxIrTableCell[]
  ): Set<number> {
    const halves = new Set<number>();
    gridTwips.forEach((width, column) => {
      const stated = cellsOf(column)
        .map((cell) => cell.widthTwips)
        .filter((value): value is number => value !== undefined);
      if (stated.length > 0 && stated.every((value) => value === width + 1)) {
        halves.add(column);
      }
    });
    if (halves.size === 0 || halves.size === gridTwips.length) {
      return new Set();
    }
    const statedTotal = gridTwips.reduce(
      (sum, width, column) => (halves.has(column) ? sum : sum + width),
      0
    );
    const share = (this.measureTwips - statedTotal) / halves.size;
    return [...halves].every((column) => share === gridTwips[column] + 0.5)
      ? halves
      : new Set();
  }

  private table(table: DocxIrTable, pointer: string): ImportedNode {
    // A one-cell table that only holds another table is a layout wrapper,
    // often the handle that positions it: the table inside is the content,
    // and takes the wrapper's place on the page.
    const wrapped = wrappedTable(table);
    // A wrapper that pads, fills or borders what it holds is a box around
    // it, as a `text-box` is generated: lifting the table out would drop
    // that and move it. A floating one keeps being the handle it is.
    const box = wrapped && !table.floating ? wrapperBox(table) : undefined;
    if (wrapped && box) {
      return {
        name: 'text-box',
        props: { style: box },
        children: [this.table(wrapped, `${pointer}/children/0`)],
      };
    }
    if (wrapped) {
      return this.table(
        {
          ...wrapped,
          ...(wrapped.floating || !table.floating
            ? {}
            : { floating: table.floating }),
        },
        pointer
      );
    }
    // Place every cell on the grid: a merged cell takes the columns it spans.
    const columnCount = Math.max(
      table.columnGrid.values.length,
      ...table.rows.map((row) =>
        row.cells.reduce((sum, cell) => sum + (cell.columnSpan ?? 1), 0)
      ),
      1
    );
    let merged = false;
    const grid: Array<Array<DocxIrTableCell | undefined>> = table.rows.map(
      (row) => {
        const cells: Array<DocxIrTableCell | undefined> = [];
        for (const cell of row.cells) {
          const span = cell.columnSpan ?? 1;
          if (span > 1 || cell.rowSpan) merged = true;
          cells.push(
            cell.rowSpan === 'continue' ? { ...cell, children: [] } : cell
          );
          for (let extra = 1; extra < span; extra += 1) cells.push(undefined);
        }
        while (cells.length < columnCount) cells.push(undefined);
        return cells;
      }
    );
    if (merged) this.lose('table-cell-merge', pointer);

    const hasHeader = table.rows[0]?.isHeader === true && table.rows.length > 1;
    const bodyStart = hasHeader ? 1 : 0;
    const rows = table.rows.length;

    const gridValues = table.columnGrid.values;
    const evenPercentGrid =
      table.width.kind === 'percent' &&
      gridValues.length > 0 &&
      Math.max(...gridValues) - Math.min(...gridValues) <= 1;
    const columns: Array<Record<string, any>> = [];
    const rowsOf = (column: number): DocxIrTableCell[] =>
      grid
        .map((row) => row[column])
        .filter(
          (cell): cell is DocxIrTableCell =>
            cell !== undefined && (cell.columnSpan ?? 1) === 1
        );
    const unstated = evenPercentGrid
      ? new Set<number>()
      : this.unstatedColumns(gridValues, rowsOf);
    for (let column = 0; column < columnCount; column += 1) {
      const entry: Record<string, any> = {};
      const width = table.columnGrid.values[column];
      // A table sized in percent with an even grid is one whose columns
      // were never sized: stating widths would fix it to a measure instead.
      if (width && !evenPercentGrid && !unstated.has(column)) {
        entry.width = points(width);
      }
      if (hasHeader) {
        entry.header = this.cell(
          table,
          grid[0][column],
          { row: 0, column, rows, columns: columnCount },
          true,
          `${pointer}/props/columns/${column}/header`
        );
      }
      entry.cells = [];
      for (let row = bodyStart; row < rows; row += 1) {
        entry.cells.push(
          this.cell(
            table,
            grid[row][column],
            { row, column, rows, columns: columnCount },
            false,
            `${pointer}/props/columns/${column}/cells/${row - bodyStart}`
          )
        );
      }
      columns.push(entry);
    }

    // What every cell says is said once, on the table.
    const hoist = (cells: Array<Record<string, any>>): Record<string, any> => {
      const defaults: Record<string, any> = {};
      if (cells.length === 0) return defaults;
      for (const key of Object.keys(cells[0])) {
        if (key === 'content' || key === 'revision') continue;
        const value = JSON.stringify(cells[0][key]);
        if (cells.every((cell) => JSON.stringify(cell[key]) === value)) {
          defaults[key] = cells[0][key];
          for (const cell of cells) delete cell[key];
        }
      }
      return defaults;
    };
    const cellDefaults = hoist(columns.flatMap((column) => column.cells));
    const headerCellDefaults = hasHeader
      ? hoist(columns.map((column) => column.header))
      : {};

    // Rows kept with the next one by one, where the whole table is not.
    const keptWhole = this.tableKeeps(table).keepInOnePage === true;
    const rowProps = table.rows.slice(bodyStart).map((row, index, body) => ({
      ...(row.cantSplit ? { cantSplit: true } : {}),
      ...(!keptWhole && index < body.length - 1 && this.rowKeeps(row)
        ? { keepNext: true }
        : {}),
      ...(row.isHeader ? { tableHeader: true } : {}),
      ...(row.revision
        ? {
            revision: {
              type: row.revision.type,
              ...(row.revision.author ? { author: row.revision.author } : {}),
              date: row.revision.date,
            },
          }
        : {}),
    }));
    if (table.rows.some((row) => row.heightTwips)) {
      table.rows.slice(bodyStart).forEach((row, index) => {
        const cell = columns[0].cells[index];
        if (row.heightTwips && cell) cell.height = points(row.heightTwips);
      });
      if (hasHeader && table.rows[0].heightTwips) {
        columns[0].header.height = points(table.rows[0].heightTwips);
      }
    }

    return {
      name: 'table',
      props: {
        columns,
        ...(rowProps.some((row) => Object.keys(row).length > 0)
          ? { rows: rowProps }
          : {}),
        ...(Object.keys(cellDefaults).length > 0 ? { cellDefaults } : {}),
        ...(Object.keys(headerCellDefaults).length > 0
          ? { headerCellDefaults }
          : {}),
        ...(table.width.kind === 'percent'
          ? { width: Math.min(100, Math.max(1, Math.round(table.width.value))) }
          : {}),
        ...(hasHeader && !table.rows[0].isHeader
          ? { repeatHeaderOnPageBreak: false }
          : {}),
        ...this.tableKeeps(table),
        ...(table.floating ? { floating: tableFloating(table.floating) } : {}),
      },
    };
  }

  /**
   * `contextualSpacing`, which no prop states, applied as Word applies it:
   * between two paragraphs of the same style, the space after the first and
   * the space before the second go when the paragraph has it on. Written as
   * plain spacing, it then generates the same.
   */
  private contextualSpacing(
    blocks: readonly DocxIrBlock[]
  ): readonly DocxIrBlock[] {
    const styleOf = (block: DocxIrBlock | undefined): string | undefined =>
      block?.kind === 'paragraph'
        ? block.styleId ?? this.source.defaultParagraphStyleId ?? ''
        : undefined;
    let changed = false;
    const out = blocks.map((block, index) => {
      if (block.kind !== 'paragraph') return block;
      const truth = mergeParagraphFormatting(
        this.source.paragraph(block.styleId).paragraph,
        block.formatting
      );
      if (!truth.contextualSpacing) return block;
      const style = styleOf(block);
      const spacing = { ...block.formatting?.spacing };
      if (styleOf(blocks[index - 1]) === style && truth.spacing?.beforeTwips) {
        spacing.beforeTwips = 0;
      }
      if (styleOf(blocks[index + 1]) === style && truth.spacing?.afterTwips) {
        spacing.afterTwips = 0;
      }
      if (
        spacing.beforeTwips === block.formatting?.spacing?.beforeTwips &&
        spacing.afterTwips === block.formatting?.spacing?.afterTwips
      ) {
        return block;
      }
      changed = true;
      return { ...block, formatting: { ...block.formatting, spacing } };
    });
    return changed ? out : blocks;
  }

  /**
   * Word draws consecutive paragraphs with the same borders as one box: the
   * top border above the first, the bottom one below the last, none between.
   * Each paragraph is written with the sides it shows, since the generator
   * draws every paragraph's borders as its own.
   */
  private groupBorders(blocks: readonly DocxIrBlock[]): readonly DocxIrBlock[] {
    const key = (block: DocxIrBlock | undefined): string | undefined => {
      if (block?.kind !== 'paragraph') return undefined;
      const truth = mergeParagraphFormatting(
        this.source.paragraph(block.styleId).paragraph,
        block.formatting
      );
      const borders = truth.borders;
      if (!borders || borders.between) return undefined;
      const sides = (['top', 'bottom', 'left', 'right'] as const).map((side) =>
        drawn(borders[side])
      );
      if (!sides.some(Boolean)) return undefined;
      return JSON.stringify([
        sides,
        truth.indent?.leftTwips ?? 0,
        truth.indent?.rightTwips ?? 0,
      ]);
    };
    const keys = blocks.map(key);
    if (!keys.some((k, i) => k !== undefined && k === keys[i + 1])) {
      return blocks;
    }
    return blocks.map((block, index) => {
      const own = keys[index];
      if (own === undefined || block.kind !== 'paragraph') return block;
      const hide: Array<'top' | 'bottom'> = [];
      if (keys[index - 1] === own) hide.push('top');
      if (keys[index + 1] === own) hide.push('bottom');
      if (hide.length === 0) return block;
      const style = this.source.paragraph(block.styleId).paragraph.borders;
      const borders: DocxIrBorders = { ...block.formatting?.borders };
      for (const side of hide) {
        // A side the paragraph states itself goes; one its style gives is
        // turned off.
        if (style?.[side]) borders[side] = NO_SIDE;
        else delete borders[side];
      }
      return { ...block, formatting: { ...block.formatting, borders } };
    });
  }

  /**
   * The theme style `base` with these borders instead of its own, added to
   * the derived theme the first time a paragraph needs it.
   */
  private borderedStyle(
    base: string,
    borders: DocxIrParagraphFormatting['borders']
  ): string | undefined {
    const styles = (this.derived.theme.styles ?? {}) as Record<string, any>;
    const from = styles[base];
    if (!from) return undefined;
    const value = themeBorders(borders);
    const signature = `${base}\u0000${JSON.stringify(value ?? null)}`;
    let key = this.borderedStyles.get(signature);
    if (key) return key;
    key = `${base}Bordered`;
    for (let n = 2; key in styles; n += 1) key = `${base}Bordered${n}`;
    const copy: Record<string, unknown> = { ...from };
    delete copy.borders;
    styles[key] = { ...copy, ...(value ? { borders: value } : {}) };
    this.derived.theme.styles = styles as never;
    this.borderedStyles.set(signature, key);
    return key;
  }

  /** Whether every paragraph of a row keeps with the next, as Word reads it. */
  private rowKeeps(row: DocxIrTable['rows'][number]): boolean {
    const paragraphs = row.cells.flatMap((cell) =>
      cell.children.filter(
        (block): block is DocxIrParagraph => block.kind === 'paragraph'
      )
    );
    return (
      paragraphs.length > 0 &&
      paragraphs.every(
        (paragraph) =>
          mergeParagraphFormatting(
            this.source.paragraph(paragraph.styleId).paragraph,
            paragraph.formatting
          ).keepNext === true
      )
    );
  }

  /**
   * Keep-with-next on a table's rows, as the generator writes it back:
   * `keepInOnePage` on every row but the last, `keepNext` on the last. A row
   * keeps with the next when every paragraph in it does, which is how Word
   * holds a table on one page.
   */
  private tableKeeps(table: DocxIrTable): Record<string, boolean> {
    const keeps = (row: DocxIrTable['rows'][number]) => this.rowKeeps(row);
    const rows = table.rows;
    if (rows.length === 0) return {};
    const out: Record<string, boolean> = {};
    if (rows.length > 1 && rows.slice(0, -1).every(keeps)) {
      out.keepInOnePage = true;
    }
    if (keeps(rows[rows.length - 1])) out.keepNext = true;
    return out;
  }
}
