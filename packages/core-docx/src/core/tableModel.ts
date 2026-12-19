/**
 * The `table` component, resolved down to plain numbers and colours.
 *
 * A table's authoring surface is layered: a value may come from the cell, the
 * column, the table's header defaults, the table's cell defaults, the table's
 * own border settings, or the built-in defaults — and borders, sizes and
 * padding each cascade *per side*, so a cell can take its left border from one
 * layer and its top from another. Getting that cascade right is the whole job,
 * and it has nothing to do with any renderer.
 *
 * So it lives here, once. Both the pre-IR writer (`createTable`) and the DocxIR
 * compiler resolve a table through this module and then only translate the
 * result into their own vocabulary. Two copies of these rules would drift, and
 * the drift would be invisible until a border quietly changed colour.
 *
 * Two rules keep a stated border side authoritative:
 *
 * - A side named in a per-side `borderColor`/`borderSize` object on the cell
 *   or its column is *explicit*. `hideBorders` silences only inherited
 *   table-level borders; an explicit side keeps its border. A scalar
 *   `borderColor`/`borderSize` restyles without claiming any side.
 * - Every interior edge is adjudicated: when the two facing cell sides
 *   disagree, one winner is chosen — an explicit side beats an inherited one,
 *   equals fall to OOXML's own weight rules — and mirrored onto both cells.
 *   The emitted package then never contains a contested edge, so Word and
 *   LibreOffice (which resolve conflicts differently) draw the same table.
 *
 * Everything returned is resolved: colours are 6-digit hex without `#`, border
 * sizes are points, padding and heights are points. Nothing here loads content
 * or touches the filesystem.
 */

import type { LineSpacing } from '@json-to-office/shared-docx';
import type { ComponentDefinition } from '../types';
import type { ThemeConfig } from '../styles';
import { resolveColor } from '../styles/utils/colorUtils';
import {
  getAvailableWidthTwips,
  relativeLengthToTwips,
  splitTwips,
} from '../utils/widthUtils';
import { pointsToTwips } from '../styles/utils/styleHelpers';

/* ------------------------------------------------------------------ *
 * Authoring shapes
 * ------------------------------------------------------------------ */

/** One paragraph of a cell: text, or a component. */
export type TableCellItem = string | ComponentDefinition;

/** What a cell holds: one item, or several paragraphs, one per item. */
export type TableCellContent = TableCellItem | TableCellItem[];

export type TableFontConfig = {
  family?: string;
  size?: number;
  bold?: boolean;
  fontWeight?: number;
  italic?: boolean;
  underline?: boolean;
  case?: 'none' | 'upper' | 'smallCaps';
  characterSpacing?: { type: 'condensed' | 'expanded'; value: number };
  scale?: number;
  /** Line spacing of the cell's paragraph; overrides the theme's tableCell style. */
  lineSpacing?: LineSpacing;
};

export type BorderColor =
  | string
  | { bottom?: string; top?: string; right?: string; left?: string };

export type BorderSize =
  | number
  | { bottom?: number; top?: number; right?: number; left?: number };

export type Padding =
  | number
  | { bottom?: number; top?: number; right?: number; left?: number };

/** Space before and after a cell's paragraph, in points. */
export type CellSpacing = { before?: number; after?: number };

export type CellDefaults = {
  color?: string;
  backgroundColor?: string;
  horizontalAlignment?: 'left' | 'center' | 'right' | 'justify';
  verticalAlignment?: 'top' | 'middle' | 'bottom';
  font?: TableFontConfig;
  borderColor?: BorderColor;
  borderSize?: BorderSize;
  padding?: Padding;
  spacing?: CellSpacing;
  height?: number;
};

export type HideBorders =
  | boolean
  | {
      top?: boolean;
      right?: boolean;
      bottom?: boolean;
      left?: boolean;
      insideHorizontal?: boolean;
      insideVertical?: boolean;
    };

/** A cell as written, plus the annotations that ride along with it. */
export type TableCellSource<TComment, TRevision> = CellDefaults & {
  comment?: TComment;
  revision?: TRevision;
  content?: TableCellContent;
};

export type TableColumnSource<TComment, TRevision> = {
  /** Width in points (number) or as a percentage string, e.g. `"40%"`. */
  width?: number | string;
  cellDefaults?: CellDefaults;
  header?: TableCellSource<TComment, TRevision>;
  cells?: TableCellSource<TComment, TRevision>[];
};

export type TableSource<TComment, TRevision, TRowRevision> = {
  borderColor?: BorderColor;
  borderSize?: BorderSize;
  hideBorders?: HideBorders;
  cellDefaults?: CellDefaults;
  headerCellDefaults?: CellDefaults;
  width?: number;
  columns: TableColumnSource<TComment, TRevision>[];
  /** Row-parallel properties, indexed like `columns[].cells`. */
  rows?: {
    revision?: TRowRevision;
    cantSplit?: boolean;
    keepNext?: boolean;
    tableHeader?: boolean;
  }[];
  keepInOnePage?: boolean;
  keepNext?: boolean;
  repeatHeaderOnPageBreak?: boolean;
};

