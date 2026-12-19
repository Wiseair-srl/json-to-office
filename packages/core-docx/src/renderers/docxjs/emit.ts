/**
 * DocxIR → docx.js objects.
 *
 * Each function maps one IR node onto the option bag docx.js expects. Every
 * cascade, default and unit conversion already happened in the compiler, so
 * this layer only translates vocabulary — with two exceptions that are
 * genuinely properties of *this* backend:
 *
 * - A line break is not a node here. docx.js expresses it as `break: 1` on the
 *   run that follows, so a `lineBreak` in the IR is folded into the next run.
 * - A tab is a run containing a `Tab`, because a tab character inside `<w:t>`
 *   is dropped by Word and paragraph tab stops only bind to real tab runs.
 */

import {
  AlignmentType,
  BookmarkEnd,
  BookmarkStart,
  ColumnBreak,
  PageBreak,
  CommentRangeEnd,
  CommentRangeStart,
  CommentReference,
  DeletedTextRun,
  EndnoteReferenceRun,
  ExternalHyperlink,
  FootnoteReferenceRun,
  ImportedXmlComponent,
  InsertedTextRun,
  InternalHyperlink,
  OverlapType,
  Paragraph,
  RelativeHorizontalPosition,
  RelativeVerticalPosition,
  SimpleField,
  StyleLevel,
  Tab,
  Table,
  TableAnchorType,
  TableCell,
  TableLayoutType,
  TableOfContents,
  TableRow,
  TextRun,
  VerticalAlign,
  TextWrappingType,
  WidthType,
  WpsShapeRun,
  type IFloating,
  type IFrameOptions,
  type IParagraphOptions,
  type IRunOptions,
  type ITableCellOptions,
  type ParagraphChild,
} from 'docx';
import { assertNever } from '@json-to-office/shared/rendering';

/**
 * A bookmark's start or end as a paragraph child. jto opens a bookmark in one
 * paragraph and closes it in another, which docx.js's `Bookmark` (one range
 * inside one paragraph) can't write. docx 9.13.0 narrowed `ParagraphChild` so
 * the bare parts no longer type check, though `Paragraph` still writes any
 * child it is given as it is.
 */
export const paragraphChild = (part: BookmarkStart | BookmarkEnd) =>
  part as unknown as ParagraphChild;

/**
 * The id docx.js is given for one of jto's own bookmarks.
 *
 * docx.js numbers every bookmark from 1 as it packs, and pairs a start with an
 * end by the ids they had until then. Its own — the `_Toc` bookmark on each
 * heading a contents field lists — come from a counter the whole process
 * shares, so they can be any positive number, a section's among them. A
 * section's last heading closes after its section does, and two such ranges
 * sharing an id swapped their ends whenever the counter happened to agree. No
 * counter reaches a negative id, and none is written.
 */
export const bookmarkId = (id: number): number => -id;
import { emitChart } from './charts';
import { emitMath } from './math';
import { emitSignatureLine } from './signatureLines';
import type {
  DocxIrBlock,
  DocxIrBorder,
  DocxIrDrawingGroupRun,
  DocxIrFloating,
  DocxIrFrame,
  DocxIrImageRun,
  DocxIrInline,
  DocxIrParagraph,
  DocxIrParagraphFormatting,
  DocxIrParagraphMarkRevision,
  DocxIrRevisionRange,
  DocxIrRunFormatting,
  DocxIrShapeRun,
  DocxIrTable,
  DocxIrTableCell,
  DocxIrTableFloating,
  DocxIrTableOfContents,
  DocxIrTableRow,
} from '../../ir/types';

export const ALIGNMENT: Readonly<
  Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]>
> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justified: AlignmentType.JUSTIFIED,
  start: AlignmentType.START,
  end: AlignmentType.END,
};

/**
 * Image runs, keyed by IR resource id.
 *
 * docx.js needs an `ImageRun` object, and building one for a vector image is
 * asynchronous — it rasterises a fallback. So the renderer builds them all
 * before the document, and this layer only places them.
 */
export interface EmitResources extends ReadonlyMap<string, ImageRunFactory> {
  /**
   * Builds a drawing group's run. Present only when the IR holds one, because
   * `docx/shapes` is loaded on demand (`drawingGroup.ts`).
   */
  readonly drawingGroup?: DrawingGroupFactory;
}

/** Builds the run for one drawing group, placed and anchored. */
export type DrawingGroupFactory = (
  group: DocxIrDrawingGroupRun,
  resources: EmitResources
) => ParagraphChild;

/** Builds the run for one placement, which carries its own size and anchor. */
export type ImageRunFactory = (image: DocxIrImageRun) => ParagraphChild;

/**
 * The page-number field instructions this adapter writes as a complex field;
 * a counted `SEQ` field joins them below.
 *
 * Anything else is refused rather than approximated: the set is an allowlist,
 * not a lookup, so a new instruction has to be added and tested deliberately.
 */
