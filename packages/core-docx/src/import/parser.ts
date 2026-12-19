/**
 * `.docx` → DocxIR: a structural read of a Word package.
 *
 * The IR is the target because it already describes a finished document in
 * Office terms, so reading one is mostly a rename and the result can be
 * checked exactly (`validateDocxIr`). Nothing here guesses at authoring
 * intent: that is the decompiler's job, and it starts from what this returns.
 *
 * Everything the IR has no node for goes through `ImportFindings.record`,
 * the single decision point, and comes out approximated, rasterized or
 * dropped, with a finding either way.
 *
 * The read is deterministic: the same bytes give the same IR, with ids
 * derived from position. The corrections workflow depends on that more than
 * on fidelity, since it compares two imports with each other.
 */

import { createHash } from 'node:crypto';
import probe from 'probe-image-size';
import {
  DOCX_IR_SCHEMA_VERSION,
  DOCX_IR_THEME_COLOR_SLOTS,
  type DocxIR,
  type DocxIrBlock,
  type DocxIrBorders,
  type DocxIrCellMargins,
  type DocxIrCharacterStyle,
  type DocxIrComment,
  type DocxIrFloating,
  type DocxIrHeaderFooter,
  type DocxIrHeaderFooterSet,
  type DocxIrInline,
  type DocxIrMetadata,
  type DocxIrNote,
  type DocxIrNumbering,
  type DocxIrNumberingLevel,
  type DocxIrParagraph,
  type DocxIrParagraphStyle,
  type DocxIrResource,
  type DocxIrParagraphFormatting,
  type DocxIrRunFormatting,
  type DocxIrSection,
  type DocxIrSectionProperties,
  type DocxIrShading,
  type DocxIrTable,
  type DocxIrTableCell,
  type DocxIrTableOfContents,
  type DocxIrTableRow,
  type DocxIrTheme,
  type DocxIrThemeColorSlot,
  type DocxIrTocEntry,
} from '../ir/types';
import {
  ImportFindings,
  type ImportConstruct,
  type ImportFinding,
} from './findings';
import { readChart } from './chart';
import {
  DEFAULT_EMBEDDED_FONT_LIMITS,
  readEmbeddedFonts,
  type EmbeddedFontLimits,
  type EmbeddedFonts,
} from './fonts';
import { mergeParagraphFormatting } from './styles';
import { ommlToLatex } from './omml';
import {
  DEFAULT_IMPORT_LIMITS,
  DocxImportError,
  DocxPackage,
  type DocxImportLimits,
} from './package';
import {
  hexColor,
  int,
  readBorders,
  readIndent,
  readParagraphProperties,
  readRunProperties,
  readShading,
  toggle,
  val,
  type ThemeFonts,
} from './properties';
import {
  child,
  descend,
  descendants,
  elements,
  isElement,
  textOf,
  type XmlElement,
} from './xml';

export interface ParseDocxOptions {
  /** Override any of the import limits; the rest keep their defaults. */
  limits?: Partial<DocxImportLimits>;
  /** Override any of the caps on embedded fonts carried over. */
  fontLimits?: Partial<EmbeddedFontLimits>;
}

/** A table style, kept beside the IR: the IR has no table styles. */
interface TableLook {
  firstRow: boolean;
  lastRow: boolean;
  firstColumn: boolean;
  lastColumn: boolean;
  noHBand: boolean;
  noVBand: boolean;
}

/** What one conditional part of a table style gives its cells. */
export interface TableStyleLayer {
  paragraph?: DocxIrParagraphFormatting;
  run?: DocxIrRunFormatting;
  shading?: DocxIrShading;
  /** `w:tcBorders`: the cell borders this part draws. */
  cellBorders?: DocxIrBorders;
}

/** The conditional parts applied here, later ones over earlier, as Word does. */
const CONDITIONAL_ORDER = [
  'band1Vert',
  'band2Vert',
  'band1Horz',
  'band2Horz',
  'firstCol',
  'lastCol',
  'firstRow',
  'lastRow',
] as const;

export interface ImportedTableStyle {
  id: string;
  basedOn?: string;
  borders?: DocxIrBorders;
  cellMargins?: DocxIrCellMargins;
  shading?: DocxIrShading;
  /** The paragraph and run formatting it gives the text in its cells. */
  paragraph?: DocxIrParagraphFormatting;
  run?: DocxIrRunFormatting;
  /** `w:tblStylePr` by `w:type`: what a header row, a band and so on add. */
  conditionals?: Record<string, TableStyleLayer>;
  /** Whether it carries `w:tblStylePr` conditional formatting. */
  conditional: boolean;
}

export interface ParsedDocx {
  ir: DocxIR;
  /** What the IR could not hold, and what was done about each. */
  findings: ImportFinding[];
  /** The style a paragraph with no `w:pStyle` takes. */
  defaultParagraphStyleId?: string;
  /**
   * The fonts the file embeds, one registry entry per family, and whether it
   * asked for them to be embedded. The IR has no fonts of its own.
   */
  embeddedFonts?: EmbeddedFonts;
}

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  emf: 'image/x-emf',
  wmf: 'image/x-wmf',
};

const EMU_PER_PIXEL = 9525;
const EMU_PER_POINT = 12700;

interface FieldFrame {
  instruction: string;
  phase: 'instruction' | 'result';
  result: DocxIrInline[];
}

interface InlineState {
  out: DocxIrInline[];
  fields: FieldFrame[];
  /** Inside `w:del`: `w:delText` is the text. */
  deleted: boolean;
}

class Parser {
  readonly findings = new ImportFindings();
  private readonly resources: DocxIrResource[] = [];
  private readonly resourceByHash = new Map<string, string>();
  private fonts: ThemeFonts = {};
  private styleIds = new Set<string>();
  private styleNames = new Map<string, string>();
  private numberingRefs = new Set<string>();
  private tableStyles = new Map<string, ImportedTableStyle>();
  /** Each paragraph style's `w:basedOn`, for numbering inherited from a style. */
  private styleBasedOn = new Map<string, string>();
  /** What each paragraph style states itself, before what it is based on. */
  private paragraphStyleOwn = new Map<
    string,
    { paragraph: DocxIrParagraphFormatting; run: DocxIrRunFormatting }
  >();
  /** `w:numPr` stated on a paragraph style; `level` only when `w:ilvl` is. */
  private styleNumbering = new Map<string, { numId: number; level?: number }>();
  /** Per `numId`, the level each paragraph style is bound to by `w:pStyle`. */
  private numberingStyleLevels = new Map<number, Map<string, number>>();
  defaultParagraphStyleId: string | undefined;
  /** The part being read, for relationship lookups. */
  private part = '';
  /** A rough position, for findings. */
  private where = '';
  /** Header and footer parts parsed once, with their element count. */
  private readonly chromeParts = new Map<
    string,
    { root: XmlElement; elements: number } | undefined
  >();
  /**
   * Header and footer elements expanded into IR so far, across every section
   * that references a part: bounded apart from the package's byte limits,
   * since one small part may be referenced by any number of sections.
   */
  private chromeElements = 0;

  /** The fonts the file embeds; read by `parse()`. */
  embeddedFonts: EmbeddedFonts | undefined;

  constructor(
    private readonly pkg: DocxPackage,
    private readonly fontLimits: EmbeddedFontLimits = DEFAULT_EMBEDDED_FONT_LIMITS
  ) {}

  parse(): DocxIR {
    const main = this.pkg.mainDocumentPath();
    const mainRels = this.pkg.rels(main);
    const partOf = (type: string): string | undefined =>
      mainRels.find((rel) => rel.type === type && !rel.external)?.target;

    const theme = this.readTheme(partOf('theme'));
    const stylesRoot = partOf('styles')
      ? this.pkg.xml(partOf('styles')!)
      : undefined;
    const styles = this.inPart(partOf('styles') ?? '', () =>
      this.readStyles(stylesRoot)
    );
    const numbering = this.readNumbering(partOf('numbering'));

    const root = this.pkg.xml(main);
    const body = child(root, 'w:body');
    if (!root || !body) {
      throw new DocxImportError(
        'E_IMPORT_MALFORMED',
        'The main document part has no w:body.'
      );
    }

    const sections = this.inPart(main, () => this.readSections(body));
    const footnotes = this.readNotes(partOf('footnotes'), 'w:footnote', 'fn');
    const endnotes = this.readNotes(partOf('endnotes'), 'w:endnote', 'en');
    const comments = this.readComments(
      partOf('comments'),
      partOf('commentsExtended')
    );
    const settings = partOf('settings')
      ? this.pkg.xml(partOf('settings')!)
      : undefined;
    const language = styles.defaults.run.language;
    this.embeddedFonts = this.inPart(partOf('fontTable') ?? '', () => {
      const fonts = readEmbeddedFonts(
        this.pkg,
        partOf('fontTable'),
        settings,
        this.fontLimits
      );
      for (const face of fonts.skipped) {
        this.note('embedded-font', {
          detail: `${face.family} ${face.face}: ${face.reason}`,
        });
      }
      return fonts;
    });

    return {
      schemaVersion: DOCX_IR_SCHEMA_VERSION,
      metadata: this.readMetadata(),
      settings: {
        ...(language ? { language } : {}),
        updateFields: toggle(child(settings, 'w:updateFields')) ?? false,
        trackRevisions: toggle(child(settings, 'w:trackRevisions')) ?? false,
        compatibilityMode: compatibilityMode(settings),
      },
      ...(theme ? { theme } : {}),
      styles,
      numbering,
      resources: this.resources,
      sections,
      comments,
      footnotes,
      endnotes,
    };
  }

  /** The table styles of the package, which the IR itself cannot hold. */
  importedTableStyles(): Map<string, ImportedTableStyle> {
    return this.tableStyles;
  }

  private inPart<T>(part: string, read: () => T): T {
    const previous = this.part;
    this.part = part;
    try {
      return read();
    } finally {
      this.part = previous;
    }
  }

  private note(
    construct: ImportConstruct,
    options: { detail?: string; fallbackAvailable?: boolean } = {}
  ) {
    return this.findings.record(
      construct,
      [this.part, this.where].filter(Boolean).join(' '),
      options
    );
  }

  /* ---------------------------------------------------------------- *
   * Package-level parts
   * ---------------------------------------------------------------- */

  private readMetadata(): DocxIrMetadata {
    const core = this.pkg
      .rels('')
      .find((rel) => rel.type.endsWith('core-properties') && !rel.external);
    const root = core ? this.pkg.xml(core.target) : undefined;
    if (!root) return {};
    const text = (name: string): string | undefined =>
      textOf(child(root, name)).trim() || undefined;
    const date = (name: string): string | undefined => {
      const raw = text(name);
      if (!raw) return undefined;
      const parsed = new Date(raw);
      return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
    };
    const metadata: DocxIrMetadata = {};
    const set = <K extends keyof DocxIrMetadata>(
      key: K,
      value: DocxIrMetadata[K] | undefined
    ): void => {
      if (value !== undefined) metadata[key] = value;
    };
    set('title', text('dc:title'));
    set('subject', text('dc:subject'));
    set('author', text('dc:creator'));
    set('description', text('dc:description'));
    set('keywords', text('cp:keywords'));
    set('lastModifiedBy', text('cp:lastModifiedBy'));
    set('createdAt', date('dcterms:created'));
    set('modifiedAt', date('dcterms:modified'));
    return metadata;
  }