/* ------------------------------------------------------------------ *
 * Resolved shapes
 * ------------------------------------------------------------------ */

export interface ResolvedSides<T> {
  top: T;
  right: T;
  bottom: T;
  left: T;
}

/** One side of a cell's border, after the cascade and the hide rules. */
export interface ResolvedBorder {
  /** Points. Zero means no border. */
  size: number;
  /** 6-digit hex, no `#`. */
  color: string;
  /** True when `hideBorders` suppressed this side for this cell. */
  hidden: boolean;
  /**
   * True when the cell or its column named this side in a per-side
   * `borderColor`/`borderSize` object. An explicit side keeps its border
   * where `hideBorders` would have suppressed it, and wins its interior edge
   * against a side that merely inherited — see `adjudicateInteriorEdges`.
   */
  explicit: boolean;
}

export interface ResolvedCell<TComment, TRevision> {
  /** What the cell holds, when it is one item. */
  content?: TableCellItem;
  /** What the cell holds, when it is several paragraphs: one per item. */
  items?: TableCellItem[];
  comment?: TComment;
  revision?: TRevision;
  /** Text colour: hex, `auto`, or undefined to inherit the table style. */
  color?: string;
  /** Fill: hex, `auto`, or the `transparent` sentinel meaning "no shading". */
  backgroundColor?: string;
  horizontalAlignment: 'left' | 'center' | 'right' | 'justify';
  verticalAlignment: 'top' | 'middle' | 'bottom';
  font: TableFontConfig;
  borders: ResolvedSides<ResolvedBorder>;
  /** Points, per side. Absent when no layer asked for padding. */
  padding?: ResolvedSides<number>;
  /**
   * Space before and after the cell's paragraph, in points, each from the
   * nearest layer that states it. Absent when none does: the theme's tableCell
   * style decides.
   */
  spacing?: CellSpacing;
  /**
   * A cell the source never wrote, kept only so the grid stays rectangular.
   *
   * It draws its borders and nothing else — no fill, no padding, no content —
   * which is what tells a renderer to leave it empty rather than style it.
   */
  missing?: boolean;
}

export interface ResolvedRow<TComment, TRevision, TRowRevision> {
  cells: ResolvedCell<TComment, TRevision>[];
  /** Points; the tallest height any cell in the row asked for. */
  height?: number;
  isHeader: boolean;
  /** Set only when the source stated it. */
  tableHeader?: boolean;
  cantSplit?: boolean;
  revision?: TRowRevision;
  /** Every cell paragraph in the row keeps with the next one. */
  keepNext: boolean;
}

/**
 * The table's column grid: each column's width in twips, against the measure
 * the table stands in.
 */
export interface ResolvedColumnGrid {
  unit: 'twips';
  values: number[];
}

export interface ResolvedTable<TComment, TRevision, TRowRevision> {
  columnGrid: ResolvedColumnGrid;
  width: { size: number; unit: 'twips' | 'percent' };
  header?: ResolvedRow<TComment, TRevision, TRowRevision>;
  rows: ResolvedRow<TComment, TRevision, TRowRevision>[];
  /** Headers repeat across page breaks unless the source disabled it. */
  repeatHeader: boolean;
  /** Emitted when the column widths cannot fit the measure. */
  overflow?: { totalTwips: number; availableTwips: number };
}

/* ------------------------------------------------------------------ *
 * Defaults
 * ------------------------------------------------------------------ */

/** What a cell looks like before any layer has said anything. */
function baseDefaults(): Required<
  Pick<
    CellDefaults,
    | 'color'
    | 'backgroundColor'
    | 'horizontalAlignment'
    | 'verticalAlignment'
    | 'font'
    | 'borderColor'
    | 'borderSize'
  >
> {
  return {
    color: '000000',
    backgroundColor: 'transparent',
    horizontalAlignment: 'left',
    verticalAlignment: 'top',
    font: {
      family: 'Arial',
      size: 11,
      bold: false,
      italic: false,
      underline: false,
    },
    borderColor: '000000',
    borderSize: 1,
  };
}

/**
 * Sentinels for "this layer did not say".
 *
 * Normalising a per-side value has to distinguish "not stated" from a real
 * value so a lower layer can still win, and the two sentinels are what the
 * cascade searches past.
 */
const UNSET_COLOR = '';
const UNSET_SIZE = -1;

/* ------------------------------------------------------------------ *
 * Per-side cascades
 * ------------------------------------------------------------------ */

function normalizeBorderColor(
  border: BorderColor | undefined
): ResolvedSides<string> | undefined {
  if (border === undefined) return undefined;
  if (typeof border === 'string') {
    return { top: border, right: border, bottom: border, left: border };
  }
  return {
    top: border.top ?? UNSET_COLOR,
    right: border.right ?? UNSET_COLOR,
    bottom: border.bottom ?? UNSET_COLOR,
    left: border.left ?? UNSET_COLOR,
  };
}