const PAGE_FIELDS: ReadonlySet<string> = new Set(['PAGE', 'NUMPAGES']);
/** A `SEQ name \* ARABIC` field: the compiler counted it, so it has a result. */
const isSequenceField = (instruction: string): boolean =>
  /^SEQ [A-Za-z][\w-]* \\\* ARABIC$/.test(instruction);

/**
 * One complex field, as one run per field character.
 *
 * docx.js has a run child for these (`PageNumber.CURRENT`), which before
 * 9.12.0 packed `begin`, `instrText`, `separate` and `end` into a *single*
 * `w:r`. Word reads that fine; LibreOffice does not — it computes the page
 * number itself and paints it with the document default instead of the run's
 * own properties, so an 8pt grey `Page {PAGE}` footer came out with an 11pt
 * black numeral in every PDF the preview path produces. Splitting the field
 * characters across runs that each carry `rPr` is what LibreOffice honours,
 * and it is also the shape Word itself writes. docx 9.12.0 splits its own
 * page fields the same way (dolanmiu/docx#3769); the runs are still built
 * here, because `PageNumber` covers page fields only and a sequence field
 * needs its counted result written between `separate` and `end`.
 *
 * A page field carries no cached result between `separate` and `end`. Nothing
 * in this pipeline paginates, so the only value we could put there is a
 * fabricated one — wrong on every page but the first in any reader that shows
 * the cached result rather than recomputing. An empty result is what docx.js
 * already emitted, and it is what both Word and LibreOffice recompute on
 * their own. A sequence field is the exception: the compiler counted it, so
 * its result is real and is written, in the same run properties.
 */
function complexField(
  instruction: string,
  formatting: DocxIrRunFormatting | undefined,
  leading: IRunOptions,
  cachedText?: string
): ParagraphChild[] {
  const options = runOptions(formatting);
  const fieldChar = (
    type: 'begin' | 'separate' | 'end',
    extra: IRunOptions = {}
  ): ParagraphChild =>
    new TextRun({
      children: [
        new ImportedXmlComponent('w:fldChar', { 'w:fldCharType': type }),
      ],
      ...options,
      ...extra,
    });
  const instrText = new ImportedXmlComponent('w:instrText', {
    'xml:space': 'preserve',
  });
  instrText.push(instruction);
  return [
    // A pending line break rides on the first run of the field, the same way
    // it rides on the single run every other inline node emits.
    fieldChar('begin', leading),
    new TextRun({ children: [instrText], ...options }),
    fieldChar('separate'),
    // A sequence number is the one field this pipeline can compute, so its
    // result is written: a reader that never updates fields shows the count.
    ...(cachedText !== undefined
      ? [new TextRun({ text: cachedText, ...options })]
      : []),
    fieldChar('end'),
  ];
}

/* ------------------------------------------------------------------ *
 * Runs
 * ------------------------------------------------------------------ */

export function runOptions(
  formatting: DocxIrRunFormatting | undefined
): IRunOptions {
  if (!formatting) return {};
  const options: Record<string, unknown> = {};
  if (formatting.fontFamily) options.font = formatting.fontFamily;
  if (formatting.sizeHalfPoints !== undefined) {
    options.size = formatting.sizeHalfPoints;
  }
  if (formatting.color) options.color = formatting.color.hex;
  if (formatting.bold !== undefined) options.bold = formatting.bold;
  if (formatting.italic !== undefined) options.italics = formatting.italic;
  if (formatting.underline !== undefined) {
    options.underline = formatting.underline
      ? {
          type: formatting.underline.type,
          // A native visual's text is the one place a run states its own
          // underline colour.
          ...(formatting.underline.color
            ? { color: formatting.underline.color.hex }
            : {}),
        }
      : undefined;
  }
  if (formatting.strike !== undefined) options.strike = formatting.strike;
  if (formatting.doubleStrike !== undefined) {
    options.doubleStrike = formatting.doubleStrike;
  }
  if (formatting.superScript) options.superScript = true;
  if (formatting.subScript) options.subScript = true;
  if (formatting.highlight !== undefined) {
    options.highlight = formatting.highlight;
  }
  if (formatting.shading) {
    options.shading = {
      type: formatting.shading.pattern ?? 'clear',
      color: formatting.shading.color?.hex ?? 'auto',
      fill: formatting.shading.fill.hex,
    };
  }
  if (formatting.allCaps !== undefined) options.allCaps = formatting.allCaps;
  if (formatting.smallCaps !== undefined)
    options.smallCaps = formatting.smallCaps;
  if (formatting.scalePercent !== undefined) {
    options.scale = formatting.scalePercent;
  }
  if (formatting.characterSpacingTwentieths !== undefined) {
    options.characterSpacing = formatting.characterSpacingTwentieths;
  }
  if (formatting.language) {
    options.language = { value: formatting.language };
  }
  if (formatting.noProof !== undefined) options.noProof = formatting.noProof;
  return options as IRunOptions;
}