  private readTheme(path: string | undefined): DocxIrTheme | undefined {
    const root = path ? this.pkg.xml(path) : undefined;
    const elementsRoot = child(root, 'a:themeElements');
    if (!root || !elementsRoot) return undefined;

    const fontScheme = child(elementsRoot, 'a:fontScheme');
    const latin = (name: string): string | undefined =>
      descend(fontScheme, name, 'a:latin')?.attrs.typeface || undefined;
    this.fonts = { major: latin('a:majorFont'), minor: latin('a:minorFont') };

    const slotElements: Record<DocxIrThemeColorSlot, string> = {
      dark1: 'a:dk1',
      light1: 'a:lt1',
      dark2: 'a:dk2',
      light2: 'a:lt2',
      accent1: 'a:accent1',
      accent2: 'a:accent2',
      accent3: 'a:accent3',
      accent4: 'a:accent4',
      accent5: 'a:accent5',
      accent6: 'a:accent6',
      hyperlink: 'a:hlink',
      followedHyperlink: 'a:folHlink',
    };
    const scheme = child(elementsRoot, 'a:clrScheme');
    const colors: DocxIrTheme['colors'] = {};
    for (const slot of DOCX_IR_THEME_COLOR_SLOTS) {
      const holder = child(scheme, slotElements[slot]);
      const color =
        hexColor(child(holder, 'a:srgbClr')?.attrs.val) ??
        hexColor(child(holder, 'a:sysClr')?.attrs.lastClr);
      if (color) colors[slot] = color;
    }
    return {
      name: root.attrs.name?.trim() || 'Imported',
      colors,
      ...(this.fonts.major ? { headingFont: this.fonts.major } : {}),
      ...(this.fonts.minor ? { bodyFont: this.fonts.minor } : {}),
    };
  }

  private readStyles(root: XmlElement | undefined): DocxIR['styles'] {
    const defaults = child(root, 'w:docDefaults');
    const runDefaults =
      readRunProperties(descend(defaults, 'w:rPrDefault', 'w:rPr'), this.fonts)
        .formatting ?? {};
    const paragraphDefaults =
      readParagraphProperties(descend(defaults, 'w:pPrDefault', 'w:pPr'), () =>
        this.note('art-border', {
          detail: 'paragraph defaults (w:docDefaults)',
        })
      ).formatting ?? {};

    const paragraph: DocxIrParagraphStyle[] = [];
    const character: DocxIrCharacterStyle[] = [];
    const all = root ? elements(root, 'w:style') : [];
    for (const style of all) {
      const id = style.attrs['w:styleId'];
      const type = style.attrs['w:type'];
      if (!id) continue;
      const name = val(child(style, 'w:name')) ?? id;
      if (type === 'paragraph' || type === 'character') {
        this.styleIds.add(id);
        this.styleNames.set(id, name);
      }
      if (
        type === 'paragraph' &&
        ['1', 'true', 'on'].includes(style.attrs['w:default'] ?? '')
      ) {
        this.defaultParagraphStyleId = id;
      }
    }
    for (const style of all) {
      const id = style.attrs['w:styleId'];
      const type = style.attrs['w:type'];
      if (!id) continue;
      const name = this.styleNames.get(id) ?? id;
      const based = val(child(style, 'w:basedOn'));
      const basedOn = based && this.styleIds.has(based) ? based : undefined;
      const run = readRunProperties(
        child(style, 'w:rPr'),
        this.fonts
      ).formatting;

      if (type === 'paragraph') {
        const read = readParagraphProperties(child(style, 'w:pPr'), () =>
          this.note('art-border', { detail: `style ${id}` })
        );
        if (basedOn) this.styleBasedOn.set(id, basedOn);
        if (read.numbering) {
          const ilvl = int(
            descend(style, 'w:pPr', 'w:numPr', 'w:ilvl'),
            'w:val'
          );
          this.styleNumbering.set(id, {
            numId: read.numbering.numId,
            ...(ilvl !== undefined ? { level: read.numbering.level } : {}),
          });
        }
        const next = val(child(style, 'w:next'));
        const { outlineLevel, ...formatting } = read.formatting ?? {};
        this.paragraphStyleOwn.set(id, {
          paragraph: formatting,
          run: run ?? {},
        });
        paragraph.push({
          id,
          name,
          ...(basedOn ? { basedOn } : {}),
          ...(next && this.styleIds.has(next) ? { next } : {}),
          ...(outlineLevel !== undefined ? { outlineLevel } : {}),
          ...(child(style, 'w:qFormat') ? { quickFormat: true } : {}),
          ...(run ? { run } : {}),
          ...(Object.keys(formatting).length > 0
            ? { paragraph: formatting }
            : {}),
        });
      } else if (type === 'character') {
        character.push({
          id,
          name,
          ...(basedOn ? { basedOn } : {}),
          run: run ?? {},
        });
      } else if (type === 'table') {
        const tblPr = child(style, 'w:tblPr');
        const margins = this.readCellMargins(child(tblPr, 'w:tblCellMar'));
        const borders = readBorders(child(tblPr, 'w:tblBorders'), () =>
          this.note('art-border', { detail: `table style ${id}` })
        );
        const shading = readShading(descend(style, 'w:tcPr', 'w:shd'));
        const text = readParagraphProperties(child(style, 'w:pPr'), () =>
          this.note('art-border', { detail: `table style ${id}` })
        ).formatting;
        const conditionals: Record<string, TableStyleLayer> = {};
        for (const part of elements(style, 'w:tblStylePr')) {
          const type = part.attrs['w:type'];
          if (!type) continue;
          const paragraph = readParagraphProperties(child(part, 'w:pPr'), () =>
            this.note('art-border', { detail: `table style ${id}` })
          ).formatting;
          const partRun = readRunProperties(
            child(part, 'w:rPr'),
            this.fonts
          ).formatting;
          const partShading = readShading(descend(part, 'w:tcPr', 'w:shd'));
          const partBorders = readBorders(
            descend(part, 'w:tcPr', 'w:tcBorders'),
            () => this.note('art-border', { detail: `table style ${id}` })
          );
          conditionals[type] = {
            ...(partBorders && Object.keys(partBorders).length > 0
              ? { cellBorders: partBorders }
              : {}),
            ...(paragraph && Object.keys(paragraph).length > 0
              ? { paragraph }
              : {}),
            ...(partRun && Object.keys(partRun).length > 0
              ? { run: partRun }
              : {}),
            ...(partShading ? { shading: partShading } : {}),
          };
        }
        this.tableStyles.set(id, {
          id,
          ...(based ? { basedOn: based } : {}),
          ...(text && Object.keys(text).length > 0 ? { paragraph: text } : {}),
          ...(run && Object.keys(run).length > 0 ? { run } : {}),
          ...(Object.keys(conditionals).length > 0 ? { conditionals } : {}),
          ...(borders ? { borders } : {}),
          ...(margins ? { cellMargins: margins } : {}),
          ...(shading ? { shading } : {}),
          conditional: elements(style, 'w:tblStylePr').length > 0,
        });
      }
    }
    return {
      defaults: { run: runDefaults, paragraph: paragraphDefaults },
      paragraph,
      character,
    };
  }

  /**
   * The numbering a paragraph style applies, through its `w:basedOn` chain:
   * the nearest style stating `w:numPr` decides, and `numId` 0 there means
   * none. The level is the style's `w:ilvl`, else the level the definition
   * binds to the style by `w:pStyle`, else 0.
   */
  private styleNumberingOf(
    styleId: string | undefined
  ): { numId: number; level: number } | undefined {
    const seen = new Set<string>();
    for (let id = styleId; id !== undefined && !seen.has(id); ) {
      seen.add(id);
      const stated = this.styleNumbering.get(id);
      if (!stated) {
        id = this.styleBasedOn.get(id);
        continue;
      }
      if (stated.numId === 0) return undefined;
      const bound = this.numberingStyleLevels.get(stated.numId);
      const level =
        stated.level ??
        (styleId !== undefined ? bound?.get(styleId) : undefined) ??
        bound?.get(id) ??
        0;
      return { numId: stated.numId, level };
    }
    return undefined;
  }

  private readNumbering(path: string | undefined): DocxIrNumbering[] {
    const root = path ? this.pkg.xml(path) : undefined;
    if (!root) return [];
    const abstracts = new Map<string, XmlElement>();
    for (const abstract of elements(root, 'w:abstractNum')) {
      abstracts.set(abstract.attrs['w:abstractNumId'] ?? '', abstract);
    }
    const out: DocxIrNumbering[] = [];
    for (const num of elements(root, 'w:num')) {
      const numId = num.attrs['w:numId'];
      const abstract = abstracts.get(val(child(num, 'w:abstractNumId')) ?? '');
      if (!numId || !abstract) continue;
      const overrides = new Map<number, XmlElement>();
      for (const override of elements(num, 'w:lvlOverride')) {
        const level = int(override, 'w:ilvl');
        if (level !== undefined) overrides.set(level, override);
      }
      const levels: DocxIrNumberingLevel[] = [];
      for (const lvl of elements(abstract, 'w:lvl')) {
        const level = int(lvl, 'w:ilvl');
        if (level === undefined) continue;
        const override = overrides.get(level);
        const source = child(override, 'w:lvl') ?? lvl;
        const start =
          int(child(override, 'w:startOverride'), 'w:val') ??
          int(child(source, 'w:start'), 'w:val');
        const alignment = val(child(source, 'w:lvlJc'));
        const suffix = val(child(source, 'w:suff'));
        const indent = readIndent(descend(source, 'w:pPr', 'w:ind'));
        const run = readRunProperties(
          child(source, 'w:rPr'),
          this.fonts
        ).formatting;
        const styleId = val(child(source, 'w:pStyle'));
        if (styleId) {
          const bound =
            this.numberingStyleLevels.get(Number(numId)) ??
            new Map<string, number>();
          if (!bound.has(styleId)) bound.set(styleId, level);
          this.numberingStyleLevels.set(Number(numId), bound);
        }
        levels.push({
          level,
          format: val(child(source, 'w:numFmt')) ?? 'decimal',
          text: val(child(source, 'w:lvlText')) ?? '',
          ...(start !== undefined ? { start } : {}),
          ...(alignment === 'left' ||
          alignment === 'center' ||
          alignment === 'right' ||
          alignment === 'start' ||
          alignment === 'end'
            ? { alignment }
            : {}),
          ...(suffix === 'tab' || suffix === 'space' || suffix === 'nothing'
            ? { suffix }
            : {}),
          ...(indent ? { indent } : {}),
          ...(run ? { run } : {}),
          ...(styleId && this.styleIds.has(styleId)
            ? { paragraphStyleId: styleId }
            : {}),
        });
      }
      levels.sort((a, b) => a.level - b.level);
      const reference = `num${numId}`;
      this.numberingRefs.add(reference);
      out.push({ reference, levels });
    }
    return out;
  }

