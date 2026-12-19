/**
 * A theme derived from an imported document's styles.
 *
 * Each paragraph style the document uses becomes a named theme style, so a
 * paragraph comes back as `themeStyle: "Quote"` rather than as a pile of
 * formatting. The theme does not have to be exact for the import to be: the
 * decompiler compares every paragraph with what the derived theme will
 * actually generate and states the remainder on the paragraph.
 */

import type { ThemeConfigJson } from '@json-to-office/shared-docx';
import type {
  DocxIR,
  DocxIrBlock,
  DocxIrInline,
  DocxIrPageSetup,
  DocxIrParagraphFormatting,
  DocxIrRunFormatting,
} from '../ir/types';
import {
  isOn,
  mergeParagraphFormatting,
  type ResolvedParagraphStyle,
  type StyleResolver,
} from './styles';

/** What the decompiler writes for a paragraph that uses a source style. */
export type StyleTarget =
  | { kind: 'normal'; wordId: 'Normal' }
  | { kind: 'heading'; level: number; wordId: string }
  /** `themeStyle: key`, which generates the Word style `wordId`. */
  | { kind: 'themeStyle'; key: string; wordId: string };

export interface DerivedTheme {
  theme: ThemeConfigJson;
  styleTarget: (styleId: string | undefined) => StyleTarget;
  /** The theme name of a source character style, when it is kept by name. */
  characterStyleName: (styleId: string) => string | undefined;
}

const points = (twips: number): number => Math.round(twips * 5) / 100;

/** Character styles the generator supplies itself; keeping them adds noise. */
const GENERATED_CHARACTER_STYLES =
  /hyperlink|footnote reference|endnote reference|annotation reference|comment reference|page number|default paragraph font/i;

const PAGE_SIZES: Array<[string, number, number]> = [
  ['A4', 11906, 16838],
  ['A3', 16838, 23811],
  ['LETTER', 12240, 15840],
  ['LEGAL', 12240, 20160],
];

/** A page size by name when it is a standard one, else its twips. */
export function pageSize(
  page: DocxIrPageSetup
): string | { width: number; height: number } {
  for (const [name, width, height] of PAGE_SIZES) {
    if (
      Math.abs(page.widthTwips - width) <= 2 &&
      Math.abs(page.heightTwips - height) <= 2
    ) {
      return name;
    }
  }
  return { width: page.widthTwips, height: page.heightTwips };
}

export function pageMargins(page: DocxIrPageSetup): Record<string, number> {
  return {
    top: page.margins.topTwips,
    bottom: page.margins.bottomTwips,
    left: page.margins.leftTwips,
    right: page.margins.rightTwips,
    header: page.margins.headerTwips ?? 708,
    footer: page.margins.footerTwips ?? 708,
    gutter: page.margins.gutterTwips ?? 0,
  };
}

/** Line spacing in the authoring vocabulary. */
export function lineSpacingProp(
  spacing: DocxIrParagraphFormatting['spacing']
): { type: string; value?: number } | undefined {
  if (!spacing || spacing.lineTwips === undefined) return undefined;
  if (spacing.lineRule === 'exact') {
    return { type: 'exactly', value: points(spacing.lineTwips) };
  }
  if (spacing.lineRule === 'atLeast') {
    return { type: 'atLeast', value: points(spacing.lineTwips) };
  }
  if (spacing.lineTwips === 240) return { type: 'single' };
  if (spacing.lineTwips === 480) return { type: 'double' };
  return {
    type: 'multiple',
    value: Math.round((spacing.lineTwips / 240) * 10000) / 10000,
  };
}

