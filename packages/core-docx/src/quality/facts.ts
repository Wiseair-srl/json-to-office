import {
  chartEncodingFor,
  collectColorLiterals,
  collectFontFamilies,
  collectPlaceholders,
  hasUnitMarker,
  normalizeHex,
  normalizeHighchartsChart,
  type ChartInfoDesign,
  type PlaceholderKind,
  type PreparedDocument,
  type ProvenanceMap,
  type QualityFact,
  type TableAlignment,
  type TableColumnInfoDesign,
  type TableInfoDesign,
} from '@json-to-office/quality';
import type {
  ExpandedBlocks,
  FontRuntimeOpts,
  GenerationWarning,
} from '@json-to-office/shared';
import { DEFAULT_DOCX_RENDERER_ID } from '@json-to-office/shared-docx';
import {
  designCanvas,
  designColors,
  resolveDesignColor,
  typeScaleSizes,
  type BlockSlotRole,
} from '@json-to-office/shared';
import type { ComponentDefinition, ReportComponentDefinition } from '../types';
import type { ThemeConfig } from '../styles';
import {
  resolveThemeContext,
  type GenerationThemeContext,
} from '../core/generationContext';
import { createSectionProperties, getColumnSettings } from '../core/layout';
import { resolveTableModel, type TableSource } from '../core/tableModel';
import {
  resolveDocumentTree,
  type ResolvedDocumentTree,
} from '../core/structure';
import { normalizeDocument } from '../json/normalizer';
import {
  blockSlotBudgets,
  blockSlotRoles,
  expandBlocks,
  toAuthoredPointer,
  type BlockSourceMap,
} from '../blocks';
import { resolveFontSize } from '../styles/utils/styleHelpers';
import { statisticSizes } from '../styles/themeToStyles';
import { getThemeStyles } from '../themes/defaults';
import { relativeLengthToTwips } from '../utils/widthUtils';
import probe from 'probe-image-size';
import { collectDocxTextInventory, type DocxTextFact } from './text-inventory';
import { estimateTextWidthPt } from './text-metrics';

type Rec = Record<string, unknown>;

export interface DocxTableWidthFact extends QualityFact {
  kind: 'docx/table-width';
  totalWidthTwips: number;
  availableWidthTwips: number;
  hasExplicitWidth: boolean;
  allColumnsExplicit: boolean;
  pointSum: number;
  percentSum: number;
  /**
   * Authored explicit widths by column index (points as numbers, `"NN%"`
   * strings kept verbatim) — what a fix has to rescale. Columns without an
   * explicit width are absent.
   */
  explicitWidths: ReadonlyArray<{ index: number; width: number | string }>;
}

/**
 * A chart in a document — native or Highcharts — read into the vocabulary the
 * information-design rules speak.
 */
export interface DocxChartFact extends QualityFact, ChartInfoDesign {
  kind: 'docx/chart';
  /** `chart` or `highcharts`; the two answer the same questions differently. */
  componentName: string;
  /** Theme tokens a palette fix can name, in series order. */
  paletteTokens: readonly string[];
  /**
   * Drawn by a block definition rather than written by the author: `path`
   * names the invocation, which has no chart props a patch could set.
   */
  generated: boolean;
}

export interface DocxTableColumnFact extends TableColumnInfoDesign {
  /** The authored column already carries a `cellDefaults` object. */
  hasCellDefaults: boolean;
  /** The authored column declares a header cell an alignment can be set on. */
  hasHeader: boolean;
  /**
   * Body cells that state an alignment of their own. A column default never
   * reaches those, so a repair has to name them one by one.
   */
  cellsWithOwnAlignment: readonly number[];
  /**
   * Compiled from a block rather than written by the author. `path` then
   * names the slot that produced the column, which has no `cellDefaults` or
   * `header` to patch: the definition decides how it aligns.
   */
  generated: boolean;
}

/** A table, resolved through the same cascade the renderer draws it with. */
export interface DocxTableFact extends QualityFact, TableInfoDesign {
  kind: 'docx/table';
  columns: readonly DocxTableColumnFact[];
}

export interface DocxHeadingFact extends QualityFact {
  kind: 'docx/heading';
  level: number;
  previousLevel?: number;
  /**
   * A block compiled the heading. Its level is then the definition's or a
   * slot's, and `path` names that source — an invocation, a slot — not a
   * level prop a patch could set.
   */
  generated: boolean;
  /**
   * Whether the heading is bound to what follows it, from its own prop or
   * from the style the theme gives its level. Word breaks a page between an
   * unbound heading and its first paragraph without a second thought.
   */
  keepNext: boolean;
}

/**
 * A paragraph pinned into a floating frame — the one place in DOCX where the
 * author, not the layout engine, decides how much room the text gets. Flowed
 * body copy repaginates; a frame keeps its declared box and lets the text spill
 * or break inside it.
 */
export interface DocxFrameTextFact extends QualityFact {
  kind: 'docx/frame-text';
  text: string;
  fontSizePt: number;
  /** Height of one line, including the resolved line-spacing rule. */
  lineHeightPt: number;
  /** Signed tracking in points: negative when the run is condensed. */
  characterSpacingPt: number;
  frameWidthTwips: number;
  frameHeightTwips?: number;
  /** Frame top, when pinned with an absolute vertical offset. */
  offsetYTwips?: number;
  /** The paper edge — the last twip anything can render on. */
  pageBottomTwips: number;
  /** The longest whitespace-delimited token — the one with nowhere to wrap. */
  longestWord: string;
  /**
   * Resolved anchor when the frame is pinned by numeric offsets; an unstated
   * axis pins at 0, exactly as the compiler resolves it. Absent for
   * alignment-positioned frames and for percentage offsets, which this static
   * pass does not resolve.
   */
  absoluteOffsetTwips?: { x: number; y: number };
  /**
   * What each axis's offset is measured from — `page` unless authored.
   * Offsets are only comparable between frames sharing both references.
   */
  anchorHorizontal: string;
  anchorVertical: string;
  /**
   * Shared by consecutive paragraphs whose frame properties are identical.
   * OOXML merges those into one flowing frame (§17.3.1.11 — the stock stat
   * cards stack number, caption and body this way), so their texts stack
   * inside the box rather than painting over each other. Any rule comparing
   * frame rects must treat a chain as a single frame.
   */
  frameChainId: string;
  /**
   * Top-level flow this frame renders in. Every top-level `section` starts a
   * new page, so frames in different flows never share one; top-level content
   * outside any section shares the flow it lands in.
   */
  flowIndex: number;
}

/**
 * A `<text>` element inside an inline SVG, with the canvas it has to sit in.
 * SVG has no overflow rule to fall back on: a baseline past the viewBox is
 * simply not painted, and the words leave the document's text layer with it.
 */
export interface DocxSvgTextFact extends QualityFact {
  kind: 'docx/svg-text';
  content: string;
  /** Baseline position and nominal size, in viewBox units. */
  baselineY: number;
  fontSizeUnits: number;
  viewBoxMinY: number;
  viewBoxHeight: number;
}

/**
 * A paragraph or heading whose line box is pinned with `exactly` — the one
 * line-spacing form that is an absolute height rather than a floor the line may
 * grow past. `atLeast` and the multiples can only ever be as tall as the text
 * needs; an exact box keeps its stated height and the glyphs are clipped to it.
 */
export interface DocxLineBoxFact extends QualityFact {
  kind: 'docx/line-box';
  /** The pinned box, in points. */
  lineBoxPt: number;
  /** Size of the text inside it: authored, defaulted, or from the style. */
  fontSizePt: number;
  /** Whether the size came from the component rather than the paragraph style. */
  fontSizeAuthored: boolean;
  /**
   * Whether `path` addresses a member of the authored document. A line box
   * arriving through `componentDefaults` has no such member, and an RFC 6902
   * `add` under a parent that does not exist fails instead of repairing.
   */
  patchable: boolean;
}

/** The resolved theme, as the brand rules see it. */
export interface DocxThemeFact extends QualityFact {
  kind: 'docx/theme';
  themeName: string;
  /** Token name to `#RRGGBB`, for every palette entry that resolves. */
  paletteHexes: Readonly<Record<string, string>>;
  fontFamilies: readonly string[];
  /**
   * Every size the theme paints, ascending: each named style, each font role
   * and, where the theme declares a type scale, every step of it. A size an
   * author writes by hand is on the theme's scale when it is in this list.
   */
  typeScalePt: readonly number[];
  /** Style key (`heading2`, `normal`, a `themeStyle`) to the size it paints. */
  roleSizesPt: Readonly<Record<string, number>>;
}

