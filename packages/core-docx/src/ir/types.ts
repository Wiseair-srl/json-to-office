/**
 * DocxIR — the renderer-neutral description of a finished Word document.
 *
 * Plain data only: no docx.js objects, no functions, no raw OOXML, no
 * backend-specific shapes. A renderer adapter is the only thing that turns
 * these nodes into a library call.
 *
 * By the time a document reaches this form, all of the following have happened
 * upstream (see `docs/architecture/office-renderer-ir.md`):
 *
 * - schema validation and structural conflict checks
 * - custom-component expansion
 * - theme resolution — every colour here is an explicit hex value
 * - component defaults
 * - font resolution/substitution, including synthesized weight aliases
 * - the inline text mini-language: `**bold**`, `[text](url)`, `[@ref]`,
 *   `[^note]`, `{PAGE}` and friends are already inline nodes, not markup
 * - section and column layout resolution
 * - authoring-only expansion: `statistic`, `visual` and `highcharts` are gone,
 *   replaced by the paragraphs and images they mean
 *
 * Units — stated in every property name, never implied:
 *
 * | Concern | Unit |
 * | --- | --- |
 * | page size, margins, indents, tab stops, spacing, table widths | twips (1/1440 in) |
 * | font size | half-points |
 * | drawing offsets and extents | EMU (1/914400 in) |
 * | image intrinsic size | pixels |
 * | border width | eighths of a point |
 * | character tracking | twentieths of a point |
 * | timestamps | ISO 8601 strings |
 */

/** Twips per inch. */
export const TWIPS_PER_INCH = 1440;
/** Twips per point. */
export const TWIPS_PER_POINT = 20;
/** English Metric Units per inch. */
export const EMU_PER_INCH = 914400;
/** English Metric Units per twip. */
export const EMU_PER_TWIP = EMU_PER_INCH / TWIPS_PER_INCH;

export const DOCX_IR_SCHEMA_VERSION = 1;

/* ------------------------------------------------------------------ *
 * Root
 * ------------------------------------------------------------------ */

export interface DocxIR {
  schemaVersion: typeof DOCX_IR_SCHEMA_VERSION;
  metadata: DocxIrMetadata;
  settings: DocxIrSettings;
  /** The document's Word theme. Absent: the backend's own (Office's). */
  theme?: DocxIrTheme;
  /** Resolved paragraph and character styles, in registration order. */
  styles: DocxIrStyles;
  /** Numbering definitions referenced by list paragraphs. */
  numbering: DocxIrNumbering[];
  /** Deduplicated binary assets, in first-use order. */
  resources: DocxIrResource[];
  sections: DocxIrSection[];
  /** Comment bodies, referenced by id from comment range nodes. */
  comments: DocxIrComment[];
  footnotes: DocxIrNote[];
  endnotes: DocxIrNote[];
}

export interface DocxIrMetadata {
  title?: string;
  subject?: string;
  author?: string;
  description?: string;
  keywords?: string;
  lastModifiedBy?: string;
  /** ISO 8601. Pinned by deterministic generation. */
  createdAt?: string;
  modifiedAt?: string;
  /** Custom document properties, in declaration order. */
  custom?: DocxIrCustomProperty[];
}

export interface DocxIrCustomProperty {
  name: string;
  value: string;
}

export interface DocxIrSettings {
  /** Default proofing language (BCP-47). */
  language?: string;
  /** Ask the reader to refresh fields on open. */
  updateFields: boolean;
  /** Turn on Word's track-changes mode in the produced document. */
  trackRevisions: boolean;
  /**
   * Mirror the margins of facing pages (`w:mirrorMargins`): on an even page
   * the left margin and the gutter are on the right. A document setting, not
   * a section's, which is why it is here and not on the page.
   */
  mirrorMargins?: boolean;
  /** Word's compatibility mode (`w:compatSetting` compatibilityMode); 15 when absent. */
  compatibilityMode?: number;
  /** Words the proofer should skip, applied as `w:noProof` on matching runs. */
  noProofWords?: string[];
}

/* ------------------------------------------------------------------ *
 * Theme
 * ------------------------------------------------------------------ */

/**
 * Scheme colour slots, by their ST_ThemeColor names, in the order
 * `a:clrScheme` lists them.
 */
export const DOCX_IR_THEME_COLOR_SLOTS = [
  'dark1',
  'light1',
  'dark2',
  'light2',
  'accent1',
  'accent2',
  'accent3',
  'accent4',
  'accent5',
  'accent6',
  'hyperlink',
  'followedHyperlink',
] as const;

export type DocxIrThemeColorSlot = (typeof DOCX_IR_THEME_COLOR_SLOTS)[number];

/**
 * A character XML 1.0 cannot carry (outside `Char`). docx.js writes attribute
 * values raw, so one would corrupt the package.
 */
export const NOT_XML_CHAR =
  /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u;

/**
 * `word/theme/theme1.xml`: what the Theme Colors row of Word's colour menus
 * and (Headings) and (Body) in its font menu offer, and what content inserted
 * in Word picks up. Word's Design > Colors and Design > Fonts galleries list
 * only built-in and saved schemes, never this one by name. Outside a native
 * chart, which on both backends takes a tint of Text 1 for its gridlines and
 * axis lines and Background 1 for its slice borders as Word's own charts do,
 * nothing the docx.js adapter writes refers to it, so on that backend it moves
 * no other rendering.
 */