function normalizeBorderSize(
  border: BorderSize | undefined
): ResolvedSides<number> | undefined {
  if (border === undefined) return undefined;
  if (typeof border === 'number') {
    return { top: border, right: border, bottom: border, left: border };
  }
  return {
    top: border.top ?? UNSET_SIZE,
    right: border.right ?? UNSET_SIZE,
    bottom: border.bottom ?? UNSET_SIZE,
    left: border.left ?? UNSET_SIZE,
  };
}

function normalizePadding(
  padding: Padding | undefined
): ResolvedSides<number> | undefined {
  if (padding === undefined) return undefined;
  if (typeof padding === 'number') {
    return { top: padding, right: padding, bottom: padding, left: padding };
  }
  return {
    top: padding.top ?? UNSET_SIZE,
    right: padding.right ?? UNSET_SIZE,
    bottom: padding.bottom ?? UNSET_SIZE,
    left: padding.left ?? UNSET_SIZE,
  };
}

/** First layer to state a colour for each side wins, side by side. */
function mergeBorderColorPerSide(
  ...borders: (BorderColor | undefined)[]
): ResolvedSides<string> {
  const normalized = borders.map(normalizeBorderColor);
  const fallback = baseDefaults().borderColor as string;
  const pick = (side: keyof ResolvedSides<string>): string =>
    normalized.find((b) => b && b[side] !== UNSET_COLOR)?.[side] ?? fallback;

  return {
    top: pick('top'),
    right: pick('right'),
    bottom: pick('bottom'),
    left: pick('left'),
  };
}

function mergeBorderSizePerSide(
  ...borders: (BorderSize | undefined)[]
): ResolvedSides<number> {
  const normalized = borders.map(normalizeBorderSize);
  const fallback = baseDefaults().borderSize as number;
  const pick = (side: keyof ResolvedSides<number>): number =>
    normalized.find((b) => b && b[side] !== UNSET_SIZE)?.[side] ?? fallback;

  return {
    top: pick('top'),
    right: pick('right'),
    bottom: pick('bottom'),
    left: pick('left'),
  };
}

/**
 * Which sides are named in a per-side `borderColor`/`borderSize` object.
 *
 * The hide rules and the interior-edge adjudication both need to know whether
 * a side's look was asked for or merely inherited, and only naming the side
 * counts as asking: `borderColor: { right: … }` claims the right edge, while
 * a scalar `borderColor`/`borderSize` restyles whatever draws without
 * claiming any side. The callers pass only the cell and column layers —
 * everything below those is table-wide, and a table-wide value is exactly
 * what `hideBorders`, itself table-wide, is entitled to silence.
 */
function statedSides(
  colors: (BorderColor | undefined)[],
  sizes: (BorderSize | undefined)[]
): ResolvedSides<boolean> {
  const namedColors = colors
    .filter((value) => typeof value === 'object')
    .map(normalizeBorderColor);
  const namedSizes = sizes
    .filter((value) => typeof value === 'object')
    .map(normalizeBorderSize);
  const stated = (side: keyof ResolvedSides<string>): boolean =>
    namedColors.some((c) => c !== undefined && c[side] !== UNSET_COLOR) ||
    namedSizes.some((s) => s !== undefined && s[side] !== UNSET_SIZE);

  return {
    top: stated('top'),
    right: stated('right'),
    bottom: stated('bottom'),
    left: stated('left'),
  };
}

/** Space before and after, each side from the nearest layer stating it. */
function mergeSpacing(
  ...layers: (CellSpacing | undefined)[]
): CellSpacing | undefined {
  const before = layers.find((l) => l?.before !== undefined)?.before;
  const after = layers.find((l) => l?.after !== undefined)?.after;
  if (before === undefined && after === undefined) return undefined;
  return {
    ...(before !== undefined ? { before } : {}),
    ...(after !== undefined ? { after } : {}),
  };
}

/** A cell's content as the resolved cell holds it: one item, or items. */
function contentOf(
  content: TableCellContent
): { content: TableCellItem } | { items: TableCellItem[] } {
  return Array.isArray(content) ? { items: content } : { content };
}

/**
 * Padding, or nothing.
 *
 * Unlike borders there is no built-in padding: if no layer asked for any, the
 * cell keeps whatever margins the document defines rather than being pinned to
 * zero.
 */
function mergePaddingPerSide(
  ...paddings: (Padding | undefined)[]
): ResolvedSides<number> | undefined {
  const normalized = paddings.map(normalizePadding);
  if (!normalized.some((p) => p !== undefined)) return undefined;
  const pick = (side: keyof ResolvedSides<number>): number =>
    normalized.find((p) => p && p[side] !== UNSET_SIZE)?.[side] ?? 0;

  return {
    top: pick('top'),
    right: pick('right'),
    bottom: pick('bottom'),
    left: pick('left'),
  };
}

/**
 * The table's own border applied to the cells on its outside edge.
 *
 * A table-level border is a border around the *table*, so it only reaches the
 * sides of a cell that face outwards. It is applied a second time, to every
 * side, as the last fallback before the built-in default — that is what makes
 * `borderColor: '#ccc'` on a table colour the inner grid too.
 */
