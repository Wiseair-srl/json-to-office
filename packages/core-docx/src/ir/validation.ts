/**
 * DocxIR invariants.
 *
 * Not authoring checks — the schema validators already ran. These guard the
 * contract the IR promises adapters: resolved colours, integral twip geometry,
 * border styles in OOXML's vocabulary, resolved resource and style references,
 * paired bookmark and comment ranges, note references that point at a note
 * that exists, a theme whose colours are resolved hex and whose names XML can
 * carry.
 *
 * A violation is a compiler bug, so it is an error, not a warning.
 */

import { assertNever } from '@json-to-office/shared/rendering';
import {
  DOCX_IR_BORDER_STYLES,
  DOCX_IR_SCHEMA_VERSION,
  DOCX_IR_THEME_COLOR_SLOTS,
  NOT_XML_CHAR,
  type DocxIR,
  type DocxIrBlock,
  type DocxIrBorders,
  type DocxIrColor,
  type DocxIrDrawingGroupRun,
  type DocxIrChartRun,
  type DocxIrInline,
  type DocxIrParagraphFormatting,
  type DocxIrRunFormatting,
} from './types';

export interface IrViolation {
  path: string;
  message: string;
}

const HEX6 = /^[0-9A-F]{6}$/;

const BORDER_STYLES: ReadonlySet<string> = new Set(DOCX_IR_BORDER_STYLES);

interface Scope {
  ir: DocxIR;
  resourceIds: ReadonlySet<string>;
  styleIds: ReadonlySet<string>;
  numberingRefs: ReadonlySet<string>;
  footnoteIds: ReadonlySet<number>;
  endnoteIds: ReadonlySet<number>;
  commentIds: ReadonlySet<number>;
  add: (path: string, message: string) => void;
  /** Bookmark ids opened but not yet closed, for pairing. */
  openBookmarks: Map<number, string>;
  openComments: Set<number>;
}

export function validateDocxIr(ir: DocxIR): IrViolation[] {
  const violations: IrViolation[] = [];
  const add = (path: string, message: string) =>
    violations.push({ path, message });

  if (ir.schemaVersion !== DOCX_IR_SCHEMA_VERSION) {
    add(
      'schemaVersion',
      `expected ${DOCX_IR_SCHEMA_VERSION}, got ${ir.schemaVersion}`
    );
  }

  const resourceIds = new Set<string>();
  ir.resources.forEach((resource, index) => {
    const path = `resources[${index}]`;
    if (resourceIds.has(resource.id)) {
      add(path, `duplicate resource id "${resource.id}"`);
    }
    resourceIds.add(resource.id);
    if (resource.bytes.byteLength !== resource.byteLength) {
      add(path, 'byteLength does not match bytes');
    }
    if (!/^[0-9a-f]{64}$/.test(resource.sha256)) {
      add(`${path}.sha256`, 'expected a lowercase hex SHA-256');
    }
  });
  for (const [index, resource] of ir.resources.entries()) {
    if (
      resource.fallbackResourceId &&
      !resourceIds.has(resource.fallbackResourceId)
    ) {
      add(
        `resources[${index}].fallbackResourceId`,
        `references unknown resource "${resource.fallbackResourceId}"`
      );
    }
  }

  const styleIds = new Set<string>([
    ...ir.styles.paragraph.map((style) => style.id),
    ...ir.styles.character.map((style) => style.id),
  ]);
  const numberingRefs = new Set(ir.numbering.map((n) => n.reference));

  checkBorders(
    ir.styles.defaults.paragraph.borders,
    'styles.defaults.paragraph.borders',
    add
  );
  ir.styles.paragraph.forEach((style, index) =>
    checkBorders(
      style.paragraph?.borders,
      `styles.paragraph[${index}].paragraph.borders`,
      add
    )
  );
  for (const [slot, style] of Object.entries(ir.styles.builtIn ?? {})) {
    checkBorders(
      style?.paragraph?.borders,
      `styles.builtIn.${slot}.paragraph.borders`,
      add
    );
  }

  if (ir.theme) {
    const text = (value: string, path: string) => {
      if (value.trim().length === 0) add(path, 'expected a non-empty value');
      else if (NOT_XML_CHAR.test(value))
        add(path, 'contains a character XML cannot carry');
    };
    text(ir.theme.name, 'theme.name');
    const slots: ReadonlySet<string> = new Set(DOCX_IR_THEME_COLOR_SLOTS);
    for (const [slot, color] of Object.entries(ir.theme.colors)) {
      if (!slots.has(slot))
        add(`theme.colors.${slot}`, `unknown theme colour slot "${slot}"`);
      else if (color) checkColor(color, `theme.colors.${slot}`, add);
    }
    for (const key of ['headingFont', 'bodyFont'] as const) {
      const family = ir.theme[key];
      if (family !== undefined) text(family, `theme.${key}`);
    }
  }

  const scope: Scope = {
    ir,
    resourceIds,
    styleIds,
    numberingRefs,
    footnoteIds: new Set(ir.footnotes.map((n) => n.id)),
    endnoteIds: new Set(ir.endnotes.map((n) => n.id)),
    commentIds: new Set(ir.comments.map((c) => c.id)),
    add,
    openBookmarks: new Map(),
    openComments: new Set(),
  };

  ir.sections.forEach((section, index) => {
    const path = `sections[${index}]`;
    checkPageSetup(section.properties.page, `${path}.properties.page`, add);
    checkBorders(
      section.properties.borders?.borders,
      `${path}.properties.borders.borders`,
      add
    );
    section.children.forEach((block, i) =>
      checkBlock(block, `${path}.children[${i}]`, scope)
    );
    for (const [kind, set] of [
      ['headers', section.headers],
      ['footers', section.footers],
    ] as const) {
      if (!set) continue;
      for (const variant of ['default', 'first', 'even'] as const) {
        const part = set[variant];
        if (!part) continue;
        part.children.forEach((block, i) =>
          checkBlock(block, `${path}.${kind}.${variant}.children[${i}]`, scope)
        );
      }
    }
  });

  ir.comments.forEach((comment, index) =>
    comment.children.forEach((block, i) =>
      checkBlock(block, `comments[${index}].children[${i}]`, scope)
    )
  );
  for (const [kind, notes] of [
    ['footnotes', ir.footnotes],
    ['endnotes', ir.endnotes],
  ] as const) {
    notes.forEach((note, index) =>
      note.children.forEach((block, i) =>
        checkBlock(block, `${kind}[${index}].children[${i}]`, scope)
      )
    );
  }

  for (const [id, name] of scope.openBookmarks) {
    add('bookmarks', `bookmark ${id} ("${name}") is opened but never closed`);
  }
  for (const id of scope.openComments) {
    add('comments', `comment range ${id} is opened but never closed`);
  }

  return violations;
}