export interface DocxIrTheme {
  /** `a:theme/@name`, and the name of its colour and font schemes. */
  name: string;
  /** A slot left out keeps Office's colour. */
  colors: Partial<Record<DocxIrThemeColorSlot, DocxIrColor>>;
  /** Latin typeface of the major (headings) font. Latin only: see ir/theme.ts. */
  headingFont?: string;
  /** Latin typeface of the minor (body) font. */
  bodyFont?: string;
}

/* ------------------------------------------------------------------ *
 * Styles
 * ------------------------------------------------------------------ */

export interface DocxIrStyles {
  /** Formatting every paragraph and run starts from — `w:docDefaults`. */
  defaults: DocxIrStyleDefaults;
  paragraph: DocxIrParagraphStyle[];
  character: DocxIrCharacterStyle[];
  /**
   * Overrides for styles Word defines itself.
   *
   * A backend ships its own definitions for these, carrying Word's defaults
   * rather than the document's theme — a note in a Georgia document would
   * otherwise set in Calibri. Naming the slot rather than the style id keeps
   * the two backends' built-in vocabularies from leaking into the IR.
   */
  builtIn?: DocxIrBuiltInStyles;
}

export interface DocxIrBuiltInStyle {
  run?: DocxIrRunFormatting;
  paragraph?: DocxIrParagraphFormatting;
}

export interface DocxIrBuiltInStyles {
  footnoteText?: DocxIrBuiltInStyle;
  footnoteReference?: DocxIrBuiltInStyle;
  endnoteText?: DocxIrBuiltInStyle;
  endnoteReference?: DocxIrBuiltInStyle;
}

export interface DocxIrStyleDefaults {
  run: DocxIrRunFormatting;
  paragraph: DocxIrParagraphFormatting;
}

export interface DocxIrParagraphStyle {
  /** Style id as referenced by `DocxIrParagraph.styleId`. */
  id: string;
  /** Display name, which is what a TOC `\t` switch matches on. */
  name: string;
  basedOn?: string;
  next?: string;
  /** 0-8; present only when the style participates in the outline. */
  outlineLevel?: number;
  quickFormat?: boolean;
  run?: DocxIrRunFormatting;
  paragraph?: DocxIrParagraphFormatting;
}

export interface DocxIrCharacterStyle {
  id: string;
  name: string;
  basedOn?: string;
  run: DocxIrRunFormatting;
}

/* ------------------------------------------------------------------ *
 * Numbering
 * ------------------------------------------------------------------ */

export interface DocxIrNumbering {
  /** Reference name used by `DocxIrParagraph.numbering.reference`. */
  reference: string;
  levels: DocxIrNumberingLevel[];
}

export interface DocxIrNumberingLevel {
  /** 0-based. */
  level: number;
  /** OOXML `numFmt`, e.g. `decimal`, `bullet`, `lowerRoman`. */
  format: string;
  /** OOXML `lvlText`, e.g. `%1.` or `•`. */
  text: string;
  start?: number;
  alignment?: DocxIrAlignment;
  /** What follows the marker before the text. */
  suffix?: 'tab' | 'space' | 'nothing';
  indent?: DocxIrIndent;
  /** Formatting of the marker glyph itself. */
  run?: DocxIrRunFormatting;
  /** Bind this level to a paragraph style, so Word's numbering UI follows. */
  paragraphStyleId?: string;
}

/* ------------------------------------------------------------------ *
 * Resources
 * ------------------------------------------------------------------ */

/**
 * A binary asset.
 *
 * Images are held as bytes because a DOCX embeds them by value; the identity
 * used for deduplication and for debug snapshots is the content hash.
 */
export interface DocxIrResource {
  /** Deterministic: `res${n}` in first-use order. */
  id: string;
  kind: 'image';
  mediaType: string;
  bytes: Uint8Array;
  byteLength: number;
  /** Lowercase hex SHA-256 of `bytes`. */
  sha256: string;
  intrinsic?: DocxIrPixelSize;
  /**
   * Raster fallback for a vector image.
   *
   * Word before 2016 draws the fallback rather than the SVG, so a vector
   * resource carries one. It is a resource in its own right, referenced here.
   */
  fallbackResourceId?: string;
}

export interface DocxIrPixelSize {
  widthPx: number;
  heightPx: number;
}

/* ------------------------------------------------------------------ *
 * Shared value types
 * ------------------------------------------------------------------ */

export type DocxIrAlignment =
  | 'left'
  | 'center'
  | 'right'
  | 'justified'
  | 'start'
  | 'end';

export type DocxIrVerticalAlign = 'top' | 'center' | 'bottom';

/**
 * A resolved colour: bare 6-digit hex without `#`, never a theme token.
 *
 * Case is preserved rather than normalised. OOXML reads hex case-insensitively,
 * so normalising would change nothing a reader can see while changing the bytes
 * of every document that ever stated a colour in lower case.
 */
export interface DocxIrColor {
  hex: string;
}

