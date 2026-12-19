/**
 * The fonts a Word document carries inside itself.
 *
 * Word's "Embed fonts in the file" writes each face of a family as an
 * obfuscated part (`word/fonts/font<N>.odttf`), referenced from the font
 * table by `w:embedRegular`, `w:embedBold`, `w:embedItalic` and
 * `w:embedBoldItalic`, each with the GUID that undoes the obfuscation. A
 * document laid out in such a face measures differently in any other, so the
 * import carries the faces over: one `fontRegistry` entry per family, a `data`
 * source per face, and `embedFonts` on the document so generation writes them
 * back into the file.
 *
 * The file is untrusted. Only a face that de-obfuscates to a TrueType or
 * OpenType font is kept, within a cap on its size, on the number of faces and
 * on their total; anything else becomes a finding. Office's own fonts
 * (`SAFE_FONTS`) are left out: generation never embeds them, and every reader
 * has them.
 */

import {
  isSafeFont,
  type FontRegistryEntry,
  type FontSource,
} from '@json-to-office/shared';
import { xorFontKey } from '../utils/packageDocument';
import type { DocxPackage } from './package';
import { child, elements, type XmlElement } from './xml';

/** Caps on what the importer carries over, beside the package limits. */
export interface EmbeddedFontLimits {
  /** Most faces carried over. */
  maxFaces: number;
  /**
   * Largest face, in bytes: the most a `data` font source decodes, so a
   * larger one would be refused at generation anyway.
   */
  maxFaceBytes: number;
  /** Largest total of every face carried over, in bytes. */
  maxTotalBytes: number;
}

export const DEFAULT_EMBEDDED_FONT_LIMITS: EmbeddedFontLimits = {
  maxFaces: 16,
  maxFaceBytes: 5 * 1024 * 1024,
  maxTotalBytes: 24 * 1024 * 1024,
};

/** The four faces a font-table entry can embed, and where each sits. */
const SLOTS = [
  ['w:embedRegular', 400, false],
  ['w:embedBold', 700, false],
  ['w:embedItalic', 400, true],
  ['w:embedBoldItalic', 700, true],
] as const;

/** `w:family`, as the registry's broad category. */
const CATEGORY: Record<string, FontRegistryEntry['category']> = {
  roman: 'serif',
  swiss: 'sans',
  modern: 'mono',
  script: 'handwriting',
  decorative: 'display',
};

export interface EmbeddedFonts {
  /** One entry per family with at least one face carried over. */
  registry: FontRegistryEntry[];
  /** Whether the document asked for its fonts to be embedded (`w:embedTrueTypeFonts`). */
  embed: boolean;
  /** Faces that were not carried over, each with why. */
  skipped: Array<{ family: string; face: string; reason: string }>;
}

/** The sfnt version tag: TrueType (`00010000`, `true`) or CFF OpenType (`OTTO`). */
function sfntFormat(bytes: Buffer): 'ttf' | 'otf' | undefined {
  if (bytes.length < 12) return undefined;
  const tag = bytes.readUInt32BE(0);
  let format: 'ttf' | 'otf';
  if (tag === 0x00010000 || tag === 0x74727565) format = 'ttf';
  else if (tag === 0x4f54544f) format = 'otf';
  else return undefined;
  // The table directory has to fit in the file, and every table in it.
  const tables = bytes.readUInt16BE(4);
  if (tables === 0 || tables > 64 || 12 + tables * 16 > bytes.length) {
    return undefined;
  }
  for (let i = 0; i < tables; i++) {
    const record = 12 + i * 16;
    const offset = bytes.readUInt32BE(record + 8);
    const length = bytes.readUInt32BE(record + 12);
    if (offset + length > bytes.length) return undefined;
  }
  return format;
}

/** `{32BF390E-7CEF-5249-83A4-7D53EBF421C2}` → the bare GUID, if it is one. */
function fontKey(value: string | undefined): string | undefined {
  const match =
    /^\{?([0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12})\}?$/.exec(
      value?.trim() ?? ''
    );
  return match?.[1];
}

const FACE_NAMES: Record<string, string> = {
  'w:embedRegular': 'regular',
  'w:embedBold': 'bold',
  'w:embedItalic': 'italic',
  'w:embedBoldItalic': 'bold italic',
};

/**
 * Read the embedded faces of the font table at `fontTablePath`.
 *
 * `settings` is the settings part, for `w:embedTrueTypeFonts`. A package
 * without a font table, or whose font table embeds nothing, gives an empty
 * registry.
 */
export function readEmbeddedFonts(
  pkg: DocxPackage,
  fontTablePath: string | undefined,
  settings: XmlElement | undefined,
  limits: EmbeddedFontLimits = DEFAULT_EMBEDDED_FONT_LIMITS
): EmbeddedFonts {
  const embedFlag = child(settings, 'w:embedTrueTypeFonts');
  const embed =
    embedFlag !== undefined &&
    !/^(0|false|off)$/i.test(embedFlag.attrs['w:val'] ?? '');
  const out: EmbeddedFonts = { registry: [], embed, skipped: [] };
  const table = fontTablePath ? pkg.xml(fontTablePath) : undefined;
  if (!table || !fontTablePath) return out;

  let faces = 0;
  let total = 0;
  const seen = new Set<string>();
  for (const font of elements(table, 'w:font')) {
    const family = font.attrs['w:name']?.trim();
    if (!family || isSafeFont(family) || seen.has(family.toLowerCase())) {
      continue;
    }
    const sources: FontSource[] = [];
    for (const [slot, weight, italic] of SLOTS) {
      const element = child(font, slot);
      if (!element) continue;
      const face = FACE_NAMES[slot];
      const skip = (reason: string): void => {
        out.skipped.push({ family, face, reason });
      };
      const rel = pkg.rel(fontTablePath, element.attrs['r:id']);
      if (!rel || rel.external || !pkg.has(rel.target)) {
        skip('its font part is missing');
        continue;
      }
      const key = fontKey(element.attrs['w:fontKey']);
      const stored = pkg.bytes(rel.target);
      // Word writes an empty part for a face it chose not to embed.
      if (!stored || stored.byteLength === 0) continue;
      if (stored.byteLength > limits.maxFaceBytes) {
        skip(
          `it is ${stored.byteLength} bytes; the importer carries at most ${limits.maxFaceBytes} per face`
        );
        continue;
      }
      if (faces >= limits.maxFaces) {
        skip(`the importer carries at most ${limits.maxFaces} faces`);
        continue;
      }
      if (total + stored.byteLength > limits.maxTotalBytes) {
        skip(
          `the importer carries at most ${limits.maxTotalBytes} bytes of fonts`
        );
        continue;
      }
      const raw = Buffer.from(stored);
      const bytes = key ? xorFontKey(raw, key) : raw;
      const format = sfntFormat(bytes);
      if (!format) {
        skip('it is not a TrueType or OpenType font');
        continue;
      }
      faces += 1;
      total += bytes.byteLength;
      sources.push({
        kind: 'data',
        data: `data:font/${format};base64,${bytes.toString('base64')}`,
        weight,
        italic,
      });
    }
    if (sources.length === 0) continue;
    seen.add(family.toLowerCase());
    const category = CATEGORY[child(font, 'w:family')?.attrs['w:val'] ?? ''];
    out.registry.push({
      id: family,
      family,
      ...(category ? { category } : {}),
      sources,
    });
  }
  return out;
}