function outerBorderOverride(
  position: {
    isHeader?: boolean;
    isFirstRow?: boolean;
    isFirstCol?: boolean;
    isLastCol?: boolean;
    isLastRow?: boolean;
  },
  tableBorderColor?: BorderColor,
  tableBorderSize?: BorderSize
): {
  borderColor?: Partial<ResolvedSides<string>>;
  borderSize?: Partial<ResolvedSides<number>>;
} {
  const result: {
    borderColor?: Partial<ResolvedSides<string>>;
    borderSize?: Partial<ResolvedSides<number>>;
  } = {};

  const color = normalizeBorderColor(tableBorderColor);
  if (tableBorderColor && color) {
    result.borderColor = {};
    if (
      (position.isHeader || position.isFirstRow) &&
      color.top !== UNSET_COLOR
    ) {
      result.borderColor.top = color.top;
    }
    if (position.isFirstCol && color.left !== UNSET_COLOR) {
      result.borderColor.left = color.left;
    }
    if (position.isLastCol && color.right !== UNSET_COLOR) {
      result.borderColor.right = color.right;
    }
    if (position.isLastRow && color.bottom !== UNSET_COLOR) {
      result.borderColor.bottom = color.bottom;
    }
  }

  const size = normalizeBorderSize(tableBorderSize);
  if (tableBorderSize && size) {
    result.borderSize = {};
    if ((position.isHeader || position.isFirstRow) && size.top !== UNSET_SIZE) {
      result.borderSize.top = size.top;
    }
    if (position.isFirstCol && size.left !== UNSET_SIZE) {
      result.borderSize.left = size.left;
    }
    if (position.isLastCol && size.right !== UNSET_SIZE) {
      result.borderSize.right = size.right;
    }
    if (position.isLastRow && size.bottom !== UNSET_SIZE) {
      result.borderSize.bottom = size.bottom;
    }
  }

  return result;
}

function normalizeHideBorders(
  hideBorders: HideBorders | undefined
): ResolvedSides<boolean> & {
  insideHorizontal: boolean;
  insideVertical: boolean;
} {
  if (hideBorders === undefined) {
    return {
      top: false,
      right: false,
      bottom: false,
      left: false,
      insideHorizontal: false,
      insideVertical: false,
    };
  }
  if (typeof hideBorders === 'boolean') {
    return {
      top: hideBorders,
      right: hideBorders,
      bottom: hideBorders,
      left: hideBorders,
      insideHorizontal: hideBorders,
      insideVertical: hideBorders,
    };
  }
  return {
    top: hideBorders.top ?? false,
    right: hideBorders.right ?? false,
    bottom: hideBorders.bottom ?? false,
    left: hideBorders.left ?? false,
    insideHorizontal: hideBorders.insideHorizontal ?? false,
    insideVertical: hideBorders.insideVertical ?? false,
  };
}

/* ------------------------------------------------------------------ *
 * Colours
 * ------------------------------------------------------------------ */

export interface TableModelOptions {
  /** Reports a value that could not be used. Deduplicated by the caller. */
  onWarning?: (code: string, message: string) => void;
  /**
   * The width the table stands in, in twips — the text column, or a cell's
   * content width when the table is nested. A percentage width, the table's or
   * a column's, is a share of it. The page's text width when not given.
   */
  measureTwips?: number;
}

/**
 * Resolve a cell colour the way every other colour in the schema resolves.
 *
 * Bare 6-digit hex and `auto` pass through: they are the only raw values OOXML
 * itself accepts, so documents relying on them predate theme resolution and
 * must keep working. `transparent` is a `backgroundColor`-only sentinel — on
 * the text path nothing consumes it and it is not a legal `w:color`, so it is
 * dropped with a warning rather than emitted.
 */
function resolveCellColor(
  value: string | undefined,
  prop: 'color' | 'backgroundColor',
  theme: ThemeConfig,
  options: TableModelOptions
): string | undefined {
  if (value === undefined || value === 'auto') return value;
  if (value === 'transparent') {
    if (prop === 'backgroundColor') return value;
    options.onWarning?.(
      'TABLE_CELL_COLOR_INVALID',
      `"transparent" is not a valid table cell "color"; ignoring it and using the table style color. It only applies to "backgroundColor".`
    );
    return undefined;
  }
  if (/^[0-9A-Fa-f]{6}$/.test(value)) return value.toUpperCase();
  try {
    return resolveColor(value, theme);
  } catch {
    // Passing the value through instead would not save the document: no
    // renderer can emit a non-hex, non-"auto" fill, so it would still fail —
    // deeper in the stack with an opaque message.
    const allowed =
      prop === 'backgroundColor'
        ? '"auto", or "transparent" for no shading'
        : 'or "auto"';
    throw new Error(
      `Invalid table cell ${prop}: "${value}". Must be a hex color with # prefix (e.g. "#000000"), a theme color name, ${allowed}.`
    );
  }
}

/* ------------------------------------------------------------------ *
 * The cascade
 * ------------------------------------------------------------------ */

type MergedCell = Omit<
  ResolvedCell<never, never>,
  'content' | 'comment' | 'revision' | 'borders'