export interface DocxIrIndent {
  leftTwips?: number;
  rightTwips?: number;
  firstLineTwips?: number;
  hangingTwips?: number;
}

/**
 * A paragraph's spacing, in whole twips: OOXML types `w:before`/`w:after` as
 * `ST_TwipsMeasure` and `w:line` as `ST_SignedTwipsMeasure`, integers both,
 * and each backend writes what it is handed. The same holds for a tab stop's
 * position and a frame's size and offsets.
 */
export interface DocxIrSpacing {
  beforeTwips?: number;
  afterTwips?: number;
  /** Line height in twips, with `lineRule` deciding how it is applied. */
  lineTwips?: number;
  lineRule?: 'auto' | 'exact' | 'atLeast';
}

export interface DocxIrTabStop {
  positionTwips: number;
  type: 'left' | 'center' | 'right' | 'decimal' | 'bar' | 'clear';
  leader?: 'none' | 'dot' | 'hyphen' | 'underscore' | 'middleDot';
}

/**
 * `w:val` on a border: ST_Border's line styles, spelled as OOXML spells them.
 *
 * Never the authoring vocabulary. `solid` is not an ST_Border value, and a
 * backend writes this word into the file as it stands. ST_Border's art borders
 * (`apples`, `balloons3Colors`, …) are page decorations nothing here compiles,
 * so they stay out until something does.
 */
export const DOCX_IR_BORDER_STYLES = [
  'single',
  'dashDotStroked',
  'dashed',
  'dashSmallGap',
  'dotDash',
  'dotDotDash',
  'dotted',
  'double',
  'doubleWave',
  'inset',
  'nil',
  'none',
  'outset',
  'thick',
  'thickThinLargeGap',
  'thickThinMediumGap',
  'thickThinSmallGap',
  'thinThickLargeGap',
  'thinThickMediumGap',
  'thinThickSmallGap',
  'thinThickThinLargeGap',
  'thinThickThinMediumGap',
  'thinThickThinSmallGap',
  'threeDEmboss',
  'threeDEngrave',
  'triple',
  'wave',
] as const;

export type DocxIrBorderStyle = (typeof DOCX_IR_BORDER_STYLES)[number];

export interface DocxIrBorder {
  style: DocxIrBorderStyle;
  color?: DocxIrColor;
  /** Eighths of a point, which is the OOXML unit for `w:sz` on a border. */
  sizeEighthPoints?: number;
  /** Points, which is the OOXML unit for `w:space` on a border. */
  spacePoints?: number;
}

export interface DocxIrBorders {
  top?: DocxIrBorder;
  bottom?: DocxIrBorder;
  left?: DocxIrBorder;
  right?: DocxIrBorder;
  insideHorizontal?: DocxIrBorder;
  insideVertical?: DocxIrBorder;
  /** `w:between` — the rule drawn between consecutive paragraphs sharing it. */
  between?: DocxIrBorder;
}

export interface DocxIrShading {
  fill: DocxIrColor;
  pattern?: string;
  color?: DocxIrColor;
}

/* ------------------------------------------------------------------ *
 * Run formatting
 * ------------------------------------------------------------------ */

export interface DocxIrRunFormatting {
  /** Post-substitution family, possibly a synthesized weight alias. */
  fontFamily?: string;
  /** Half-points. */
  sizeHalfPoints?: number;
  color?: DocxIrColor;
  bold?: boolean;
  italic?: boolean;
  underline?: DocxIrUnderline;
  strike?: boolean;
  doubleStrike?: boolean;
  superScript?: boolean;
  subScript?: boolean;
  smallCaps?: boolean;
  allCaps?: boolean;
  highlight?: string;
  shading?: DocxIrShading;
  /** Horizontal scale, percent. */
  scalePercent?: number;
  /** Tracking, in twentieths of a point; negative condenses. */
  characterSpacingTwentieths?: number;
  /** BCP-47. */
  language?: string;
  /** Exclude from proofing. */
  noProof?: boolean;
}

export interface DocxIrUnderline {
  type: string;
  color?: DocxIrColor;
}

/* ------------------------------------------------------------------ *
 * Paragraph formatting
 * ------------------------------------------------------------------ */

export interface DocxIrParagraphFormatting {
  alignment?: DocxIrAlignment;
  spacing?: DocxIrSpacing;
  indent?: DocxIrIndent;
  tabStops?: DocxIrTabStop[];
  keepNext?: boolean;
  keepLines?: boolean;
  pageBreakBefore?: boolean;
  widowControl?: boolean;
  /**
   * `w:contextualSpacing`: no space before or after where the neighbour has
   * the same style. Read by the importer only.
   */
  contextualSpacing?: boolean;
  borders?: DocxIrBorders;
  shading?: DocxIrShading;
  /** 0-8. Set explicitly when a paragraph should join the outline. */
  outlineLevel?: number;
  bidirectional?: boolean;
}

/* ------------------------------------------------------------------ *
 * Inline nodes
 * ------------------------------------------------------------------ */

