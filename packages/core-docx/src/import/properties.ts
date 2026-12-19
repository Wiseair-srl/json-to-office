/**
 * WordprocessingML property elements, read into IR formatting.
 *
 * `w:rPr`, `w:pPr`, borders and shading appear in the body, in styles and in
 * numbering levels, and mean the same in each, so they are read once, here.
 * The IR keeps OOXML's own units, which makes most of this a rename.
 */

import {
  DOCX_IR_BORDER_STYLES,
  type DocxIrAlignment,
  type DocxIrBorder,
  type DocxIrBorderStyle,
  type DocxIrBorders,
  type DocxIrFrame,
  type DocxIrIndent,
  type DocxIrParagraphFormatting,
  type DocxIrRunFormatting,
  type DocxIrShading,
  type DocxIrSpacing,
  type DocxIrTabStop,
} from '../ir/types';
import { child, elements, type XmlElement } from './xml';

/** The document's theme fonts, which `w:rFonts` may name instead of a family. */
export interface ThemeFonts {
  major?: string;
  minor?: string;
}

export function val(element: XmlElement | undefined): string | undefined {
  return element?.attrs['w:val'];
}

/** An integer attribute, rounded: some producers write `240.0`. */
export function int(
  element: XmlElement | undefined,
  name: string
): number | undefined {
  const raw = element?.attrs[name];
  if (raw === undefined || raw === '') return undefined;
  const number = Number(raw);
  return Number.isFinite(number) ? Math.round(number) : undefined;
}

/**
 * A toggle property: present means on, unless its value says otherwise.
 * Absent is `undefined`, which is not the same as off.
 */
export function toggle(element: XmlElement | undefined): boolean | undefined {
  if (!element) return undefined;
  const value = val(element);
  return !(value === '0' || value === 'false' || value === 'off');
}

export function hexColor(
  value: string | undefined
): { hex: string } | undefined {
  if (!value || !/^[0-9A-Fa-f]{6}$/.test(value)) return undefined;
  return { hex: value.toUpperCase() };
}

function assign<T extends object, K extends keyof T>(
  target: T,
  key: K,
  value: T[K] | undefined
): void {
  if (value !== undefined) target[key] = value;
}

function emptyToUndefined<T extends object>(value: T): T | undefined {
  return Object.keys(value).length === 0 ? undefined : value;
}

/* ------------------------------------------------------------------ *
 * Borders and shading
 * ------------------------------------------------------------------ */

/** A border element, and whether its style had to be approximated. */
export function readBorder(
  element: XmlElement | undefined,
  onArtBorder?: (style: string) => void
): DocxIrBorder | undefined {
  if (!element) return undefined;
  const raw = val(element) ?? 'single';
  let style: DocxIrBorderStyle;
  if ((DOCX_IR_BORDER_STYLES as readonly string[]).includes(raw)) {
    style = raw as DocxIrBorderStyle;
  } else {
    // ST_Border's art borders: page decorations the IR does not carry.
    onArtBorder?.(raw);
    style = 'single';
  }
  const border: DocxIrBorder = { style };
  assign(border, 'color', hexColor(element.attrs['w:color']));
  assign(border, 'sizeEighthPoints', int(element, 'w:sz'));
  assign(border, 'spacePoints', int(element, 'w:space'));
  return border;
}

const BORDER_SIDES: ReadonlyArray<[keyof DocxIrBorders, string[]]> = [
  ['top', ['w:top']],
  ['bottom', ['w:bottom']],
  ['left', ['w:left', 'w:start']],
  ['right', ['w:right', 'w:end']],
  ['insideHorizontal', ['w:insideH']],
  ['insideVertical', ['w:insideV']],
  ['between', ['w:between']],
];

export function readBorders(
  element: XmlElement | undefined,
  onArtBorder?: (style: string) => void
): DocxIrBorders | undefined {
  if (!element) return undefined;
  const borders: DocxIrBorders = {};
  for (const [side, names] of BORDER_SIDES) {
    for (const name of names) {
      const border = readBorder(child(element, name), onArtBorder);
      if (border) borders[side] = border;
    }
  }
  return emptyToUndefined(borders);
}

export function readShading(
  element: XmlElement | undefined
): DocxIrShading | undefined {
  if (!element) return undefined;
  const fill = hexColor(element.attrs['w:fill']);
  // `auto` is "no fill": nothing to paint.
  if (!fill) return undefined;
  const shading: DocxIrShading = { fill };
  const pattern = val(element);
  if (pattern && pattern !== 'clear') shading.pattern = pattern;
  assign(shading, 'color', hexColor(element.attrs['w:color']));
  return shading;
}

/* ------------------------------------------------------------------ *
 * Run properties
 * ------------------------------------------------------------------ */

export interface ReadRun {
  formatting?: DocxIrRunFormatting;
  styleId?: string;
}