> & {
  borderColor: ResolvedSides<string>;
  borderSize: ResolvedSides<number>;
  /** Sides whose colour or size the cell or its column stated. */
  borderExplicit: ResolvedSides<boolean>;
  height?: number;
};

/**
 * A body cell's resolved properties.
 *
 * Priority, highest first: the cell, the column, the table border on the sides
 * that face out, the table's cell defaults, the table border everywhere, the
 * built-in defaults.
 */
function mergeCellDefaults(
  tableDef: CellDefaults | undefined,
  columnDef: CellDefaults | undefined,
  cellDef: CellDefaults | undefined,
  position: {
    isFirstRow?: boolean;
    isFirstCol?: boolean;
    isLastCol?: boolean;
    isLastRow?: boolean;
  },
  tableOuterBorder: { borderColor?: BorderColor; borderSize?: BorderSize },
  theme: ThemeConfig,
  options: TableModelOptions
): MergedCell {
  const defaults = baseDefaults();
  const outer = outerBorderOverride(
    position,
    tableOuterBorder.borderColor,
    tableOuterBorder.borderSize
  );

  return {
    color: resolveCellColor(
      cellDef?.color ?? columnDef?.color ?? tableDef?.color ?? defaults.color,
      'color',
      theme,
      options
    ),
    backgroundColor: resolveCellColor(
      cellDef?.backgroundColor ??
        columnDef?.backgroundColor ??
        tableDef?.backgroundColor ??
        defaults.backgroundColor,
      'backgroundColor',
      theme,
      options
    ),
    horizontalAlignment:
      cellDef?.horizontalAlignment ??
      columnDef?.horizontalAlignment ??
      tableDef?.horizontalAlignment ??
      defaults.horizontalAlignment,
    verticalAlignment:
      cellDef?.verticalAlignment ??
      columnDef?.verticalAlignment ??
      tableDef?.verticalAlignment ??
      defaults.verticalAlignment,
    font: {
      ...defaults.font,
      ...tableDef?.font,
      ...columnDef?.font,
      ...cellDef?.font,
    },
    borderColor: mergeBorderColorPerSide(
      cellDef?.borderColor,
      columnDef?.borderColor,
      outer.borderColor as BorderColor,
      tableDef?.borderColor,
      tableOuterBorder.borderColor
    ),
    borderSize: mergeBorderSizePerSide(
      cellDef?.borderSize,
      columnDef?.borderSize,
      outer.borderSize as BorderSize,
      tableDef?.borderSize,
      tableOuterBorder.borderSize
    ),
    borderExplicit: statedSides(
      [cellDef?.borderColor, columnDef?.borderColor],
      [cellDef?.borderSize, columnDef?.borderSize]
    ),
    padding: mergePaddingPerSide(
      cellDef?.padding,
      columnDef?.padding,
      tableDef?.padding
    ),
    spacing: mergeSpacing(
      cellDef?.spacing,
      columnDef?.spacing,
      tableDef?.spacing
    ),
    height: cellDef?.height ?? columnDef?.height ?? tableDef?.height,
  };
}

/**
 * A header cell's resolved properties.
 *
 * Same shape as a body cell with one extra layer — the table's header defaults
 * — and the table border always reaching the top, because the header row is
 * always the table's top edge.
 */
function mergeHeaderCellDefaults(
  tableDef: CellDefaults | undefined,
  headerTableDef: CellDefaults | undefined,
  columnDef: CellDefaults | undefined,
  headerDef: CellDefaults | undefined,
  position: { isFirstCol?: boolean; isLastCol?: boolean },
  tableOuterBorder: { borderColor?: BorderColor; borderSize?: BorderSize },
  theme: ThemeConfig,
  options: TableModelOptions
): MergedCell {
  const defaults = baseDefaults();
  const outer = outerBorderOverride(
    {
      isHeader: true,
      isFirstCol: position.isFirstCol,
      isLastCol: position.isLastCol,
    },
    tableOuterBorder.borderColor,
    tableOuterBorder.borderSize
  );

  return {
    color: resolveCellColor(
      headerDef?.color ??
        headerTableDef?.color ??
        columnDef?.color ??
        tableDef?.color ??
        defaults.color,
      'color',
      theme,
      options
    ),
    backgroundColor: resolveCellColor(
      headerDef?.backgroundColor ??
        headerTableDef?.backgroundColor ??
        columnDef?.backgroundColor ??
        tableDef?.backgroundColor ??
        defaults.backgroundColor,
      'backgroundColor',
      theme,
      options
    ),
    horizontalAlignment:
      headerDef?.horizontalAlignment ??
      headerTableDef?.horizontalAlignment ??
      columnDef?.horizontalAlignment ??
      tableDef?.horizontalAlignment ??
      defaults.horizontalAlignment,
    verticalAlignment:
      headerDef?.verticalAlignment ??
      headerTableDef?.verticalAlignment ??
      columnDef?.verticalAlignment ??
      tableDef?.verticalAlignment ??
      defaults.verticalAlignment,
    font: {
      ...defaults.font,
      ...tableDef?.font,
      ...headerTableDef?.font,
      ...columnDef?.font,
      ...headerDef?.font,
    },
    borderColor: mergeBorderColorPerSide(
      headerDef?.borderColor,
      columnDef?.borderColor,
      outer.borderColor as BorderColor,
      headerTableDef?.borderColor,
      tableDef?.borderColor,
      tableOuterBorder.borderColor
    ),
    borderSize: mergeBorderSizePerSide(
      headerDef?.borderSize,
      columnDef?.borderSize,
      outer.borderSize as BorderSize,
      headerTableDef?.borderSize,
      tableDef?.borderSize,
      tableOuterBorder.borderSize
    ),
    borderExplicit: statedSides(
      [headerDef?.borderColor, columnDef?.borderColor],
      [headerDef?.borderSize, columnDef?.borderSize]
    ),
    padding: mergePaddingPerSide(
      headerDef?.padding,
      headerTableDef?.padding,
      columnDef?.padding,
      tableDef?.padding
    ),
    spacing: mergeSpacing(
      headerDef?.spacing,
      headerTableDef?.spacing,
      columnDef?.spacing,
      tableDef?.spacing
    ),
    height:
      headerDef?.height ??
      headerTableDef?.height ??
      columnDef?.height ??
      tableDef?.height,
  };
}