export type DocxIrInline =
  | DocxIrTextRun
  | DocxIrLineBreak
  | DocxIrPageBreakRun
  | DocxIrColumnBreakRun
  | DocxIrTabRun
  | DocxIrImageRun
  | DocxIrHyperlink
  | DocxIrBookmarkStart
  | DocxIrBookmarkEnd
  | DocxIrFieldRun
  | DocxIrNoteReference
  | DocxIrCommentRangeStart
  | DocxIrCommentRangeEnd
  | DocxIrCommentReference
  | DocxIrRevisionRange
  | DocxIrShapeRun
  | DocxIrDrawingGroupRun
  | DocxIrChartRun
  | DocxIrMathRun
  | DocxIrSignatureLineRun;

/**
 * A native text box: a shape holding paragraphs.
 *
 * Distinct from the one-cell table a text box usually becomes. A shape carries
 * an absolute size in the file, so it has no autofit and no lazy percentage
 * width, and it draws one uniform outline rather than four sides — which is why
 * a text box only becomes one when the author asks.
 */
export interface DocxIrShapeRun {
  kind: 'shape';
  widthPx: number;
  heightPx: number;
  children: DocxIrParagraph[];
  fill?: DocxIrColor;
  outline?: { color: DocxIrColor; widthEmu?: number };
  /** Text insets, in EMU like every other DrawingML length. */
  insetsEmu?: {
    top?: number;
    bottom?: number;
    left?: number;
    right?: number;
  };
  /** Absent makes it an inline drawing rather than an anchored one. */
  floating?: DocxIrFloating;
}

/* ------------------------------------------------------------------ *
 * Drawing groups
 * ------------------------------------------------------------------ */

/**
 * A free canvas of drawn objects, placed as one object on the page.
 *
 * The group is the only thing the page sees: it has a size and, optionally, an
 * anchor, exactly like a picture. Its children live in the group's own
 * coordinate space — `canvasWidthEmu` × `canvasHeightEmu` with the origin at
 * the top left — so the canvas can be authored at its natural size and then
 * placed at any other, and every child moves with it.
 *
 * Array order is z-order: later children draw over earlier ones.
 *
 * Backend-neutral by construction. It says what is drawn and where, never how
 * — a backend that cannot draw a group declines the `drawing-groups` feature
 * and the pipeline refuses the document rather than dropping the graphic.
 */
export interface DocxIrDrawingGroupRun {
  kind: 'drawingGroup';
  /** Placed size on the page. */
  widthEmu: number;
  heightEmu: number;
  /** The child coordinate space: the canvas as authored. */
  canvasWidthEmu: number;
  canvasHeightEmu: number;
  children: DocxIrDrawingGroupChild[];
  altText?: string;
  /** Absent makes it an inline drawing rather than an anchored one. */
  floating?: DocxIrFloating;
}

export type DocxIrDrawingGroupChild = DocxIrDrawingShape | DocxIrDrawingPicture;

/** Where one child sits in the group's coordinate space. */
export interface DocxIrDrawingFrame {
  xEmu: number;
  yEmu: number;
  widthEmu: number;
  heightEmu: number;
  /** Clockwise, in degrees. Backends convert to their own angular unit. */
  rotationDegrees?: number;
  flipHorizontal?: boolean;
  flipVertical?: boolean;
}

/** A solid fill, or an explicit refusal to fill. */
export type DocxIrDrawingFill =
  | { kind: 'solid'; color: DocxIrColor; transparencyPercent?: number }
  | { kind: 'none' };

export interface DocxIrDrawingOutline {
  color?: DocxIrColor;
  widthEmu?: number;
  /** OOXML preset dash name, e.g. `dash`, `sysDot`. */
  dash?: string;
}

/** Text drawn inside a shape. */
export interface DocxIrDrawingText {
  paragraphs: DocxIrParagraph[];
  /** Vertical anchoring within the shape. */
  anchor?: 'top' | 'middle' | 'bottom';
  /** Text insets, in EMU like every other DrawingML length. */
  insetsEmu?: {
    top?: number;
    bottom?: number;
    left?: number;
    right?: number;
  };
}

/**
 * One drawn shape: preset geometry, optionally filled, outlined and holding
 * text.
 *
 * `isTextBox` separates a shape that exists to hold text from one that exists
 * to be a shape. Word marks the two differently and treats them differently on
 * selection, and an author who wrote `text` meant the first.
 */
export interface DocxIrDrawingShape {
  kind: 'shape';
  frame: DocxIrDrawingFrame;
  /** OOXML preset geometry name, e.g. `rect`, `roundRect`, `rightArrow`. */
  geometry: string;
  isTextBox?: boolean;
  fill?: DocxIrDrawingFill;
  outline?: DocxIrDrawingOutline;
  text?: DocxIrDrawingText;
  /** Non-visual name, shown in Word's selection pane. */
  name?: string;
}

/** One picture drawn inside a group. */
export interface DocxIrDrawingPicture {
  kind: 'picture';
  frame: DocxIrDrawingFrame;
  resourceId: string;
  altText?: string;
  /**
   * Source rectangle, as a fraction of the image on each side.
   *
   * A crop, expressed the way OOXML's `a:srcRect` does — how much of the image
   * to trim off each edge — rather than as a window, so a backend can write it
   * without knowing the intrinsic size.
   */
  crop?: { left?: number; top?: number; right?: number; bottom?: number };
  /** Non-visual name, shown in Word's selection pane. */
  name?: string;
}