/**
 * One painted size, wherever the document paints it: a paragraph, a heading, a
 * table cell, a line of a running head. `role` is the style the size belongs
 * to; `authored` says the size was written rather than inherited, and then
 * `sizePath` is the pointer that wrote it — the only thing a fix can replace.
 * `generated` says a block compiled the node, so its pointer is not the
 * author's to patch.
 */
export interface DocxTextSizeFact extends QualityFact {
  kind: 'docx/text-size';
  role: string;
  fontSizePt: number;
  authored: boolean;
  generated: boolean;
  /** Pointer to the authored size value; absent when the size is inherited. */
  sizePath?: string;
}

/** A colour written as a literal rather than as a theme token. */
export interface DocxColorFact extends QualityFact {
  kind: 'docx/color';
  raw: string;
  hex: string;
}

/** A font family the document asks for by name. */
export interface DocxFontFact extends QualityFact {
  kind: 'docx/font-family';
  family: string;
}

/**
 * One text slot of a block, counted against the budget the block declares.
 * The path is the authored slot, so a finding lands where the author writes.
 */
export interface DocxBlockSlotFact extends QualityFact {
  kind: 'docx/block-slot';
  block: string;
  slot: string;
  words: number;
  maxWords: number;
}

/** One authored string that reads as a placeholder rather than as content. */
export interface DocxPlaceholderFact extends QualityFact {
  kind: 'docx/placeholder';
  text: string;
  placeholderKind: PlaceholderKind;
  pattern: string;
  excerpt: string;
}

/**
 * A role-bearing slot of a block invocation, present or not. A profile reads
 * these to require a takeaway under every chart or a source under every
 * table; the theme that styles them never adds a requirement.
 */
export interface DocxChromeSlotFact extends QualityFact {
  kind: 'docx/chrome-slot';
  block: string;
  slot: string;
  role: BlockSlotRole;
  present: boolean;
  /** The invocation the slot belongs to. */
  invocation: string;
}

/**
 * What a top-level section carries once blocks have expanded: a header, a
 * footer, and a page-number field in either. A profile decides whether a
 * body section owes a running head; the first section is where a cover lives.
 */
export interface DocxSectionChromeFact extends QualityFact {
  kind: 'docx/section-chrome';
  index: number;
  header: boolean;
  footer: boolean;
  pageNumber: boolean;
}

/**
 * What a top-level section holds once blocks have expanded: whether anything
 * reaches the page at all, and whether a heading opens it. A profile decides
 * whether either is required; the theme never does.
 */
export interface DocxSectionFact extends QualityFact {
  kind: 'docx/section';
  index: number;
  /** Paragraphs, list items, table cells, captions — text a reader sees. */
  words: number;
  /** Figures a section carries without words: a chart, a table, an image. */
  exhibits: number;
  headings: number;
  /** Any text of its own reaches the page: a heading, a contents field, copy. */
  rendersText: boolean;
}

/**
 * The document's outline as a whole: how many headings it carries and whether
 * it offers a table of contents to reach them by.
 */
export interface DocxOutlineFact extends QualityFact {
  kind: 'docx/outline';
  headings: number;
  contents: boolean;
}

/**
 * A drawn image and what is known about the asset behind it. `naturalRatio`
 * is present only when the asset could be read where it stands — a data URI
 * or inline SVG markup. A path is resolved at generation, not here, so a
 * distorted file-backed image is the rendered pass's to catch.
 */
export interface DocxImageFact extends QualityFact {
  kind: 'docx/image';
  alt?: string;
  /** Whether a caption paragraph follows the image in reading order. */
  captioned: boolean;
  drawnRatio?: number;
  naturalRatio?: number;
  /** `width` and `height` as the author wrote them, when both are pixels. */
  authoredSizePx?: { width: number; height: number };
}

/**
 * How wide a line of body copy runs, in characters. The measure is the
 * section's usable width; the characters are what the body face fits in it.
 */
export interface DocxMeasureFact extends QualityFact {
  kind: 'docx/measure';
  index: number;
  charactersPerLine: number;
  widthTwips: number;
  fontSizePt: number;
}

export type DocxQualityFact =
  | DocxTextFact
  | DocxSectionFact
  | DocxOutlineFact
  | DocxImageFact
  | DocxMeasureFact
  | DocxChromeSlotFact
  | DocxSectionChromeFact
  | DocxTableWidthFact
  | DocxHeadingFact
  | DocxFrameTextFact
  | DocxSvgTextFact
  | DocxLineBoxFact
  | DocxPlaceholderFact
  | DocxBlockSlotFact
  | DocxThemeFact
  | DocxTextSizeFact
  | DocxColorFact
  | DocxFontFact
  | DocxChartFact
  | DocxTableFact;

export interface DocxQualityModel {
  authored: ReportComponentDefinition;
  /** Theme context over the expanded tree: every block lowered in place. */
  context: GenerationThemeContext;
  document: ResolvedDocumentTree;
  themeName: string;
}

/** What `PreparedDocument.metadata.blocks` carries once a block expanded. */
export interface DocxBlocksMetadata {
  /** Expanded pointer → authored pointer, for every compiled region. */
  sourceMap: BlockSourceMap;
  /** Authored pointers of the expanded blocks. */
  blocks: readonly string[];
  /** The compiled form: the document with every block lowered in place. */
  document: ReportComponentDefinition;
}

export interface PrepareDocxQualityOptions {
  customThemes?: Record<string, ThemeConfig>;
  fonts?: FontRuntimeOpts;
  warnings?: GenerationWarning[];
  context?: GenerationThemeContext;
  renderer?: string;
  /**
   * The expansion a plugin host already ran over `context.document`: blocks
   * and registered code components lowered together, with the source map
   * back to what the author wrote. Given, preparation reads it instead of
   * expanding blocks alone, so a fact about a plugin's output reports at the
   * invocation that emitted it.
   */
  expanded?: ExpandedBlocks<ReportComponentDefinition>;
}

function asRecord(value: unknown): Rec | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Rec)
    : undefined;
}

interface PageBox {
  availableWidthTwips: number;
  /**
   * The paper edge, not the text area. Floating frames are anchored to the
   * page and routinely sit inside the bottom margin by design — every running
   * footer in the stock reports does. Only the sheet itself is a hard floor.
   */
  pageBottomTwips: number;
}

function pageBox(
  theme: ThemeConfig,
  themeName: string,
  pageOverride?: unknown
): PageBox {
  const page = createSectionProperties(
    getColumnSettings('single'),
    theme,
    themeName,
    'nextPage',
    pageOverride as Parameters<typeof createSectionProperties>[4]
  ).page;
  return {
    availableWidthTwips: Math.max(
      0,
      page.size.width -
        page.margin.left -
        page.margin.right -
        (page.margin.gutter ?? 0)
    ),
    pageBottomTwips: page.size.height,
  };
}

function tableFact(
  props: Rec,
  path: string,
  availableWidthTwips: number
): DocxTableWidthFact | undefined {
  const columns = Array.isArray(props.columns) ? props.columns : undefined;
  if (!columns) return undefined;

  let totalWidthTwips = 0;
  let hasExplicitWidth = false;
  let pointSum = 0;
  let percentSum = 0;
  const explicitWidths: Array<{ index: number; width: number | string }> = [];

  columns.forEach((column, index) => {
    const width = asRecord(column)?.width;
    if (typeof width === 'number' && Number.isFinite(width)) {
      hasExplicitWidth = true;
      explicitWidths.push({ index, width });
      totalWidthTwips += relativeLengthToTwips(width, availableWidthTwips);
      pointSum += width;
    } else if (typeof width === 'string') {
      hasExplicitWidth = true;
      const percent = width.trim().endsWith('%')
        ? Number(width.trim().slice(0, -1))
        : Number.NaN;
      if (Number.isFinite(percent)) {
        explicitWidths.push({ index, width });
        percentSum += percent;
        // relativeLengthToTwips clamps anything past 100% to zero for the
        // renderer; the fact must carry the authored width or the widest
        // tables of all report as clean.
        totalWidthTwips += Math.max(
          0,
          Math.round((availableWidthTwips * percent) / 100)
        );
      }
    }
  });

  return {
    id: `docx:table-width:${path}`,
    kind: 'docx/table-width',
    path: `${path}/props/columns`,
    totalWidthTwips,
    availableWidthTwips,
    hasExplicitWidth,
    allColumnsExplicit: explicitWidths.length === columns.length,
    pointSum,
    percentSum,
    explicitWidths,
  };
}