/* ------------------------------------------------------------------ *
 * Entry point
 * ------------------------------------------------------------------ */

/**
 * Resolve a whole table.
 *
 * The generic parameters keep the annotation types (`comment`, `revision`) out
 * of this module: it carries them through untouched, so neither the pre-IR
 * writer's docx-shaped types nor the IR's own have to be known here.
 */
export function resolveTableModel<TComment, TRevision, TRowRevision>(
  source: TableSource<TComment, TRevision, TRowRevision>,
  theme: ThemeConfig,
  themeName: string,
  options: TableModelOptions = {}
): ResolvedTable<TComment, TRevision, TRowRevision> {
  const columns = source.columns ?? [];
  const columnCount = columns.length;
  const rowCount = columns[0]?.cells?.length ?? 0;
  const hidden = normalizeHideBorders(source.hideBorders);
  const outerBorder = {
    borderColor: source.borderColor,
    borderSize: source.borderSize,
  };

  /** Which `hideBorders` switch governs one side of one cell. */
  const isHidden = (
    side: 'top' | 'right' | 'bottom' | 'left',
    position: {
      isFirstRow?: boolean;
      isLastRow?: boolean;
      isFirstCol?: boolean;
      isLastCol?: boolean;
    }
  ): boolean => {
    switch (side) {
      case 'top':
        return position.isFirstRow ? hidden.top : hidden.insideHorizontal;
      case 'bottom':
        return position.isLastRow ? hidden.bottom : hidden.insideHorizontal;
      case 'left':
        return position.isFirstCol ? hidden.left : hidden.insideVertical;
      case 'right':
        return position.isLastCol ? hidden.right : hidden.insideVertical;
    }
  };

  // `hideBorders` yields to an explicit side: hiding is a table-level
  // statement, and the cascade already lets the cell and column layers beat
  // the table everywhere else.
  const borders = (
    merged: MergedCell,
    position: {
      isFirstRow?: boolean;
      isLastRow?: boolean;
      isFirstCol?: boolean;
      isLastCol?: boolean;
    }
  ): ResolvedSides<ResolvedBorder> => {
    const side = (name: keyof ResolvedSides<never>): ResolvedBorder => ({
      size: merged.borderSize[name],
      color: merged.borderColor[name],
      hidden: isHidden(name, position) && !merged.borderExplicit[name],
      explicit: merged.borderExplicit[name],
    });
    return {
      top: side('top'),
      right: side('right'),
      bottom: side('bottom'),
      left: side('left'),
    };
  };

  /** The tallest height any cell in a row asked for. */
  const tallest = (heights: (number | undefined)[]): number | undefined =>
    heights.reduce<number | undefined>(
      (max, height) =>
        height === undefined
          ? max
          : max === undefined
            ? height
            : Math.max(max, height),
      undefined
    );

  // -- header row ---------------------------------------------------
  // A table where no column declares a `header` gets no header row at all.
  // One used to be emitted anyway — an empty row wearing `headerCellDefaults`,
  // invisible while nothing styled it and a phantom band the moment a theme's
  // header fill arrived.
  const hasHeader = columns.some((column) => column.header !== undefined);
  const headerMerges = columns.map((column, colIndex) =>
    mergeHeaderCellDefaults(
      source.cellDefaults,
      source.headerCellDefaults,
      column.cellDefaults,
      column.header,
      { isFirstCol: colIndex === 0, isLastCol: colIndex === columnCount - 1 },
      outerBorder,
      theme,
      options
    )
  );

  const header: ResolvedRow<TComment, TRevision, TRowRevision> = {
    isHeader: true,
    height: tallest(headerMerges.map((m) => m.height)),
    // The header goes with the first row when that row is kept with the next.
    keepNext:
      source.keepInOnePage === true || source.rows?.[0]?.keepNext === true,
    cells: columns.map((column, colIndex) => {
      const merged = headerMerges[colIndex];
      const position = {
        isFirstRow: true,
        // The header is the last row too when the table has no body.
        isLastRow: rowCount === 0,
        isFirstCol: colIndex === 0,
        isLastCol: colIndex === columnCount - 1,
      };
      return {
        ...(column.header?.content !== undefined
          ? contentOf(column.header.content)
          : {}),
        ...(column.header?.comment !== undefined
          ? { comment: column.header.comment }
          : {}),
        ...(column.header?.revision !== undefined
          ? { revision: column.header.revision }
          : {}),
        color: merged.color,
        backgroundColor: merged.backgroundColor,
        horizontalAlignment: merged.horizontalAlignment,
        verticalAlignment: merged.verticalAlignment,
        font: merged.font,
        borders: borders(merged, position),
        ...(merged.padding ? { padding: merged.padding } : {}),
        ...(merged.spacing ? { spacing: merged.spacing } : {}),
      };
    }),
  };

  // -- body rows ----------------------------------------------------
  const rows = Array.from({ length: rowCount }, (_, rowIndex) => {
    const isLastRow = rowIndex === rowCount - 1;
    // With no header row, the first body row is the table's top edge.
    const isFirstRow = !hasHeader && rowIndex === 0;
    const rowProps = source.rows?.[rowIndex];

    const merges = columns.map((column, colIndex) =>
      mergeCellDefaults(
        source.cellDefaults,
        column.cellDefaults,
        column.cells?.[rowIndex],
        {
          isFirstRow,
          isFirstCol: colIndex === 0,
          isLastCol: colIndex === columnCount - 1,
          isLastRow,
        },
        outerBorder,
        theme,
        options
      )
    );

    const row: ResolvedRow<TComment, TRevision, TRowRevision> = {
      isHeader: false,
      // A height stated on a column or the table applies to a row only where
      // that row actually has a cell; an absent cell contributes nothing.
      height: tallest(
        merges.map((merged, colIndex) =>
          columns[colIndex].cells?.[rowIndex] ? merged.height : undefined
        )
      ),
      keepNext:
        (source.keepInOnePage === true && !isLastRow) ||
        (isLastRow && source.keepNext === true) ||
        rowProps?.keepNext === true,
      ...(rowProps?.cantSplit !== undefined
        ? { cantSplit: rowProps.cantSplit }
        : {}),
      ...(rowProps?.tableHeader !== undefined
        ? { tableHeader: rowProps.tableHeader }
        : {}),
      ...(rowProps?.revision !== undefined
        ? { revision: rowProps.revision }
        : {}),
      cells: columns.map((column, colIndex) => {
        const cell = column.cells?.[rowIndex];
        const merged = merges[colIndex];
        const position = {
          isFirstRow,
          isFirstCol: colIndex === 0,
          isLastCol: colIndex === columnCount - 1,
          isLastRow,
        };
        // A row longer than this column keeps the cell — with its borders, so
        // the grid stays closed — but nothing else about it.
        if (!cell) {
          return {
            horizontalAlignment: 'left' as const,
            verticalAlignment: merged.verticalAlignment,
            font: merged.font,
            borders: borders(merged, position),
            missing: true,
          };
        }
        return {
          ...(cell.content !== undefined ? contentOf(cell.content) : {}),
          ...(cell.comment !== undefined ? { comment: cell.comment } : {}),
          ...(cell.revision !== undefined ? { revision: cell.revision } : {}),
          color: merged.color,
          backgroundColor: merged.backgroundColor,
          horizontalAlignment: merged.horizontalAlignment,
          verticalAlignment: merged.verticalAlignment,
          font: merged.font,
          borders: borders(merged, position),
          ...(merged.padding ? { padding: merged.padding } : {}),
          ...(merged.spacing ? { spacing: merged.spacing } : {}),
          ...(merged.spacing ? { spacing: merged.spacing } : {}),
        };
      }),
    };
    return row;
  });

  adjudicateInteriorEdges([...(hasHeader ? [header] : []), ...rows]);

  return {
    ...resolveWidths(
      source,
      columns,
      options.measureTwips ?? getAvailableWidthTwips(theme, themeName)
    ),
    ...(hasHeader ? { header } : {}),
    rows,
    repeatHeader: source.repeatHeaderOnPageBreak ?? true,
  };
}