export function readRunProperties(
  rPr: XmlElement | undefined,
  fonts: ThemeFonts
): ReadRun {
  if (!rPr) return {};
  const out: DocxIrRunFormatting = {};

  const rFonts = child(rPr, 'w:rFonts');
  if (rFonts) {
    const themed = rFonts.attrs['w:asciiTheme'] ?? rFonts.attrs['w:hAnsiTheme'];
    // Within one element a theme font wins over a named one: Word keeps the
    // name only as a fallback for readers without the theme.
    const fromTheme = themed
      ? themed.startsWith('major')
        ? fonts.major
        : fonts.minor
      : undefined;
    const family =
      fromTheme ?? rFonts.attrs['w:ascii'] ?? rFonts.attrs['w:hAnsi'];
    assign(out, 'fontFamily', family || undefined);
  }
  const size = int(child(rPr, 'w:sz'), 'w:val');
  if (size !== undefined && size > 0) out.sizeHalfPoints = size;
  assign(out, 'color', hexColor(val(child(rPr, 'w:color'))));
  assign(out, 'bold', toggle(child(rPr, 'w:b')));
  assign(out, 'italic', toggle(child(rPr, 'w:i')));

  const underline = child(rPr, 'w:u');
  if (underline) {
    out.underline = { type: val(underline) ?? 'single' };
    const color = hexColor(underline.attrs['w:color']);
    if (color) out.underline.color = color;
  }
  assign(out, 'strike', toggle(child(rPr, 'w:strike')));
  assign(out, 'doubleStrike', toggle(child(rPr, 'w:dstrike')));

  // Any explicit alignment states both flags, so it overrides an inherited
  // opposite one; absent leaves both to inheritance.
  const vertical = val(child(rPr, 'w:vertAlign'));
  if (
    vertical === 'superscript' ||
    vertical === 'subscript' ||
    vertical === 'baseline'
  ) {
    out.superScript = vertical === 'superscript';
    out.subScript = vertical === 'subscript';
  }
  assign(out, 'smallCaps', toggle(child(rPr, 'w:smallCaps')));
  assign(out, 'allCaps', toggle(child(rPr, 'w:caps')));

  const highlight = val(child(rPr, 'w:highlight'));
  if (highlight) out.highlight = highlight;
  assign(out, 'shading', readShading(child(rPr, 'w:shd')));

  const scale = int(child(rPr, 'w:w'), 'w:val');
  if (scale !== undefined && scale > 0) out.scalePercent = scale;
  assign(
    out,
    'characterSpacingTwentieths',
    int(child(rPr, 'w:spacing'), 'w:val')
  );

  const language = val(child(rPr, 'w:lang'));
  if (language && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/.test(language)) {
    out.language = language;
  }
  assign(out, 'noProof', toggle(child(rPr, 'w:noProof')));

  const styleId = val(child(rPr, 'w:rStyle'));
  return {
    ...(Object.keys(out).length > 0 ? { formatting: out } : {}),
    ...(styleId ? { styleId } : {}),
  };
}

/* ------------------------------------------------------------------ *
 * Paragraph properties
 * ------------------------------------------------------------------ */

const ALIGNMENTS: Record<string, DocxIrAlignment> = {
  left: 'left',
  center: 'center',
  right: 'right',
  both: 'justified',
  distribute: 'justified',
  start: 'start',
  end: 'end',
};

const TAB_TYPES: Record<string, DocxIrTabStop['type']> = {
  left: 'left',
  start: 'left',
  num: 'left',
  center: 'center',
  right: 'right',
  end: 'right',
  decimal: 'decimal',
  bar: 'bar',
  clear: 'clear',
};

const TAB_LEADERS: Record<string, NonNullable<DocxIrTabStop['leader']>> = {
  none: 'none',
  dot: 'dot',
  hyphen: 'hyphen',
  underscore: 'underscore',
  heavy: 'underscore',
  middleDot: 'middleDot',
};

/** A table's own entry for `key`: never one inherited from `Object`. */
function lookup<T>(table: Record<string, T>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, key)
    ? table[key]
    : undefined;
}

export function readIndent(
  element: XmlElement | undefined
): DocxIrIndent | undefined {
  if (!element) return undefined;
  const indent: DocxIrIndent = {};
  assign(
    indent,
    'leftTwips',
    int(element, 'w:left') ?? int(element, 'w:start')
  );
  assign(
    indent,
    'rightTwips',
    int(element, 'w:right') ?? int(element, 'w:end')
  );
  assign(indent, 'firstLineTwips', int(element, 'w:firstLine'));
  assign(indent, 'hangingTwips', int(element, 'w:hanging'));
  return emptyToUndefined(indent);
}

function readSpacing(
  element: XmlElement | undefined
): DocxIrSpacing | undefined {
  if (!element) return undefined;
  const spacing: DocxIrSpacing = {};
  assign(spacing, 'beforeTwips', int(element, 'w:before'));
  assign(spacing, 'afterTwips', int(element, 'w:after'));
  assign(spacing, 'lineTwips', int(element, 'w:line'));
  const rule = element.attrs['w:lineRule'];
  if (rule === 'auto' || rule === 'exact' || rule === 'atLeast') {
    spacing.lineRule = rule;
  }
  return emptyToUndefined(spacing);
}

