/**
 * Opening an imported `.docx` as a package of parts.
 *
 * An imported file is untrusted, so this is where the hard limits live:
 *
 * - the archive, each part and the total are capped, and a part is inflated
 *   with a bound on its output rather than trusted to be the size it declares;
 * - a compression ratio far beyond what Office produces is refused;
 * - a macro-enabled package is refused;
 * - a relationship that points outside the package is kept as the address it
 *   is and never fetched: a linked image or a remote template is not read.
 */

import { inflateRawSync } from 'node:zlib';
import AdmZip from 'adm-zip';
import {
  elements,
  parseXml,
  XmlParseError,
  type XmlElement,
  type XmlLimits,
} from './xml';

export type DocxImportErrorCode =
  | 'E_IMPORT_NOT_DOCX'
  | 'E_IMPORT_TOO_LARGE'
  | 'E_IMPORT_COMPRESSION_RATIO'
  | 'E_IMPORT_MACRO_ENABLED'
  | 'E_IMPORT_MALFORMED';

/** A file the importer refuses, with the reason as a stable code. */
export class DocxImportError extends Error {
  constructor(
    readonly code: DocxImportErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'DocxImportError';
  }
}

export interface DocxImportLimits {
  /** Largest `.docx` file accepted, in bytes. */
  maxArchiveBytes: number;
  /** Most entries the archive may hold. */
  maxEntries: number;
  /** Largest single part once inflated, in bytes. */
  maxPartBytes: number;
  /** Largest total of every part read, once inflated, in bytes. */
  maxTotalBytes: number;
  /**
   * Largest inflated-to-stored ratio for one part. Checked only above
   * `ratioFloorBytes`, since a tiny part compresses arbitrarily well.
   */
  maxCompressionRatio: number;
  ratioFloorBytes: number;
  xml: XmlLimits;
}

export const DEFAULT_IMPORT_LIMITS: DocxImportLimits = {
  maxArchiveBytes: 100 * 1024 * 1024,
  maxEntries: 5000,
  maxPartBytes: 64 * 1024 * 1024,
  maxTotalBytes: 512 * 1024 * 1024,
  maxCompressionRatio: 1000,
  ratioFloorBytes: 1024 * 1024,
  xml: { maxDepth: 256, maxElements: 2_000_000 },
};

export interface Relationship {
  id: string;
  type: string;
  /** A part path inside the package, or the address as written if external. */
  target: string;
  external: boolean;
}

const REL_TYPE_PREFIXES = [
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/',
  'http://purl.oclc.org/ooxml/officeDocument/relationships/',
  'http://schemas.microsoft.com/office/2011/relationships/',
  'http://schemas.microsoft.com/office/2007/relationships/',
];

/** The last segment of a relationship type: `image`, `hyperlink`, `header`. */
function shortType(type: string): string {
  for (const prefix of REL_TYPE_PREFIXES) {
    if (type.startsWith(prefix)) return type.slice(prefix.length);
  }
  return type;
}

function normalizePath(path: string): string {
  const out: string[] = [];
  for (const segment of path.replace(/\\/g, '/').split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') out.pop();
    else out.push(segment);
  }
  return out.join('/');
}

function resolveTarget(partPath: string, target: string): string {
  if (target.startsWith('/')) return normalizePath(target);
  const base = partPath.includes('/')
    ? partPath.slice(0, partPath.lastIndexOf('/'))
    : '';
  return normalizePath(`${base}/${target}`);
}

