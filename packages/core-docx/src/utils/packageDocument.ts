import AdmZip from 'adm-zip';
import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { normalizeTextCase } from './normalizeTextCase';

export interface DocumentPackageOptions {
  /** Normalize volatile OOXML metadata and ZIP timestamps. Defaults to true. */
  deterministic?: boolean;
  /** Timestamp used for generated metadata. Defaults to a stable epoch. */
  generatedAt?: string | Date;
}

/** Stable, valid OOXML/ZIP timestamp used when no build timestamp is supplied. */
export const DEFAULT_GENERATION_DATE = new Date('2000-01-01T00:00:00.000Z');

export function resolveGenerationDate(options?: DocumentPackageOptions): Date {
  if (options?.generatedAt !== undefined) {
    const date = new Date(options.generatedAt);
    if (Number.isNaN(date.getTime())) {
      throw new RangeError('generatedAt must be a valid date');
    }
    if (date.getUTCFullYear() < 1980) {
      throw new RangeError(
        'generatedAt must be on or after 1980-01-01 for ZIP compatibility'
      );
    }
    return date;
  }

  return options?.deterministic === false
    ? new Date()
    : new Date(DEFAULT_GENERATION_DATE);
}

/** Encode a UTC instant into the packed MS-DOS date/time field ZIP headers use. */
export function toDosTime(date: Date): number {
  const dosDate =
    (((date.getUTCFullYear() - 1980) & 0x7f) << 9) |
    ((date.getUTCMonth() + 1) << 5) |
    date.getUTCDate();
  const dosTime =
    (date.getUTCHours() << 11) |
    (date.getUTCMinutes() << 5) |
    (date.getUTCSeconds() >> 1);
  return ((dosDate << 16) | dosTime) >>> 0;
}

/**
 * A relationship id that is stable across runs.
 *
 * docx.js numbers most relationships `rId1`, `rId2`, … but mints ids for
 * external hyperlinks from `Math.random`, so any document containing a link
 * produced different bytes on every render. Canonicalizing them here is
 * generic package finalization — it is a property of an OOXML package, not of
 * any one backend — and it is what makes a hyperlink-bearing document
 * reproducible at all.
 */
const STABLE_RELATIONSHIP_ID = /^rId\d+$/;

/**
 * Rewrite volatile relationship ids to a stable sequence.
 *
 * Ids are renumbered per part, continuing past the highest number that part
 * already uses so nothing can collide with an id docx.js allocated. Order
 * follows first appearance in the owning part, which depends only on document
 * content — not on allocation order, and not on a clock.
 */
function canonicalizeRelationshipIds(zip: AdmZip): void {
  // Two phases. Updating entries while walking `getEntries()` rebuilds
  // adm-zip's internal list, after which a `getEntry` lookup for the owning
  // part can miss — which renamed the relationship without renaming the
  // reference to it. Collect first, then apply.
  const relsNames = zip
    .getEntries()
    .map((entry) => entry.entryName)
    .filter((name) => /^(.*\/)?_rels\/(.+)\.rels$/.test(name));

  const updates: Array<{ name: string; xml: string }> = [];

  for (const relsName of relsNames) {
    const match = /^(.*\/)?_rels\/(.+)\.rels$/.exec(relsName);
    if (!match) continue;

    const relsEntry = zip.getEntry(relsName);
    if (!relsEntry) continue;
    const relsXml = relsEntry.getData().toString('utf8');

    const ids = [...relsXml.matchAll(/\bId="([^"]+)"/g)].map((m) => m[1]);
    const unstable = ids.filter((id) => !STABLE_RELATIONSHIP_ID.test(id));
    if (unstable.length === 0) continue;

    const partName = `${match[1] ?? ''}${match[2]}`;
    const partEntry = zip.getEntry(partName);
    const partXml = partEntry?.getData().toString('utf8') ?? '';

    // First appearance in the part decides the order; anything the part never
    // references keeps its position from the relationships file.
    const ordered = [...unstable].sort((a, b) => {
      const ia = partXml.indexOf(`"${a}"`);
      const ib = partXml.indexOf(`"${b}"`);
      if (ia === ib) return unstable.indexOf(a) - unstable.indexOf(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });

    const highest = ids.reduce((max, id) => {
      const numeric = /^rId(\d+)$/.exec(id);
      return numeric ? Math.max(max, Number(numeric[1])) : max;
    }, 0);

    const rename = new Map(
      ordered.map((id, index) => [id, `rId${highest + 1 + index}`])
    );

    // One pass over attribute values, so a freshly assigned id can never be
    // rewritten again by a later entry in the map. Anchored to `name="value"`
    // rather than to any pair of quotes: an empty value such as the
    // `name=""` docx.js writes on every drawing's `wp:docPr` used to shift the
    // pairing by one quote, after which the rest of the part was read between
    // the values — the relationship was renamed and the reference to it was
    // not, so a link after an image pointed at nothing.
    const rewrite = (xml: string): string =>
      xml.replace(
        /(\s[\w:.-]+=)"([^"]*)"/g,
        (whole, prefix: string, value: string) => {
          const replacement = rename.get(value);
          return replacement === undefined
            ? whole
            : `${prefix}"${replacement}"`;
        }
      );

    updates.push({ name: relsName, xml: rewrite(relsXml) });
    if (partEntry) {
      updates.push({ name: partName, xml: rewrite(partXml) });
    }
  }

  for (const update of updates) {
    const entry = zip.getEntry(update.name);
    if (entry) zip.updateFile(entry, Buffer.from(update.xml, 'utf8'));
  }
}