/**
 * Turn inline nodes into paragraph children.
 *
 * `pendingBreaks` carries a run of `lineBreak` nodes forward onto whichever run
 * comes next, which is where docx.js puts them.
 */
export function inlineChildren(
  children: readonly DocxIrInline[],
  resources: EmitResources = new Map()
): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  let pendingBreaks = 0;

  const breakOption = (): { break?: number } => {
    if (pendingBreaks === 0) return {};
    const value = { break: pendingBreaks };
    pendingBreaks = 0;
    return value;
  };

  for (const child of children) {
    switch (child.kind) {
      case 'lineBreak':
        pendingBreaks += 1;
        break;

      case 'text':
        out.push(
          new TextRun({
            text: child.text,
            ...runOptions(child.formatting),
            ...(child.styleId ? { style: child.styleId } : {}),
            ...breakOption(),
          })
        );
        break;

      case 'tab':
        out.push(
          new TextRun({
            children: [new Tab()],
            ...runOptions(child.formatting),
            ...breakOption(),
          })
        );
        break;

      case 'columnBreak':
        out.push(new ColumnBreak());
        break;

      case 'pageBreak':
        // `<w:r><w:br w:type="page"/></w:r>`: Word's manual page break.
        out.push(new PageBreak());
        break;

      case 'bookmarkStart':
        out.push(
          paragraphChild(new BookmarkStart(child.name, bookmarkId(child.id)))
        );
        break;

      case 'bookmarkEnd':
        out.push(paragraphChild(new BookmarkEnd(bookmarkId(child.id))));
        break;

      case 'image': {
        const build = resources.get(child.resourceId);
        if (!build) {
          throw new Error(
            `no image was prepared for resource "${child.resourceId}"`
          );
        }
        // A break before an image belongs on a run of its own: docx.js puts a
        // break and a drawing in the same run only by dropping one.
        const pending = breakOption();
        if (pending.break) out.push(new TextRun(pending));
        out.push(build(child));
        break;
      }

      case 'hyperlink':
        out.push(
          child.target.kind === 'bookmark'
            ? new InternalHyperlink({
                children: inlineChildren(
                  child.children,
                  resources
                ) as TextRun[],
                anchor: child.target.anchor,
                ...(child.tooltip ? { tooltip: child.tooltip } : {}),
              })
            : new ExternalHyperlink({
                children: inlineChildren(
                  child.children,
                  resources
                ) as TextRun[],
                link: child.target.url,
                ...(child.tooltip ? { tooltip: child.tooltip } : {}),
              })
        );
        break;

      case 'field': {
        if (child.instruction.startsWith('REF ')) {
          // A REF field is a whole `w:fldSimple`, not a run child, so it goes
          // in as its own element with its cached text inside.
          out.push(new SimpleField(child.instruction, child.cachedText));
          break;
        }
        if (
          !PAGE_FIELDS.has(child.instruction) &&
          !isSequenceField(child.instruction)
        ) {
          throw new Error(
            `the docxjs renderer has no emitter for the field "${child.instruction}"`
          );
        }
        out.push(
          ...complexField(
            child.instruction,
            child.formatting,
            breakOption(),
            child.cachedText
          )
        );
        break;
      }

      case 'revision':
        out.push(...emitRevision(child, breakOption()));
        break;

      case 'commentRangeStart':
        out.push(new CommentRangeStart(child.id));
        break;

      case 'commentRangeEnd':
        out.push(new CommentRangeEnd(child.id));
        break;

      case 'commentReference':
        // `w:commentReference` is run-inner content, so it has to sit inside a
        // `w:r`. Emitted as a direct child of `w:p` it is schema-invalid and
        // readers drop the comment without saying so.
        out.push(new TextRun({ children: [new CommentReference(child.id)] }));
        break;

      case 'shape':
        out.push(emitShape(child, resources));
        break;

      case 'drawingGroup': {
        const build = resources.drawingGroup;
        if (!build) {
          throw new Error(
            'the docxjs renderer was handed a drawing group without loading ' +
              'docx/shapes; render() loads it whenever the IR holds one'
          );
        }
        // A break before a drawing goes on a run of its own, as for an image.
        const pending = breakOption();
        if (pending.break) out.push(new TextRun(pending));
        out.push(build(child, resources));
        break;
      }

      case 'chart': {
        // A break before a chart gets a run of its own, as before an image.
        const pending = breakOption();
        if (pending.break) out.push(new TextRun(pending));
        out.push(
          emitChart(
            child,
            child.floating
              ? (floatingOptions(child.floating) as IFloating)
              : undefined
          )
        );
        break;
      }

      case 'noteReference':
        out.push(
          child.noteKind === 'endnote'
            ? new EndnoteReferenceRun(child.id)
            : new FootnoteReferenceRun(child.id)
        );
        break;

      case 'math': {
        // A break before an equation rides on a run of its own, as before an
        // image: `m:oMath` is no run, so it cannot carry one.
        const pending = breakOption();
        if (pending.break) out.push(new TextRun(pending));
        out.push(emitMath(child));
        break;
      }

      case 'signatureLine': {
        // A break before a signature line rides on a run of its own, as
        // before an image: the line's run holds its picture and nothing else.
        const pending = breakOption();
        if (pending.break) out.push(new TextRun(pending));
        out.push(emitSignatureLine(child));
        break;
      }

      default:
        assertNever(child, 'DocxIrInline');
    }
  }

  return out;
}