/**
 * Theme slots that can carry a data series, in the order a palette hands them
 * out. Named to match the PPTX theme, so both formats say the same thing.
 */
const SERIES_COLOR_TOKENS: readonly string[] = [
  'primary',
  'accent',
  'secondary',
  'accent4',
  'accent5',
  'accent6',
];

function chartFact(
  node: Rec,
  props: Rec,
  path: string,
  paletteTokens: readonly string[]
): DocxChartFact | undefined {
  const base = {
    id: `docx:chart:${path}`,
    kind: 'docx/chart' as const,
    path,
    componentName: typeof node.name === 'string' ? node.name : '',
    paletteTokens,
    generated: false,
  };

  if (node.name === 'highcharts') {
    const shape = normalizeHighchartsChart(props.options);
    return {
      ...base,
      chartType: shape.chartType,
      encoding: shape.encoding,
      threeD: shape.threeD,
      seriesCount: shape.seriesCount,
      categoryCount: shape.categoryCount,
      // A config that names no `colors` is painted in the theme's chart
      // palette at render, so the series are the document's whenever the
      // theme has a palette to give; only a theme with none leaves them to
      // the export server's default.
      seriesColorsStated: shape.seriesColorsStated || paletteTokens.length > 0,
      seriesColorsPath: `${path}/props/options`,
      ...(shape.valueAxisMin !== undefined && {
        valueAxisMin: shape.valueAxisMin,
      }),
      unitStated: shape.unitStated,
      annotation: {
        stated: shape.annotationStated,
        path,
        slot: 'props.options.caption.text',
      },
    };
  }

  const chartType = typeof props.type === 'string' ? props.type : '';
  if (chartType === '') return undefined;
  const series = Array.isArray(props.data) ? props.data : [];
  const categoryCount = Math.max(
    0,
    ...series.map((entry) => {
      const record = asRecord(entry);
      const labels = Array.isArray(record?.labels) ? record.labels.length : 0;
      const values = Array.isArray(record?.values) ? record.values.length : 0;
      return Math.max(labels, values);
    })
  );
  const caption = typeof props.caption === 'string' ? props.caption : '';
  const title = typeof props.title === 'string' ? props.title : '';

  return {
    ...base,
    chartType,
    encoding: chartEncodingFor(chartType),
    // No 3D type exists in the DOCX chart schema — `office-open` draws none —
    // so this is always false here, and stays a field rather than an omission
    // so both formats answer the same questions.
    threeD: false,
    seriesCount: series.length,
    categoryCount,
    seriesColorsStated:
      Array.isArray(props.chartColors) && props.chartColors.length > 0,
    seriesColorsPath: `${path}/props/chartColors`,
    // No `valueAxisMin`: a DOCX chart has no axis-floor property, so the
    // baseline is always the renderer's, which starts a bar at zero.
    unitStated:
      hasUnitMarker(
        typeof props.valAxisTitle === 'string' ? props.valAxisTitle : ''
      ) ||
      hasUnitMarker(title) ||
      hasUnitMarker(caption),
    annotation: {
      stated: caption.trim() !== '',
      path,
      slot: 'props.caption',
    },
  };
}

const DOCX_ALIGNMENTS = new Set(['left', 'center', 'right', 'justify']);

/** The text a resolved cell shows; a component cell is content, not a number. */
function resolvedCellText(content: unknown): string {
  if (Array.isArray(content)) {
    // A cell of several paragraphs reads as its lines.
    return content.map(resolvedCellText).join('\n');
  }
  return typeof content === 'string' ? content : '[component]';
}

/** Whether the authored table said anything at all about its own borders. */
function statesOwnBorders(authored: Rec | undefined): boolean {
  if (!authored) return false;
  if (
    authored.borderSize !== undefined ||
    authored.borderColor !== undefined ||
    authored.hideBorders !== undefined
  ) {
    return true;
  }
  const layers = [
    asRecord(authored.cellDefaults),
    asRecord(authored.headerCellDefaults),
  ];
  if (
    layers.some(
      (layer) =>
        layer?.borderSize !== undefined || layer?.borderColor !== undefined
    )
  ) {
    return true;
  }
  const columns = Array.isArray(authored.columns) ? authored.columns : [];
  return columns.some((column) => {
    const record = asRecord(column);
    const defaults = asRecord(record?.cellDefaults);
    return (
      defaults?.borderSize !== undefined || defaults?.borderColor !== undefined
    );
  });
}

/**
 * A table, read through the same cascade `office-open` draws it with.
 *
 * Alignment and borders both come from `resolveTableModel` rather than from
 * the authored props: a cell's alignment is decided across four layers, and
 * reading only the top one would call a right-aligned column left-aligned
 * whenever the table set the alignment once for every cell in it.
 *
 * The grid question is the exception, and is asked of the *authored* table.
 * Word's own baseline is a box around every cell, so a resolved-border test
 * reports every table that never mentioned its borders — one finding per
 * table for a decision the theme took once, for the document.
 */
function tableDesignFact(
  props: Rec,
  path: string,
  theme: ThemeConfig,
  themeName: string,
  authored: Rec | undefined
): DocxTableFact | undefined {
  const authoredColumns = Array.isArray(props.columns) ? props.columns : [];
  if (authoredColumns.length === 0) return undefined;

  const model = resolveTableModel(
    props as unknown as TableSource<unknown, unknown, unknown>,
    theme,
    themeName
  );
  const bodyRows = model.rows;
  const drawnRows = bodyRows.length + (model.header ? 1 : 0);
  if (drawnRows === 0) return undefined;

  const fullGrid =
    statesOwnBorders(authored) &&
    [...(model.header ? [model.header] : []), ...bodyRows].every((row) =>
      row.cells.every((cell) =>
        (['top', 'right', 'bottom', 'left'] as const).every(
          (side) => !cell.borders[side].hidden && cell.borders[side].size > 0
        )
      )
    );

  const columns: DocxTableColumnFact[] = authoredColumns.map(
    (column, index) => {
      const authoredColumn = asRecord(column) ?? {};
      const cells = Array.isArray(authoredColumn.cells)
        ? authoredColumn.cells
        : [];
      const alignments = new Set<TableAlignment>();
      const values: string[] = [];
      bodyRows.forEach((row) => {
        const cell = row.cells[index];
        if (!cell || cell.missing) return;
        values.push(resolvedCellText(cell.content));
        alignments.add(cell.horizontalAlignment);
      });
      const header = model.header?.cells[index];
      return {
        index,
        path: `${path}/props/columns/${index}`,
        ...(header?.content !== undefined && {
          header: resolvedCellText(header.content),
        }),
        values,
        alignment:
          alignments.size === 1
            ? [...alignments][0]
            : alignments.size === 0
              ? 'left'
              : 'mixed',
        hasCellDefaults: asRecord(authoredColumn.cellDefaults) !== undefined,
        hasHeader: asRecord(authoredColumn.header) !== undefined,
        generated: false,
        cellsWithOwnAlignment: cells.flatMap((cell, cellIndex) => {
          const alignment = asRecord(cell)?.horizontalAlignment;
          return typeof alignment === 'string' &&
            DOCX_ALIGNMENTS.has(alignment) &&
            alignment !== 'right'
            ? [cellIndex]
            : [];
        }),
      };
    }
  );

  return {
    id: `docx:table-design:${path}`,
    kind: 'docx/table',
    path,
    columns,
    rowCount: drawnRows,
    fullGrid,
  };
}

const TWIPS_PER_POINT = 20;
/** Word's single-spaced line box for a typical Latin face. */
const SINGLE_LINE_RATIO = 1.2;

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

/** Resolved line box in points for the `font.lineSpacing` union. */
function lineHeightPt(fontSizePt: number, spacing: unknown): number {
  const rule = asRecord(spacing);
  const value = finiteNumber(rule?.value);
  switch (rule?.type) {
    // `exactly` is an absolute line box, and display type routinely sets it
    // below the font size — reading it as a multiplier would inflate every
    // estimate on exactly the headings that matter most.
    case 'exactly':
      return value ?? fontSizePt * SINGLE_LINE_RATIO;
    case 'atLeast':
      return Math.max(value ?? 0, fontSizePt * SINGLE_LINE_RATIO);
    case 'multiple':
      return fontSizePt * SINGLE_LINE_RATIO * (value ?? 1);
    default:
      return fontSizePt * SINGLE_LINE_RATIO;
  }
}