export interface DocxIrTextRun {
  kind: 'text';
  text: string;
  formatting?: DocxIrRunFormatting;
  /** Character style applied on top of `formatting`. */
  styleId?: string;
}

/**
 * A Word equation (`m:oMath`), inline in its paragraph.
 *
 * Kept as the LaTeX the author wrote rather than as a tree of fractions and
 * scripts: the conversion is a backend's, the one that writes the equation,
 * and the IR stays backend-neutral.
 *
 * `display` makes it display math (`m:oMathPara`): an equation on a line of
 * its own, which must then be the only thing in its paragraph. Word draws a
 * lone `m:oMath` as display math too, but other readers do not — LibreOffice
 * leaves one on the left at inline size — so the element says it outright.
 */
export interface DocxIrMathRun {
  kind: 'math';
  latex: string;
  /** Present for display math; where the equation sits across the measure. */
  display?: { alignment: 'left' | 'center' | 'right' };
}

/**
 * A signature line (`o:signatureline`): a line for a digital signature, drawn
 * inline at the one size Word gives a new line, 192 by 96 points.
 *
 * The fields are those of Word's Signature Setup dialog. The picture Word
 * shows until the line is signed is not here: it is derived from the signer
 * and their title, and drawing it is the backend's.
 */
export interface DocxIrSignatureLineRun {
  kind: 'signatureLine';
  /** Shown under the line. */
  signer?: string;
  /** Shown under the signer's name. */
  signerTitle?: string;
  /** Kept with the line, not shown. */
  signerEmail?: string;
  /** Absent means Word's default, which shows the date of signing. */
  showSignDate?: boolean;
  /** Absent means Word's default, which takes no comment from the signer. */
  allowComments?: boolean;
}

export interface DocxIrLineBreak {
  kind: 'lineBreak';
  /** `textWrapping` is a plain newline; the others clear a floating object. */
  clear?: 'none' | 'left' | 'right' | 'all';
}

export interface DocxIrPageBreakRun {
  kind: 'pageBreak';
}

export interface DocxIrColumnBreakRun {
  kind: 'columnBreak';
}

/**
 * A tab, as its own run.
 *
 * A tab character inside `<w:t>` is dropped by Word and paragraph tab stops
 * only bind to real tab runs — and the run carries formatting like any other,
 * because the space it advances through is drawn in that font.
 */
export interface DocxIrTabRun {
  kind: 'tab';
  formatting?: DocxIrRunFormatting;
}

/**
 * An image placed inline in a paragraph.
 *
 * Floating placement lives on the paragraph, not here: OOXML anchors a floating
 * drawing to a paragraph, and modelling it on the run would misdescribe that.
 */
export interface DocxIrImageRun {
  kind: 'image';
  resourceId: string;
  widthEmu: number;
  heightEmu: number;
  altText?: string;
  /** Present when the drawing is anchored rather than inline. */
  floating?: DocxIrFloating;
  /**
   * The picture cannot be selected with the mouse (`noSelect` on its
   * `a:graphicFrameLocks`), so a reader cannot drag, resize or reformat it.
   * The one lock both Word for Windows and Word for Mac honour.
   */
  locked?: boolean;
}

/**
 * A native chart, drawn from data rather than from pixels.
 *
 * Backend-neutral like every other IR node: series are resolved arrays, colours
 * are resolved hex, and the frame is EMU. What is deliberately *not* here is
 * the workbook — the bytes a reader opens behind "Edit Data" are a packaging
 * concern, derived from `series` at emit time, so the IR stays a description of
 * the chart rather than of one backend's file layout.
 *
 * A backend that cannot write a chart part declines the `charts` feature and
 * the pipeline refuses the document rather than dropping the figure.
 */
export interface DocxIrChartRun {
  kind: 'chart';
  chartType: DocxIrChartType;
  series: DocxIrChartSeries[];
  /** Resolved series colours, uppercase 6-digit hex without `#`. */
  colors: string[];
  /** Placed size on the page. */
  widthEmu: number;
  heightEmu: number;
  title?: string;
  showTitle?: boolean;
  showLegend?: boolean;
  legendPosition?: DocxIrChartLegendPosition;
  categoryAxisTitle?: string;
  valueAxisTitle?: string;
  /**
   * The chart's text style, resolved from the theme: the chart-wide default
   * every tick label and the legend inherit, and the axis titles' font.
   * Without it the chart part states no size at all and Word draws its axis
   * titles at its own large, bold default.
   */
  textFont: DocxIrChartTextFont;
  /**
   * Which parts of `textFont` an imported chart states itself; the rest are
   * defaults filled in for the renderers. Read by the import only, so a
   * chart that states nothing keeps the generator's own text style.
   */
  statedTextFont?: Partial<DocxIrChartTextFont>;
  altText?: string;
  /** Absent makes it an inline drawing rather than an anchored one. */
  floating?: DocxIrFloating;
}

export type DocxIrChartType =
  | 'area'
  | 'bar'
  | 'bubble'
  | 'column'
  | 'doughnut'
  | 'line'
  | 'pie'
  | 'radar'
  | 'scatter';