/**
 * A tracked change, as runs marked with its id.
 *
 * Every text child becomes a run carrying the range's `w:ins` / `w:del`
 * attributes: docx.js has no wrapper element, so the mark rides on the runs.
 */
function emitRevision(
  range: DocxIrRevisionRange,
  pending: { break?: number }
): ParagraphChild[] {
  const mark = {
    id: range.id,
    author: range.author,
    date: range.date,
  };
  const out: ParagraphChild[] = [];
  let breaks = pending.break ?? 0;

  for (const child of range.children) {
    if (child.kind === 'lineBreak') {
      breaks += 1;
      continue;
    }
    if (child.kind !== 'text') {
      throw new Error(
        `the docxjs renderer has no emitter for "${child.kind}" inside a revision`
      );
    }
    const options = {
      text: child.text,
      ...runOptions(child.formatting),
      ...(breaks > 0 ? { break: breaks } : {}),
      ...mark,
    };
    breaks = 0;
    out.push(
      range.type === 'insert'
        ? new InsertedTextRun(options)
        : new DeletedTextRun(options)
    );
  }

  return out;
}

/** docx.js numbers its wrap types; OOXML names them. */
const WRAP_TYPE: Readonly<
  Record<string, (typeof TextWrappingType)[keyof typeof TextWrappingType]>
> = {
  none: TextWrappingType.NONE,
  square: TextWrappingType.SQUARE,
  tight: TextWrappingType.TIGHT,
  topAndBottom: TextWrappingType.TOP_AND_BOTTOM,
};

/** An IR anchor as docx.js floating options. */
export function floatingOptions(
  floating: DocxIrFloating
): Record<string, unknown> {
  return {
    ...(floating.horizontal
      ? {
          horizontalPosition: {
            ...(floating.horizontal.relativeTo
              ? { relative: floating.horizontal.relativeTo }
              : {}),
            ...(floating.horizontal.align !== undefined
              ? { align: floating.horizontal.align }
              : {}),
            ...(floating.horizontal.offsetEmu !== undefined
              ? { offset: floating.horizontal.offsetEmu }
              : {}),
          },
        }
      : {}),
    ...(floating.vertical
      ? {
          verticalPosition: {
            ...(floating.vertical.relativeTo
              ? { relative: floating.vertical.relativeTo }
              : {}),
            ...(floating.vertical.align !== undefined
              ? { align: floating.vertical.align }
              : {}),
            ...(floating.vertical.offsetEmu !== undefined
              ? { offset: floating.vertical.offsetEmu }
              : {}),
          },
        }
      : {}),
    ...(floating.wrap
      ? {
          wrap: {
            type: WRAP_TYPE[floating.wrap.type],
            ...(floating.wrap.side ? { side: floating.wrap.side } : {}),
          },
        }
      : {}),
    ...(floating.margins
      ? {
          margins: {
            ...(floating.margins.topEmu !== undefined
              ? { top: floating.margins.topEmu }
              : {}),
            ...(floating.margins.bottomEmu !== undefined
              ? { bottom: floating.margins.bottomEmu }
              : {}),
            ...(floating.margins.leftEmu !== undefined
              ? { left: floating.margins.leftEmu }
              : {}),
            ...(floating.margins.rightEmu !== undefined
              ? { right: floating.margins.rightEmu }
              : {}),
          },
        }
      : {}),
    ...(floating.allowOverlap !== undefined
      ? { allowOverlap: floating.allowOverlap }
      : {}),
    ...(floating.behindDocument !== undefined
      ? { behindDocument: floating.behindDocument }
      : {}),
    ...(floating.lockAnchor !== undefined
      ? { lockAnchor: floating.lockAnchor }
      : {}),
    ...(floating.layoutInCell !== undefined
      ? { layoutInCell: floating.layoutInCell }
      : {}),
    zIndex: floating.zIndex,
  };
}

/**
 * A native text box, as a `wps:wsp` shape run.
 *
 * docx 9.8.0 writes the fill and then the outline, the CT_ShapeProperties order
 * (dolanmiu/docx#3521), so a shape can carry both. 9.7.1 wrote `a:noFill` +
 * `a:ln` ahead of the `a:solidFill`, which Word rejects, and the compiler used
 * to drop the border for it.
 */