/** Signed tracking in points; the authored unit is twentieths of a point. */
function characterSpacingPt(spacing: unknown): number {
  const rule = asRecord(spacing);
  const value = finiteNumber(rule?.value);
  if (rule === undefined || value === undefined) return 0;
  return rule.type === 'condensed'
    ? -value / TWIPS_PER_POINT
    : value / TWIPS_PER_POINT;
}

/**
 * The member `pointer` addresses in `root`, or undefined. Tokens here are the
 * fixed names and array indices this walk builds, so RFC 6901 escaping never
 * arises.
 */
function nodeAtPointer(root: unknown, pointer: string): unknown {
  let current: unknown = root;
  for (const token of pointer.split('/').slice(1)) {
    if (Array.isArray(current)) {
      const index = Number(token);
      if (!Number.isInteger(index)) return undefined;
      current = current[index];
      continue;
    }
    const record = asRecord(current);
    if (!record) return undefined;
    current = record[token];
  }
  return current;
}

/** Whether `pointer` addresses a member of `root`. */
function pointerExists(root: unknown, pointer: string): boolean {
  return nodeAtPointer(root, pointer) !== undefined;
}

/**
 * The theme style a component inherits its run size from when it states none.
 * Mirrors the compiler: a heading takes `heading{level}`, a paragraph takes its
 * `themeStyle` — including the display-only heading clones, which are built
 * from the same style — and everything else falls back to `normal`.
 */
function styleKey(node: Rec, props: Rec): string {
  if (node.name === 'heading') {
    return `heading${finiteNumber(props.level) ?? 1}`;
  }
  return typeof props.themeStyle === 'string' && props.themeStyle !== ''
    ? props.themeStyle
    : 'normal';
}

/** The theme's styles and font table, resolved once for the whole walk. */
interface Typography {
  styles: Rec;
  theme: ThemeConfig;
}

/**
 * Size of the text a line box has to hold. An unstated size is not unknown
 * here the way it is for frame geometry: the run inherits the paragraph style,
 * which is the size Word will lay out, and the collapsed-box question cannot
 * be asked without it. The style states a size or names a theme font that
 * carries one — the same two steps the compiler takes.
 */
function effectiveFontSize(
  node: Rec,
  props: Rec,
  typography: Typography
): { fontSizePt: number; authored: boolean } | undefined {
  const authored = finiteNumber(asRecord(props.font)?.size);
  if (authored !== undefined) return { fontSizePt: authored, authored: true };
  const { styles, theme } = typography;
  const style =
    asRecord(styles[styleKey(node, props)]) ?? asRecord(styles.normal);
  const stated = finiteNumber(style?.size);
  if (stated !== undefined) return { fontSizePt: stated, authored: false };
  const reference =
    style?.font === 'heading' ||
    style?.font === 'body' ||
    style?.font === 'mono' ||
    style?.font === 'light'
      ? style.font
      : undefined;
  const inherited = resolveFontSize(theme, reference);
  return inherited === undefined
    ? undefined
    : { fontSizePt: inherited, authored: false };
}

/**
 * The absolute line box a component pins, with the pointer that states it.
 * `compileSpacing` reads the top-level spelling before the one under `font`,
 * so a top-level rule that is not `exactly` hides an exact box below it.
 */
function pinnedLineBox(
  props: Rec,
  path: string
): { lineBoxPt: number; pointer: string } | undefined {
  const candidates: ReadonlyArray<[unknown, string]> = [
    [props.lineSpacing, `${path}/props/lineSpacing`],
    [asRecord(props.font)?.lineSpacing, `${path}/props/font/lineSpacing`],
  ];
  for (const [spacing, pointer] of candidates) {
    if (spacing === undefined) continue;
    // A bare number is a multiple of single spacing, never an absolute box.
    const rule = asRecord(spacing);
    if (rule?.type !== 'exactly') return undefined;
    const lineBoxPt = finiteNumber(rule.value);
    return lineBoxPt === undefined ? undefined : { lineBoxPt, pointer };
  }
  return undefined;
}

function lineBoxFact(
  node: Rec,
  props: Rec,
  path: string,
  typography: Typography,
  authored: unknown
): DocxLineBoxFact | undefined {
  // No glyphs, nothing to clip: an empty paragraph with a collapsed box is how
  // a thin spacer rule is drawn, and the stock templates draw them that way.
  if (typeof props.text !== 'string' || props.text.trim() === '') {
    return undefined;
  }
  const pinned = pinnedLineBox(props, path);
  if (!pinned) return undefined;
  const size = effectiveFontSize(node, props, typography);
  if (size === undefined) return undefined;
  return {
    id: `docx:line-box:${path}`,
    kind: 'docx/line-box',
    path: pinned.pointer,
    lineBoxPt: pinned.lineBoxPt,
    fontSizePt: size.fontSizePt,
    fontSizeAuthored: size.authored,
    patchable: pointerExists(authored, pinned.pointer),
  };
}

/**
 * The frame properties that decide OOXML frame identity: consecutive
 * paragraphs are one flowing frame exactly when all of these agree.
 */
function frameSignature(floating: Rec): string {
  const horizontal = asRecord(floating.horizontalPosition);
  const vertical = asRecord(floating.verticalPosition);
  return JSON.stringify([
    floating.width ?? null,
    floating.height ?? null,
    horizontal?.offset ?? null,
    horizontal?.relative ?? null,
    horizontal?.align ?? null,
    vertical?.offset ?? null,
    vertical?.relative ?? null,
    vertical?.align ?? null,
    asRecord(floating.wrap)?.type ?? null,
  ]);
}

function frameTextFact(
  props: Rec,
  path: string,
  page: PageBox,
  frameChainId: string,
  flowIndex: number
): DocxFrameTextFact | undefined {
  const floating = asRecord(props.floating);
  const frameWidthTwips = finiteNumber(floating?.width);
  if (frameWidthTwips === undefined) return undefined;

  const text = typeof props.text === 'string' ? props.text : '';
  if (text.trim() === '') return undefined;

  const font = asRecord(props.font);
  const fontSizePt = finiteNumber(font?.size);
  // Without an authored size the theme decides, and the theme's body size is
  // never the reason a frame overflows. Staying silent beats guessing.
  if (fontSizePt === undefined) return undefined;

  const longestWord = text
    .split(/\s+/)
    .reduce(
      (longest, word) => (word.length > longest.length ? word : longest),
      ''
    );
  const horizontal = asRecord(floating?.horizontalPosition);
  const vertical = asRecord(floating?.verticalPosition);
  const offsetX = finiteNumber(horizontal?.offset);
  const offsetY = finiteNumber(vertical?.offset);
  // The compiler switches to absolute placement when either axis states an
  // offset, pinning the unstated axis at 0. A percentage offset would need
  // the resolver, so the anchor stays unresolved rather than guessed.
  const absolutelyPinned =
    horizontal?.offset !== undefined || vertical?.offset !== undefined;
  const resolvable =
    (horizontal?.offset === undefined || offsetX !== undefined) &&
    (vertical?.offset === undefined || offsetY !== undefined);

  return {
    id: `docx:frame-text:${path}`,
    kind: 'docx/frame-text',
    path,
    text,
    fontSizePt,
    lineHeightPt: lineHeightPt(fontSizePt, font?.lineSpacing),
    characterSpacingPt: characterSpacingPt(font?.characterSpacing),
    frameWidthTwips,
    ...(finiteNumber(floating?.height) !== undefined && {
      frameHeightTwips: finiteNumber(floating?.height) as number,
    }),
    ...(offsetY !== undefined && { offsetYTwips: offsetY }),
    pageBottomTwips: page.pageBottomTwips,
    longestWord,
    ...(absolutelyPinned &&
      resolvable && {
        absoluteOffsetTwips: { x: offsetX ?? 0, y: offsetY ?? 0 },
      }),
    anchorHorizontal:
      typeof horizontal?.relative === 'string' ? horizontal.relative : 'page',
    anchorVertical:
      typeof vertical?.relative === 'string' ? vertical.relative : 'page',
    frameChainId,
    flowIndex,
  };
}

const SVG_VIEWBOX =
  /viewBox\s*=\s*"\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+(-?[\d.]+)\s*"/;
const SVG_TEXT = /<text\b([^>]*)>([^<]*)<\/text>/g;
const SVG_ATTR = (name: string) =>
  new RegExp(`\\b${name}\\s*=\\s*"(-?[\\d.]+)"`);