/** The `w:embedRegular` / `Bold` / `Italic` / `BoldItalic` of a font-table entry. */
const FONT_EMBED = /<w:embed(?:Regular|Bold|Italic|BoldItalic)\b[^>]*>/g;

/**
 * ECMA-376 font obfuscation: the first 32 bytes of the file XORed with the
 * key's 16 bytes in reverse order, cycled. XOR is its own inverse, so the one
 * function both hides a font and recovers it — the same transform docx.js
 * applies (`obfuscate` in docx 9.10).
 */
export function xorFontKey(bytes: Buffer, guid: string): Buffer {
  const key = Buffer.from(guid.replace(/-/g, ''), 'hex').reverse();
  const out = Buffer.from(bytes);
  for (let i = 0; i < Math.min(32, out.length); i++) out[i] ^= key[i % 16];
  return out;
}

/**
 * Give every embedded font a key derived from its own bytes.
 *
 * docx.js mints a random GUID per face and gives `FontOptions` no way to pass
 * one in, so a document that embeds fonts differed on every render — in the
 * first 32 bytes of each `word/fonts/font<N>.odttf` and in each `w:fontKey`.
 * Re-keying with the leading 16 bytes of the de-obfuscated file's SHA-256
 * makes both a pure function of the font, which is all the key has to be: a
 * reader only ever uses it to undo the XOR on the part it is paired with.
 *
 * A package without embedded fonts is returned untouched, without a part
 * being rewritten, so every other document costs one lookup.
 */
function canonicalizeEmbeddedFontKeys(zip: AdmZip): void {
  const table = zip.getEntry('word/fontTable.xml');
  if (!table) return;
  const xml = table.getData().toString('utf8');
  const embeds = [...xml.matchAll(FONT_EMBED)].flatMap(([element]) => {
    const id = /\br:id="([^"]+)"/.exec(element)?.[1];
    const key = /\bw:fontKey="\{([0-9A-Fa-f-]{36})\}"/.exec(element)?.[1];
    return id && key ? [{ id, key }] : [];
  });
  if (embeds.length === 0) return;

  const rels =
    zip.getEntry('word/_rels/fontTable.xml.rels')?.getData().toString('utf8') ??
    '';
  const targets = new Map<string, string>();
  for (const [relationship] of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(relationship)?.[1];
    const target = /\bTarget="([^"]+)"/.exec(relationship)?.[1];
    if (id && target) targets.set(id, target);
  }

  // Collect, then write: the same two-phase rule as the passes above.
  const rekey = new Map<string, string>();
  const parts: Array<{ name: string; data: Buffer }> = [];
  for (const { id, key } of embeds) {
    const target = targets.get(id);
    if (!target) continue;
    const name = target.startsWith('/')
      ? target.slice(1)
      : posix.normalize(posix.join('word', target));
    const part = zip.getEntry(name);
    if (!part) continue;
    const font = xorFontKey(part.getData(), key);
    const hex = createHash('sha256')
      .update(font)
      .digest('hex')
      .slice(0, 32)
      .toUpperCase();
    const fresh = [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20),
    ].join('-');
    rekey.set(key.toUpperCase(), fresh);
    parts.push({ name, data: xorFontKey(font, fresh) });
  }
  if (rekey.size === 0) return;

  for (const { name, data } of parts) {
    const entry = zip.getEntry(name);
    if (entry) zip.updateFile(entry, data);
  }
  const fontTable = zip.getEntry('word/fontTable.xml');
  if (!fontTable) return;
  zip.updateFile(
    fontTable,
    Buffer.from(
      xml.replace(
        /\bw:fontKey="\{([0-9A-Fa-f-]{36})\}"/g,
        (whole, key: string) => {
          const fresh = rekey.get(key.toUpperCase());
          return fresh ? `w:fontKey="{${fresh}}"` : whole;
        }
      ),
      'utf8'
    )
  );
}