  private readNotes(
    path: string | undefined,
    name: string,
    prefix: string
  ): DocxIrNote[] {
    const root = path ? this.pkg.xml(path) : undefined;
    if (!root || !path) return [];
    return this.inPart(path, () => {
      const notes: DocxIrNote[] = [];
      for (const note of elements(root, name)) {
        const id = int(note, 'w:id');
        const type = note.attrs['w:type'];
        // Separators are layout furniture, not notes.
        if (id === undefined || (type && type !== 'normal')) continue;
        const children = this.readBlocks(note);
        assignIds(children, `${prefix}${id}`, `${prefix}[${id}].children`);
        notes.push({ id, children });
      }
      return notes;
    });
  }

  private readComments(
    path: string | undefined,
    extendedPath: string | undefined
  ): DocxIrComment[] {
    const root = path ? this.pkg.xml(path) : undefined;
    if (!root || !path) return [];
    const extended = extendedPath ? this.pkg.xml(extendedPath) : undefined;
    const thread = new Map<string, { parent?: string; done: boolean }>();
    for (const entry of extended ? elements(extended, 'w15:commentEx') : []) {
      thread.set(entry.attrs['w15:paraId'] ?? '', {
        parent: entry.attrs['w15:paraIdParent'],
        done: entry.attrs['w15:done'] === '1',
      });
    }
    return this.inPart(path, () => {
      const byParagraph = new Map<string, number>();
      const raw: Array<{ comment: DocxIrComment; paraId?: string }> = [];
      for (const element of elements(root, 'w:comment')) {
        const id = int(element, 'w:id');
        if (id === undefined) continue;
        const children = this.readBlocks(element);
        assignIds(children, `c${id}`, `comments[${id}].children`);
        const date = new Date(element.attrs['w:date'] ?? '');
        const paragraphsIn = elements(element, 'w:p');
        const paraId =
          paragraphsIn[paragraphsIn.length - 1]?.attrs['w14:paraId'];
        if (paraId) byParagraph.set(paraId, id);
        raw.push({
          comment: {
            id,
            author: element.attrs['w:author'] ?? '',
            ...(element.attrs['w:initials']
              ? { initials: element.attrs['w:initials'] }
              : {}),
            date: Number.isNaN(date.getTime())
              ? '2000-01-01T00:00:00.000Z'
              : date.toISOString(),
            children,
          },
          paraId,
        });
      }
      return raw.map(({ comment, paraId }) => {
        const entry = paraId ? thread.get(paraId) : undefined;
        const parentId = entry?.parent
          ? byParagraph.get(entry.parent)
          : undefined;
        return {
          ...comment,
          ...(parentId !== undefined ? { parentId } : {}),
          ...(entry?.done ? { resolved: true } : {}),
        };
      });
    });
  }

  /* ---------------------------------------------------------------- *
   * Sections
   * ---------------------------------------------------------------- */

  private readSections(body: XmlElement): DocxIrSection[] {
    const sections: DocxIrSection[] = [];
    let pending: DocxIrBlock[] = [];
    const close = (sectPr: XmlElement | undefined): void => {
      const index = sections.length;
      const id = `s${index}`;
      const path = `sections[${index}]`;
      assignIds(pending, id, `${path}.children`);
      const { properties, headers, footers } = this.readSectionProperties(
        sectPr,
        index
      );
      sections.push({
        id,
        path,
        children: pending,
        properties,
        ...(headers ? { headers } : {}),
        ...(footers ? { footers } : {}),
      });
      pending = [];
    };

    this.readBlocks(body, (block, sectPr) => {
      pending.push(block);
      if (!sectPr) return;
      // A section's properties ride on its last paragraph. When that
      // paragraph is otherwise empty it exists only to carry them, which is
      // how a generator ends a section: it is not content of the section.
      // One that draws a border is a rule on the page, and stays.
      const drawsBorder =
        block.kind === 'paragraph' &&
        Object.values(block.formatting?.borders ?? {}).some(
          (border) =>
            border !== undefined && !['none', 'nil'].includes(border.style)
        );
      if (
        block.kind === 'paragraph' &&
        !drawsBorder &&
        block.children.every((node) => node.kind === 'bookmarkEnd')
      ) {
        const previous = pending[pending.length - 2];
        if (block.children.length === 0) pending.pop();
        else if (previous?.kind === 'paragraph') {
          previous.children.push(...block.children);
          pending.pop();
        }
      }
      close(sectPr);
    });
    const last = child(body, 'w:sectPr');
    if (pending.length > 0 || sections.length === 0 || last) close(last);
    return sections;
  }

  private readSectionProperties(
    sectPr: XmlElement | undefined,
    index: number
  ): {
    properties: DocxIrSectionProperties;
    headers?: DocxIrHeaderFooterSet;
    footers?: DocxIrHeaderFooterSet;
  } {
    const size = child(sectPr, 'w:pgSz');
    const margins = child(sectPr, 'w:pgMar');
    const width = int(size, 'w:w') ?? 12240;
    const height = int(size, 'w:h') ?? 15840;
    const code = int(size, 'w:code');
    const twips = (name: string, fallback: number): number =>
      Math.max(0, int(margins, name) ?? fallback);
    const optional = (name: string): number | undefined => {
      const value = int(margins, name);
      return value === undefined ? undefined : Math.max(0, value);
    };
    const header = optional('w:header');
    const footer = optional('w:footer');
    const gutter = optional('w:gutter');

    const properties: DocxIrSectionProperties = {
      page: {
        widthTwips: width,
        heightTwips: height,
        orientation: width > height ? 'landscape' : 'portrait',
        ...(code !== undefined ? { code } : {}),
        margins: {
          topTwips: twips('w:top', 1440),
          bottomTwips: twips('w:bottom', 1440),
          leftTwips: twips('w:left', 1440),
          rightTwips: twips('w:right', 1440),
          ...(header !== undefined ? { headerTwips: header } : {}),
          ...(footer !== undefined ? { footerTwips: footer } : {}),
          ...(gutter ? { gutterTwips: gutter } : {}),
        },
      },
    };

    const cols = child(sectPr, 'w:cols');
    const count = int(cols, 'w:num') ?? 1;
    const explicit = cols ? elements(cols, 'w:col') : [];
    if (cols && (count > 1 || explicit.length > 1)) {
      const space = int(cols, 'w:space');
      properties.columns = {
        count: Math.max(count, explicit.length),
        ...(space !== undefined ? { spaceTwips: space } : {}),
        ...(['1', 'true', 'on'].includes(cols.attrs['w:sep'] ?? '')
          ? { separator: true }
          : {}),
        ...(cols.attrs['w:equalWidth'] !== undefined
          ? { equalWidth: !['0', 'false'].includes(cols.attrs['w:equalWidth']) }
          : {}),
        ...(explicit.length > 0
          ? {
              widths: explicit.map((col) => {
                const colSpace = int(col, 'w:space');
                return {
                  widthTwips: int(col, 'w:w') ?? 0,
                  ...(colSpace !== undefined ? { spaceTwips: colSpace } : {}),
                };
              }),
            }
          : {}),
      };
    }
    const type = val(child(sectPr, 'w:type'));
    if (
      type === 'nextPage' ||
      type === 'nextColumn' ||
      type === 'continuous' ||
      type === 'evenPage' ||
      type === 'oddPage'
    ) {
      properties.type = type;
    }
    const numbering = child(sectPr, 'w:pgNumType');
    if (numbering) {
      const start = int(numbering, 'w:start');
      const format = numbering.attrs['w:fmt'];
      if (start !== undefined || format) {
        properties.pageNumbers = {
          ...(start !== undefined ? { start } : {}),
          ...(format ? { formatType: format } : {}),
        };
      }
    }
    const pageBorders = child(sectPr, 'w:pgBorders');
    if (pageBorders) {
      const borders = readBorders(pageBorders, () => this.note('art-border'));
      const offsetFrom = pageBorders.attrs['w:offsetFrom'];
      properties.borders = {
        ...(pageBorders.attrs['w:display']
          ? { display: pageBorders.attrs['w:display'] }
          : {}),
        ...(offsetFrom === 'page' || offsetFrom === 'text'
          ? { offsetFrom }
          : {}),
        ...(borders ? { borders } : {}),
      };
    }
    if (toggle(child(sectPr, 'w:titlePg'))) properties.titlePage = true;

    const readSet = (
      name: string,
      kind: 'header' | 'footer'
    ): DocxIrHeaderFooterSet | undefined => {
      const set: DocxIrHeaderFooterSet = {};
      for (const reference of sectPr ? elements(sectPr, name) : []) {
        const type = reference.attrs['w:type'] ?? 'default';
        if (type !== 'default' && type !== 'first' && type !== 'even') continue;
        const rel = this.pkg.rel(this.part, reference.attrs['r:id']);
        if (!rel || rel.external) continue;
        const part = this.chromePart(rel.target);
        if (!part) continue;
        const { root } = part;
        const id = `${kind}:s${index}:${type}`;
        const children = this.inPart(rel.target, () => this.readBlocks(root));
        assignIds(children, id, `${kind}s[${index}].${type}.children`);
        set[type] = { id, children } satisfies DocxIrHeaderFooter;
      }
      return Object.keys(set).length > 0 ? set : undefined;
    };
    const headers = readSet('w:headerReference', 'header');
    const footers = readSet('w:footerReference', 'footer');
    return {
      properties,
      ...(headers ? { headers } : {}),
      ...(footers ? { footers } : {}),
    };
  }

  /**
   * A header or footer part, parsed once however many sections reference it,
   * and charged against the expansion budget each time it is expanded.
   */
  private chromePart(
    path: string
  ): { root: XmlElement; elements: number } | undefined {
    let part = this.chromeParts.get(path);
    if (!this.chromeParts.has(path)) {
      const root = this.pkg.xml(path);
      part = root ? { root, elements: countElements(root) } : undefined;
      this.chromeParts.set(path, part);
    }
    if (!part) return undefined;
    this.chromeElements += part.elements;
    const budget = this.pkg.limits.xml.maxElements;
    if (this.chromeElements > budget) {
      throw new DocxImportError(
        'E_IMPORT_TOO_LARGE',
        `Headers and footers expand to more than ${budget} elements across the document's sections.`
      );
    }
    return part;
  }

  /* ---------------------------------------------------------------- *
   * Blocks
   * ---------------------------------------------------------------- */