/**
 * Text baselines in an inline SVG, paired with the canvas they must fall
 * inside. Regex rather than a parser: this reads one authored attribute set on
 * a flat element, and core-docx has no XML dependency to lean on.
 */
function svgTextFacts(props: Rec, path: string): DocxSvgTextFact[] {
  const svg = typeof props.svg === 'string' ? props.svg : undefined;
  if (!svg) return [];
  const box = SVG_VIEWBOX.exec(svg);
  if (!box) return [];
  const viewBoxMinY = Number(box[2]);
  const viewBoxHeight = Number(box[4]);
  if (!Number.isFinite(viewBoxMinY) || !Number.isFinite(viewBoxHeight)) {
    return [];
  }

  const facts: DocxSvgTextFact[] = [];
  let match: RegExpExecArray | null;
  SVG_TEXT.lastIndex = 0;
  let index = 0;
  while ((match = SVG_TEXT.exec(svg)) !== null) {
    const [, attributes, content] = match;
    const baselineY = Number(SVG_ATTR('y').exec(attributes)?.[1]);
    if (!Number.isFinite(baselineY)) {
      index += 1;
      continue;
    }
    const fontSizeUnits = Number(
      SVG_ATTR('font-size').exec(attributes)?.[1] ?? 0
    );
    facts.push({
      id: `docx:svg-text:${path}:${index}`,
      kind: 'docx/svg-text',
      path: `${path}/props/svg`,
      content: content.trim(),
      baselineY,
      fontSizeUnits: Number.isFinite(fontSizeUnits) ? fontSizeUnits : 0,
      viewBoxMinY,
      viewBoxHeight,
    });
    index += 1;
  }
  return facts;
}

function walkActive(
  node: unknown,
  path: string,
  page: PageBox,
  visit: (node: Rec, path: string, page: PageBox) => void
): void {
  const rec = asRecord(node);
  if (!rec || rec.enabled === false) return;
  visit(rec, path, page);
  const children = Array.isArray(rec.children) ? rec.children : [];
  children.forEach((child, index) =>
    walkActive(child, `${path}/children/${index}`, page, visit)
  );
}

/**
 * The size a text node paints and where it was written, as a fact with no
 * provenance yet: `addFact` maps the pointers, and the caller decides whether
 * a block generated it.
 */
function textSizeFact(
  node: Rec,
  props: Rec,
  path: string,
  typography: Typography,
  role?: string
): Omit<DocxTextSizeFact, 'generated'> | undefined {
  const size = effectiveFontSize(node, props, typography);
  if (size === undefined) return undefined;
  return {
    id: `docx:text-size:${path}`,
    kind: 'docx/text-size',
    path,
    role: role ?? styleKey(node, props),
    fontSizePt: size.fontSizePt,
    authored: size.authored,
    ...(size.authored && { sizePath: `${path}/props/font/size` }),
  };
}

/**
 * Sizes a statistic paints: its figure, the unit and trend set beside it, and
 * the description under it, as `statisticSizes` decides them for the theme —
 * the one resolver the style set and the compiler share. None is authored —
 * the component takes a `size` name, not points — so these count toward what
 * the page shows and offer nothing to patch.
 */
function statisticSizeFacts(
  props: Rec,
  path: string,
  typography: Typography
): Array<Omit<DocxTextSizeFact, 'generated'>> {
  const sizes = statisticSizes(typography.theme as ThemeConfig, props.size);
  const present = (value: unknown) =>
    value !== undefined && value !== null && String(value).trim() !== '';
  const facts: Array<Omit<DocxTextSizeFact, 'generated'>> = [];
  const add = (suffix: string, role: string, fontSizePt: number) =>
    facts.push({
      id: `docx:text-size:${path}:${suffix}`,
      kind: 'docx/text-size',
      path,
      role,
      fontSizePt,
      authored: false,
    });
  if (present(props.number)) add('number', 'statistic', sizes.number);
  if (present(props.unit) || present(props.trend) || present(props.trendValue))
    add('suffix', 'statistic-suffix', sizes.suffix);
  if (present(props.description))
    add('description', 'statistic-description', sizes.description);
  return facts;
}

/**
 * Sizes a contents field paints: one per level it collects, where the theme
 * styles that level's entries at a size of its own. An entry the theme leaves
 * unstyled reads at the body size the document already counts.
 */
function tocSizeFacts(
  props: Rec,
  path: string,
  typography: Typography
): Array<Omit<DocxTextSizeFact, 'generated'>> {
  const depth = asRecord(props.depth);
  const from = finiteNumber(depth?.from) ?? 1;
  const to = finiteNumber(depth?.to) ?? 3;
  const facts: Array<Omit<DocxTextSizeFact, 'generated'>> = [];
  for (let level = from; level <= to; level++) {
    const size = finiteNumber(asRecord(typography.styles[`TOC${level}`])?.size);
    if (size === undefined) continue;
    facts.push({
      id: `docx:text-size:${path}:toc${level}`,
      kind: 'docx/text-size',
      path,
      role: `toc${level}`,
      fontSizePt: size,
      authored: false,
    });
  }
  return facts;
}

/**
 * Sizes a table paints. Two kinds, because a table has two: the size an
 * author wrote on a cell, a column's defaults or the table's — reported at
 * the pointer that wrote it — and the size every cell nobody touched
 * inherits, which no fix can move but which the page shows all the same.
 *
 * Authored sizes are read off the authored props rather than the resolved
 * ones: the theme's `componentDefaults.table` is merged into a table's props
 * before this walk sees it, so a resolved `cellDefaults.font.size` is usually
 * the theme talking, not the author.
 */
function tableTextSizeFacts(
  props: Rec,
  authored: Rec | undefined,
  path: string,
  typography: Typography,
  page: PageBox
): Array<Omit<DocxTextSizeFact, 'generated'>> {
  const facts: Array<Omit<DocxTextSizeFact, 'generated'>> = [];
  const sizeOf = (holder: unknown): number | undefined =>
    finiteNumber(asRecord(asRecord(holder)?.font)?.size);
  const authoredSize = (
    holder: unknown,
    pointer: string,
    role: string
  ): void => {
    const size = sizeOf(holder);
    if (size === undefined) return;
    facts.push({
      id: `docx:text-size:${pointer}`,
      kind: 'docx/text-size',
      path: pointer,
      role,
      fontSizePt: size,
      authored: true,
      sizePath: `${pointer}/font/size`,
    });
  };
  // A cell holds a string or a component. A component of its own carries its
  // own size, and lives under `content` rather than among the children the
  // walk reaches, so it is visited here or nowhere.
  const cellContent = (
    holder: unknown,
    pointer: string,
    role: string
  ): void => {
    const held = asRecord(holder)?.content;
    // A cell of several paragraphs: each component item, where it stands.
    const contents: Array<[unknown, string]> = Array.isArray(held)
      ? held.map((item, index) => [item, `${pointer}/content/${index}`])
      : [[held, `${pointer}/content`]];
    for (const [content, at] of contents) {
      if (asRecord(content) === undefined) continue;
      visitCellComponent(content, at, role);
    }
  };
  const visitCellComponent = (
    content: unknown,
    at: string,
    role: string
  ): void => {
    walkActive(content, at, page, (node, nodePath) => {
      if (node.name !== 'paragraph' && node.name !== 'heading') return;
      const nodeProps = asRecord(node.props) ?? {};
      if (typeof nodeProps.text !== 'string' || nodeProps.text.trim() === '')
        return;
      const fact = textSizeFact(node, nodeProps, nodePath, typography, role);
      if (fact) facts.push(fact);
    });
  };
  if (authored) {
    authoredSize(
      authored.cellDefaults,
      `${path}/props/cellDefaults`,
      'tableCell'
    );
    authoredSize(
      authored.headerCellDefaults,
      `${path}/props/headerCellDefaults`,
      'tableHeader'
    );
    const columns = Array.isArray(authored.columns) ? authored.columns : [];
    columns.forEach((column, index) => {
      const record = asRecord(column) ?? {};
      const columnPath = `${path}/props/columns/${index}`;
      authoredSize(
        record.cellDefaults,
        `${columnPath}/cellDefaults`,
        'tableCell'
      );
      authoredSize(record.header, `${columnPath}/header`, 'tableHeader');
      cellContent(record.header, `${columnPath}/header`, 'tableHeader');
      const cells = Array.isArray(record.cells) ? record.cells : [];
      cells.forEach((cell, cellIndex) => {
        authoredSize(cell, `${columnPath}/cells/${cellIndex}`, 'tableCell');
        cellContent(cell, `${columnPath}/cells/${cellIndex}`, 'tableCell');
      });
    });
  }
  // What every untouched cell inherits, off the resolved defaults: the
  // theme's `tableCell` and `tableHeader` roles, unless the author moved them.
  for (const [key, role] of [
    ['cellDefaults', 'tableCell'],
    ['headerCellDefaults', 'tableHeader'],
  ] as const) {
    const size = sizeOf(props[key]);
    if (size === undefined) continue;
    facts.push({
      id: `docx:text-size:${path}:${role}`,
      kind: 'docx/text-size',
      path,
      role,
      fontSizePt: size,
      authored: false,
    });
  }
  return facts;
}