/** Throw on the first invariant violation. Used by tests and debug builds. */
export function assertValidDocxIr(ir: DocxIR): void {
  const violations = validateDocxIr(ir);
  if (violations.length === 0) return;
  const detail = violations
    .map((v) => `  - ${v.path}: ${v.message}`)
    .join('\n');
  throw new Error(
    `DocxIR failed ${violations.length} invariant(s):\n${detail}`
  );
}

type Add = (path: string, message: string) => void;

function checkBlock(block: DocxIrBlock, path: string, scope: Scope): void {
  if (typeof block.id !== 'string' || block.id.length === 0) {
    scope.add(path, 'block has no id');
  }

  switch (block.kind) {
    case 'paragraph':
      if (block.styleId && !scope.styleIds.has(block.styleId)) {
        scope.add(
          `${path}.styleId`,
          `references unknown style "${block.styleId}"`
        );
      }
      if (block.numbering && !block.numbering.none) {
        if (!scope.numberingRefs.has(block.numbering.reference)) {
          scope.add(
            `${path}.numbering.reference`,
            `references unknown numbering "${block.numbering.reference}"`
          );
        }
        if (block.numbering.level < 0) {
          scope.add(`${path}.numbering.level`, 'expected a 0-based level');
        }
      }
      checkTwips(block.formatting, `${path}.formatting`, scope.add);
      checkBorders(
        block.formatting?.borders,
        `${path}.formatting.borders`,
        scope.add
      );
      block.children.forEach((inline, i) =>
        checkInline(inline, `${path}.children[${i}]`, scope)
      );
      checkDisplayMath(block.children, path, scope);
      return;

    case 'table':
      // A grid is a measurement, so it must be whole.
      if (block.columnGrid.values.some((w) => w < 0 || !Number.isInteger(w))) {
        scope.add(`${path}.columnGrid`, 'expected non-negative integer twips');
      }
      checkBorders(block.borders, `${path}.borders`, scope.add);
      block.rows.forEach((row, r) => {
        row.cells.forEach((cell, c) => {
          const cellPath = `${path}.rows[${r}].cells[${c}]`;
          if (cell.columnSpan !== undefined && cell.columnSpan < 1) {
            scope.add(`${cellPath}.columnSpan`, 'expected at least 1');
          }
          checkBorders(cell.borders, `${cellPath}.borders`, scope.add);
          cell.children.forEach((child, i) =>
            checkBlock(child, `${cellPath}.children[${i}]`, scope)
          );
        });
      });
      return;

    case 'toc':
      if (block.headingRange) {
        const { from, to } = block.headingRange;
        if (from < 1 || to > 9 || from > to) {
          scope.add(`${path}.headingRange`, `invalid range ${from}-${to}`);
        }
      }
      return;

    default:
      assertNever(block, 'DocxIrBlock');
  }
}