export type DocxIrChartLegendPosition = 'b' | 'l' | 'r' | 't' | 'tr';

/**
 * One resolved series.
 *
 * `labels` and `values` are the same length by the time a series reaches here —
 * the compiler refuses a ragged or incomplete one by name, so no backend has to
 * decide what a value without a label means.
 */
/** A resolved chart font: family, size in points, bold, 6-digit hex. */
export interface DocxIrChartTextFont {
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  color: string;
}

export interface DocxIrChartSeries {
  name?: string;
  labels: string[];
  values: number[];
}

export interface DocxIrHyperlink {
  kind: 'hyperlink';
  target: DocxIrHyperlinkTarget;
  /**
   * The link's ScreenTip: what a reader shows when the pointer is over it.
   * Word reads the first 260 characters.
   */
  tooltip?: string;
  children: DocxIrInline[];
}

export type DocxIrHyperlinkTarget =
  | { kind: 'external'; url: string }
  | { kind: 'bookmark'; anchor: string };

/**
 * Bookmark boundaries.
 *
 * Emitted as explicit paired nodes with compiler-allocated ids rather than a
 * wrapper, because a bookmark range can legitimately cross paragraph and even
 * table boundaries.
 */
export interface DocxIrBookmarkStart {
  kind: 'bookmarkStart';
  id: number;
  name: string;
}

export interface DocxIrBookmarkEnd {
  kind: 'bookmarkEnd';
  id: number;
}

/**
 * A Word field.
 *
 * `cachedText` is what a reader shows before it refreshes the field — headless
 * converters never refresh, so caching is the difference between a rendered
 * value and a blank.
 */
export interface DocxIrFieldRun {
  kind: 'field';
  /** Field instruction, e.g. `PAGE`, `NUMPAGES`, `REF _Ref123 \\r \\h`. */
  instruction: string;
  cachedText?: string;
  formatting?: DocxIrRunFormatting;
}

export interface DocxIrNoteReference {
  kind: 'noteReference';
  noteKind: 'footnote' | 'endnote';
  /** Matches an entry in `DocxIR.footnotes` / `DocxIR.endnotes`. */
  id: number;
}

export interface DocxIrCommentRangeStart {
  kind: 'commentRangeStart';
  id: number;
}

export interface DocxIrCommentRangeEnd {
  kind: 'commentRangeEnd';
  id: number;
}

export interface DocxIrCommentReference {
  kind: 'commentReference';
  id: number;
}

/**
 * Inserted or deleted content.
 *
 * A range rather than a run flag, because a revision covers a span and its
 * `id`/`author`/`date` belong to the span, not to each run inside it.
 */
export interface DocxIrRevisionRange {
  kind: 'revision';
  type: 'insert' | 'delete';
  id: number;
  author: string;
  /** ISO 8601. */
  date: string;
  children: DocxIrInline[];
}

/* ------------------------------------------------------------------ *
 * Floating placement
 * ------------------------------------------------------------------ */

export interface DocxIrFloating {
  /**
   * Where the drawing sits on each axis.
   *
   * Both are optional because an author may float an image purely to change
   * how text wraps around it, stating no position at all; the anchor then
   * keeps whatever position its container gives it.
   */
  horizontal?: DocxIrFloatingPosition;
  vertical?: DocxIrFloatingPosition;
  /** Distance kept clear of surrounding text, in EMU. */
  margins?: DocxIrFloatingMargins;
  wrap?: DocxIrTextWrap;
  /** Always emitted: some backends otherwise derive it from the height. */
  zIndex: number;
  behindDocument?: boolean;
  allowOverlap?: boolean;
  /** Keep the anchor with the paragraph it is attached to. */
  lockAnchor?: boolean;
  /** Position the drawing inside its table cell rather than the page. */
  layoutInCell?: boolean;
}

export interface DocxIrFloatingPosition {
  /**
   * OOXML's `relativeFrom`. Absent when the author named a frame of reference
   * OOXML has no element for, in which case the backend's own default applies.
   */
  relativeTo?: string;
  /** Offset in EMU. Mutually exclusive with `align`. */
  offsetEmu?: number;
  align?: string;
}

export interface DocxIrFloatingMargins {
  topEmu?: number;
  bottomEmu?: number;
  leftEmu?: number;
  rightEmu?: number;
}

export interface DocxIrTextWrap {
  /**
   * OOXML's own vocabulary.
   *
   * `tight` is reachable only from the authoring values `around` and `through`,
   * which have no OOXML equivalent of their own. `wp:wrapTight` requires a
   * wrap polygon, and both backends write one: `docxjs` the drawing's full
   * extent in Word's 21600-unit polygon space, `office-open` the extent in EMUs
   * with a negative height, which Word reads as a wrap region reaching far
   * above the drawing. Asking for `tight` directly stays rejected at compile
   * time until `office-open` writes a polygon Word reads as the drawing's box.
   */
  type: 'none' | 'square' | 'tight' | 'topAndBottom';
  side?: 'bothSides' | 'left' | 'right' | 'largest';
}