function emitShape(
  shape: DocxIrShapeRun,
  resources: EmitResources
): ParagraphChild {
  return new WpsShapeRun({
    type: 'wps',
    children: shape.children.map((child) => emitParagraph(child, resources)),
    transformation: { width: shape.widthPx, height: shape.heightPx },
    ...(shape.fill
      ? { solidFill: { type: 'rgb', value: shape.fill.hex } as const }
      : {}),
    ...(shape.outline
      ? {
          outline: {
            type: 'solidFill' as const,
            solidFillType: 'rgb' as const,
            value: shape.outline.color.hex,
            ...(shape.outline.widthEmu !== undefined
              ? { width: shape.outline.widthEmu }
              : {}),
          },
        }
      : {}),
    ...(shape.insetsEmu
      ? { bodyProperties: { margins: shape.insetsEmu } }
      : {}),
    ...(shape.floating ? { floating: floatingOptions(shape.floating) } : {}),
  } as ConstructorParameters<typeof WpsShapeRun>[0]);
}

/* ------------------------------------------------------------------ *
 * Paragraphs
 * ------------------------------------------------------------------ */

export function paragraphOptions(
  formatting: DocxIrParagraphFormatting | undefined
): Partial<IParagraphOptions> {
  const options: Record<string, unknown> = {};
  if (!formatting) return options as Partial<IParagraphOptions>;

  if (formatting.alignment) {
    options.alignment = ALIGNMENT[formatting.alignment];
  }
  if (formatting.spacing) {
    const spacing: Record<string, unknown> = {};
    if (formatting.spacing?.beforeTwips !== undefined) {
      spacing.before = formatting.spacing.beforeTwips;
    }
    if (formatting.spacing?.afterTwips !== undefined) {
      spacing.after = formatting.spacing.afterTwips;
    }
    if (formatting.spacing.lineTwips !== undefined) {
      spacing.line = formatting.spacing.lineTwips;
    }
    // The rule stands on its own: `atLeast` with no height still says how the
    // line is measured.
    if (formatting.spacing.lineRule !== undefined) {
      spacing.lineRule = formatting.spacing.lineRule;
    }
    options.spacing = spacing;
  }
  if (formatting.indent) {
    const indent: Record<string, unknown> = {};
    if (formatting.indent.leftTwips !== undefined) {
      indent.left = formatting.indent.leftTwips;
    }
    if (formatting.indent.rightTwips !== undefined) {
      indent.right = formatting.indent.rightTwips;
    }
    if (formatting.indent.firstLineTwips !== undefined) {
      indent.firstLine = formatting.indent.firstLineTwips;
    }
    if (formatting.indent.hangingTwips !== undefined) {
      indent.hanging = formatting.indent.hangingTwips;
    }
    options.indent = indent;
  }
  if (formatting.tabStops) {
    options.tabStops = formatting.tabStops.map((stop) => ({
      position: stop.positionTwips,
      type: stop.type,
      ...(stop.leader ? { leader: stop.leader } : {}),
    }));
  }
  if (formatting.keepNext !== undefined) options.keepNext = formatting.keepNext;
  if (formatting.keepLines !== undefined) {
    options.keepLines = formatting.keepLines;
  }
  if (formatting.pageBreakBefore !== undefined) {
    options.pageBreakBefore = formatting.pageBreakBefore;
  }
  if (formatting.outlineLevel !== undefined) {
    options.outlineLevel = formatting.outlineLevel;
  }
  if (formatting.borders) {
    // `w:pBdr` has no inside edges — those belong to a table. Emitting only
    // what a paragraph can wear keeps the option object something docx.js
    // recognises rather than something it silently drops.
    const borders: Record<string, unknown> = {};
    for (const side of ['top', 'bottom', 'left', 'right', 'between'] as const) {
      const emitted = emitBorder(formatting.borders[side]);
      if (emitted) borders[side] = emitted;
    }
    if (Object.keys(borders).length > 0) options.border = borders;
  }

  return options as Partial<IParagraphOptions>;
}

/**
 * The formatting of a paragraph that ends in a line break, for its mark: the
 * last line holds no text, so the mark is what gives it its height, and it
 * takes the formatting of the text before the break, as Word writes it.
 */
function trailingBreakMark(
  block: DocxIrParagraph
): DocxIrRunFormatting | undefined {
  const nodes = block.children.filter(
    (node) =>
      node.kind !== 'bookmarkStart' &&
      node.kind !== 'bookmarkEnd' &&
      !(node.kind === 'text' && node.text === '')
  );
  if (nodes[nodes.length - 1]?.kind !== 'lineBreak') return undefined;
  for (let index = nodes.length - 2; index >= 0; index -= 1) {
    const node = nodes[index];
    if (node.kind === 'lineBreak') continue;
    if (node.kind !== 'text') return undefined;
    return node.formatting && Object.keys(node.formatting).length > 0
      ? node.formatting
      : undefined;
  }
  return undefined;
}

/**
 * The formatting of a paragraph with no text, for its mark: the mark is what
 * gives an empty line its height, and an empty run beside it does not.
 */