function readFrame(element: XmlElement | undefined): DocxIrFrame | undefined {
  if (!element) return undefined;
  // A drop cap is a frame too, but it has no size or place of its own to
  // carry. Any other frame is kept when it says where or how big it is, even
  // by alignment alone.
  const dropCap = element.attrs['w:dropCap'];
  if (dropCap === 'drop' || dropCap === 'margin') return undefined;
  const width = int(element, 'w:w');
  const height = int(element, 'w:h');
  const placed = [
    'w:x',
    'w:y',
    'w:xAlign',
    'w:yAlign',
    'w:hAnchor',
    'w:vAnchor',
  ].some((name) => element.attrs[name]);
  if (width === undefined && height === undefined && !placed) {
    return undefined;
  }
  const frame: DocxIrFrame = {
    widthTwips: width ?? 0,
    heightTwips: height ?? 0,
    anchorHorizontal: element.attrs['w:hAnchor'] ?? 'text',
    anchorVertical: element.attrs['w:vAnchor'] ?? 'text',
  };
  assign(frame, 'xTwips', int(element, 'w:x'));
  assign(frame, 'yTwips', int(element, 'w:y'));
  assign(frame, 'xAlign', element.attrs['w:xAlign']);
  assign(frame, 'yAlign', element.attrs['w:yAlign']);
  assign(frame, 'wrap', element.attrs['w:wrap']);
  const rule = element.attrs['w:hRule'];
  if (rule === 'auto' || rule === 'exact' || rule === 'atLeast') {
    frame.rule = rule;
  }
  if (element.attrs['w:anchorLock'] !== undefined) {
    frame.anchorLock = !['0', 'false'].includes(element.attrs['w:anchorLock']);
  }
  return frame;
}

export interface ReadParagraph {
  formatting?: DocxIrParagraphFormatting;
  styleId?: string;
  /** `w:numPr`, by the ids the file uses. `numId` 0 detaches. */
  numbering?: { numId: number; level: number };
  frame?: DocxIrFrame;
  /** `w:pPr/w:rPr`: the paragraph mark's own run properties. */
  markProperties?: XmlElement;
  /** `w:pPr/w:sectPr`: this paragraph ends a section. */
  sectionProperties?: XmlElement;
}

export function readParagraphProperties(
  pPr: XmlElement | undefined,
  onArtBorder?: (style: string) => void
): ReadParagraph {
  if (!pPr) return {};
  const out: DocxIrParagraphFormatting = {};

  const alignment = val(child(pPr, 'w:jc'));
  assign(
    out,
    'alignment',
    alignment ? lookup(ALIGNMENTS, alignment) : undefined
  );
  assign(out, 'spacing', readSpacing(child(pPr, 'w:spacing')));
  assign(out, 'indent', readIndent(child(pPr, 'w:ind')));

  const tabs = child(pPr, 'w:tabs');
  if (tabs) {
    const stops: DocxIrTabStop[] = [];
    for (const tab of elements(tabs, 'w:tab')) {
      const position = int(tab, 'w:pos');
      const type = lookup(TAB_TYPES, val(tab) ?? 'left');
      if (position === undefined || !type) continue;
      const leader = lookup(TAB_LEADERS, tab.attrs['w:leader'] ?? '');
      stops.push({
        positionTwips: position,
        type,
        ...(leader && leader !== 'none' ? { leader } : {}),
      });
    }
    if (stops.length > 0) out.tabStops = stops;
  }
  assign(out, 'keepNext', toggle(child(pPr, 'w:keepNext')));
  assign(out, 'contextualSpacing', toggle(child(pPr, 'w:contextualSpacing')));
  assign(out, 'keepLines', toggle(child(pPr, 'w:keepLines')));
  assign(out, 'pageBreakBefore', toggle(child(pPr, 'w:pageBreakBefore')));
  assign(out, 'widowControl', toggle(child(pPr, 'w:widowControl')));
  assign(out, 'borders', readBorders(child(pPr, 'w:pBdr'), onArtBorder));
  assign(out, 'shading', readShading(child(pPr, 'w:shd')));
  const outline = int(child(pPr, 'w:outlineLvl'), 'w:val');
  if (outline !== undefined && outline >= 0 && outline <= 8) {
    out.outlineLevel = outline;
  }
  assign(out, 'bidirectional', toggle(child(pPr, 'w:bidi')));

  const numPr = child(pPr, 'w:numPr');
  const numId = int(child(numPr, 'w:numId'), 'w:val');
  const styleId = val(child(pPr, 'w:pStyle'));
  const frame = readFrame(child(pPr, 'w:framePr'));
  const markProperties = child(pPr, 'w:rPr');
  const sectionProperties = child(pPr, 'w:sectPr');

  return {
    ...(Object.keys(out).length > 0 ? { formatting: out } : {}),
    ...(styleId ? { styleId } : {}),
    ...(numId !== undefined
      ? {
          numbering: {
            numId,
            level: Math.min(
              8,
              Math.max(0, int(child(numPr, 'w:ilvl'), 'w:val') ?? 0)
            ),
          },
        }
      : {}),
    ...(frame ? { frame } : {}),
    ...(markProperties ? { markProperties } : {}),
    ...(sectionProperties ? { sectionProperties } : {}),
  };
}