  /**
   * Read the block content of a container.
   *
   * `emit` is given for the body only, where a paragraph may end a section.
   */
  private readBlocks(
    container: XmlElement,
    emit?: (block: DocxIrBlock, sectPr?: XmlElement) => void
  ): DocxIrBlock[] {
    const blocks: DocxIrBlock[] = [];
    const push = (block: DocxIrBlock, sectPr?: XmlElement): void => {
      blocks.push(block);
      emit?.(block, sectPr);
    };
    /** Bookmark boundaries met between blocks, owed to the next paragraph. */
    let loose: DocxIrInline[] = [];

    const visit = (parent: XmlElement): void => {
      const nodes = parent.children.filter(isElement);
      for (let index = 0; index < nodes.length; index += 1) {
        const node = nodes[index];
        this.where = `block ${blocks.length}`;
        switch (node.name) {
          case 'w:p': {
            const toc = this.tocStartingAt(nodes, index);
            if (toc) {
              push(toc.block);
              index = toc.lastIndex;
              break;
            }
            const { paragraph, sectPr } = this.readParagraph(node);
            if (loose.length > 0) {
              paragraph.children.unshift(...loose);
              loose = [];
            }
            push(paragraph, sectPr);
            break;
          }
          case 'w:tbl':
            push(this.readTable(node));
            break;
          case 'w:sdt':
            // A table of contents arrives wrapped in one; that wrapper is
            // not a finding, the control around ordinary content is.
            if (
              val(
                descend(node, 'w:sdtPr', 'w:docPartObj', 'w:docPartGallery')
              ) !== 'Table of Contents'
            ) {
              this.note('content-control');
            }
            if (child(node, 'w:sdtContent')) {
              const before = blocks.length;
              visit(child(node, 'w:sdtContent')!);
              const alias = val(descend(node, 'w:sdtPr', 'w:alias'));
              for (const block of blocks.slice(before)) {
                if (block.kind === 'toc' && alias) block.alias = alias;
              }
            }
            break;
          case 'w:customXml':
          case 'w:smartTag':
            this.note('smart-tag');
            visit(node);
            break;
          case 'mc:AlternateContent': {
            const chosen =
              child(node, 'mc:Fallback') ?? child(node, 'mc:Choice');
            if (chosen) visit(chosen);
            break;
          }
          case 'w:bookmarkStart':
          case 'w:bookmarkEnd': {
            const boundary = this.readBookmark(node);
            if (!boundary) break;
            const previous = blocks[blocks.length - 1];
            if (
              boundary.kind === 'bookmarkEnd' &&
              previous?.kind === 'paragraph'
            ) {
              previous.children.push(boundary);
            } else {
              loose.push(boundary);
            }
            break;
          }
          case 'w:sectPr':
          case 'w:proofErr':
          case 'w:permStart':
          case 'w:permEnd':
          case 'w:commentRangeStart':
          case 'w:commentRangeEnd':
          case 'w:tcPr':
          case 'w:moveFromRangeStart':
          case 'w:moveFromRangeEnd':
          case 'w:moveToRangeStart':
          case 'w:moveToRangeEnd':
            break;
          case 'w:altChunk':
            this.note('external-content', { detail: 'w:altChunk' });
            break;
          default:
            this.note('unknown-element', { detail: node.name });
        }
      }
    };
    visit(container);
    return blocks;
  }

  /**
   * A table of contents, when `nodes[index]` opens one.
   *
   * A TOC is a field whose result is whole paragraphs, so it spans from the
   * paragraph with `TOC` in its instruction to the one that ends the field.
   */
  private tocStartingAt(
    nodes: XmlElement[],
    index: number
  ): { block: DocxIrTableOfContents; lastIndex: number } | undefined {
    const instruction = descendants(nodes[index], 'w:instrText')
      .map(textOf)
      .join('');
    if (!/^\s*TOC(\s|$)/.test(instruction)) return undefined;

    let depth = 0;
    let lastIndex = index;
    const entries: DocxIrTocEntry[] = [];
    for (let at = index; at < nodes.length; at += 1) {
      const node = nodes[at];
      if (node.name !== 'w:p') break;
      lastIndex = at;
      const entry = this.tocEntry(node, depth);
      if (entry) entries.push(entry);
      for (const char of descendants(node, 'w:fldChar')) {
        const type = char.attrs['w:fldCharType'];
        if (type === 'begin') depth += 1;
        else if (type === 'end') depth -= 1;
      }
      if (depth <= 0) break;
    }

    const switches = instruction;
    const quoted = (flag: string): string | undefined =>
      new RegExp(`\\\\${flag}\\s+"([^"]*)"`).exec(switches)?.[1];
    const range = /^(\d)-(\d)$/.exec(quoted('o') ?? '');
    const omit = new RegExp(`\\\\n(?:\\s+"?(\\d)-(\\d)"?)?`).exec(switches);
    const styleLevels: Array<{ styleName: string; level: number }> = [];
    const pairs = (quoted('t') ?? '').split(/[,;]/);
    for (let at = 0; at + 1 < pairs.length; at += 2) {
      const level = Number(pairs[at + 1]);
      if (pairs[at] && Number.isInteger(level)) {
        styleLevels.push({ styleName: pairs[at].trim(), level });
      }
    }
    const bookmark = quoted('b') ?? /\\b\s+(\S+)/.exec(switches)?.[1];
    const separator = quoted('p');
    return {
      lastIndex,
      block: {
        kind: 'toc',
        id: '',
        path: '',
        ...(range
          ? { headingRange: { from: Number(range[1]), to: Number(range[2]) } }
          : {}),
        ...(styleLevels.length > 0 ? { styleLevels } : {}),
        ...(bookmark ? { bookmarkScope: bookmark } : {}),
        ...(/\\h(\s|$)/.test(switches) ? { hyperlink: true } : {}),
        ...(omit
          ? {
              omitPageNumbersForLevels: [
                { from: Number(omit[1] ?? 1), to: Number(omit[2] ?? 9) },
              ],
            }
          : {}),
        ...(separator !== undefined ? { entrySeparator: separator } : {}),
        ...(entries.length > 0 ? { cachedEntries: entries } : {}),
      },
    };
  }

  /** One cached TOC entry: the text before the tab that leads to the page. */
  private tocEntry(
    paragraph: XmlElement,
    /** How many fields are already open where the paragraph starts. */
    outerDepth = 0
  ): DocxIrTocEntry | undefined {
    const styleId = val(descend(paragraph, 'w:pPr', 'w:pStyle')) ?? '';
    const name = this.styleNames.get(styleId) ?? styleId;
    const level = Number(
      /toc\s*(\d)/i.exec(name)?.[1] ?? /(\d)$/.exec(styleId)?.[1] ?? 1
    );
    let text = '';
    let depth = outerDepth;
    let done = false;
    let formatting: DocxIrRunFormatting | undefined;
    const walk = (element: XmlElement): void => {
      for (const node of element.children) {
        if (done || !isElement(node)) continue;
        if (node.name === 'w:fldChar') {
          const type = node.attrs['w:fldCharType'];
          if (type === 'begin') depth += 1;
          else if (type === 'end') depth -= 1;
          // The entry itself sits in the TOC field's result, at depth 1; a
          // nested field (PAGEREF) is the page number.
          if (type === 'begin' && depth > 1 && text) done = true;
        } else if (node.name === 'w:t') {
          if (!text && textOf(node).trim()) {
            formatting = readRunProperties(
              child(element, 'w:rPr'),
              this.fonts
            ).formatting;
          }
          text += textOf(node);
        } else if (node.name === 'w:tab' && text) {
          done = true;
        } else if (node.name !== 'w:pPr' && node.name !== 'w:instrText') {
          walk(node);
        }
      }
    };
    walk(paragraph);
    text = text.trim();
    if (!text) return undefined;
    const anchor = descendants(paragraph, 'w:hyperlink')[0]?.attrs['w:anchor'];
    return {
      text,
      level,
      ...(anchor ? { bookmark: anchor } : {}),
      ...(formatting && Object.keys(formatting).length > 0
        ? { formatting }
        : {}),
    };
  }

  private readParagraph(element: XmlElement): {
    paragraph: DocxIrParagraph;
    sectPr?: XmlElement;
  } {
    const read = readParagraphProperties(child(element, 'w:pPr'), () =>
      this.note('art-border')
    );
    const state: InlineState = { out: [], fields: [], deleted: false };
    this.readInlineChildren(element, state);
    // A field left open at the end of the paragraph: keep what it showed.
    while (state.fields.length > 0) {
      const frame = state.fields.pop()!;
      this.target(state).push(...frame.result);
    }

    const styleId =
      read.styleId && this.styleIds.has(read.styleId)
        ? read.styleId
        : undefined;
    // Direct `w:numPr` wins, `numId` 0 included; without it, the style's.
    const numbering =
      read.numbering ??
      this.styleNumberingOf(styleId ?? this.defaultParagraphStyleId);
    const reference = numbering ? `num${numbering.numId}` : undefined;
    const mark = read.markProperties;
    const markFormatting = mark
      ? readRunProperties(mark, this.fonts).formatting
      : undefined;
    const inserted = child(mark, 'w:ins');
    const deleted = child(mark, 'w:del');
    const revision = inserted ?? deleted;

    const paragraph: DocxIrParagraph = {
      kind: 'paragraph',
      id: '',
      path: '',
      children: state.out,
      ...(styleId ? { styleId } : {}),
      ...(read.formatting ? { formatting: read.formatting } : {}),
      ...(markFormatting && Object.keys(markFormatting).length > 0
        ? { markFormatting }
        : {}),
      ...(numbering
        ? numbering.numId === 0
          ? read.numbering
            ? { numbering: { none: true as const } }
            : {}
          : reference && this.numberingRefs.has(reference)
            ? { numbering: { reference, level: numbering.level } }
            : {}
        : {}),
      ...(revision
        ? {
            markRevision: {
              type: inserted ? ('insert' as const) : ('delete' as const),
              ...this.revisionAttributes(revision),
            },
          }
        : {}),
      ...(read.frame ? { frame: read.frame } : {}),
    };
    return {
      paragraph,
      ...(read.sectionProperties ? { sectPr: read.sectionProperties } : {}),
    };
  }

  private revisionAttributes(element: XmlElement): {
    id: number;
    author: string;
    date: string;
  } {
    const date = new Date(element.attrs['w:date'] ?? '');
    return {
      id: int(element, 'w:id') ?? 0,
      author: element.attrs['w:author'] ?? '',
      date: Number.isNaN(date.getTime())
        ? '2000-01-01T00:00:00.000Z'
        : date.toISOString(),
    };
  }

  private readBookmark(element: XmlElement): DocxIrInline | undefined {
    const id = int(element, 'w:id');
    if (id === undefined) return undefined;
    if (element.name === 'w:bookmarkEnd') return { kind: 'bookmarkEnd', id };
    const name = element.attrs['w:name'];
    if (!name) return undefined;
    return { kind: 'bookmarkStart', id, name };
  }

  /* ---------------------------------------------------------------- *
   * Inline content
   * ---------------------------------------------------------------- */

  /** Where the next inline node goes: the innermost open field's result. */
  private target(state: InlineState): DocxIrInline[] {
    for (let at = state.fields.length - 1; at >= 0; at -= 1) {
      if (state.fields[at].phase === 'result') return state.fields[at].result;
    }
    return state.out;
  }