export function prepareDocxQualityDocument(
  document: ReportComponentDefinition,
  options: PrepareDocxQualityOptions = {}
): PreparedDocument<DocxQualityModel, DocxQualityFact> {
  const themed =
    options.context ??
    resolveThemeContext(normalizeDocument(document)[0], {
      customThemes: options.customThemes,
      fonts: options.fonts,
      warnings: options.warnings,
    });
  // Blocks lower here, once, for every consumer: the facts below, the IR
  // compiler and the renderers all read the expanded tree, and a caller that
  // hands in a context of its own gets the same expansion.
  const expanded =
    options.expanded ?? expandBlocks(themed.document, themed.theme);
  const context: GenerationThemeContext =
    options.expanded !== undefined || expanded.blocks.length > 0
      ? { ...themed, document: expanded.document }
      : themed;
  const resolved = resolveDocumentTree(context.document, context.theme);
  const basePage = pageBox(resolved.theme, context.themeName);
  const typography: Typography = {
    styles: getThemeStyles(resolved.theme) as Rec,
    theme: resolved.theme,
  };
  const facts: DocxQualityFact[] = [];
  const provenance: Record<string, ProvenanceMap[string]> = {};
  let previousHeadingLevel: number | undefined;

  // A fact raised on a compiled child is reported at the authored slot it
  // came from, so a finding inside a block points at what the author wrote,
  // never at a node they never saw.
  const authoredPath = (path: string): string =>
    toAuthoredPointer(
      themed.sourceMap ?? {},
      toAuthoredPointer(expanded.sourceMap, path, expanded.pluginOutputs)
    );
  const addFact = (raw: DocxQualityFact): void => {
    const fact: DocxQualityFact = {
      ...raw,
      path: authoredPath(raw.path),
      ...(raw.relatedPaths && {
        relatedPaths: raw.relatedPaths.map(authoredPath),
      }),
    };
    facts.push(fact);
    provenance[fact.id] = {
      path: fact.path,
      ...(fact.relatedPaths && { relatedPaths: fact.relatedPaths }),
    };
  };

  // Invocations whose takeaway or source slot is filled: a chart they place
  // is annotated by them, whatever its own caption says.
  const annotatedInvocations = new Set(
    blockSlotRoles(themed.document, expanded.blocks)
      .filter(
        (slot) =>
          (slot.role === 'takeaway' || slot.role === 'source') &&
          typeof slot.value === 'string' &&
          slot.value.trim() !== ''
      )
      .map((slot) => slot.invocation)
  );
  for (const budget of blockSlotBudgets(themed.document, expanded.blocks)) {
    addFact({
      id: `docx:block-slot:${budget.path}`,
      kind: 'docx/block-slot',
      ...budget,
    });
  }
  for (const role of blockSlotRoles(themed.document, expanded.blocks)) {
    addFact({
      id: `docx:chrome-slot:${role.path}`,
      kind: 'docx/chrome-slot',
      path: role.path,
      relatedPaths: [role.invocation],
      block: role.block,
      slot: role.slot,
      role: role.role,
      present: slotIsFilled(role.value),
      invocation: role.invocation,
    });
  }
  const topLevel = Array.isArray(context.document.children)
    ? (context.document.children as unknown as Rec[])
    : [];
  // A section that links a part to the previous section carries whatever
  // that section drew there, page field included.
  let inherited: { header?: unknown; footer?: unknown } = {};
  topLevel.forEach((node, index) => {
    if (node?.name !== 'section') return;
    const props = asRecord(node.props) ?? {};
    const part = (kind: 'header' | 'footer'): unknown =>
      props[kind] === 'linkToPrevious' ? inherited[kind] : props[kind];
    const header = part('header');
    const footer = part('footer');
    inherited = { header, footer };
    // Text a running head or a footer paints. Only the parts this section
    // declares: an inherited part was walked where it was written. The role
    // is the surface rather than the paragraph style, because a footer set
    // smaller than body copy is the design, not a body style drifting.
    for (const kind of ['header', 'footer'] as const) {
      if (!Array.isArray(props[kind])) continue;
      // A block's section effect drew this; the author has no pointer in it.
      const drawnByBlock = !Array.isArray(
        asRecord(
          asRecord(
            (Array.isArray(themed.document.children)
              ? (themed.document.children as unknown as Rec[])
              : [])[index]
          )?.props
        )?.[kind]
      );
      const part = props[kind] as unknown[];
      const visitChrome = (child: Rec, childPath: string): void => {
        if (child.name !== 'paragraph' && child.name !== 'heading') return;
        const childProps = asRecord(child.props) ?? {};
        if (
          typeof childProps.text !== 'string' ||
          childProps.text.trim() === ''
        )
          return;
        const fact = textSizeFact(
          child,
          childProps,
          childPath,
          typography,
          kind
        );
        if (fact)
          addFact({
            ...fact,
            generated: drawnByBlock || authoredPath(childPath) !== childPath,
          });
      };
      part.forEach((child, childIndex) =>
        walkActive(
          child,
          `/children/${index}/props/${kind}/${childIndex}`,
          basePage,
          visitChrome
        )
      );
    }
    addFact({
      id: `docx:section-chrome:${index}`,
      kind: 'docx/section-chrome',
      path: `/children/${index}`,
      index,
      header: partPresent(header),
      footer: partPresent(footer),
      pageNumber: hasPageField(header) || hasPageField(footer),
    });
  });

  const paletteHexes: Record<string, string> = {};
  const visualColors = designColors(
    resolved.theme.colors,
    resolved.theme.palette
  );
  const entries = {
    ...visualColors,
    ...Object.fromEntries(
      (resolved.theme.palette?.chart ?? []).map((value) => {
        const hex = resolveDesignColor(value, visualColors);
        return [hex ? `#${hex}` : value, value];
      })
    ),
  };
  for (const [token, value] of Object.entries(entries)) {
    if (typeof value !== 'string') continue;
    const hex = normalizeHex(resolveDesignColor(value, visualColors) ?? value);
    if (hex) paletteHexes[token] = hex;
  }
  const paletteTokens =
    resolved.theme.palette?.chart?.map(
      (value) => `#${resolveDesignColor(value, visualColors)}`
    ) ??
    SERIES_COLOR_TOKENS.filter((token) => paletteHexes[token] !== undefined);
  const authoredPropsAt = (pointer: string): Rec | undefined =>
    asRecord(asRecord(nodeAtPointer(context.document, pointer))?.props);
  // A size the theme's component defaults merged into the props reaches the
  // page like an authored one, but the author never wrote it: no pointer to
  // patch, and no `replace` of a member the document does not have.
  const ownSize = (
    fact: Omit<DocxTextSizeFact, 'generated'> | undefined
  ): Omit<DocxTextSizeFact, 'generated'> | undefined => {
    if (!fact?.sizePath) return fact;
    const written = finiteNumber(
      asRecord(authoredPropsAt(fact.path)?.font)?.size
    );
    if (written !== undefined) return fact;
    const inherited = { ...fact, authored: false };
    delete inherited.sizePath;
    return inherited;
  };
  const roleSizesPt: Record<string, number> = {};
  for (const key of Object.keys(typography.styles)) {
    const size = effectiveFontSize(
      { name: 'paragraph' },
      { themeStyle: key },
      typography
    );
    if (size) roleSizesPt[key] = size.fontSizePt;
  }
  const scale =
    resolved.theme.typography?.scale?.[
      designCanvas('docx', resolved.theme.page?.size)
    ];
  const typeScalePt = [
    ...new Set([
      ...Object.values(roleSizesPt),
      ...(['heading', 'body', 'mono', 'light'] as const).flatMap((role) => {
        const size = resolveFontSize(resolved.theme, role);
        return size === undefined ? [] : [size];
      }),
      ...(scale ? typeScaleSizes(scale) : []),
    ]),
  ].sort((a, b) => a - b);
  addFact({
    id: 'docx:theme',
    kind: 'docx/theme',
    path: '/props',
    themeName: context.themeName,
    paletteHexes,
    typeScalePt,
    roleSizesPt,
    // `heading` and `body` only. A theme also names `mono` and `light`, but
    // those paint nothing until a component asks for them — counting an
    // unused `Courier New` against a document's family budget would flag a
    // report that only ever uses one typeface.
    fontFamilies: [
      ...new Set(
        (['heading', 'body'] as const).flatMap((role) => {
          const family = asRecord(
            (resolved.theme.fonts as Rec | undefined)?.[role]
          )?.family;
          return typeof family === 'string' && family.trim() !== ''
            ? [family]
            : [];
        })
      ),
    ],
  });

  // Brand facts are what the author painted. Overrides merge into the theme
  // before its palette is read, so their values are its definition — as if
  // the theme had been named — and the theme fact above reports its families.
  // Placeholders, below, still walk them: a marker blocks generation anywhere.
  const content = { ...document, props: { ...asRecord(document.props) } };
  delete content.props.themeOverrides;

  collectColorLiterals(content).forEach((literal, index) => {
    addFact({
      id: `docx:color:${index}:${literal.path}`,
      kind: 'docx/color',
      path: literal.path,
      raw: literal.raw,
      hex: literal.hex,
    });
  });

  collectFontFamilies(content).forEach((use, index) => {
    addFact({
      id: `docx:font:${index}:${use.path}`,
      kind: 'docx/font-family',
      path: use.path,
      family: use.family,
    });
  });

  // Over the authored tree, before normalization: a marker has to be reported
  // where the author can patch it out.
  collectPlaceholders(document).forEach((occurrence, index) => {
    addFact({
      id: `docx:placeholder:${index}:${occurrence.path}`,
      kind: 'docx/placeholder',
      path: occurrence.path,
      text: occurrence.text,
      placeholderKind: occurrence.match.kind,
      pattern: occurrence.match.pattern,
      excerpt: occurrence.match.excerpt,
    });
  });

  // Every painted string of the expanded tree, for the rendered pass to match
  // PDF words back to; a compiled paragraph reports at its authored slot.
  for (const entry of collectDocxTextInventory(resolved.children)) {
    addFact({ ...entry, generated: authoredPath(entry.path) !== entry.path });
  }

  // Frame-chain state. A chain extends only while nothing rendered between
  // its members, so every visited node advances `previousVisitPath` — and a
  // framed paragraph with no fact of its own (no authored font size) still
  // has to carry the chain, or one silent member would split a stat card
  // into two "overlapping" frames.
  let previousVisitPath: string | undefined;
  let lastFrame:
    | { path: string; signature: string; chainId: string }
    | undefined;
  let flowIndex = 0;
  const parentOf = (path: string): string =>
    path.slice(0, path.lastIndexOf('/'));

  const visit = (node: Rec, path: string, page: PageBox): void => {
    const props = asRecord(node.props) ?? {};
    if (node.name === 'table') {
      const fact = tableFact(props, path, page.availableWidthTwips);
      if (fact) addFact(fact);
      for (const size of tableTextSizeFacts(
        props,
        authoredPropsAt(path),
        path,
        typography,
        page
      )) {
        addFact({ ...size, generated: authoredPath(size.path) !== size.path });
      }
      const design = tableDesignFact(
        props,
        path,
        resolved.theme,
        context.themeName,
        authoredPropsAt(path)
      );
      // `addFact` maps the table's own path; the columns carry paths of their
      // own, and a finding on one must land on what the author wrote too. A
      // column whose authored pointer is not a column of an authored table —
      // a block built it from a slot — has nothing a patch could set.
      if (design)
        addFact({
          ...design,
          columns: design.columns.map((column) => {
            const authored = authoredPath(column.path);
            const table = /^(.*)\/props\/columns\/\d+$/.exec(authored)?.[1];
            return {
              ...column,
              path: authored,
              generated:
                table === undefined ||
                asRecord(nodeAtPointer(themed.document, table))?.name !==
                  'table',
            };
          }),
        });
    }

    if (node.name === 'chart' || node.name === 'highcharts') {
      const fact = chartFact(node, props, path, paletteTokens);
      if (fact) {
        // A chart a block placed states its takeaway and source in the
        // block's role slots, beside the chart rather than inside it.
        const authored = authoredPath(path);
        // The innermost invocation the chart sits in: a block placed inside
        // another block's slot is the one whose slots describe the chart.
        const invocation = expanded.blocks
          .filter(
            (pointer) =>
              authored === pointer || authored.startsWith(`${pointer}/`)
          )
          .sort((a, b) => b.length - a.length)[0];
        const annotated =
          invocation !== undefined && annotatedInvocations.has(invocation);
        // `addFact` maps the fact's own path; the chart's nested pointers
        // must land on what the author wrote too.
        addFact({
          ...fact,
          generated: !['chart', 'highcharts'].includes(
            String(asRecord(nodeAtPointer(themed.document, authored))?.name)
          ),
          seriesColorsPath: authoredPath(fact.seriesColorsPath),
          ...(fact.annotation && {
            annotation: {
              ...fact.annotation,
              path: authoredPath(fact.annotation.path),
              stated: fact.annotation.stated || annotated,
            },
          }),
        });
      }
    }

    if (node.name === 'paragraph' || node.name === 'text-box') {
      const floating = asRecord(props.floating);
      if (floating) {
        const signature = frameSignature(floating);
        const chainId =
          lastFrame !== undefined &&
          previousVisitPath === lastFrame.path &&
          parentOf(lastFrame.path) === parentOf(path) &&
          lastFrame.signature === signature
            ? lastFrame.chainId
            : `docx:frame-chain:${path}`;
        lastFrame = { path, signature, chainId };
        const fact = frameTextFact(props, path, page, chainId, flowIndex);
        if (fact) addFact(fact);
      }
    }

    if (node.name === 'paragraph' || node.name === 'heading') {
      const fact = lineBoxFact(node, props, path, typography, context.document);
      if (fact) addFact(fact);
      if (typeof props.text === 'string' && props.text.trim() !== '') {
        const fact = ownSize(textSizeFact(node, props, path, typography));
        if (fact) addFact({ ...fact, generated: authoredPath(path) !== path });
      }
    }

    // Sizes other text components paint, so a count of what reaches the page
    // counts them too: a list's items share one size, a statistic sets three.
    if (
      node.name === 'list' &&
      Array.isArray(props.items) &&
      props.items.length > 0
    ) {
      const fact = ownSize(textSizeFact(node, props, path, typography, 'list'));
      if (fact) addFact({ ...fact, generated: authoredPath(path) !== path });
    }
    if (node.name === 'statistic') {
      for (const fact of statisticSizeFacts(props, path, typography))
        addFact({ ...fact, generated: authoredPath(path) !== path });
    }
    if (node.name === 'toc') {
      for (const fact of tocSizeFacts(props, path, typography))
        addFact({ ...fact, generated: authoredPath(path) !== path });
    }

    if (node.name === 'image' || node.name === 'visual') {
      for (const fact of svgTextFacts(props, path)) addFact(fact);
      const drawn = drawnRatio(props);
      const natural = readableRatio(props);
      const authored = authoredPropsAt(path);
      addFact({
        id: `docx:image:${path}`,
        kind: 'docx/image',
        path,
        ...(typeof props.alt === 'string' &&
          props.alt.trim() !== '' && { alt: props.alt }),
        captioned: isCaptioned(facts, authoredPath(path)),
        ...(drawn !== undefined && { drawnRatio: drawn }),
        ...(natural !== undefined && { naturalRatio: natural }),
        ...(authoredPath(path) === path &&
          finiteNumber(authored?.width) !== undefined &&
          finiteNumber(authored?.height) !== undefined && {
            authoredSizePx: {
              width: authored!.width as number,
              height: authored!.height as number,
            },
          }),
      });
    }

    if (node.name === 'heading') {
      const level =
        typeof props.level === 'number' && Number.isFinite(props.level)
          ? props.level
          : 1;
      const styleKeepNext = asRecord(
        typography.styles[`heading${level}`]
      )?.keepNext;
      addFact({
        id: `docx:heading:${path}`,
        kind: 'docx/heading',
        path: `${path}/props/level`,
        level,
        generated: authoredPath(path) !== path,
        keepNext:
          props.keepNext === true ||
          (props.keepNext === undefined && styleKeepNext === true),
        ...(previousHeadingLevel !== undefined && {
          previousLevel: previousHeadingLevel,
        }),
      });
      previousHeadingLevel = level;
    }

    previousVisitPath = path;
  };

  resolved.children.forEach((component, index) => {
    const rec = component as ComponentDefinition & {
      props?: Record<string, unknown>;
    };
    if (rec.name === 'section') flowIndex += 1;
    const page =
      rec.name === 'section'
        ? pageBox(resolved.theme, context.themeName, rec.props?.page)
        : basePage;
    walkActive(component, `/children/${index}`, page, visit);
  });

  // What each section came to, once every other fact is in: a section is the
  // unit a reader turns to, and both "nothing here" and "no heading here" are
  // answered by counting what the section's own pointers carry.
  const wordsOf = (text: string): number =>
    text.split(/\s+/).filter(Boolean).length;
  const bodyRoles = new Set([
    'body',
    'list-item',
    'table-header',
    'table-cell',
    'statistic',
    'caption',
  ]);
  const exhibitKinds = new Set(['docx/table', 'docx/chart', 'docx/image']);
  resolved.children.forEach((component, index) => {
    const rec = component as ComponentDefinition;
    if (rec.name !== 'section') return;
    const prefix = `/children/${index}/`;
    const own = facts.filter((fact) => fact.path.startsWith(prefix));
    const texts = own.filter(
      (fact): fact is DocxTextFact => fact.kind === 'docx/text'
    );
    addFact({
      id: `docx:section:${index}`,
      kind: 'docx/section',
      path: `/children/${index}`,
      index,
      words: texts
        .filter((fact) => bodyRoles.has(fact.role))
        .reduce((total, fact) => total + wordsOf(fact.text), 0),
      exhibits: own.filter((fact) => exhibitKinds.has(fact.kind)).length,
      headings: texts.filter((fact) => fact.role === 'heading').length,
      // Anything the reader sees on the section's own pages: a heading, a
      // contents field, body copy. Running heads repeat onto any page.
      rendersText: texts.some((fact) => fact.role !== 'chrome'),
    });
    // A `columns` component gives the copy inside it a measure of its own,
    // which this section-level width is not. Rather than answer with the
    // wrong number, a section that lays any of its text in columns has no
    // measure fact at all.
    if (hasColumnsComponent(rec)) return;
    const page = pageBox(
      resolved.theme,
      context.themeName,
      (rec as { props?: Rec }).props?.page
    );
    const fontSizePt =
      effectiveFontSize({ name: 'paragraph' }, {}, typography)?.fontSizePt ??
      11;
    const widthPt = page.availableWidthTwips / 20;
    const averageAdvancePt =
      estimateTextWidthPt(MEASURE_SAMPLE, fontSizePt) / MEASURE_SAMPLE.length;
    if (averageAdvancePt > 0)
      addFact({
        id: `docx:measure:${index}`,
        kind: 'docx/measure',
        path: `/children/${index}`,
        index,
        charactersPerLine: Math.round(widthPt / averageAdvancePt),
        widthTwips: page.availableWidthTwips,
        fontSizePt,
      });
  });
  const headingCount = facts.filter(
    (fact) =>
      fact.kind === 'docx/text' && (fact as DocxTextFact).role === 'heading'
  ).length;
  addFact({
    id: 'docx:outline',
    kind: 'docx/outline',
    path: '/props',
    headings: headingCount,
    contents: facts.some(
      (fact) =>
        fact.kind === 'docx/text' && (fact as DocxTextFact).role === 'toc-entry'
    ),
  });

  return {
    format: 'docx',
    model: {
      authored: document,
      context,
      document: resolved,
      themeName: context.themeName,
    },
    facts,
    provenance,
    renderer: options.renderer ?? DEFAULT_DOCX_RENDERER_ID,
    ...((expanded.blocks.length > 0 ||
      (themed.blockPaths?.length ?? 0) > 0) && {
      metadata: {
        blocks: {
          sourceMap: {
            ...themed.sourceMap,
            ...Object.fromEntries(
              Object.entries(expanded.sourceMap).map(([key, value]) => [
                key,
                toAuthoredPointer(themed.sourceMap ?? {}, value),
              ])
            ),
          },
          blocks: [...(themed.blockPaths ?? []), ...expanded.blocks],
          document: context.document,
        } satisfies DocxBlocksMetadata,
      },
    }),
  };
}