/** A character style definition for the theme, from run formatting. */
export function characterStyleDefinition(
  run: DocxIrRunFormatting
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (run.color) out.color = `#${run.color.hex.toUpperCase()}`;
  if (isOn('highlight', run)) out.highlight = run.highlight;
  if (run.shading) out.shade = `#${run.shading.fill.hex.toUpperCase()}`;
  if (run.sizeHalfPoints) out.size = run.sizeHalfPoints / 2;
  if (run.fontFamily) out.font = run.fontFamily;
  if (run.bold !== undefined) out.bold = run.bold;
  if (run.italic !== undefined) out.italic = run.italic;
  if (run.underline) {
    out.underline =
      run.underline.type === 'single'
        ? true
        : run.underline.type === 'none'
          ? false
          : run.underline.type;
  }
  if (isOn('doubleStrike', run)) out.strike = 'double';
  else if (run.strike !== undefined) out.strike = run.strike;
  if (isOn('superScript', run)) out.script = 'super';
  else if (isOn('subScript', run)) out.script = 'sub';
  if (isOn('allCaps', run)) out.caps = 'all';
  else if (isOn('smallCaps', run)) out.caps = 'small';
  if (run.characterSpacingTwentieths) {
    out.spacing = run.characterSpacingTwentieths / 20;
  }
  if (run.scalePercent && run.scalePercent !== 100)
    out.scale = run.scalePercent;
  if (run.language) out.lang = run.language;
  if (run.noProof !== undefined) out.noproof = run.noProof;
  return out;
}

/** Walk every paragraph and run of a document, wherever it sits. */
export function walkDocument(
  ir: DocxIR,
  visit: {
    paragraph?: (styleId: string | undefined, inTable: boolean) => void;
    run?: (styleId: string | undefined) => void;
    cellSpacing?: (
      spacing: DocxIrParagraphFormatting['spacing'],
      header: boolean
    ) => void;
  }
): void {
  const inline = (nodes: readonly DocxIrInline[]): void => {
    for (const node of nodes) {
      if (node.kind === 'text') visit.run?.(node.styleId);
      else if (node.kind === 'hyperlink' || node.kind === 'revision') {
        inline(node.children);
      } else if (node.kind === 'shape') blocks(node.children, false, false);
    }
  };
  const blocks = (
    list: readonly DocxIrBlock[],
    inTable: boolean,
    header: boolean
  ): void => {
    for (const block of list) {
      if (block.kind === 'paragraph') {
        visit.paragraph?.(block.styleId, inTable);
        if (inTable) visit.cellSpacing?.(block.formatting?.spacing, header);
        inline(block.children);
      } else if (block.kind === 'table') {
        for (const row of block.rows) {
          for (const cell of row.cells) {
            blocks(cell.children, true, row.isHeader === true);
          }
        }
      }
    }
  };
  for (const section of ir.sections) {
    blocks(section.children, false, false);
    for (const set of [section.headers, section.footers]) {
      for (const part of [set?.default, set?.first, set?.even]) {
        if (part) blocks(part.children, false, false);
      }
    }
  }
  // Notes are left out: their text is authored as plain strings, and their
  // styles are the generator's own.
}

/** A theme style for a resolved source style. */
function themeStyle(
  resolved: ResolvedParagraphStyle,
  roles: Map<string, string>
): Record<string, unknown> {
  const { run, paragraph } = resolved;
  const style: Record<string, unknown> = {};
  const role = run.fontFamily ? roles.get(run.fontFamily) : undefined;
  if (role) style.font = role;
  if (run.sizeHalfPoints) style.size = run.sizeHalfPoints / 2;
  if (run.color) style.color = `#${run.color.hex.toUpperCase()}`;
  style.bold = isOn('bold', run);
  style.italic = isOn('italic', run);
  if (isOn('underline', run)) style.underline = true;
  if (isOn('allCaps', run)) style.case = 'upper';
  else if (isOn('smallCaps', run)) style.case = 'smallCaps';
  if (run.characterSpacingTwentieths) {
    style.characterSpacing = {
      type: run.characterSpacingTwentieths < 0 ? 'condensed' : 'expanded',
      value: Math.abs(run.characterSpacingTwentieths),
    };
  }
  if (run.scalePercent && run.scalePercent !== 100)
    style.scale = run.scalePercent;

  const alignment = paragraph.alignment;
  style.alignment =
    alignment === 'center'
      ? 'center'
      : alignment === 'right' || alignment === 'end'
        ? 'right'
        : alignment === 'justified'
          ? 'justify'
          : 'left';
  style.spacing = {
    before: points(paragraph.spacing?.beforeTwips ?? 0),
    after: points(paragraph.spacing?.afterTwips ?? 0),
  };
  const line = lineSpacingProp(paragraph.spacing);
  if (line) style.lineSpacing = line;
  if (paragraph.keepNext !== undefined) style.keepNext = paragraph.keepNext;
  if (paragraph.keepLines !== undefined) {
    style.keepLinesTogether = paragraph.keepLines;
  }
  if (paragraph.widowControl !== undefined) {
    style.widowControl = paragraph.widowControl;
  }
  if (paragraph.indent?.leftTwips || paragraph.indent?.hangingTwips) {
    style.indent = {
      ...(paragraph.indent.leftTwips
        ? { left: paragraph.indent.leftTwips }
        : {}),
      ...(paragraph.indent.hangingTwips
        ? { hanging: paragraph.indent.hangingTwips }
        : {}),
    };
  }
  const borders = themeBorders(paragraph.borders);
  if (borders) style.borders = borders;
  return style;
}

