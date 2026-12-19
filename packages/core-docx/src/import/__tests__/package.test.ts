import AdmZip from 'adm-zip';
import { describe, expect, it, vi } from 'vitest';

const getEntriesCalls = vi.hoisted(() => ({ count: 0 }));

vi.mock('adm-zip', async (importOriginal) => {
  const actual = (await importOriginal()) as { default: typeof AdmZip };
  const Real = actual.default;
  function Wrapped(this: unknown, ...args: unknown[]) {
    const zip = new (Real as any)(...args);
    const original = zip.getEntries.bind(zip);
    zip.getEntries = (...rest: unknown[]) => {
      getEntriesCalls.count += 1;
      return original(...rest);
    };
    return zip;
  }
  return { default: Wrapped };
});

import {
  DEFAULT_IMPORT_LIMITS,
  DocxImportError,
  DocxPackage,
  decodeXmlText,
} from '../package';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function utf16(text: string, endian: 'le' | 'be'): Buffer {
  const le = Buffer.from(text, 'utf16le');
  if (endian === 'be') le.swap16();
  return Buffer.concat([
    Buffer.from(endian === 'le' ? [0xff, 0xfe] : [0xfe, 0xff]),
    le,
  ]);
}

function zip(files: Record<string, Buffer>): Uint8Array {
  const out = new (AdmZip as any)();
  for (const [name, data] of Object.entries(files)) out.addFile(name, data);
  return out.toBuffer();
}

const TYPES = `<?xml version="1.0" encoding="UTF-16"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`;
const DOC = `<?xml version="1.0" encoding="UTF-16"?><w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>héllo €</w:t></w:r></w:p></w:body></w:document>`;

describe('DocxPackage text decoding', () => {
  it('decodes UTF-16 parts by their byte-order mark', () => {
    for (const endian of ['le', 'be'] as const) {
      const pkg = new DocxPackage(
        zip({
          '[Content_Types].xml': utf16(TYPES, endian),
          'word/document.xml': utf16(DOC, endian),
        })
      );
      const root = pkg.xml('word/document.xml');
      expect(root?.name).toBe('w:document');
      expect(pkg.text('word/document.xml')).toContain('héllo €');
    }
  });

  it('keeps UTF-8 as the default', () => {
    expect(decodeXmlText(Buffer.from('<a>é</a>', 'utf8'))).toBe('<a>é</a>');
  });
});

describe('DocxPackage entry limit', () => {
  it('refuses on the directory count before listing entries', () => {
    const files: Record<string, Buffer> = {
      '[Content_Types].xml': Buffer.from(TYPES.replace('UTF-16', 'UTF-8')),
    };
    for (let i = 0; i < 10; i += 1) files[`f${i}.xml`] = Buffer.from('<a/>');
    const bytes = zip(files);
    getEntriesCalls.count = 0;
    let caught: unknown;
    try {
      new DocxPackage(bytes, { ...DEFAULT_IMPORT_LIMITS, maxEntries: 5 });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DocxImportError);
    expect((caught as DocxImportError).code).toBe('E_IMPORT_TOO_LARGE');
    expect(getEntriesCalls.count).toBe(0);
  });
});