  private readInlineChildren(parent: XmlElement, state: InlineState): void {
    for (const node of parent.children) {
      if (!isElement(node)) continue;
      switch (node.name) {
        case 'w:r':
          this.readRun(node, state);
          break;
        case 'w:hyperlink': {
          const inner: InlineState = { ...state, out: [], fields: [] };
          this.readInlineChildren(node, inner);
          const anchor = node.attrs['w:anchor'];
          const rel = this.pkg.rel(this.part, node.attrs['r:id']);
          if (rel?.target) {
            this.target(state).push({
              kind: 'hyperlink',
              target: {
                kind: 'external',
                url: anchor ? `${rel.target}#${anchor}` : rel.target,
              },
              children: inner.out,
            });
          } else if (anchor) {
            this.target(state).push({
              kind: 'hyperlink',
              target: { kind: 'bookmark', anchor },
              children: inner.out,
            });
          } else {
            this.target(state).push(...inner.out);
          }
          break;
        }
        case 'w:ins':
        case 'w:moveTo':
        case 'w:del':
        case 'w:moveFrom': {
          const removes = node.name === 'w:del' || node.name === 'w:moveFrom';
          const inner: InlineState = { out: [], fields: [], deleted: removes };
          this.readInlineChildren(node, inner);
          this.target(state).push({
            kind: 'revision',
            type: removes ? 'delete' : 'insert',
            ...this.revisionAttributes(node),
            children: inner.out,
          });
          break;
        }
        case 'w:fldSimple': {
          const inner: InlineState = { ...state, out: [], fields: [] };
          this.readInlineChildren(node, inner);
          this.target(state).push(
            ...this.fieldNodes(node.attrs['w:instr'] ?? '', inner.out)
          );
          break;
        }
        case 'w:bookmarkStart':
        case 'w:bookmarkEnd': {
          const boundary = this.readBookmark(node);
          if (boundary) this.target(state).push(boundary);
          break;
        }
        case 'w:commentRangeStart':
        case 'w:commentRangeEnd': {
          const id = int(node, 'w:id');
          if (id !== undefined) {
            this.target(state).push({
              kind:
                node.name === 'w:commentRangeStart'
                  ? 'commentRangeStart'
                  : 'commentRangeEnd',
              id,
            });
          }
          break;
        }
        case 'w:sdt':
          this.note('content-control');
          if (child(node, 'w:sdtContent')) {
            this.readInlineChildren(child(node, 'w:sdtContent')!, state);
          }
          break;
        case 'w:smartTag':
        case 'w:customXml':
          this.note('smart-tag');
          this.readInlineChildren(node, state);
          break;
        case 'w:dir':
        case 'w:bdo':
          this.readInlineChildren(node, state);
          break;
        case 'm:oMath':
          this.pushMath(node, state);
          break;
        case 'm:oMathPara':
          for (const math of elements(node, 'm:oMath'))
            this.pushMath(math, state);
          break;
        case 'mc:AlternateContent': {
          const chosen = child(node, 'mc:Fallback') ?? child(node, 'mc:Choice');
          if (chosen) this.readInlineChildren(chosen, state);
          break;
        }
        case 'w:pPr':
        case 'w:proofErr':
        case 'w:permStart':
        case 'w:permEnd':
        case 'w:moveFromRangeStart':
        case 'w:moveFromRangeEnd':
        case 'w:moveToRangeStart':
        case 'w:moveToRangeEnd':
          break;
        default:
          this.note('unknown-element', { detail: node.name });
      }
    }
  }

  private pushMath(element: XmlElement, state: InlineState): void {
    const latex = ommlToLatex(element).trim();
    this.note('equation');
    if (latex) this.target(state).push({ kind: 'math', latex });
  }

  private readRun(run: XmlElement, state: InlineState): void {
    const { formatting, styleId } = readRunProperties(
      child(run, 'w:rPr'),
      this.fonts
    );
    const style = styleId && this.styleIds.has(styleId) ? styleId : undefined;
    const text = (value: string): void => {
      if (!value) return;
      const out = this.target(state);
      const previous = out[out.length - 1];
      // One `w:r` can hold several `w:t`; they are one run of text.
      if (
        previous?.kind === 'text' &&
        previous.formatting === formatting &&
        previous.styleId === style
      ) {
        previous.text += value;
        return;
      }
      out.push({
        kind: 'text',
        text: value,
        ...(formatting ? { formatting } : {}),
        ...(style ? { styleId: style } : {}),
      });
    };

    for (const node of run.children) {
      if (!isElement(node)) continue;
      const field = state.fields[state.fields.length - 1];
      if (node.name === 'w:fldChar') {
        const type = node.attrs['w:fldCharType'];
        if (type === 'begin') {
          if (child(node, 'w:ffData')) this.note('form-field');
          state.fields.push({
            instruction: '',
            phase: 'instruction',
            result: [],
          });
        } else if (type === 'separate' && field) {
          field.phase = 'result';
        } else if (type === 'end' && field) {
          state.fields.pop();
          this.target(state).push(
            ...this.fieldNodes(field.instruction, field.result)
          );
        }
        continue;
      }
      if (node.name === 'w:instrText' || node.name === 'w:delInstrText') {
        if (field?.phase === 'instruction') field.instruction += textOf(node);
        continue;
      }
      // Whatever else sits between `begin` and `separate` is not content.
      if (field?.phase === 'instruction') continue;

      switch (node.name) {
        case 'w:t':
          if (!state.deleted) text(textOf(node));
          break;
        case 'w:delText':
          if (state.deleted) text(textOf(node));
          break;
        case 'w:tab':
          this.target(state).push({
            kind: 'tab',
            ...(formatting ? { formatting } : {}),
          });
          break;
        case 'w:br': {
          const type = node.attrs['w:type'];
          if (type === 'page') this.target(state).push({ kind: 'pageBreak' });
          else if (type === 'column') {
            this.target(state).push({ kind: 'columnBreak' });
          } else {
            const clear = node.attrs['w:clear'];
            this.target(state).push({
              kind: 'lineBreak',
              ...(clear === 'left' || clear === 'right' || clear === 'all'
                ? { clear }
                : {}),
            });
          }
          break;
        }
        case 'w:cr':
          this.target(state).push({ kind: 'lineBreak' });
          break;
        case 'w:noBreakHyphen':
          text('\u2011');
          break;
        case 'w:softHyphen':
          text('\u00AD');
          break;
        case 'w:sym': {
          const raw = node.attrs['w:char'] ?? '';
          const code = /^[0-9A-Fa-f]{1,8}$/.test(raw)
            ? Number.parseInt(raw, 16)
            : NaN;
          // Symbol fonts map their glyphs into the private use area.
          const point = code >= 0xf000 ? code - 0xf000 : code;
          const font = node.attrs['w:font'];
          if (
            point > 0 &&
            point <= 0x10ffff &&
            !(point >= 0xd800 && point <= 0xdfff)
          ) {
            this.note('symbol', { detail: font });
            text(String.fromCodePoint(point));
          } else if (raw) {
            this.note('symbol', {
              detail: [font, `unusable character code "${raw}": dropped`]
                .filter(Boolean)
                .join('; '),
            });
          }
          break;
        }
        case 'w:footnoteReference':
        case 'w:endnoteReference': {
          const id = int(node, 'w:id');
          if (id !== undefined) {
            this.target(state).push({
              kind: 'noteReference',
              noteKind:
                node.name === 'w:footnoteReference' ? 'footnote' : 'endnote',
              id,
            });
          }
          break;
        }
        case 'w:commentReference': {
          const id = int(node, 'w:id');
          if (id !== undefined) {
            this.target(state).push({ kind: 'commentReference', id });
          }
          break;
        }
        case 'w:drawing':
          this.pushDrawing(node, state);
          break;
        case 'w:pict':
        case 'w:object':
          this.pushVml(node, state);
          break;
        case 'mc:AlternateContent':
          this.pushAlternate(node, state);
          break;
        case 'w:rPr':
        case 'w:lastRenderedPageBreak':
        case 'w:footnoteRef':
        case 'w:endnoteRef':
        case 'w:annotationRef':
        case 'w:separator':
        case 'w:continuationSeparator':
          break;
        case 'w:pgNum':
          this.target(state).push({
            kind: 'field',
            instruction: 'PAGE',
            ...(formatting ? { formatting } : {}),
          });
          break;
        case 'w:ruby':
          text(
            descendants(node, 'w:rubyBase')
              .flatMap((base) => descendants(base, 'w:t'))
              .map(textOf)
              .join('')
          );
          break;
        default:
          this.note('unknown-element', { detail: node.name });
      }
    }
  }