/** Paragraph borders as a theme style states them; none when there are none. */
export function themeBorders(
  source: ResolvedParagraphStyle['paragraph']['borders']
): Record<string, unknown> | undefined {
  if (!source) return undefined;
  const borders: Record<string, unknown> = {};
  for (const side of ['top', 'bottom', 'left', 'right', 'between'] as const) {
    const border = source[side];
    if (!border || border.style === 'none' || border.style === 'nil') continue;
    borders[side] = {
      style: border.style,
      size: border.sizeEighthPoints ?? 4,
      color: `#${(border.color?.hex ?? '000000').toUpperCase()}`,
      ...(border.spacePoints !== undefined
        ? { space: border.spacePoints }
        : {}),
    };
  }
  return Object.keys(borders).length > 0 ? borders : undefined;
}

/** The value seen most often, or nothing for an empty list. */
function mostCommon<T>(values: T[]): T | undefined {
  const counts = new Map<string, { value: T; count: number }>();
  for (const value of values) {
    const key = JSON.stringify(value);
    const entry = counts.get(key) ?? { value, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  let best: { value: T; count: number } | undefined;
  for (const entry of counts.values()) {
    if (!best || entry.count > best.count) best = entry;
  }
  return best?.value;
}

export function deriveTheme(
  ir: DocxIR,
  styles: StyleResolver,
  name: string
): DerivedTheme {
  const usedParagraph = new Set<string>();
  const usedCharacter = new Set<string>();
  const cellSpacings: Array<DocxIrParagraphFormatting['spacing']> = [];
  const headerSpacings: Array<DocxIrParagraphFormatting['spacing']> = [];
  walkDocument(ir, {
    paragraph: (styleId, inTable) => {
      if (styleId && !inTable) usedParagraph.add(styleId);
    },
    run: (styleId) => {
      if (styleId) usedCharacter.add(styleId);
    },
    cellSpacing: (spacing, header) =>
      (header ? headerSpacings : cellSpacings).push(spacing ?? {}),
  });

  const defaultId = styles.defaultParagraphStyleId;
  const byId = new Map(ir.styles.paragraph.map((style) => [style.id, style]));

  // A key moved aside must not land on another style's id, or on one moved
  // aside before it: two styles would share one theme style.
  const taken = new Set(ir.styles.paragraph.map((style) => style.id));
  const movedAside = new Map<string, string>();
  const asideKey = (id: string): string => {
    let key = movedAside.get(id);
    if (key !== undefined) return key;
    key = `${id}Style`;
    for (let n = 2; taken.has(key); n += 1) key = `${id}Style${n}`;
    taken.add(key);
    movedAside.set(id, key);
    return key;
  };

  /** The role a source style plays, by its id or its (always English) name. */
  const roleOf = (id: string): StyleTarget => {
    if (id === defaultId) return { kind: 'normal', wordId: 'Normal' };
    const styleName = byId.get(id)?.name ?? id;
    const heading =
      /^heading\s*([1-6])$/i.exec(styleName) ?? /^Heading([1-6])$/.exec(id);
    if (heading) {
      return {
        kind: 'heading',
        level: Number(heading[1]),
        wordId: `Heading${heading[1]}`,
      };
    }
    // The generator's own display-only clone of a heading style.
    const clone = /^JTD_HeadingText([1-6])$/.exec(id);
    if (clone) {
      return { kind: 'themeStyle', key: `heading${clone[1]}`, wordId: id };
    }
    if (/^title$/i.test(styleName)) {
      return { kind: 'themeStyle', key: 'title', wordId: 'Title' };
    }
    if (/^subtitle$/i.test(styleName)) {
      return { kind: 'themeStyle', key: 'subtitle', wordId: 'Subtitle' };
    }
    if (id === 'Normal') return { kind: 'normal', wordId: 'Normal' };
    // A key the generator would read as one of its own roles is moved aside.
    const reserved = /^(normal|title|subtitle|heading[1-6]|toc[1-6])$/i.test(
      id
    );
    const key = reserved ? asideKey(id) : id;
    return { kind: 'themeStyle', key, wordId: key };
  };

  const normal = styles.paragraph(defaultId);
  const heading1 = styles.paragraph(
    ir.styles.paragraph.find((style) => roleOf(style.id).kind === 'heading')?.id
  );
  const bodyFamily = normal.run.fontFamily ?? ir.theme?.bodyFont ?? 'Arial';
  const headingFamily =
    heading1.run.fontFamily ?? ir.theme?.headingFont ?? bodyFamily;

  // A theme style names a font by role, and there are four roles: body and
  // heading are taken, the two left go to the next families the styles use.
  const roles = new Map<string, string>([[bodyFamily, 'body']]);
  if (!roles.has(headingFamily)) roles.set(headingFamily, 'heading');
  const spare = ['mono', 'light'];
  const tocIds = ir.styles.paragraph
    .filter((style) => /^toc\s*[1-6]$/i.test(style.name))
    .map((style) => style.id);
  for (const id of [...tocIds, ...usedParagraph]) {
    const family = styles.paragraph(id).run.fontFamily;
    if (family && !roles.has(family) && spare.length > 0) {
      roles.set(family, spare.shift()!);
    }
  }
  const familyOf = (role: string, fallback: string): string => {
    for (const [family, assigned] of roles)
      if (assigned === role) return family;
    return fallback;
  };
  const bodySize = (normal.run.sizeHalfPoints ?? 22) / 2;

  const themeStyles: Record<string, unknown> = {
    normal: themeStyle(normal, roles),
  };
  // Word writes a styled contents' look on its entries' runs, not only on
  // the TOC styles: per level, the most common such formatting.
  const entryLooks = new Map<number, Map<string, number>>();
  const collectEntries = (blocks: readonly DocxIrBlock[]): void => {
    for (const block of blocks) {
      if (block.kind === 'toc') {
        for (const entry of block.cachedEntries ?? []) {
          if (!entry.formatting) continue;
          const { fontFamily, sizeHalfPoints, bold, italic, color } =
            entry.formatting;
          const key = JSON.stringify({
            fontFamily,
            sizeHalfPoints,
            bold,
            italic,
            color: color?.hex,
          });
          const counts = entryLooks.get(entry.level) ?? new Map();
          counts.set(key, (counts.get(key) ?? 0) + 1);
          entryLooks.set(entry.level, counts);
        }
      } else if (block.kind === 'table') {
        for (const row of block.rows)
          for (const cell of row.cells) collectEntries(cell.children);
      }
    }
  };
  for (const section of ir.sections) collectEntries(section.children);
  const entryLook = (
    level: number
  ):
    | {
        fontFamily?: string;
        sizeHalfPoints?: number;
        bold?: boolean;
        italic?: boolean;
        color?: string;
      }
    | undefined => {
    const counts = entryLooks.get(level);
    if (!counts) return undefined;
    const [key] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return JSON.parse(key);
  };

  const targets = new Map<string, StyleTarget>();
  for (const style of ir.styles.paragraph) {
    const target = roleOf(style.id);
    targets.set(style.id, target);
    const resolved = styles.paragraph(style.id);
    const tocLevel = /^toc\s*([1-6])$/i.exec(style.name)?.[1];
    if (tocLevel) {
      // The entries of a table of contents are styled by `TOC1`..`TOC6`.
      const entry = themeStyle(resolved, roles) as Record<string, unknown>;
      delete entry.keepNext;
      delete entry.keepLinesTogether;
      delete entry.widowControl;
      const stops = (resolved.paragraph.tabStops ?? []).filter(
        (stop) => stop.type !== 'clear' && stop.positionTwips >= 0
      );
      const look = entryLook(Number(tocLevel));
      if (look) {
        const role = look.fontFamily ? roles.get(look.fontFamily) : undefined;
        if (role) entry.font = role;
        if (look.sizeHalfPoints) entry.size = look.sizeHalfPoints / 2;
        if (look.bold !== undefined) entry.bold = look.bold;
        if (look.italic !== undefined) entry.italic = look.italic;
        if (look.color) entry.color = `#${look.color.toUpperCase()}`;
      }
      themeStyles[`TOC${tocLevel}`] = {
        ...entry,
        ...(stops.length > 0
          ? {
              tabStops: stops.map((stop) => ({
                type: stop.type,
                position: stop.positionTwips,
                ...(stop.leader ? { leader: stop.leader } : {}),
              })),
            }
          : {}),
      };
      continue;
    }
    if (target.kind === 'heading') {
      // Every heading level the source defines, used or not: a heading added
      // later should look like the document's headings.
      themeStyles[`heading${target.level}`] = themeStyle(resolved, roles);
    } else if (target.kind === 'themeStyle' && usedParagraph.has(style.id)) {
      // The generator writes these itself, whatever the theme says.
      if (/^heading[1-6]$/.test(target.key)) continue;
      if (target.key === 'Header' || target.key === 'Footer') continue;
      themeStyles[target.key] = {
        ...themeStyle(resolved, roles),
        ...(resolved.outlineLevel !== undefined
          ? { outlineLevel: resolved.outlineLevel }
          : {}),
      };
    }
  }

  // Table rows take their paragraph spacing from two theme styles.
  const tableSpacing = (
    spacings: Array<DocxIrParagraphFormatting['spacing']>
  ): Record<string, unknown> | undefined => {
    const spacing = mostCommon(spacings);
    if (!spacing) return undefined;
    const line = lineSpacingProp(spacing);
    return {
      spacing: {
        before: points(
          spacing.beforeTwips ?? normal.paragraph.spacing?.beforeTwips ?? 0
        ),
        after: points(
          spacing.afterTwips ?? normal.paragraph.spacing?.afterTwips ?? 0
        ),
      },
      ...(line ? { lineSpacing: line } : {}),
    };
  };
  const cellStyle = tableSpacing(cellSpacings);
  const headerStyle = tableSpacing(headerSpacings) ?? cellStyle;
  if (cellStyle && !themeStyles.tableCell) themeStyles.tableCell = cellStyle;
  if (headerStyle && !themeStyles.tableHeader) {
    themeStyles.tableHeader = headerStyle;
  }

  const characterNames = new Map<string, string>();
  const characterStyles: Record<string, unknown> = {};
  for (const style of ir.styles.character) {
    if (!usedCharacter.has(style.id)) continue;
    if (GENERATED_CHARACTER_STYLES.test(style.name)) continue;
    // Sanitising can merge two ids (`A.B` and `AB`): each keeps a key of its own.
    const base =
      style.id.replace(/[\s.={}]/g, '') || `style${characterNames.size + 1}`;
    let key = base;
    for (let n = 2; Object.hasOwn(characterStyles, key); n += 1) {
      key = `${base}${n}`;
    }
    characterNames.set(style.id, key);
    characterStyles[key] = {
      ...(style.name !== key ? { name: style.name } : {}),
      ...characterStyleDefinition(styles.character(style.id)),
    };
  }

  const hex = (value: string | undefined, fallback: string): string =>
    `#${(value ?? fallback).toUpperCase()}`;
  const text = normal.run.color?.hex;
  const primary = heading1.run.color?.hex ?? text;
  const accents = ir.theme?.colors ?? {};
  const page = ir.sections[0]?.properties.page;

  const theme = {
    name,
    displayName: ir.metadata.title
      ? `${ir.metadata.title} (imported)`
      : 'Imported document',
    description: 'Derived from the styles of an imported Word document.',
    version: '1.0.0',
    colors: {
      primary: hex(primary, '000000'),
      secondary: hex(accents.accent2?.hex, '595959'),
      accent: hex(accents.accent1?.hex, '4472C4'),
      text: hex(text, '000000'),
      background: '#FFFFFF',
      border: '#BFBFBF',
      textPrimary: hex(text, '000000'),
      textSecondary: hex(accents.dark2?.hex, '595959'),
      textMuted: '#7F7F7F',
      borderPrimary: '#BFBFBF',
      borderSecondary: '#D9D9D9',
      backgroundPrimary: '#FFFFFF',
      backgroundSecondary: '#F2F2F2',
    },
    fonts: {
      heading: {
        family: headingFamily,
        size: (heading1.run.sizeHalfPoints ?? 32) / 2,
      },
      body: { family: bodyFamily, size: bodySize },
      mono: { family: familyOf('mono', 'Courier New'), size: bodySize },
      light: { family: familyOf('light', bodyFamily), size: bodySize },
    },
    page: page
      ? { size: pageSize(page), margins: pageMargins(page) }
      : {
          size: 'A4',
          margins: {
            top: 1440,
            bottom: 1440,
            left: 1440,
            right: 1440,
            header: 708,
            footer: 708,
            gutter: 0,
          },
        },
    styles: themeStyles,
    ...(Object.keys(characterStyles).length > 0 ? { characterStyles } : {}),
  } as unknown as ThemeConfigJson;

  return {
    theme,
    styleTarget: (styleId) => {
      if (!styleId) return { kind: 'normal', wordId: 'Normal' };
      return targets.get(styleId) ?? { kind: 'normal', wordId: 'Normal' };
    },
    characterStyleName: (styleId) => characterNames.get(styleId),
  };
}

/**
 * A heading has no prop for a border and cannot name another style, so a
 * border written on the headings themselves goes into their level's theme
 * style, when every heading of that level has the same one. Word documents
 * built by tools often state it that way rather than in the style.
 */
export function adoptHeadingBorders(
  ir: DocxIR,
  source: StyleResolver,
  derived: DerivedTheme
): void {
  const byLevel = new Map<number, Set<string>>();
  const visit = (blocks: readonly DocxIrBlock[]): void => {
    for (const block of blocks) {
      if (block.kind === 'table') {
        for (const row of block.rows)
          for (const cell of row.cells) visit(cell.children);
        continue;
      }
      if (block.kind !== 'paragraph') continue;
      const target = derived.styleTarget(block.styleId);
      if (target.kind !== 'heading') continue;
      const truth = mergeParagraphFormatting(
        source.paragraph(block.styleId).paragraph,
        block.formatting
      );
      const signatures = byLevel.get(target.level) ?? new Set<string>();
      signatures.add(JSON.stringify(themeBorders(truth.borders) ?? null));
      byLevel.set(target.level, signatures);
    }
  };
  for (const section of ir.sections) visit(section.children);

  const styles = (derived.theme.styles ?? {}) as Record<string, any>;
  for (const [level, signatures] of byLevel) {
    if (signatures.size !== 1) continue;
    const borders = JSON.parse([...signatures][0]);
    const style = styles[`heading${level}`];
    if (!borders || !style) continue;
    style.borders = borders;
  }
}