/* ------------------------------------------------------------------ *
 * Interior edges
 * ------------------------------------------------------------------ */

/** A border that draws nothing, whichever way it got there. */
function drawsNothing(border: ResolvedBorder): boolean {
  return border.hidden || border.size <= 0;
}

function channels(hex: string): [number, number, number] {
  const digits = hex.startsWith('#') ? hex.slice(1) : hex;
  return [
    parseInt(digits.slice(0, 2), 16) || 0,
    parseInt(digits.slice(2, 4), 16) || 0,
    parseInt(digits.slice(4, 6), 16) || 0,
  ];
}

/**
 * Whether `a` outweighs `b` under OOXML's own border-conflict rules.
 *
 * ECMA-376 §17.4.66 resolves a contested edge by weight — border width times
 * a style number — then style precedence, then three colour-brightness
 * comparisons (`R+B+2G`, `B+2G`, `G`), the darker border winning each. Every
 * border this model produces is `single` or none, so the weight reduces to
 * the width and the style steps drop out. A tie after all of it means the two
 * borders look identical, and the caller keeps the first in reading order —
 * also the standard's final step.
 */
function outweighs(a: ResolvedBorder, b: ResolvedBorder): boolean {
  if (drawsNothing(a)) return false;
  if (drawsNothing(b)) return true;
  if (a.size !== b.size) return a.size > b.size;
  const [redA, greenA, blueA] = channels(a.color);
  const [redB, greenB, blueB] = channels(b.color);
  const brightness: [number, number][] = [
    [redA + blueA + 2 * greenA, redB + blueB + 2 * greenB],
    [blueA + 2 * greenA, blueB + 2 * greenB],
    [greenA, greenB],
  ];
  for (const [ours, theirs] of brightness) {
    if (ours !== theirs) return ours < theirs;
  }
  return false;
}