/** Whether a subtree lays any of its content in a `columns` component. */
function hasColumnsComponent(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(hasColumnsComponent);
  const rec = asRecord(node);
  if (!rec) return false;
  if (rec.name === 'columns') return true;
  return Object.values(rec).some(hasColumnsComponent);
}

/**
 * A caption label, however the caption was drawn: a component's own
 * `props.caption`, or the paragraph a figure block writes above the source
 * line — `**Figure {SEQ:figure}.** …`, which the inventory records as body
 * text at the invocation rather than as a caption of its own.
 */
const CAPTION_LABEL = /^\s*(?:\*\*)?\s*(figure|exhibit|table|chart|image)\b/i;

function isCaptioned(
  facts: readonly DocxQualityFact[],
  image: string
): boolean {
  return facts.some((fact) => {
    if (fact.kind !== 'docx/text') return false;
    const text = fact as DocxTextFact;
    // A text fact points at a prop; the paragraph it belongs to is the node.
    const node = text.path.replace(/\/props(?:\/.*)?$/, '');
    // Right before or after the image, inside it, or at the block that
    // placed it. Further away, a "Figure" paragraph captions something else.
    const beside =
      siblingOf(node) === siblingOf(image) &&
      Math.abs(indexIn(node) - indexIn(image)) === 1;
    const near =
      beside ||
      text.path.startsWith(`${image}/`) ||
      image.startsWith(`${node}/`);
    return near && (text.role === 'caption' || CAPTION_LABEL.test(text.text));
  });
}