function emptyParagraphMark(
  block: DocxIrParagraph
): DocxIrRunFormatting | undefined {
  let formatting: DocxIrRunFormatting | undefined;
  for (const node of block.children) {
    // A manual page break leaves the paragraph empty of text: its mark still
    // gives the line after the break its height.
    if (
      node.kind === 'bookmarkStart' ||
      node.kind === 'bookmarkEnd' ||
      node.kind === 'pageBreak'
    )
      continue;
    if (node.kind !== 'text' || node.text !== '') return undefined;
    formatting ??= node.formatting;
  }
  return formatting && Object.keys(formatting).length > 0
    ? formatting
    : undefined;
}

export function emitParagraph(
  block: DocxIrParagraph,
  resources: EmitResources = new Map()
): Paragraph {
  return new Paragraph({
    children: inlineChildren(block.children, resources),
    // A paragraph with no style named is one that deliberately has none — a
    // table cell, whose run properties come from the cell itself.
    ...(block.styleId ? { style: block.styleId } : {}),
    ...paragraphOptions(block.formatting),
    ...(block.markRevision ||
    block.markFormatting ||
    emptyParagraphMark(block) ||
    trailingBreakMark(block)
      ? {
          run: {
            ...runOptions(
              block.markFormatting ??
                emptyParagraphMark(block) ??
                trailingBreakMark(block)
            ),
            ...(block.markRevision ? revisionMark(block.markRevision) : {}),
          },
        }
      : {}),
    ...(block.frame ? { frame: frameOptions(block.frame) } : {}),
    ...(block.numbering
      ? {
          numbering: block.numbering.none
            ? // docx.js writes `numId 0` for a literal false, which is how a
              // paragraph detaches from the numbering its style applies.
              (false as const)
            : {
                reference: block.numbering.reference,
                level: block.numbering.level,
              },
        }
      : {}),
  });
}

/**
 * A paragraph positioned as a floating box (`w:framePr`).
 *
 * Exactly one positioning mode: absolute when the frame states coordinates,
 * alignment otherwise. OOXML cannot mix them, and docx.js takes the choice as
 * a discriminant.
 */
function frameOptions(frame: DocxIrFrame): IFrameOptions {
  const base = {
    width: frame.widthTwips,
    height: frame.heightTwips,
    anchor: {
      horizontal: frame.anchorHorizontal,
      vertical: frame.anchorVertical,
    },
    ...(frame.wrap ? { wrap: frame.wrap } : {}),
    ...(frame.anchorLock !== undefined ? { anchorLock: frame.anchorLock } : {}),
    ...(frame.rule ? { rule: frame.rule } : {}),
  };

  return (
    frame.xTwips !== undefined || frame.yTwips !== undefined
      ? {
          type: 'absolute',
          position: { x: frame.xTwips ?? 0, y: frame.yTwips ?? 0 },
          ...base,
        }
      : {
          type: 'alignment',
          alignment: { x: frame.xAlign, y: frame.yAlign },
          ...base,
        }
  ) as IFrameOptions;
}

export function emitBlock(
  block: DocxIrBlock,
  resources: EmitResources = new Map()
): Paragraph | Table | TableOfContents {
  switch (block.kind) {
    case 'paragraph':
      return emitParagraph(block, resources);
    case 'table':
      return emitTable(block, resources);
    case 'toc':
      return emitToc(block);
    default:
      return assertNever(block, 'DocxIrBlock');
  }
}

/* ------------------------------------------------------------------ *
 * Table of contents
 * ------------------------------------------------------------------ */

/**
 * docx.js's TOC, minus the tab stops it pins on every cached entry.
 *
 * docx.js gives each cached entry paragraph its own `w:tabs` — a `clear` at
 * 9026 and a dot-leader right tab at 9025 — whatever the page or the theme.
 * Paragraph tabs beat style tabs, so a reader that shows the cached entries
 * without refreshing the field (LibreOffice, our PDF path) draws dot leaders
 * the theme's `TOC1`..`TOC6` styles never asked for. With no paragraph tabs the
 * entry takes the TOCn style's tab stop, as Word's own refresh does.
 *
 * `getTabStopsForLevel` is private in docx.js's typings but a plain prototype
 * method at runtime, called from the base constructor, so it is replaced on
 * the subclass prototype rather than overridden in the class body.
 */
class ThemedTableOfContents extends TableOfContents {}
Object.defineProperty(ThemedTableOfContents.prototype, 'getTabStopsForLevel', {
  value: (): [] => [],
});

/** Whether contents fields are being written outside the body. */
let outsideBody = false;

/**
 * Emits a header's or footer's blocks, whose contents fields keep the IR's
 * cached entries: docx.js fills only the body's from the headings.
 */
export function emitOutsideBody<T>(emit: () => T): T {
  const was = outsideBody;
  outsideBody = true;
  try {
    return emit();
  } finally {
    outsideBody = was;
  }
}