/**
 * Resolve every interior edge to one border, stated by both of its cells.
 *
 * Adjacent cells each carry half of a shared edge, and when the halves
 * disagree the consumer is left to pick one — which Word does by the weight
 * rules above and LibreOffice by its own approximation, so the same package
 * can draw a stated red divider in Word and the inherited grey grid in a
 * LibreOffice-rendered preview. No contested edge is allowed to leave the
 * model instead: the winner — an explicit side beats an inherited one, equals
 * fall to the weight rules — is mirrored onto both cells, and every consumer
 * draws the same edge because no conflict is left to resolve.
 */
function adjudicateInteriorEdges<TComment, TRevision, TRowRevision>(
  rows: ResolvedRow<TComment, TRevision, TRowRevision>[]
): void {
  const settle = (earlier: ResolvedBorder, later: ResolvedBorder): void => {
    if (drawsNothing(earlier) && drawsNothing(later)) return;
    if (
      earlier.hidden === later.hidden &&
      earlier.size === later.size &&
      earlier.color === later.color
    ) {
      return;
    }
    const winner =
      earlier.explicit !== later.explicit
        ? earlier.explicit
          ? earlier
          : later
        : outweighs(later, earlier)
          ? later
          : earlier;
    const loser = winner === earlier ? later : earlier;
    loser.size = winner.size;
    loser.color = winner.color;
    loser.hidden = winner.hidden;
  };

  rows.forEach((row, rowIndex) => {
    row.cells.forEach((cell, colIndex) => {
      const right = row.cells[colIndex + 1];
      if (right) settle(cell.borders.right, right.borders.left);
      const below = rows[rowIndex + 1]?.cells[colIndex];
      if (below) settle(cell.borders.bottom, below.borders.top);
    });
  });
}

/**
 * Column widths and the table's own width.
 *
 * Two modes, and which one applies is decided by whether *any* column states a
 * width. With explicit widths the table is as wide as its columns; with none,
 * the columns split the table evenly and the table is sized as a percentage of
 * the measure. Either way the grid is twips against the measure the table
 * stands in: a grid is a measurement, and the readers that take it as the
 * column widths would draw a percentage share as that many twips.
 */
function resolveWidths<TComment, TRevision, TRowRevision>(
  source: TableSource<TComment, TRevision, TRowRevision>,
  columns: TableColumnSource<TComment, TRevision>[],
  measureTwips: number
): Pick<
  ResolvedTable<TComment, TRevision, TRowRevision>,
  'columnGrid' | 'width' | 'overflow'
> {
  const hasExplicitWidths = columns.some((col) => col.width !== undefined);

  if (!hasExplicitWidths) {
    const percent = source.width ?? 100;
    return {
      columnGrid: {
        unit: 'twips',
        values: splitTwips(columns.length, (measureTwips * percent) / 100),
      },
      width: { size: percent, unit: 'percent' },
    };
  }

  const stated = columns.map((col) =>
    col.width !== undefined
      ? relativeLengthToTwips(col.width, measureTwips)
      : undefined
  );
  const totalStated = stated.reduce<number>((sum, w) => sum + (w ?? 0), 0);
  const unstatedCount = columns.filter((col) => col.width === undefined).length;

  // Whatever the stated columns left over, split between the rest. With every
  // column stated there is nothing to share, so an inch stands in — it is only
  // reached when the value is never used.
  const remaining = Math.max(0, measureTwips - totalStated);
  const shareOfRemainder =
    unstatedCount > 0 ? remaining / unstatedCount : pointsToTwips(72);

  const values = stated.map((w) => w || shareOfRemainder);
  return {
    columnGrid: { unit: 'twips', values },
    width: {
      size: values.reduce((sum, w) => sum + w, 0),
      unit: 'twips',
    },
    ...(totalStated > measureTwips
      ? { overflow: { totalTwips: totalStated, availableTwips: measureTwips } }
      : {}),
  };
}