  /** A finished field as IR nodes: a link, a field, or what it last showed. */
  private fieldNodes(
    instruction: string,
    result: DocxIrInline[]
  ): DocxIrInline[] {
    const trimmed = instruction.replace(/\s+/g, ' ').trim();
    const name = /^(\S+)/.exec(trimmed)?.[1]?.toUpperCase() ?? '';
    if (name === 'HYPERLINK') {
      const url = /^HYPERLINK\s+"([^"]*)"/i.exec(trimmed)?.[1];
      const anchor = /\\l\s+"([^"]*)"/.exec(trimmed)?.[1];
      if (url) {
        return [
          {
            kind: 'hyperlink',
            target: {
              kind: 'external',
              url: anchor ? `${url}#${anchor}` : url,
            },
            children: result,
          },
        ];
      }
      if (anchor) {
        return [
          {
            kind: 'hyperlink',
            target: { kind: 'bookmark', anchor },
            children: result,
          },
        ];
      }
      return result;
    }
    if (!trimmed) return result;
    if (
      name === 'FORMTEXT' ||
      name === 'FORMCHECKBOX' ||
      name === 'FORMDROPDOWN'
    ) {
      return result;
    }
    const cachedText = plainText(result);
    const first = firstFormatting(result);
    return [
      {
        kind: 'field',
        instruction: trimmed,
        ...(cachedText ? { cachedText } : {}),
        ...(first ? { formatting: first } : {}),
      },
    ];
  }

  /* ---------------------------------------------------------------- *
   * Drawings
   * ---------------------------------------------------------------- */

  private resource(partPath: string): string | undefined {
    const bytes = this.pkg.bytes(partPath);
    if (!bytes) return undefined;
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const known = this.resourceByHash.get(sha256);
    if (known) return known;
    const extension =
      /\.([A-Za-z0-9]+)$/.exec(partPath)?.[1]?.toLowerCase() ?? '';
    const id = `res${this.resources.length + 1}`;
    let intrinsic: { widthPx: number; heightPx: number } | undefined;
    try {
      const size = probe.sync(Buffer.from(bytes));
      if (size && size.width > 0 && size.height > 0) {
        intrinsic = { widthPx: size.width, heightPx: size.height };
      }
    } catch {
      // A format probe does not read: the bytes are still the resource.
    }
    this.resources.push({
      id,
      kind: 'image',
      mediaType: IMAGE_TYPES[extension] ?? 'application/octet-stream',
      bytes,
      byteLength: bytes.byteLength,
      sha256,
      ...(intrinsic ? { intrinsic } : {}),
    });
    this.resourceByHash.set(sha256, id);
    return id;
  }

  /** The resource a `a:blip` embeds, with an SVG's raster fallback linked. */
  private blipResource(blip: XmlElement | undefined): string | undefined {
    if (!blip) return undefined;
    const embed = this.pkg.rel(this.part, blip.attrs['r:embed']);
    if (!embed || embed.external) {
      if (blip.attrs['r:link'] || embed?.external) this.note('linked-image');
      return undefined;
    }
    const raster = this.resource(embed.target);
    const svgBlip = descendants(blip, 'asvg:svgBlip')[0];
    const svgRel = this.pkg.rel(this.part, svgBlip?.attrs['r:embed']);
    if (svgRel && !svgRel.external) {
      const vector = this.resource(svgRel.target);
      const entry = this.resources.find((resource) => resource.id === vector);
      if (entry && raster && vector !== raster) {
        entry.fallbackResourceId = raster;
        return vector;
      }
    }
    return raster;
  }

  private readFloating(anchor: XmlElement): DocxIrFloating {
    const position = (name: string) => {
      const element = child(anchor, name);
      if (!element) return undefined;
      const offset = Number(textOf(child(element, 'wp:posOffset')));
      const align = textOf(child(element, 'wp:align')).trim();
      return {
        ...(element.attrs.relativeFrom
          ? { relativeTo: element.attrs.relativeFrom }
          : {}),
        ...(align
          ? { align }
          : child(element, 'wp:posOffset') && Number.isFinite(offset)
            ? { offsetEmu: Math.round(offset) }
            : {}),
      };
    };
    const emu = (name: string): number | undefined => {
      const value = Number(anchor.attrs[name]);
      return anchor.attrs[name] !== undefined && Number.isFinite(value)
        ? Math.round(value)
        : undefined;
    };
    const flag = (name: string): boolean | undefined =>
      anchor.attrs[name] === undefined
        ? undefined
        : !['0', 'false'].includes(anchor.attrs[name]);

    const wraps: Array<[string, NonNullable<DocxIrFloating['wrap']>['type']]> =
      [
        ['wp:wrapNone', 'none'],
        ['wp:wrapSquare', 'square'],
        ['wp:wrapTight', 'tight'],
        ['wp:wrapThrough', 'tight'],
        ['wp:wrapTopAndBottom', 'topAndBottom'],
      ];
    let wrap: DocxIrFloating['wrap'];
    for (const [name, type] of wraps) {
      const element = child(anchor, name);
      if (!element) continue;
      const side = element.attrs.wrapText;
      wrap = {
        type,
        ...(side === 'bothSides' ||
        side === 'left' ||
        side === 'right' ||
        side === 'largest'
          ? { side }
          : {}),
      };
    }
    const horizontal = position('wp:positionH');
    const vertical = position('wp:positionV');
    const margins = {
      ...(emu('distT') ? { topEmu: emu('distT') } : {}),
      ...(emu('distB') ? { bottomEmu: emu('distB') } : {}),
      ...(emu('distL') ? { leftEmu: emu('distL') } : {}),
      ...(emu('distR') ? { rightEmu: emu('distR') } : {}),
    };
    return {
      ...(horizontal ? { horizontal } : {}),
      ...(vertical ? { vertical } : {}),
      ...(Object.keys(margins).length > 0 ? { margins } : {}),
      ...(wrap ? { wrap } : {}),
      zIndex: emu('relativeHeight') ?? 0,
      ...(flag('behindDoc') ? { behindDocument: true } : {}),
      ...(flag('allowOverlap') !== undefined
        ? { allowOverlap: flag('allowOverlap') }
        : {}),
      ...(flag('locked') ? { lockAnchor: true } : {}),
      ...(flag('layoutInCell') !== undefined
        ? { layoutInCell: flag('layoutInCell') }
        : {}),
    };
  }

  /** The paragraphs of a text box (`w:txbxContent`), wherever it sits. */
  private textBoxParagraphs(holder: XmlElement): DocxIrParagraph[] | undefined {
    const content = descendants(holder, 'w:txbxContent')[0];
    if (!content) return undefined;
    const where = this.where;
    const blocks = this.readBlocks(content);
    this.where = where;
    const out: DocxIrParagraph[] = [];
    const flatten = (list: DocxIrBlock[]): void => {
      for (const block of list) {
        if (block.kind === 'paragraph') out.push(block);
        else if (block.kind === 'table') {
          for (const row of block.rows) {
            for (const cell of row.cells) flatten(cell.children);
          }
        }
      }
    };
    flatten(blocks);
    return out;
  }

  /** Reads a `w:drawing`; true when it put something in the IR. */
  private pushDrawing(drawing: XmlElement, state: InlineState): boolean {
    const frame = child(drawing, 'wp:inline') ?? child(drawing, 'wp:anchor');
    if (!frame) return false;
    const extent = child(frame, 'wp:extent');
    const widthEmu = this.dimension(extent?.attrs.cx, 'wp:extent cx');
    const heightEmu = this.dimension(extent?.attrs.cy, 'wp:extent cy');
    const docPr = child(frame, 'wp:docPr');
    const altText = docPr?.attrs.descr || docPr?.attrs.title || undefined;
    const floating =
      frame.name === 'wp:anchor' ? this.readFloating(frame) : undefined;
    const data = descend(frame, 'a:graphic', 'a:graphicData');
    const out = this.target(state);

    const picture = child(data, 'pic:pic');
    if (picture) {
      const resourceId = this.blipResource(
        descend(picture, 'pic:blipFill', 'a:blip')
      );
      if (resourceId) {
        out.push({
          kind: 'image',
          resourceId,
          widthEmu,
          heightEmu,
          ...(altText ? { altText } : {}),
          ...(floating ? { floating } : {}),
        });
        return true;
      }
      return false;
    }

    const shape = child(data, 'wps:wsp');
    const paragraphs = shape ? this.textBoxParagraphs(shape) : undefined;
    if (shape && paragraphs) {
      const properties = child(shape, 'wps:spPr');
      const fill = hexColor(
        descend(properties, 'a:solidFill', 'a:srgbClr')?.attrs.val
      );
      const line = child(properties, 'a:ln');
      const lineColor = hexColor(
        descend(line, 'a:solidFill', 'a:srgbClr')?.attrs.val
      );
      const body = child(shape, 'wps:bodyPr');
      const inset = (name: string): number | undefined => {
        const value = Number(body?.attrs[name]);
        return body?.attrs[name] !== undefined && Number.isFinite(value)
          ? Math.round(value)
          : undefined;
      };
      const insets = {
        ...(inset('tIns') !== undefined ? { top: inset('tIns') } : {}),
        ...(inset('bIns') !== undefined ? { bottom: inset('bIns') } : {}),
        ...(inset('lIns') !== undefined ? { left: inset('lIns') } : {}),
        ...(inset('rIns') !== undefined ? { right: inset('rIns') } : {}),
      };
      const lineWidth = Number(line?.attrs.w);
      assignIds(paragraphs, 'shape', 'shape.children');
      out.push({
        kind: 'shape',
        widthPx: Math.round(widthEmu / EMU_PER_PIXEL),
        heightPx: Math.round(heightEmu / EMU_PER_PIXEL),
        children: paragraphs,
        ...(fill ? { fill } : {}),
        ...(lineColor && !child(line, 'a:noFill')
          ? {
              outline: {
                color: lineColor,
                ...(Number.isFinite(lineWidth) && line?.attrs.w !== undefined
                  ? { widthEmu: Math.round(lineWidth) }
                  : {}),
              },
            }
          : {}),
        ...(Object.keys(insets).length > 0 ? { insetsEmu: insets } : {}),
        ...(floating ? { floating } : {}),
      });
      return true;
    }

    const chartRel = this.pkg.rel(
      this.part,
      child(data, 'c:chart')?.attrs['r:id']
    );
    if (chartRel && !chartRel.external) {
      const root = this.pkg.xml(chartRel.target);
      const chart = root ? readChart(root, { widthEmu, heightEmu }) : undefined;
      if (chart) {
        out.push({
          ...chart,
          ...(altText ? { altText } : {}),
          ...(floating ? { floating } : {}),
        });
        return true;
      }
    }

    // Anything else is a drawn object the IR is not given: stand its own
    // picture in for it when the file carries one.
    const uri = data?.attrs.uri ?? '';
    const construct: ImportConstruct = uri.includes('/chart')
      ? 'chart'
      : uri.includes('/diagram')
        ? 'smartart'
        : uri.includes('wordprocessingGroup')
          ? 'drawing-group'
          : uri.includes('wordprocessingCanvas')
            ? 'drawing-canvas'
            : uri.includes('/ink')
              ? 'ink'
              : 'drawing-shape';
    const resourceId = this.blipResource(descendants(frame, 'a:blip')[0]);
    const outcome = this.note(construct, {
      fallbackAvailable: Boolean(resourceId),
    });
    if (outcome === 'rasterize' && resourceId) {
      out.push({
        kind: 'image',
        resourceId,
        widthEmu,
        heightEmu,
        ...(altText ? { altText } : {}),
        ...(floating ? { floating } : {}),
      });
      return true;
    }
    return false;
  }

  /**
   * A drawing dimension in EMU. Absent is 0, the IR's "no size given"; a
   * value that is not a number is read the same way, and recorded as lost.
   */
  private dimension(raw: string | number | undefined, what: string): number {
    if (raw === undefined || raw === '') return 0;
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      this.note('unknown-element', {
        detail: `malformed drawing size (${what} "${raw}"): ignored`,
      });
      return 0;
    }
    return Math.max(0, Math.round(value));
  }

  /** A length from a VML `style` attribute, in EMU. */
  private vmlLength(style: string, name: string): number | undefined {
    const match = new RegExp(
      `(?:^|;)\\s*${name}\\s*:\\s*([0-9.]+)(pt|in|cm|mm|px)?`
    ).exec(style);
    if (!match) return undefined;
    const value = Number(match[1]);
    const perUnit: Record<string, number> = {
      pt: EMU_PER_POINT,
      in: 914400,
      cm: 360000,
      mm: 36000,
      px: EMU_PER_PIXEL,
    };
    return Math.round(value * (perUnit[match[2] ?? 'px'] ?? EMU_PER_PIXEL));
  }

  private pushVml(holder: XmlElement, state: InlineState): void {
    const out = this.target(state);
    const shape =
      descendants(holder, 'v:shape')[0] ?? descendants(holder, 'v:rect')[0];
    const style = shape?.attrs.style ?? '';
    const widthEmu = this.dimension(
      this.vmlLength(style, 'width'),
      'VML width'
    );
    const heightEmu = this.dimension(
      this.vmlLength(style, 'height'),
      'VML height'
    );
    const data = descendants(holder, 'v:imagedata')[0];
    const rel = this.pkg.rel(this.part, data?.attrs['r:id']);
    const resourceId =
      rel && !rel.external ? this.resource(rel.target) : undefined;
    if (data && rel?.external) this.note('linked-image');

    const isObject =
      holder.name === 'w:object' ||
      descendants(holder, 'o:OLEObject').length > 0;
    if (isObject) {
      const outcome = this.note('ole-object', {
        fallbackAvailable: Boolean(resourceId),
      });
      if (outcome === 'rasterize' && resourceId) {
        out.push({ kind: 'image', resourceId, widthEmu, heightEmu });
      }
      return;
    }
    if (resourceId) {
      out.push({ kind: 'image', resourceId, widthEmu, heightEmu });
      return;
    }
    const paragraphs = this.textBoxParagraphs(holder);
    if (paragraphs) {
      this.note('vml-text-box');
      assignIds(paragraphs, 'shape', 'shape.children');
      out.push({
        kind: 'shape',
        widthPx: Math.round(widthEmu / EMU_PER_PIXEL),
        heightPx: Math.round(heightEmu / EMU_PER_PIXEL),
        children: paragraphs,
      });
      return;
    }
    const wordArt = descendants(holder, 'v:textpath').length > 0;
    this.note(wordArt ? 'wordart' : 'vml-shape', { fallbackAvailable: false });
  }

  /**
   * `mc:AlternateContent` in a run: the modern drawing when it is one the IR
   * holds, otherwise the legacy fallback Word wrote beside it.
   */
  private pushAlternate(node: XmlElement, state: InlineState): void {
    const choice = child(node, 'mc:Choice');
    const fallback = child(node, 'mc:Fallback');
    const drawing = choice ? child(choice, 'w:drawing') : undefined;
    const data = drawing ? descendants(drawing, 'a:graphicData')[0] : undefined;
    const understood =
      data &&
      (child(data, 'pic:pic') ||
        (child(data, 'wps:wsp') &&
          descendants(data, 'w:txbxContent').length > 0));
    const picture = fallback
      ? child(fallback, 'w:pict') ?? child(fallback, 'w:object')
      : undefined;
    const preview = picture && descendants(picture, 'v:imagedata').length > 0;
    if (drawing && understood) {
      const recorded = this.findings.list.length;
      if (this.pushDrawing(drawing, state)) return;
      // A picture with no usable image of its own: the legacy preview may
      // still carry one.
      if (preview && picture) {
        this.pushVml(picture, state);
      } else if (this.findings.list.length === recorded) {
        this.note('unsupported-image', {
          detail: 'the picture carries no embedded image',
        });
      }
      return;
    }
    if (preview && picture) {
      this.pushVml(picture, state);
      return;
    }
    if (drawing) this.pushDrawing(drawing, state);
    else if (picture) this.pushVml(picture, state);
  }

  /* ---------------------------------------------------------------- *
   * Tables
   * ---------------------------------------------------------------- */

  private readCellMargins(
    element: XmlElement | undefined
  ): DocxIrCellMargins | undefined {
    if (!element) return undefined;
    const margins: DocxIrCellMargins = {};
    const read = (names: string[]): number | undefined => {
      for (const name of names) {
        const value = int(child(element, name), 'w:w');
        if (value !== undefined) return Math.max(0, value);
      }
      return undefined;
    };
    const top = read(['w:top']);
    const bottom = read(['w:bottom']);
    const left = read(['w:left', 'w:start']);
    const right = read(['w:right', 'w:end']);
    if (top !== undefined) margins.topTwips = top;
    if (bottom !== undefined) margins.bottomTwips = bottom;
    if (left !== undefined) margins.leftTwips = left;
    if (right !== undefined) margins.rightTwips = right;
    return Object.keys(margins).length > 0 ? margins : undefined;
  }

  /**
   * The text formatting a table style gives its cells. In a table, Word puts
   * the table style's paragraph and run properties over the default
   * paragraph style's, under the paragraph's and run's own; a paragraph or a
   * run with a style of its own keeps that style's.
   */
  private withTableStyleText(
    rows: DocxIrTableRow[],
    style: ImportedTableStyle,
    look: TableLook
  ): DocxIrTableRow[] {
    const whole = style.conditionals?.wholeTable;
    const base: TableStyleLayer = {
      paragraph: mergeParagraphFormatting(
        style.paragraph ?? {},
        whole?.paragraph
      ),
      run: { ...style.run, ...whole?.run },
      ...(whole?.shading ?? style.shading
        ? { shading: whole?.shading ?? style.shading }
        : {}),
      ...(whole?.cellBorders ? { cellBorders: whole.cellBorders } : {}),
    };
    const layerOf = (row: number, column: number, columns: number) => {
      const types = new Set<string>();
      const header = look.firstRow && row === 0;
      const footer = look.lastRow && row === rows.length - 1 && rows.length > 1;
      if (!look.noHBand && !header && !footer) {
        const band = row - (look.firstRow ? 1 : 0);
        types.add(band % 2 === 0 ? 'band1Horz' : 'band2Horz');
      }
      const first = look.firstColumn && column === 0;
      const last = look.lastColumn && column === columns - 1 && columns > 1;
      if (!look.noVBand && !first && !last) {
        const band = column - (look.firstColumn ? 1 : 0);
        types.add(band % 2 === 0 ? 'band1Vert' : 'band2Vert');
      }
      if (first) types.add('firstCol');
      if (last) types.add('lastCol');
      if (header) types.add('firstRow');
      if (footer) types.add('lastRow');
      let layer: TableStyleLayer = base;
      for (const type of CONDITIONAL_ORDER) {
        const part = types.has(type) ? style.conditionals?.[type] : undefined;
        if (!part) continue;
        layer = {
          paragraph: mergeParagraphFormatting(
            layer.paragraph ?? {},
            part.paragraph
          ),
          run: { ...layer.run, ...part.run },
          ...(part.shading ?? layer.shading
            ? { shading: part.shading ?? layer.shading }
            : {}),
          ...(part.cellBorders || layer.cellBorders
            ? { cellBorders: { ...layer.cellBorders, ...part.cellBorders } }
            : {}),
        };
      }
      return layer;
    };
    const inline =
      (run: DocxIrRunFormatting) =>
      (node: DocxIrInline): DocxIrInline => {
        if (node.kind === 'text' && !node.styleId) {
          return { ...node, formatting: { ...run, ...node.formatting } };
        }
        const children = (node as { children?: DocxIrInline[] }).children;
        return Array.isArray(children)
          ? ({ ...node, children: children.map(inline(run)) } as DocxIrInline)
          : node;
      };
    const block =
      (layer: TableStyleLayer) =>
      (block: DocxIrBlock): DocxIrBlock => {
        if (block.kind !== 'paragraph') return block;
        // A table style sits under the paragraph's style: it gives what the
        // style chain leaves unsaid, and the paragraph's own formatting is
        // over both.
        const chain = this.paragraphStyleChain(
          block.styleId ?? this.defaultParagraphStyleId
        );
        const paragraph = unstated(layer.paragraph ?? {}, chain.paragraph);
        const run = Object.fromEntries(
          Object.entries(layer.run ?? {}).filter(([key]) => !(key in chain.run))
        ) as DocxIrRunFormatting;
        return {
          ...block,
          formatting: mergeParagraphFormatting(paragraph, block.formatting),
          ...(Object.keys(run).length > 0
            ? { markFormatting: { ...run, ...block.markFormatting } }
            : {}),
          children: block.children.map(inline(run)),
        };
      };
    return rows.map((row, r) => ({
      ...row,
      cells: row.cells.map((cell, c) => {
        const layer = layerOf(r, c, row.cells.length);
        return {
          ...cell,
          ...(!cell.shading && layer.shading ? { shading: layer.shading } : {}),
          // The cell's own sides win over the style's.
          ...(layer.cellBorders
            ? { borders: { ...layer.cellBorders, ...cell.borders } }
            : {}),
          children: cell.children.map(block(layer)),
        };
      }),
    }));
  }

  /** What a paragraph style and the styles it is based on state, merged. */
  private paragraphStyleChain(id: string | undefined): {
    paragraph: DocxIrParagraphFormatting;
    run: DocxIrRunFormatting;
  } {
    const chain: string[] = [];
    for (
      let at = id;
      at && !chain.includes(at);
      at = this.styleBasedOn.get(at)
    ) {
      chain.unshift(at);
    }
    let paragraph: DocxIrParagraphFormatting = {};
    let run: DocxIrRunFormatting = {};
    for (const style of chain) {
      const own = this.paragraphStyleOwn.get(style);
      if (!own) continue;
      paragraph = mergeParagraphFormatting(paragraph, own.paragraph);
      run = { ...run, ...own.run };
    }
    return { paragraph, run };
  }

  /**
   * Which conditional parts of its style a table turns on (`w:tblLook`),
   * from the attributes or from the older hex bitmask.
   */
  private tableLook(element: XmlElement | undefined): TableLook {
    const mask = parseInt(element?.attrs['w:val'] ?? '', 16);
    const flag = (name: string, bit: number, fallback: boolean): boolean => {
      const value = element?.attrs[`w:${name}`];
      if (value !== undefined) return ['1', 'true', 'on'].includes(value);
      return Number.isFinite(mask) ? (mask & bit) !== 0 : fallback;
    };
    return {
      firstRow: flag('firstRow', 0x0020, true),
      lastRow: flag('lastRow', 0x0040, false),
      firstColumn: flag('firstColumn', 0x0080, true),
      lastColumn: flag('lastColumn', 0x0100, false),
      noHBand: flag('noHBand', 0x0200, false),
      noVBand: flag('noVBand', 0x0400, true),
    };
  }

  /** A table style's own properties, with what it is based on underneath. */
  private resolveTableStyle(
    id: string | undefined
  ): ImportedTableStyle | undefined {
    const chain: ImportedTableStyle[] = [];
    const seen = new Set<string>();
    for (let at = id; at && !seen.has(at); ) {
      seen.add(at);
      const style = this.tableStyles.get(at);
      if (!style) break;
      chain.unshift(style);
      at = style.basedOn;
    }
    if (chain.length === 0) return undefined;
    return chain.reduce((merged, style) => ({
      ...merged,
      ...style,
      borders: { ...merged.borders, ...style.borders },
      paragraph: mergeParagraphFormatting(
        merged.paragraph ?? {},
        style.paragraph
      ),
      run: { ...merged.run, ...style.run },
      conditionals: Object.fromEntries(
        [
          ...new Set([
            ...Object.keys(merged.conditionals ?? {}),
            ...Object.keys(style.conditionals ?? {}),
          ]),
        ].map((type) => {
          const under = merged.conditionals?.[type] ?? {};
          const over = style.conditionals?.[type] ?? {};
          return [
            type,
            {
              paragraph: mergeParagraphFormatting(
                under.paragraph ?? {},
                over.paragraph
              ),
              run: { ...under.run, ...over.run },
              ...(over.shading ?? under.shading
                ? { shading: over.shading ?? under.shading }
                : {}),
              ...(over.cellBorders || under.cellBorders
                ? { cellBorders: { ...under.cellBorders, ...over.cellBorders } }
                : {}),
            },
          ];
        })
      ),
      conditional: merged.conditional || style.conditional,
    }));
  }

  private readTable(element: XmlElement): DocxIrTable {
    const tblPr = child(element, 'w:tblPr');
    const style = this.resolveTableStyle(val(child(tblPr, 'w:tblStyle')));
    const look = this.tableLook(child(tblPr, 'w:tblLook'));
    // Corner cells and the like are the parts not applied.
    if (
      style &&
      Object.keys(style.conditionals ?? {}).some(
        (type) =>
          !(CONDITIONAL_ORDER as readonly string[]).includes(type) &&
          type !== 'wholeTable'
      )
    ) {
      this.note('table-style');
    }

    const grid = elements(
      child(element, 'w:tblGrid') ?? emptyElement,
      'w:gridCol'
    ).map((column) => Math.max(0, int(column, 'w:w') ?? 0));
    const tblW = child(tblPr, 'w:tblW');
    const widthType = tblW?.attrs['w:type'];
    const rawWidth = tblW?.attrs['w:w']?.trim() ?? '';
    // A percentage is in fiftieths of a percent, unless written with a `%`.
    const widthValue = /%$/.test(rawWidth)
      ? widthType === 'pct'
        ? Number(rawWidth.slice(0, -1)) * 50
        : 0
      : int(tblW, 'w:w') ?? 0;
    const width: DocxIrTable['width'] =
      widthType === 'dxa' && widthValue > 0
        ? { kind: 'twips', value: widthValue }
        : widthType === 'pct' && widthValue > 0
          ? { kind: 'percent', value: widthValue / 50 }
          : { kind: 'auto' };

    const ownBorders = readBorders(child(tblPr, 'w:tblBorders'), () =>
      this.note('art-border')
    );
    const borders =
      style?.borders || ownBorders
        ? { ...style?.borders, ...ownBorders }
        : undefined;
    const margins =
      this.readCellMargins(child(tblPr, 'w:tblCellMar')) ?? style?.cellMargins;
    const alignment = val(child(tblPr, 'w:jc'));
    const position = child(tblPr, 'w:tblpPr');

    // Rows may sit inside a row-level content control or custom XML wrapper;
    // the wrapper is dropped, as it is around blocks, and the rows kept.
    const rowElements: XmlElement[] = [];
    const collectRows = (parent: XmlElement): void => {
      for (const node of elements(parent)) {
        if (node.name === 'w:tr') rowElements.push(node);
        else if (node.name === 'w:sdt') {
          this.note('content-control');
          const content = child(node, 'w:sdtContent');
          if (content) collectRows(content);
        } else if (node.name === 'w:customXml') {
          this.note('smart-tag');
          collectRows(node);
        }
      }
    };
    collectRows(element);

    const rows: DocxIrTableRow[] = [];
    for (const tr of rowElements) {
      const trPr = child(tr, 'w:trPr');
      const height = child(trPr, 'w:trHeight');
      const heightValue = int(height, 'w:val');
      const rule = height?.attrs['w:hRule'];
      const inserted = child(trPr, 'w:ins');
      const deleted = child(trPr, 'w:del');
      const cells: DocxIrTableCell[] = [];
      const visit = (parent: XmlElement): void => {
        for (const node of elements(parent)) {
          if (node.name === 'w:tc') cells.push(this.readCell(node));
          else if (node.name === 'w:sdt' && child(node, 'w:sdtContent')) {
            visit(child(node, 'w:sdtContent')!);
          } else if (node.name === 'w:customXml') visit(node);
        }
      };
      visit(tr);
      rows.push({
        cells,
        ...(heightValue !== undefined && heightValue > 0
          ? { heightTwips: heightValue }
          : {}),
        ...(rule === 'exact' || rule === 'atLeast' || rule === 'auto'
          ? { heightRule: rule }
          : {}),
        ...(toggle(child(trPr, 'w:tblHeader')) ? { isHeader: true } : {}),
        ...(toggle(child(trPr, 'w:cantSplit')) ? { cantSplit: true } : {}),
        ...(inserted || deleted
          ? {
              revision: {
                type: inserted ? ('insert' as const) : ('delete' as const),
                ...this.revisionAttributes((inserted ?? deleted)!),
              },
            }
          : {}),
      });
    }

    const floating = position
      ? {
          ...(position.attrs['w:horzAnchor']
            ? { horizontalAnchor: position.attrs['w:horzAnchor'] }
            : {}),
          ...(position.attrs['w:vertAnchor']
            ? { verticalAnchor: position.attrs['w:vertAnchor'] }
            : {}),
          ...(int(position, 'w:tblpX') !== undefined
            ? { absoluteHorizontalPositionTwips: int(position, 'w:tblpX') }
            : {}),
          ...(int(position, 'w:tblpY') !== undefined
            ? { absoluteVerticalPositionTwips: int(position, 'w:tblpY') }
            : {}),
          ...(position.attrs['w:tblpXSpec']
            ? { relativeHorizontalPosition: position.attrs['w:tblpXSpec'] }
            : {}),
          ...(position.attrs['w:tblpYSpec']
            ? { relativeVerticalPosition: position.attrs['w:tblpYSpec'] }
            : {}),
          ...(int(position, 'w:topFromText') !== undefined
            ? { topFromTextTwips: int(position, 'w:topFromText') }
            : {}),
          ...(int(position, 'w:bottomFromText') !== undefined
            ? { bottomFromTextTwips: int(position, 'w:bottomFromText') }
            : {}),
          ...(int(position, 'w:leftFromText') !== undefined
            ? { leftFromTextTwips: int(position, 'w:leftFromText') }
            : {}),
          ...(int(position, 'w:rightFromText') !== undefined
            ? { rightFromTextTwips: int(position, 'w:rightFromText') }
            : {}),
          ...(val(child(tblPr, 'w:tblOverlap')) === 'never'
            ? { overlap: 'never' as const }
            : {}),
        }
      : undefined;

    return {
      kind: 'table',
      id: '',
      path: '',
      rows: style ? this.withTableStyleText(rows, style, look) : rows,
      columnGrid: { unit: 'twips', values: grid },
      width,
      layout:
        (child(tblPr, 'w:tblLayout')?.attrs['w:type'] ??
          val(child(tblPr, 'w:tblLayout'))) === 'fixed'
          ? 'fixed'
          : 'autofit',
      ...(borders && Object.keys(borders).length > 0 ? { borders } : {}),
      ...(alignment === 'center' ||
      alignment === 'right' ||
      alignment === 'left'
        ? { alignment }
        : {}),
      ...(margins ? { cellMargins: margins } : {}),
      ...(floating ? { floating } : {}),
    };
  }

  private readCell(tc: XmlElement): DocxIrTableCell {
    const tcPr = child(tc, 'w:tcPr');
    const span = int(child(tcPr, 'w:gridSpan'), 'w:val');
    const merge = child(tcPr, 'w:vMerge');
    const width = child(tcPr, 'w:tcW');
    const vertical = val(child(tcPr, 'w:vAlign'));
    const borders = readBorders(child(tcPr, 'w:tcBorders'), () =>
      this.note('art-border')
    );
    const shading = readShading(child(tcPr, 'w:shd'));
    const margins = this.readCellMargins(child(tcPr, 'w:tcMar'));
    const direction = val(child(tcPr, 'w:textDirection'));
    const where = this.where;
    const children = this.readBlocks(tc);
    this.where = where;
    return {
      children,
      ...(span !== undefined && span > 1 ? { columnSpan: span } : {}),
      ...(merge
        ? {
            rowSpan:
              val(merge) === 'restart'
                ? ('restart' as const)
                : ('continue' as const),
          }
        : {}),
      ...(width?.attrs['w:type'] === 'dxa' && (int(width, 'w:w') ?? 0) > 0
        ? { widthTwips: int(width, 'w:w') }
        : {}),
      ...(vertical === 'top' || vertical === 'center' || vertical === 'bottom'
        ? { verticalAlign: vertical }
        : {}),
      ...(borders ? { borders } : {}),
      ...(shading ? { shading } : {}),
      ...(margins ? { margins } : {}),
      ...(direction ? { textDirection: direction } : {}),
    };
  }
}