/**
 * The TOC field.
 *
 * A top-level block, not a paragraph child: wrapping it in a paragraph makes
 * Word draw an empty structured-document-tag above the entries.
 *
 * In the body the IR's cached entries are not handed over. Since 9.9.0
 * docx.js fills the field from the headings once the body is written,
 * honouring `\o`, `\t`, `\b`, `\n` and `\p`, with a `_Toc` bookmark on each
 * heading and a `PAGEREF` per entry — which is what the page-number estimator
 * fills (`pageNumbers.ts`). Cached entries carry no `PAGEREF`, so they would
 * stay without numbers; the estimator's wrapper also takes off the tab stops
 * docx.js gives each entry, so the entry takes its `TOCn` style's. A field in
 * a header or footer, which docx.js does not fill, keeps the cached entries.
 */
function emitToc(block: DocxIrTableOfContents): TableOfContents {
  const cached = outsideBody && block.cachedEntries?.length;
  const Field = cached ? ThemedTableOfContents : TableOfContents;
  return new Field(block.alias ?? 'Table of Contents', {
    ...(block.hyperlink !== undefined ? { hyperlink: block.hyperlink } : {}),
    ...(block.headingRange
      ? {
          headingStyleRange: `${block.headingRange.from}-${block.headingRange.to}`,
        }
      : {}),
    stylesWithLevels: (block.styleLevels ?? []).map(
      (style) => new StyleLevel(style.styleName, style.level)
    ),
    entriesFromBookmark: block.bookmarkScope,
    ...(block.omitPageNumbersForLevels?.length
      ? {
          pageNumbersEntryLevelsRange: block.omitPageNumbersForLevels
            .map((range) => `${range.from}-${range.to}`)
            .join(','),
        }
      : {}),
    ...(block.entrySeparator !== undefined
      ? { entryAndPageNumberSeparator: block.entrySeparator }
      : {}),
    ...(cached
      ? {
          cachedEntries: block.cachedEntries!.map((entry) => ({
            title: entry.text,
            level: entry.level,
          })),
        }
      : {}),
  });
}

/* ------------------------------------------------------------------ *
 * Tables
 * ------------------------------------------------------------------ */

const VERTICAL_ALIGN: Readonly<
  Record<string, (typeof VerticalAlign)[keyof typeof VerticalAlign]>
> = {
  top: VerticalAlign.TOP,
  center: VerticalAlign.CENTER,
  bottom: VerticalAlign.BOTTOM,
};

export function emitTable(
  block: DocxIrTable,
  resources: EmitResources = new Map()
): Table {
  return new Table({
    width: {
      size: block.width.kind === 'auto' ? 0 : block.width.value,
      type: block.width.kind === 'twips' ? WidthType.DXA : WidthType.PERCENTAGE,
    },
    layout:
      block.layout === 'fixed'
        ? TableLayoutType.FIXED
        : TableLayoutType.AUTOFIT,
    // An empty grid is a table with nothing to say about its columns, which is
    // not the same as one whose columns are all zero wide. The compiler hands
    // over every grid in twips, the unit `columnWidths` takes.
    ...(block.columnGrid.values.length > 0
      ? { columnWidths: block.columnGrid.values }
      : {}),
    ...(block.borders
      ? {
          borders: {
            top: emitBorder(block.borders.top),
            right: emitBorder(block.borders.right),
            bottom: emitBorder(block.borders.bottom),
            left: emitBorder(block.borders.left),
            insideHorizontal: emitBorder(block.borders.insideHorizontal),
            insideVertical: emitBorder(block.borders.insideVertical),
          },
        }
      : {}),
    ...(block.floating ? { float: tableFloat(block.floating) } : {}),
    rows: block.rows.map((row) => emitTableRow(row, resources)),
  });
}

const TABLE_ANCHOR: Readonly<
  Record<string, (typeof TableAnchorType)[keyof typeof TableAnchorType]>
> = {
  margin: TableAnchorType.MARGIN,
  page: TableAnchorType.PAGE,
  text: TableAnchorType.TEXT,
};

const HORIZONTAL_POSITION: Readonly<
  Record<
    string,
    (typeof RelativeHorizontalPosition)[keyof typeof RelativeHorizontalPosition]
  >
> = {
  left: RelativeHorizontalPosition.LEFT,
  center: RelativeHorizontalPosition.CENTER,
  right: RelativeHorizontalPosition.RIGHT,
  inside: RelativeHorizontalPosition.INSIDE,
  outside: RelativeHorizontalPosition.OUTSIDE,
};

const VERTICAL_POSITION: Readonly<
  Record<
    string,
    (typeof RelativeVerticalPosition)[keyof typeof RelativeVerticalPosition]
  >
> = {
  top: RelativeVerticalPosition.TOP,
  center: RelativeVerticalPosition.CENTER,
  bottom: RelativeVerticalPosition.BOTTOM,
  inside: RelativeVerticalPosition.INSIDE,
  outside: RelativeVerticalPosition.OUTSIDE,
};