/* ------------------------------------------------------------------ *
 * Block nodes
 * ------------------------------------------------------------------ */

export type DocxIrBlock = DocxIrParagraph | DocxIrTable | DocxIrTableOfContents;

export interface DocxIrParagraph {
  kind: 'paragraph';
  /** Deterministic, path-derived: e.g. `s0.b3`, `s0.b3.r1.c0.b0`. */
  id: string;
  /** IR path for diagnostics: e.g. `sections[0].children[3]`. */
  path: string;
  children: DocxIrInline[];
  styleId?: string;
  formatting?: DocxIrParagraphFormatting;
  numbering?: DocxIrParagraphNumbering;
  /** Revision applied to the paragraph mark itself. */
  markRevision?: DocxIrParagraphMarkRevision;
  /**
   * The paragraph mark's own run formatting: the height of a paragraph with
   * no text, and the font of a list marker. The importer reads it; the
   * generator writes it for a list that states its font.
   */
  markFormatting?: DocxIrRunFormatting;
  /** Anchor for a floating drawing carried by this paragraph's runs. */
  frame?: DocxIrFrame;
}

/**
 * A paragraph's place in a numbering sequence.
 *
 * `none` is not "no numbering stated" — that is expressed by leaving the whole
 * field out. It is an explicit detachment (OOXML `numId 0`), which is how a
 * single heading opts out of a numbering its style applies.
 */
export type DocxIrParagraphNumbering =
  | { none: true }
  | {
      none?: false;
      reference: string;
      /** 0-based. */
      level: number;
    };

export interface DocxIrParagraphMarkRevision {
  type: 'insert' | 'delete';
  id: number;
  author: string;
  date: string;
}

/**
 * A text frame: a paragraph positioned as a floating box.
 *
 * Distinct from `DocxIrFloating`, which positions a drawing. A frame positions
 * the paragraph itself.
 */
export interface DocxIrFrame {
  widthTwips: number;
  heightTwips: number;
  anchorHorizontal: string;
  anchorVertical: string;
  xTwips?: number;
  yTwips?: number;
  xAlign?: string;
  yAlign?: string;
  wrap?: string;
  rule?: 'auto' | 'exact' | 'atLeast';
  /** Keep the frame with the paragraph it is anchored to. */
  anchorLock?: boolean;
}

/* ------------------------------------------------------------------ *
 * Tables
 * ------------------------------------------------------------------ */

export interface DocxIrTable {
  kind: 'table';
  id: string;
  path: string;
  rows: DocxIrTableRow[];
  columnGrid: DocxIrColumnGrid;
  width: DocxIrTableWidth;
  /** Fixed layout is what the pipeline has always produced. */
  layout: 'fixed' | 'autofit';
  borders?: DocxIrBorders;
  alignment?: DocxIrAlignment;
  /** Default cell margins in twips. */
  cellMargins?: DocxIrCellMargins;
  /** Keep the whole table on one page where the format allows. */
  keepInOnePage?: boolean;
  /** Float the table out of the text flow. */
  floating?: DocxIrTableFloating;
}

/**
 * The table's column grid (`w:tblGrid`): each column's width in twips.
 *
 * A measurement, never a share. Word and LibreOffice lay a percentage-width
 * table out from its preferred width and scale the grid to fit, but Google
 * Docs, Apple Pages and QuickLook take the grid as the physical column widths,
 * so it is sized against the measure the table stands in (`ir/measure.ts`).
 */
export interface DocxIrColumnGrid {
  unit: 'twips';
  values: number[];
}

export type DocxIrTableWidth =
  | { kind: 'twips'; value: number }
  | { kind: 'percent'; value: number }
  | { kind: 'auto' };

export interface DocxIrCellMargins {
  topTwips?: number;
  bottomTwips?: number;
  leftTwips?: number;
  rightTwips?: number;
}

export interface DocxIrTableRow {
  cells: DocxIrTableCell[];
  /** Row height in twips. */
  heightTwips?: number;
  heightRule?: 'auto' | 'exact' | 'atLeast';
  /** Repeat this row at the top of each page the table spans. */
  isHeader?: boolean;
  cantSplit?: boolean;
  /**
   * A revision on the row.
   *
   * Word needs both this and a matching revision on every run inside, or
   * accepting a deletion leaves an empty row behind.
   */
  revision?: DocxIrParagraphMarkRevision;
}

export interface DocxIrTableCell {
  /** Cells hold blocks, so a cell can contain a paragraph, image or table. */
  children: DocxIrBlock[];
  columnSpan?: number;
  /** `restart` begins a vertical merge, `continue` extends it. */
  rowSpan?: 'restart' | 'continue';
  widthTwips?: number;
  verticalAlign?: DocxIrVerticalAlign;
  borders?: DocxIrBorders;
  shading?: DocxIrShading;
  margins?: DocxIrCellMargins;
  /** Rotate the cell's text. */
  textDirection?: string;
}

export interface DocxIrTableFloating {
  horizontalAnchor?: string;
  verticalAnchor?: string;
  absoluteHorizontalPositionTwips?: number;
  absoluteVerticalPositionTwips?: number;
  relativeHorizontalPosition?: string;
  relativeVerticalPosition?: string;
  topFromTextTwips?: number;
  bottomFromTextTwips?: number;
  leftFromTextTwips?: number;
  rightFromTextTwips?: number;
  overlap?: 'never' | 'overlap';
}