/**
 * Display math has its paragraph to itself. Word draws `m:oMathPara` beside
 * text as if it were inline, and LibreOffice centres the whole line, text and
 * all, so a paragraph that mixes the two reads differently in each. Bookmark
 * boundaries draw nothing and may share it.
 */
function checkDisplayMath(
  children: readonly DocxIrInline[],
  path: string,
  scope: Scope
): void {
  const display = children.findIndex(
    (child) => child.kind === 'math' && child.display !== undefined
  );
  if (display < 0) return;
  children.forEach((child, i) => {
    if (i === display) return;
    if (child.kind === 'bookmarkStart' || child.kind === 'bookmarkEnd') return;
    scope.add(
      `${path}.children[${i}]`,
      'a display equation must be alone in its paragraph'
    );
  });
}

function checkInline(inline: DocxIrInline, path: string, scope: Scope): void {
  switch (inline.kind) {
    case 'text':
      if (typeof inline.text !== 'string') {
        scope.add(`${path}.text`, 'expected a string');
      }
      checkRunFormatting(inline.formatting, `${path}.formatting`, scope.add);
      if (inline.styleId && !scope.styleIds.has(inline.styleId)) {
        scope.add(
          `${path}.styleId`,
          `references unknown style "${inline.styleId}"`
        );
      }
      return;

    case 'image':
      if (!scope.resourceIds.has(inline.resourceId)) {
        scope.add(
          `${path}.resourceId`,
          `references unknown resource "${inline.resourceId}"`
        );
      }
      for (const key of ['widthEmu', 'heightEmu'] as const) {
        if (!Number.isInteger(inline[key]) || inline[key] < 0) {
          scope.add(`${path}.${key}`, `expected a non-negative integer EMU`);
        }
      }
      return;

    case 'hyperlink':
      if (
        inline.target.kind === 'external' &&
        inline.target.url.trim() === ''
      ) {
        scope.add(`${path}.target.url`, 'expected a non-empty url');
      }
      if (
        inline.tooltip !== undefined &&
        (typeof inline.tooltip !== 'string' || inline.tooltip.trim() === '')
      ) {
        scope.add(`${path}.tooltip`, 'expected a non-empty string');
      }
      inline.children.forEach((child, i) =>
        checkInline(child, `${path}.children[${i}]`, scope)
      );
      return;

    case 'bookmarkStart':
      if (scope.openBookmarks.has(inline.id)) {
        scope.add(`${path}.id`, `bookmark ${inline.id} opened twice`);
      }
      scope.openBookmarks.set(inline.id, inline.name);
      return;

    case 'bookmarkEnd':
      if (!scope.openBookmarks.delete(inline.id)) {
        scope.add(`${path}.id`, `bookmark ${inline.id} closed without a start`);
      }
      return;

    case 'commentRangeStart':
      if (!scope.commentIds.has(inline.id)) {
        scope.add(`${path}.id`, `references unknown comment ${inline.id}`);
      }
      scope.openComments.add(inline.id);
      return;

    case 'commentRangeEnd':
      if (!scope.openComments.delete(inline.id)) {
        scope.add(
          `${path}.id`,
          `comment range ${inline.id} closed without a start`
        );
      }
      return;

    case 'commentReference':
      if (!scope.commentIds.has(inline.id)) {
        scope.add(`${path}.id`, `references unknown comment ${inline.id}`);
      }
      return;

    case 'noteReference': {
      const known =
        inline.noteKind === 'footnote' ? scope.footnoteIds : scope.endnoteIds;
      if (!known.has(inline.id)) {
        scope.add(
          `${path}.id`,
          `references unknown ${inline.noteKind} ${inline.id}`
        );
      }
      return;
    }

    case 'revision':
      if (!inline.author) scope.add(`${path}.author`, 'expected an author');
      if (Number.isNaN(Date.parse(inline.date))) {
        scope.add(
          `${path}.date`,
          `expected an ISO 8601 date, got "${inline.date}"`
        );
      }
      inline.children.forEach((child, i) =>
        checkInline(child, `${path}.children[${i}]`, scope)
      );
      return;

    case 'field':
      if (!inline.instruction.trim()) {
        scope.add(`${path}.instruction`, 'expected a field instruction');
      }
      return;

    case 'shape':
      for (const key of ['widthPx', 'heightPx'] as const) {
        if (!Number.isInteger(inline[key]) || inline[key] <= 0) {
          scope.add(`${path}.${key}`, 'expected a positive integer pixel size');
        }
      }
      inline.children.forEach((child, i) =>
        checkBlock(child, `${path}.children[${i}]`, scope)
      );
      return;

    case 'drawingGroup':
      checkDrawingGroup(inline, path, scope);
      return;

    case 'chart':
      checkChart(inline, path, scope);
      return;

    case 'math':
      if (typeof inline.latex !== 'string' || !inline.latex.trim()) {
        scope.add(`${path}.latex`, 'expected a non-empty LaTeX string');
      }
      if (
        inline.display !== undefined &&
        !['left', 'center', 'right'].includes(inline.display.alignment)
      ) {
        scope.add(
          `${path}.display.alignment`,
          'expected "left", "center" or "right"'
        );
      }
      return;

    case 'signatureLine':
      for (const key of ['signer', 'signerTitle', 'signerEmail'] as const) {
        if (inline[key] !== undefined && typeof inline[key] !== 'string') {
          scope.add(`${path}.${key}`, 'expected a string');
        }
      }
      return;

    case 'lineBreak':
    case 'pageBreak':
    case 'columnBreak':
    case 'tab':
      return;

    default:
      assertNever(inline, 'DocxIrInline');
  }
}