/** Where a floating table sits, in the vocabulary docx.js takes. */
function tableFloat(floating: DocxIrTableFloating): Record<string, unknown> {
  return {
    ...(floating.horizontalAnchor
      ? { horizontalAnchor: TABLE_ANCHOR[floating.horizontalAnchor] }
      : {}),
    ...(floating.verticalAnchor
      ? { verticalAnchor: TABLE_ANCHOR[floating.verticalAnchor] }
      : {}),
    ...(floating.absoluteHorizontalPositionTwips !== undefined
      ? {
          absoluteHorizontalPosition: floating.absoluteHorizontalPositionTwips,
        }
      : {}),
    ...(floating.relativeHorizontalPosition
      ? {
          relativeHorizontalPosition:
            HORIZONTAL_POSITION[floating.relativeHorizontalPosition],
        }
      : {}),
    ...(floating.absoluteVerticalPositionTwips !== undefined
      ? { absoluteVerticalPosition: floating.absoluteVerticalPositionTwips }
      : {}),
    ...(floating.relativeVerticalPosition
      ? {
          relativeVerticalPosition:
            VERTICAL_POSITION[floating.relativeVerticalPosition],
        }
      : {}),
    ...(floating.topFromTextTwips !== undefined
      ? { topFromText: floating.topFromTextTwips }
      : {}),
    ...(floating.rightFromTextTwips !== undefined
      ? { rightFromText: floating.rightFromTextTwips }
      : {}),
    ...(floating.bottomFromTextTwips !== undefined
      ? { bottomFromText: floating.bottomFromTextTwips }
      : {}),
    ...(floating.leftFromTextTwips !== undefined
      ? { leftFromText: floating.leftFromTextTwips }
      : {}),
    ...(floating.overlap
      ? {
          overlap:
            floating.overlap === 'never'
              ? OverlapType.NEVER
              : OverlapType.OVERLAP,
        }
      : {}),
  };
}

function emitTableRow(row: DocxIrTableRow, resources: EmitResources): TableRow {
  return new TableRow({
    children: row.cells.map((cell) => emitTableCell(cell, resources)),
    ...(row.heightTwips !== undefined
      ? {
          height: { value: row.heightTwips, rule: row.heightRule ?? 'atLeast' },
        }
      : {}),
    ...(row.isHeader !== undefined ? { tableHeader: row.isHeader } : {}),
    ...(row.cantSplit !== undefined ? { cantSplit: row.cantSplit } : {}),
    ...(row.revision ? revisionMark(row.revision) : {}),
  });
}

/** `w:trPr/w:ins` or `w:trPr/w:del` — the row itself was inserted or deleted. */
function revisionMark(revision: DocxIrParagraphMarkRevision): {
  insertion?: { id: number; author: string; date: string };
  deletion?: { id: number; author: string; date: string };
} {
  const attributes = {
    id: revision.id,
    author: revision.author,
    date: revision.date,
  };
  return revision.type === 'insert'
    ? { insertion: attributes }
    : { deletion: attributes };
}

function emitTableCell(
  cell: DocxIrTableCell,
  resources: EmitResources
): TableCell {
  const options: Record<string, unknown> = {
    children: cell.children.map((child) => emitBlock(child, resources)),
  };

  if (cell.widthTwips !== undefined) {
    options.width = { size: cell.widthTwips, type: WidthType.DXA };
  }
  if (cell.verticalAlign) {
    options.verticalAlign = VERTICAL_ALIGN[cell.verticalAlign];
  }
  if (cell.shading) options.shading = { fill: cell.shading.fill.hex };
  if (cell.margins) {
    options.margins = {
      // Stated in twips, which docx.js only believes if told the unit.
      marginUnitType: WidthType.DXA,
      top: cell.margins.topTwips ?? 0,
      bottom: cell.margins.bottomTwips ?? 0,
      left: cell.margins.leftTwips ?? 0,
      right: cell.margins.rightTwips ?? 0,
    };
  }
  if (cell.borders) {
    options.borders = {
      top: emitBorder(cell.borders.top),
      bottom: emitBorder(cell.borders.bottom),
      left: emitBorder(cell.borders.left),
      right: emitBorder(cell.borders.right),
    };
  }
  if (cell.columnSpan !== undefined) options.columnSpan = cell.columnSpan;
  if (cell.rowSpan !== undefined) options.verticalMerge = cell.rowSpan;

  return new TableCell(options as unknown as ITableCellOptions);
}

function emitBorder(border: DocxIrBorder | undefined) {
  if (!border) return undefined;
  return {
    // Already OOXML's word, and docx.js's `BorderStyle` values are exactly
    // those words. Mapping unknown ones to `single` here is what once hid an
    // authoring word the IR should never have carried.
    style: border.style,
    size: border.sizeEighthPoints ?? 0,
    color: border.color?.hex ?? '000000',
    // Stated only when the IR states it, so every border that predates the
    // rule component emits exactly the bytes it did before. office-open
    // already carries `w:space`; this is what keeps the two agreeing.
    ...(border.spacePoints !== undefined ? { space: border.spacePoints } : {}),
  };
}