const emptyElement: XmlElement = { name: '', attrs: {}, children: [] };

/** The visible text of inline nodes, fields and links included. */
export function plainText(nodes: readonly DocxIrInline[]): string {
  let out = '';
  for (const node of nodes) {
    switch (node.kind) {
      case 'text':
        out += node.text;
        break;
      case 'tab':
        out += '\t';
        break;
      case 'lineBreak':
        out += '\n';
        break;
      case 'hyperlink':
        out += plainText(node.children);
        break;
      case 'revision':
        if (node.type === 'insert') out += plainText(node.children);
        break;
      case 'field':
        out += node.cachedText ?? '';
        break;
      default:
        break;
    }
  }
  return out;
}

function firstFormatting(
  nodes: readonly DocxIrInline[]
): DocxIrRunFormatting | undefined {
  for (const node of nodes) {
    if (node.kind === 'text' && node.formatting) return node.formatting;
    if (node.kind === 'hyperlink') {
      const inner = firstFormatting(node.children);
      if (inner) return inner;
    }
  }
  return undefined;
}

/**
 * Give every block its position-derived id and path, as the compiler does:
 * `s0.b3`, `s0.b3.r1.c0.b0`.
 */
function assignIds(blocks: DocxIrBlock[], id: string, path: string): void {
  blocks.forEach((block, index) => {
    block.id = `${id}.b${index}`;
    block.path = `${path}[${index}]`;
    if (block.kind !== 'table') return;
    block.rows.forEach((row, r) => {
      row.cells.forEach((cell, c) => {
        assignIds(
          cell.children,
          `${block.id}.r${r}.c${c}`,
          `${block.path}.rows[${r}].cells[${c}].children`
        );
      });
    });
  });
}