/** The index a pointer takes in its array; NaN when it ends in a key. */
function indexIn(pointer: string): number {
  return Number(pointer.slice(pointer.lastIndexOf('/') + 1));
}

/** The array a pointer sits in, so two siblings compare equal. */
function siblingOf(pointer: string): string {
  return pointer.slice(0, pointer.lastIndexOf('/'));
}

/**
 * A line of ordinary English at one size, in points. The measure rule needs
 * an average advance rather than the width of any particular sentence, and
 * this is the sentence it averages: lowercase-heavy, spaced as prose is.
 */
const MEASURE_SAMPLE =
  'the quick brown fox jumps over the lazy dog and then settles under it ';

/** The aspect the document draws an image at, when it states both sides. */
function drawnRatio(props: Rec): number | undefined {
  const width = finiteNumber(props.width);
  const height = finiteNumber(props.height);
  return width !== undefined && height !== undefined && height > 0
    ? width / height
    : undefined;
}

/**
 * The asset's own aspect, where it can be read from the document itself: an
 * inline SVG's viewBox, or the header of a base64 data URI. A `path` is
 * resolved against a base directory at generation time and is deliberately
 * not opened here — a static pass that touched the filesystem would answer
 * differently depending on where it ran.
 */
function readableRatio(props: Rec): number | undefined {
  if (typeof props.svg === 'string') {
    const box =
      /viewBox\s*=\s*["']\s*[-\d.]+[ ,]+[-\d.]+[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(
        props.svg
      );
    const width = box ? Number(box[1]) : NaN;
    const height = box ? Number(box[2]) : NaN;
    return Number.isFinite(width) && Number.isFinite(height) && height > 0
      ? width / height
      : undefined;
  }
  if (typeof props.base64 !== 'string') return undefined;
  const comma = props.base64.indexOf(',');
  if (comma < 0) return undefined;
  try {
    const size = probe.sync(
      Buffer.from(props.base64.slice(comma + 1), 'base64')
    );
    return size && size.height > 0 ? size.width / size.height : undefined;
  } catch {
    return undefined;
  }
}

function slotIsFilled(value: unknown): boolean {
  if (typeof value === 'string') return value.trim() !== '';
  return (
    value !== undefined &&
    value !== null &&
    value !== false &&
    (!Array.isArray(value) || value.length > 0)
  );
}

/** A header or footer part that draws something. */
function partPresent(part: unknown): boolean {
  return Array.isArray(part) && part.length > 0;
}

const PAGE_FIELD = /\{(PAGE|PAGE_NUMBER|TOTAL_PAGES|NUMPAGES)\}/;
function hasPageField(part: unknown): boolean {
  return Array.isArray(part) && PAGE_FIELD.test(JSON.stringify(part));
}