/* ------------------------------------------------------------------ *
 * Table of contents
 * ------------------------------------------------------------------ */

export interface DocxIrTableOfContents {
  kind: 'toc';
  id: string;
  path: string;
  /** Heading outline levels to include, inclusive. */
  headingRange?: { from: number; to: number };
  /** Additional paragraph styles, by display name, with their outline level. */
  styleLevels?: Array<{ styleName: string; level: number }>;
  /** Restrict the TOC to a bookmarked region. */
  bookmarkScope?: string;
  hyperlink?: boolean;
  /** The field's alias, shown while the entries are collapsed. */
  alias?: string;
  /**
   * Outline level ranges whose entries omit a page number.
   *
   * Ranges rather than a level list because that is what OOXML's `\n` switch
   * takes, and because the levels omitted are always contiguous blocks either
   * side of the range that keeps its numbers.
   */
  omitPageNumbersForLevels?: Array<{ from: number; to: number }>;
  /** Separator between entry text and page number. */
  entrySeparator?: string;
  /**
   * Entries baked in so a reader that never refreshes fields still shows a
   * table of contents. Headless converters never refresh.
   */
  cachedEntries?: DocxIrTocEntry[];
}

export interface DocxIrTocEntry {
  text: string;
  level: number;
  /**
   * The bookmark the entry links to, when one is known.
   *
   * A cached entry does not need one: Word rebuilds the links the moment it
   * refreshes the field, and a reader that never refreshes shows the text
   * without following it anywhere.
   */
  bookmark?: string;
  /**
   * The direct formatting of the entry's first run, which Word writes on the
   * entries of a styled contents: the face and size an entry is drawn in
   * when they are not its TOC style's. Read by the import only.
   */
  formatting?: DocxIrRunFormatting;
}

/* ------------------------------------------------------------------ *
 * Sections
 * ------------------------------------------------------------------ */

export interface DocxIrSection {
  id: string;
  path: string;
  children: DocxIrBlock[];
  properties: DocxIrSectionProperties;
  headers?: DocxIrHeaderFooterSet;
  footers?: DocxIrHeaderFooterSet;
  /**
   * A bookmark covering this section's content.
   *
   * OOXML has no notion of a bookmarked section, so a section that something
   * can point at — a table of contents scoped to it, an internal link — is a
   * bookmark range around its content. One authored section can be split into
   * several layout sections, which is why `opens` and `closes` are separate:
   * the range starts in the first and ends in the last, and they share an id.
   */
  bookmark?: DocxIrSectionBookmark;
}

export interface DocxIrSectionBookmark {
  id: number;
  name: string;
  opens: boolean;
  closes: boolean;
}

export interface DocxIrSectionProperties {
  page: DocxIrPageSetup;
  columns?: DocxIrColumns;
  /** Where this section starts relative to the previous one. */
  type?: 'nextPage' | 'nextColumn' | 'continuous' | 'evenPage' | 'oddPage';
  pageNumbers?: DocxIrPageNumbering;
  borders?: DocxIrPageBorders;
  /** Distinct first-page header/footer. */
  titlePage?: boolean;
}

export interface DocxIrPageSetup {
  widthTwips: number;
  heightTwips: number;
  orientation: 'portrait' | 'landscape';
  /**
   * OOXML `w:pgSz/@w:code` — the paper code a printer driver keys off.
   * Present only for a named size; a custom width/height has none.
   */
  code?: number;
  margins: DocxIrPageMargins;
}

export interface DocxIrPageMargins {
  topTwips: number;
  bottomTwips: number;
  leftTwips: number;
  rightTwips: number;
  headerTwips?: number;
  footerTwips?: number;
  gutterTwips?: number;
}

export interface DocxIrColumns {
  count: number;
  spaceTwips?: number;
  separator?: boolean;
  equalWidth?: boolean;
  /** Explicit per-column widths; length matches `count` when present. */
  widths?: Array<{ widthTwips: number; spaceTwips?: number }>;
}

export interface DocxIrPageNumbering {
  start?: number;
  formatType?: string;
}

export interface DocxIrPageBorders {
  display?: string;
  offsetFrom?: 'page' | 'text';
  borders?: DocxIrBorders;
}

export interface DocxIrHeaderFooterSet {
  default?: DocxIrHeaderFooter;
  first?: DocxIrHeaderFooter;
  even?: DocxIrHeaderFooter;
}

export interface DocxIrHeaderFooter {
  /** Deterministic: `header:s0:default`. */
  id: string;
  children: DocxIrBlock[];
}

/* ------------------------------------------------------------------ *
 * Comments and notes
 * ------------------------------------------------------------------ */

export interface DocxIrComment {
  id: number;
  author: string;
  initials?: string;
  /** ISO 8601. */
  date: string;
  children: DocxIrBlock[];
  /** Threading: the comment this one replies to. */
  parentId?: number;
  resolved?: boolean;
}

export interface DocxIrNote {
  id: number;
  children: DocxIrBlock[];
}