/**
 * A chart: a placed size and series whose labels and values line up.
 *
 * The compiler already refuses a ragged series by name, so reaching here with
 * one means an IR was hand-built or came from elsewhere. Checking it again is
 * the point of IR validation: a series with more values than labels writes
 * cells the chart XML then references past the end of its own workbook, and
 * Word answers that with a repair prompt rather than a missing series.
 */
function checkChart(chart: DocxIrChartRun, path: string, scope: Scope): void {
  for (const key of ['widthEmu', 'heightEmu'] as const) {
    if (!Number.isFinite(chart[key]) || chart[key] <= 0) {
      scope.add(`${path}.${key}`, 'expected a positive EMU size');
    }
  }
  if (chart.series.length === 0) {
    scope.add(`${path}.series`, 'expected at least one series');
  }
  chart.series.forEach((series, i) => {
    if (series.labels.length !== series.values.length) {
      scope.add(
        `${path}.series[${i}]`,
        `expected labels and values of equal length, got ${series.labels.length} and ${series.values.length}`
      );
    }
    if (series.values.some((value) => !Number.isFinite(value))) {
      scope.add(`${path}.series[${i}].values`, 'expected finite numbers');
    }
  });
  chart.colors.forEach((color, i) => {
    if (!/^[0-9A-Fa-f]{6}$/.test(color)) {
      scope.add(
        `${path}.colors[${i}]`,
        'expected a 6-digit hex colour without "#"'
      );
    }
  });
}

/**
 * A drawing group: a placed size, a child coordinate space, and children that
 * sit inside it.
 *
 * The child space is checked as strictly as the placed size because a zero
 * `chExt` makes Word divide by zero when it maps children onto the group, and
 * the symptom is a repair prompt rather than a misplaced shape.
 */