/** A signature line's picture frame, as docx.js names it, up to its line. */
const SIGNATURE_LINE =
  /(<v:shape\b[^>]*?\bid=")SignatureLine[^"]*("[^>]*>(?:(?!<\/v:shape>)[\s\S])*?<o:signatureline\b)([^>]*)>/g;

/**
 * Give every signature line an id derived from where it stands.
 *
 * docx.js mints two random values per line and takes neither as an option: the
 * id of the VML shape that frames it, and the GUID Word files a signature
 * under (`o:signatureline/@id`). A document with a line to sign therefore
 * differed on every render. Both only have to be unique within the document,
 * so the shape is numbered and the GUID is the leading 16 bytes of a SHA-256
 * over the part, the line's position in it and its setup — the same line in
 * the same place gets the same id, and two lines never share one.
 *
 * The lines are numbered across the package in part-name order, so a line in
 * a header cannot take the number of one in the body.
 */
function canonicalizeSignatureLines(zip: AdmZip): void {
  // Names first, then lookups: the same two-phase rule as the passes above.
  const names = zip
    .getEntries()
    .map((entry) => entry.entryName)
    .filter((name) => /^word\/[^/]+\.xml$/.test(name))
    .sort();

  let count = 0;
  const updates: Array<{ name: string; xml: string }> = [];
  for (const name of names) {
    const entry = zip.getEntry(name);
    if (!entry) continue;
    const xml = entry.getData().toString('utf8');
    if (!xml.includes('<o:signatureline')) continue;

    let inPart = 0;
    const rewritten = xml.replace(
      SIGNATURE_LINE,
      (whole, open: string, between: string, attributes: string) => {
        if (!/\bid="\{[0-9A-Fa-f-]{36}\}"/.test(attributes)) return whole;
        count += 1;
        inPart += 1;
        const setup = attributes.replace(/\s*\bid="\{[^"]*\}"/, '');
        const hex = createHash('sha256')
          .update(`${name}\n${inPart}\n${setup}`)
          .digest('hex')
          .slice(0, 32)
          .toUpperCase();
        const guid = [
          hex.slice(0, 8),
          hex.slice(8, 12),
          hex.slice(12, 16),
          hex.slice(16, 20),
          hex.slice(20),
        ].join('-');
        return (
          `${open}SignatureLine${count}${between}` +
          attributes.replace(/\bid="\{[^"]*\}"/, `id="{${guid}}"`) +
          '>'
        );
      }
    );
    if (rewritten !== xml) updates.push({ name, xml: rewritten });
  }

  for (const update of updates) {
    const entry = zip.getEntry(update.name);
    if (entry) zip.updateFile(entry, Buffer.from(update.xml, 'utf8'));
  }
}

/** The `docProps/core.xml` creation and modification timestamps. */
const CORE_TIMESTAMP =
  /(<dcterms:(?:created|modified)\b[^>]*>)[^<]*(<\/dcterms:(?:created|modified)>)/g;

/** A part that is itself an Office package: a workbook, a document, a deck. */
const EMBEDDED_OFFICE_PACKAGE = /\.(?:docx|pptx|xlsx|xlsm)$/i;

/**
 * How deep the walk goes. A chart's workbook is depth 1; nothing this pipeline
 * writes nests further, and the bound keeps a hostile package from recursing
 * without end.
 */
const MAX_EMBEDDED_DEPTH = 3;

/**
 * Pin the timestamps inside every Office package embedded in this one.
 *
 * A package that carries another — a native chart's workbook above all — is
 * only as reproducible as the one inside it, and docx.js stamps its chart
 * workbooks' ZIP entries from the wall clock: two renders a second apart
 * differed in `word/embeddings/*.xlsx` alone. So the nested package gets what
 * the outer one gets — `docProps/core.xml` dates and every ZIP header stamped
 * with `generatedAt` — and the walk recurses, mirroring the pptx packager.
 *
 * A package is rewritten only when something in it differs. One that is
 * already pinned — office-open's chart workbooks at the default date — keeps
 * its exact bytes, and a rewritten one keeps every entry's compressed stream:
 * only the headers change. A part named like a package that does not open as
 * one is left as it is: it is someone's data, not something to repair.
 *
 * Returns whether anything changed.
 */