/** Elements in a tree, the root included. */
function countElements(root: XmlElement): number {
  let count = 0;
  const stack: XmlElement[] = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    count += 1;
    for (const item of node.children) {
      if (typeof item !== 'string') stack.push(item);
    }
  }
  return count;
}

/**
 * Read a `.docx` into DocxIR.
 *
 * Throws `DocxImportError` for a file the importer refuses outright: not a
 * package, too large, macro-enabled or malformed. Everything else is
 * imported, with a finding for each construct that could not be kept as is.
 */
export function parseDocx(
  bytes: Uint8Array,
  options: ParseDocxOptions = {}
): ParsedDocx {
  const pkg = new DocxPackage(bytes, {
    ...DEFAULT_IMPORT_LIMITS,
    ...options.limits,
    xml: { ...DEFAULT_IMPORT_LIMITS.xml, ...options.limits?.xml },
  });
  const parser = new Parser(pkg, {
    ...DEFAULT_EMBEDDED_FONT_LIMITS,
    ...options.fontLimits,
  });
  const ir = parser.parse();
  return {
    ir,
    findings: parser.findings.list,
    ...(parser.defaultParagraphStyleId
      ? { defaultParagraphStyleId: parser.defaultParagraphStyleId }
      : {}),
    ...(parser.embeddedFonts?.registry.length
      ? { embeddedFonts: parser.embeddedFonts }
      : {}),
  };
}

/**
 * Word's compatibility mode. A file that does not state one was written for
 * Word 2007, and Word opens it in that mode; a mode between the ones the
 * generator writes takes the older one, which lays out the same.
 */
function compatibilityMode(settings: XmlElement | undefined): number {
  const stated = elements(
    child(settings, 'w:compat') ?? emptyElement,
    'w:compatSetting'
  ).find((setting) => setting.attrs['w:name'] === 'compatibilityMode')?.attrs[
    'w:val'
  ];
  const mode = Number(stated);
  if (!Number.isFinite(mode) || mode <= 0) return 12;
  return [15, 14, 12, 11].find((known) => mode >= known) ?? 11;
}

/**
 * The part of `layer` that `stated` leaves unsaid: spacing and indent side by
 * side, everything else key by key.
 */
function unstated(
  layer: DocxIrParagraphFormatting,
  stated: DocxIrParagraphFormatting
): DocxIrParagraphFormatting {
  const out: DocxIrParagraphFormatting = {};
  for (const [key, value] of Object.entries(layer) as Array<
    [keyof DocxIrParagraphFormatting, unknown]
  >) {
    if (key === 'spacing' || key === 'indent') {
      const own = (stated[key] ?? {}) as Record<string, unknown>;
      const sides = Object.fromEntries(
        Object.entries(value as Record<string, unknown>).filter(([side]) =>
          side === 'lineRule' ? !('lineTwips' in own) : !(side in own)
        )
      );
      if (Object.keys(sides).length > 0)
        (out as Record<string, unknown>)[key] = sides;
    } else if (!(key in stated)) {
      (out as Record<string, unknown>)[key] = value;
    }
  }
  return out;
}