function checkDrawingGroup(
  group: DocxIrDrawingGroupRun,
  path: string,
  scope: Scope
): void {
  for (const key of [
    'widthEmu',
    'heightEmu',
    'canvasWidthEmu',
    'canvasHeightEmu',
  ] as const) {
    if (!Number.isInteger(group[key]) || group[key] <= 0) {
      scope.add(`${path}.${key}`, 'expected a positive integer EMU length');
    }
  }

  group.children.forEach((child, i) => {
    const childPath = `${path}.children[${i}]`;
    const { frame } = child;
    for (const key of ['xEmu', 'yEmu'] as const) {
      if (!Number.isInteger(frame[key])) {
        scope.add(
          `${childPath}.frame.${key}`,
          'expected an integer EMU offset'
        );
      }
    }
    for (const key of ['widthEmu', 'heightEmu'] as const) {
      if (!Number.isInteger(frame[key]) || frame[key] < 0) {
        scope.add(
          `${childPath}.frame.${key}`,
          'expected a non-negative integer EMU length'
        );
      }
    }

    if (child.kind === 'picture') {
      if (!scope.resourceIds.has(child.resourceId)) {
        scope.add(
          `${childPath}.resourceId`,
          `references unknown resource "${child.resourceId}"`
        );
      }
      return;
    }

    if (!child.geometry.trim()) {
      scope.add(`${childPath}.geometry`, 'expected a preset geometry name');
    }
    if (child.fill?.kind === 'solid') {
      checkColor(child.fill.color, `${childPath}.fill.color`, scope.add);
    }
    if (child.outline?.color) {
      checkColor(child.outline.color, `${childPath}.outline.color`, scope.add);
    }
    child.text?.paragraphs.forEach((paragraph, p) =>
      checkBlock(paragraph, `${childPath}.text.paragraphs[${p}]`, scope)
    );
  });
}

function checkRunFormatting(
  formatting: DocxIrRunFormatting | undefined,
  path: string,
  add: Add
): void {
  if (!formatting) return;
  if (formatting.color) checkColor(formatting.color, `${path}.color`, add);
  if (
    formatting.sizeHalfPoints !== undefined &&
    (!Number.isInteger(formatting.sizeHalfPoints) ||
      formatting.sizeHalfPoints <= 0)
  ) {
    add(
      `${path}.sizeHalfPoints`,
      `expected a positive integer, got ${formatting.sizeHalfPoints}`
    );
  }
  if (formatting.underline?.color) {
    checkColor(formatting.underline.color, `${path}.underline.color`, add);
  }
  if (formatting.shading) {
    checkColor(formatting.shading.fill, `${path}.shading.fill`, add);
  }
}

/** Every `*Twips` value on a paragraph's spacing and indent must be integral. */
function checkTwips(
  formatting: DocxIrParagraphFormatting | undefined,
  path: string,
  add: Add
): void {
  if (!formatting) return;
  for (const group of ['spacing', 'indent'] as const) {
    const values = formatting[group] as Record<string, unknown> | undefined;
    if (!values) continue;
    for (const [key, value] of Object.entries(values)) {
      if (!key.endsWith('Twips')) continue;
      if (typeof value === 'number' && !Number.isInteger(value)) {
        add(`${path}.${group}.${key}`, `expected an integer, got ${value}`);
      }
    }
  }
}

/**
 * Every side of a border set: a `w:val` OOXML knows, and a resolved colour.
 *
 * A backend writes the style word into the file as it stands, so an authoring
 * word such as `solid` reaches `w:val` — a value the schema does not define,
 * and a border LibreOffice does not draw.
 */
function checkBorders(
  borders: DocxIrBorders | undefined,
  path: string,
  add: Add
): void {
  if (!borders) return;
  for (const [side, border] of Object.entries(borders)) {
    if (!border) continue;
    if (!BORDER_STYLES.has(border.style)) {
      add(
        `${path}.${side}.style`,
        `expected an ST_Border style, got "${border.style}"`
      );
    }
    if (border.color) checkColor(border.color, `${path}.${side}.color`, add);
  }
}

function checkColor(color: DocxIrColor, path: string, add: Add): void {
  if (!HEX6.test(color.hex)) {
    add(path, `expected bare uppercase 6-digit hex, got "${color.hex}"`);
  }
}

function checkPageSetup(
  page: DocxIR['sections'][number]['properties']['page'],
  path: string,
  add: Add
): void {
  for (const key of ['widthTwips', 'heightTwips'] as const) {
    if (!Number.isInteger(page[key]) || page[key] <= 0) {
      add(`${path}.${key}`, `expected a positive integer, got ${page[key]}`);
    }
  }
  for (const [key, value] of Object.entries(page.margins)) {
    if (typeof value === 'number' && !Number.isInteger(value)) {
      add(`${path}.margins.${key}`, `expected an integer, got ${value}`);
    }
  }
}