function canonicalizeEmbeddedPackages(
  zip: AdmZip,
  generatedAt: Date,
  depth = 1
): boolean {
  // Names first, then lookups: the same two-phase rule as the relationship
  // pass above.
  const names = zip
    .getEntries()
    .map((entry) => entry.entryName)
    .filter((name) => EMBEDDED_OFFICE_PACKAGE.test(name));

  let changed = false;
  for (const name of names) {
    const entry = zip.getEntry(name);
    if (!entry) continue;
    let nested: AdmZip;
    try {
      nested = new AdmZip(entry.getData());
      nested.getEntries();
    } catch {
      continue;
    }
    if (canonicalizeNestedPackage(nested, generatedAt, depth)) {
      zip.updateFile(entry, nested.toBuffer());
      changed = true;
    }
  }
  return changed;
}

/** One embedded package, normalized in place. Returns whether it changed. */
function canonicalizeNestedPackage(
  zip: AdmZip,
  generatedAt: Date,
  depth: number
): boolean {
  let changed = false;

  const coreProperties = zip.getEntry('docProps/core.xml');
  if (coreProperties) {
    const xml = coreProperties.getData().toString('utf8');
    const normalized = xml.replace(
      CORE_TIMESTAMP,
      `$1${generatedAt.toISOString()}$2`
    );
    if (normalized !== xml) {
      zip.updateFile(coreProperties, Buffer.from(normalized, 'utf8'));
      changed = true;
    }
  }

  if (
    depth < MAX_EMBEDDED_DEPTH &&
    canonicalizeEmbeddedPackages(zip, generatedAt, depth + 1)
  ) {
    changed = true;
  }

  // The raw DOS field, for the reason given in `canonicalizeDocxBuffer`.
  const zipTimestamp = toDosTime(generatedAt);
  for (const entry of zip.getEntries()) {
    const header = entry.header as unknown as { timeval: number };
    if (header.timeval !== zipTimestamp) {
      header.timeval = zipTimestamp;
      changed = true;
    }
  }

  return changed;
}

/**
 * Normalize package-level values that otherwise change on every render.
 * ZIP headers are written from UTC components because DOS timestamps carry no
 * timezone; this produces identical header bits in every locale.
 */
export function canonicalizeDocxBuffer(
  buffer: Buffer,
  generatedAt: Date = DEFAULT_GENERATION_DATE
): Buffer {
  const zip = new AdmZip(buffer);
  normalizeTextCase(zip);
  canonicalizeRelationshipIds(zip);
  canonicalizeEmbeddedPackages(zip, generatedAt);
  canonicalizeEmbeddedFontKeys(zip);
  canonicalizeSignatureLines(zip);

  const isoTimestamp = generatedAt.toISOString();
  const coreProperties = zip.getEntry('docProps/core.xml');

  if (coreProperties) {
    const normalized = coreProperties
      .getData()
      .toString('utf8')
      .replace(CORE_TIMESTAMP, `$1${isoTimestamp}$2`);
    zip.updateFile(coreProperties, Buffer.from(normalized, 'utf8'));
  }

  // AdmZip's `header.time` setter encodes the timezone-less DOS field from
  // local getters, so the emitted bits would vary by host. Write the raw field
  // from UTC components instead. Going through a reconstructed local Date is
  // not enough: a value inside a DST spring-forward gap has no local
  // representation and the runtime silently shifts it an hour.
  // `timeval` is the raw DOS field; @types/adm-zip@0.5.7 only declares the
  // `time` Date accessor that wraps it, hence the cast.
  const zipTimestamp = toDosTime(generatedAt);
  for (const entry of zip.getEntries()) {
    (entry.header as unknown as { timeval: number }).timeval = zipTimestamp;
  }

  return zip.toBuffer();
}

/** Case semantics also apply when timestamp normalization is disabled. */
export function normalizeDocxCaseBuffer(buffer: Buffer): Buffer {
  const zip = new AdmZip(buffer);
  return normalizeTextCase(zip) ? zip.toBuffer() : buffer;
}
