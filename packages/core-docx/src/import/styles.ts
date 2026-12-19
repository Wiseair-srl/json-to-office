/**
 * What a style actually gives a paragraph or a run: its own properties over
 * everything it is based on, over the document defaults.
 *
 * The decompiler writes only the difference between a run and its style, and
 * that difference can only be taken against the resolved style.
 */

import type {
  DocxIrCharacterStyle,
  DocxIrParagraphFormatting,
  DocxIrParagraphStyle,
  DocxIrRunFormatting,
  DocxIrStyles,
} from '../ir/types';

export interface ResolvedParagraphStyle {
  run: DocxIrRunFormatting;
  paragraph: DocxIrParagraphFormatting;
  outlineLevel?: number;
}

/** Later formatting over earlier, with spacing and indent merged by side. */
export function mergeParagraphFormatting(
  base: DocxIrParagraphFormatting,
  over: DocxIrParagraphFormatting | undefined
): DocxIrParagraphFormatting {
  if (!over) return base;
  const merged: DocxIrParagraphFormatting = { ...base, ...over };
  if (base.spacing || over.spacing) {
    merged.spacing = { ...base.spacing, ...over.spacing };
  }
  if (base.indent || over.indent) {
    merged.indent = { ...base.indent, ...over.indent };
    // First-line and hanging share one axis: stating one clears the other.
    if (over.indent?.hangingTwips !== undefined) {
      delete merged.indent.firstLineTwips;
    } else if (over.indent?.firstLineTwips !== undefined) {
      delete merged.indent.hangingTwips;
    }
  }
  if (base.borders || over.borders) {
    merged.borders = { ...base.borders, ...over.borders };
  }
  return merged;
}

export class StyleResolver {
  private readonly paragraphCache = new Map<string, ResolvedParagraphStyle>();
  private readonly characterCache = new Map<string, DocxIrRunFormatting>();
  /** Styles by id, the first of a repeated id winning as `find` would. */
  private readonly paragraphById: Map<string, DocxIrParagraphStyle>;
  private readonly characterById: Map<string, DocxIrCharacterStyle>;

  constructor(
    private readonly styles: DocxIrStyles,
    /** The style of a paragraph that names none. */
    readonly defaultParagraphStyleId?: string
  ) {
    this.paragraphById = indexById(styles.paragraph);
    this.characterById = indexById(styles.character);
  }

  /** A paragraph style resolved through `basedOn`, or the default style. */
  paragraph(styleId?: string): ResolvedParagraphStyle {
    const id = styleId ?? this.defaultParagraphStyleId ?? '';
    const cached = this.paragraphCache.get(id);
    if (cached) return cached;

    const chain = [];
    const seen = new Set<string>();
    for (let at: string | undefined = id; at && !seen.has(at); ) {
      seen.add(at);
      const style = this.paragraphById.get(at);
      if (!style) break;
      chain.unshift(style);
      at = style.basedOn;
    }
    const resolved: ResolvedParagraphStyle = {
      run: { ...this.styles.defaults.run },
      paragraph: { ...this.styles.defaults.paragraph },
    };
    for (const style of chain) {
      resolved.run = { ...resolved.run, ...style.run };
      resolved.paragraph = mergeParagraphFormatting(
        resolved.paragraph,
        style.paragraph
      );
      if (style.outlineLevel !== undefined) {
        resolved.outlineLevel = style.outlineLevel;
      }
    }
    this.paragraphCache.set(id, resolved);
    return resolved;
  }

  /** What a character style sets, through `basedOn`. */
  character(styleId?: string): DocxIrRunFormatting {
    if (!styleId) return {};
    const cached = this.characterCache.get(styleId);
    if (cached) return cached;
    let resolved: DocxIrRunFormatting = {};
    const chain = [];
    const seen = new Set<string>();
    for (let at: string | undefined = styleId; at && !seen.has(at); ) {
      seen.add(at);
      const style = this.characterById.get(at);
      if (!style) break;
      chain.unshift(style);
      at = style.basedOn;
    }
    for (const style of chain) resolved = { ...resolved, ...style.run };
    this.characterCache.set(styleId, resolved);
    return resolved;
  }

  styleName(styleId: string): string | undefined {
    return (
      this.paragraphById.get(styleId)?.name ??
      this.characterById.get(styleId)?.name
    );
  }
}

function indexById<T extends { id: string }>(
  styles: readonly T[]
): Map<string, T> {
  const out = new Map<string, T>();
  for (const style of styles) if (!out.has(style.id)) out.set(style.id, style);
  return out;
}

/* ------------------------------------------------------------------ *
 * Comparing run formatting
 * ------------------------------------------------------------------ */

const RUN_KEYS = [
  'fontFamily',
  'sizeHalfPoints',
  'color',
  'bold',
  'italic',
  'underline',
  'strike',
  'doubleStrike',
  'superScript',
  'subScript',
  'smallCaps',
  'allCaps',
  'highlight',
  'shading',
  'scalePercent',
  'characterSpacingTwentieths',
  'language',
  'noProof',
] as const satisfies ReadonlyArray<keyof DocxIrRunFormatting>;

export type RunKey = (typeof RUN_KEYS)[number];

/**
 * One value in a form two runs can be compared by: an "off" that was written
 * out is the same as one that was never written.
 */
function canonical(key: RunKey, value: unknown): string {
  if (value === undefined || value === false) return '';
  if (key === 'underline') {
    const underline = value as { type?: string; color?: { hex: string } };
    if (!underline.type || underline.type === 'none') return '';
    return `${underline.type}:${underline.color?.hex.toUpperCase() ?? ''}`;
  }
  if (key === 'highlight' && value === 'none') return '';
  if (key === 'color') {
    // No colour (Word's auto) prints black, as black does.
    const hex = (value as { hex: string }).hex.toUpperCase();
    return hex === '000000' ? '' : hex;
  }
  if (key === 'shading') {
    const shading = value as {
      fill: { hex: string };
      pattern?: string;
      color?: { hex: string };
    };
    // The pattern colour shows only through a pattern; a clear (solid fill)
    // shading looks the same whatever its foreground says.
    const clear = !shading.pattern || shading.pattern === 'clear';
    const foreground = clear ? '' : shading.color?.hex.toUpperCase() ?? '';
    return `${shading.fill.hex.toUpperCase()}:${shading.pattern ?? ''}:${foreground}`;
  }
  if (key === 'scalePercent' && value === 100) return '';
  if (key === 'characterSpacingTwentieths' && value === 0) return '';
  if (key === 'language') return String(value).toLowerCase();
  return String(value);
}

export function sameRunValue(
  key: RunKey,
  a: DocxIrRunFormatting,
  b: DocxIrRunFormatting
): boolean {
  return canonical(key, a[key]) === canonical(key, b[key]);
}

/** The keys on which `formatting` differs from `base`. */
export function runDifference(
  formatting: DocxIrRunFormatting,
  base: DocxIrRunFormatting
): RunKey[] {
  return RUN_KEYS.filter((key) => !sameRunValue(key, formatting, base));
}

/** A stable identity for a set of formatting, for merging and counting. */
export function runSignature(formatting: DocxIrRunFormatting): string {
  return RUN_KEYS.map((key) => canonical(key, formatting[key])).join('|');
}

/** Whether a key is on, treating an explicit "off" as off. */
export function isOn(key: RunKey, formatting: DocxIrRunFormatting): boolean {
  return canonical(key, formatting[key]) !== '';
}

export { RUN_KEYS };