/** Bytes of an XML part as text, by byte-order mark; UTF-8 by default. */
export function decodeXmlText(data: Uint8Array): string {
  if (data.byteLength >= 2) {
    if (data[0] === 0xff && data[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(data.subarray(2));
    }
    if (data[0] === 0xfe && data[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(data.subarray(2));
    }
  }
  return Buffer.from(data).toString('utf8');
}

export class DocxPackage {
  private readonly entries = new Map<string, AdmZip.IZipEntry>();
  private readonly cache = new Map<string, Uint8Array>();
  private readonly relationships = new Map<string, Relationship[]>();
  private totalBytes = 0;

  constructor(
    bytes: Uint8Array,
    readonly limits: DocxImportLimits = DEFAULT_IMPORT_LIMITS
  ) {
    if (bytes.byteLength > limits.maxArchiveBytes) {
      throw new DocxImportError(
        'E_IMPORT_TOO_LARGE',
        `The file is ${bytes.byteLength} bytes; the importer accepts at most ${limits.maxArchiveBytes}.`
      );
    }
    // `PK\x03\x04`. An encrypted or legacy `.doc` is an OLE compound file.
    if (
      bytes.byteLength < 4 ||
      bytes[0] !== 0x50 ||
      bytes[1] !== 0x4b ||
      bytes[2] !== 0x03 ||
      bytes[3] !== 0x04
    ) {
      throw new DocxImportError(
        'E_IMPORT_NOT_DOCX',
        'The file is not a .docx package (it is not a ZIP archive). A password-protected or legacy .doc file cannot be imported.'
      );
    }
    let zip: AdmZip;
    try {
      zip = new AdmZip(Buffer.from(bytes));
    } catch (error) {
      throw new DocxImportError(
        'E_IMPORT_NOT_DOCX',
        `The file is not a readable ZIP archive: ${(error as Error).message}`
      );
    }
    const tooMany = (count: number): DocxImportError =>
      new DocxImportError(
        'E_IMPORT_TOO_LARGE',
        `The archive holds ${count} entries; the importer accepts at most ${limits.maxEntries}.`
      );
    // The central directory's own count, read before a single entry object
    // is built: the directory is listed only once it is known to be small.
    const declared = zip.getEntryCount();
    if (declared > limits.maxEntries) throw tooMany(declared);
    let all: AdmZip.IZipEntry[];
    try {
      all = zip.getEntries();
    } catch (error) {
      throw new DocxImportError(
        'E_IMPORT_NOT_DOCX',
        `The file is not a readable ZIP archive: ${(error as Error).message}`
      );
    }
    if (all.length > limits.maxEntries) throw tooMany(all.length);
    for (const entry of all) {
      if (entry.isDirectory) continue;
      this.entries.set(normalizePath(entry.entryName), entry);
    }

    const types = this.xml('[Content_Types].xml');
    if (types === undefined) {
      throw new DocxImportError(
        'E_IMPORT_NOT_DOCX',
        'The archive has no [Content_Types].xml, so it is not an Office package.'
      );
    }
    // The declared content types, not the manifest's text: a comment that
    // mentions `macroEnabled` declares nothing.
    const macro =
      [...elements(types, 'Default'), ...elements(types, 'Override')].some(
        (entry) => /macroEnabled/i.test(entry.attrs.ContentType ?? '')
      ) ||
      [...this.entries.keys()].some((name) => /vbaProject\.bin$/i.test(name));
    if (macro) {
      throw new DocxImportError(
        'E_IMPORT_MACRO_ENABLED',
        'The file is macro-enabled (.docm/.dotm). Save it as .docx, which removes the macros, and import that.'
      );
    }
  }

  has(path: string): boolean {
    return this.entries.has(normalizePath(path));
  }

  /** Every part path, in archive order. */
  paths(): string[] {
    return [...this.entries.keys()];
  }

  /** A part's bytes, or nothing when the package has no such part. */
  bytes(path: string): Uint8Array | undefined {
    const key = normalizePath(path);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const entry = this.entries.get(key);
    if (!entry) return undefined;

    const { limits } = this;
    let stored: Buffer;
    try {
      stored = entry.getCompressedData();
    } catch (error) {
      throw new DocxImportError(
        'E_IMPORT_MALFORMED',
        `The part ${key} cannot be read from the archive: ${(error as Error).message}`
      );
    }
    let data: Uint8Array;
    if (entry.header.method === 0) {
      data = stored;
    } else if (entry.header.method === 8) {
      try {
        // Bounded: the declared size is the attacker's to write.
        data = inflateRawSync(stored, {
          maxOutputLength: limits.maxPartBytes + 1,
        });
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'ERR_BUFFER_TOO_LARGE') {
          throw new DocxImportError(
            'E_IMPORT_TOO_LARGE',
            `The part ${key} inflates past ${limits.maxPartBytes} bytes.`
          );
        }
        throw new DocxImportError(
          'E_IMPORT_MALFORMED',
          `The part ${key} cannot be inflated: ${(error as Error).message}`
        );
      }
    } else {
      throw new DocxImportError(
        'E_IMPORT_MALFORMED',
        `The part ${key} uses compression method ${entry.header.method}, which Office packages do not.`
      );
    }
    if (data.byteLength > limits.maxPartBytes) {
      throw new DocxImportError(
        'E_IMPORT_TOO_LARGE',
        `The part ${key} is ${data.byteLength} bytes; the importer accepts at most ${limits.maxPartBytes} per part.`
      );
    }
    if (
      data.byteLength > limits.ratioFloorBytes &&
      data.byteLength > stored.byteLength * limits.maxCompressionRatio
    ) {
      throw new DocxImportError(
        'E_IMPORT_COMPRESSION_RATIO',
        `The part ${key} inflates ${Math.round(data.byteLength / Math.max(1, stored.byteLength))} times, beyond anything an Office application writes.`
      );
    }
    this.totalBytes += data.byteLength;
    if (this.totalBytes > limits.maxTotalBytes) {
      throw new DocxImportError(
        'E_IMPORT_TOO_LARGE',
        `The package inflates past ${limits.maxTotalBytes} bytes in total.`
      );
    }
    this.cache.set(key, data);
    return data;
  }

  /**
   * A part decoded as text. OPC allows UTF-16 XML, told by its byte-order
   * mark; anything without one is UTF-8.
   */
  text(path: string): string | undefined {
    const data = this.bytes(path);
    return data === undefined ? undefined : decodeXmlText(data);
  }

  /** A part parsed as XML, or nothing when the package has no such part. */
  xml(path: string): XmlElement | undefined {
    const source = this.text(path);
    if (source === undefined) return undefined;
    try {
      return parseXml(source, this.limits.xml);
    } catch (error) {
      if (error instanceof XmlParseError) {
        throw new DocxImportError(
          'E_IMPORT_MALFORMED',
          `The part ${normalizePath(path)} is not XML the importer accepts: ${error.message}`
        );
      }
      throw error;
    }
  }

  /** The relationships of a part (`''` for the package itself). */
  rels(partPath: string): Relationship[] {
    const key = normalizePath(partPath);
    const cached = this.relationships.get(key);
    if (cached) return cached;
    const slash = key.lastIndexOf('/');
    const relsPath =
      key === ''
        ? '_rels/.rels'
        : `${key.slice(0, slash + 1)}_rels/${key.slice(slash + 1)}.rels`;
    const root = this.xml(relsPath);
    const out: Relationship[] = [];
    for (const rel of root ? elements(root, 'Relationship') : []) {
      const external = rel.attrs.TargetMode === 'External';
      const target = rel.attrs.Target ?? '';
      out.push({
        id: rel.attrs.Id ?? '',
        type: shortType(rel.attrs.Type ?? ''),
        target: external ? target : resolveTarget(key, target),
        external,
      });
    }
    this.relationships.set(key, out);
    return out;
  }

  rel(partPath: string, id: string | undefined): Relationship | undefined {
    if (!id) return undefined;
    return this.rels(partPath).find((rel) => rel.id === id);
  }

  /** The main document part, as the package relationships name it. */
  mainDocumentPath(): string {
    const main = this.rels('').find((rel) => rel.type === 'officeDocument');
    const path = main?.target ?? 'word/document.xml';
    if (!this.has(path)) {
      throw new DocxImportError(
        'E_IMPORT_NOT_DOCX',
        'The package has no main document part, so it is not a Word document.'
      );
    }
    return path;
  }
}
