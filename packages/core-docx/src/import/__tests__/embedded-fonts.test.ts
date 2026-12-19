/**
 * Fonts a Word file embeds come back as `fontRegistry` entries with `data`
 * sources and `embedFonts` on the document, so a regenerated file embeds them
 * again and its text measures as the source's did. The file is untrusted:
 * only a face that de-obfuscates to a TrueType or OpenType font is carried,
 * within caps, and anything else is a finding.
 */
import AdmZip from 'adm-zip';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import { importDocx } from '../index';

const FONTS = path.resolve(__dirname, '../../styles/fonts/life-sans');
const REGULAR = readFileSync(path.join(FONTS, 'LifeSans-Regular.ttf'));
const BOLD = readFileSync(path.join(FONTS, 'LifeSans-Bold.ttf'));

const source = (props: Record<string, unknown> = {}) => ({
  name: 'docx',
  props: {
    theme: 'minimal',
    fontRegistry: [
      {
        id: 'Life Sans',
        family: 'Life Sans',
        sources: [
          { kind: 'data', data: REGULAR.toString('base64'), weight: 400 },
          { kind: 'data', data: BOLD.toString('base64'), weight: 700 },
        ],
      },
    ],
    ...props,
  },
  children: [
    {
      name: 'section',
      children: [
        {
          name: 'paragraph',
          props: { text: 'Body **bold**', font: { family: 'Life Sans' } },
        },
      ],
    },
  ],
});

/** A file that embeds Life Sans regular and bold, as Word would write it. */
const embedded = async (): Promise<Buffer> =>
  generateBufferFromJson(source() as never, { fonts: { mode: 'embed' } });

const fontParts = (bytes: Buffer): string[] =>
  new AdmZip(bytes)
    .getEntries()
    .map((entry) => entry.entryName)
    .filter((name) => name.startsWith('word/fonts/'));

const decode = (data: string): Buffer =>
  Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');

describe('embedded fonts', () => {
  it('come back as registry faces, and the document asks to embed them', async () => {
    const { document, report } = await importDocx(await embedded());
    expect(document.props.embedFonts).toBe(true);
    const [entry, ...rest] = document.props.fontRegistry;
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({ id: 'Life Sans', family: 'Life Sans' });
    expect(entry.sources.map((s: any) => [s.kind, s.weight, s.italic])).toEqual(
      [
        ['data', 400, false],
        ['data', 700, false],
      ]
    );
    // De-obfuscated: the face itself, not the part's bytes.
    for (const s of entry.sources) {
      expect(s.data).toMatch(/^data:font\/ttf;base64,/);
      expect(decode(s.data).readUInt32BE(0)).toBe(0x00010000);
    }
    expect(decode(entry.sources[0].data).length).toBe(REGULAR.length);
    expect(
      report.findings.filter((f) => f.construct === 'embedded-font')
    ).toEqual([]);
  });

  it('are embedded again when the import is generated with no font mode', async () => {
    const { document } = await importDocx(await embedded());
    const again = await generateBufferFromJson(document as never);
    expect(fontParts(again)).toHaveLength(2);
    expect(new AdmZip(again).readAsText('word/settings.xml')).toContain(
      '<w:embedTrueTypeFonts/>'
    );
  });

  it('give way to a font mode the caller names', async () => {
    const custom = await generateBufferFromJson(
      source({ embedFonts: true }) as never,
      { fonts: { mode: 'custom' } }
    );
    expect(fontParts(custom)).toEqual([]);
    const asked = await generateBufferFromJson(
      source({ embedFonts: true }) as never
    );
    expect(fontParts(asked)).toHaveLength(2);
  });

  it('leave out a face that is not a font, and say so', async () => {
    const zip = new AdmZip(await embedded());
    const [first] = fontParts(zip.toBuffer());
    zip.updateFile(first, Buffer.alloc(4096, 0x41));
    const { document, report } = await importDocx(zip.toBuffer());
    expect(document.props.fontRegistry[0].sources).toHaveLength(1);
    expect(
      report.findings
        .filter((f) => f.construct === 'embedded-font')
        .map((f) => [f.outcome, f.detail])
    ).toEqual([
      [
        'drop',
        expect.stringMatching(/^Life Sans .*not a TrueType or OpenType/),
      ],
    ]);
  });

  it('carry no more faces than the cap allows', async () => {
    const { document, report } = await importDocx(await embedded(), {
      fontLimits: { maxFaces: 1 },
    });
    expect(document.props.fontRegistry[0].sources).toHaveLength(1);
    expect(
      report.findings.filter((f) => f.construct === 'embedded-font')
    ).toHaveLength(1);
  });

  it('leave a document without embedded fonts as it was', async () => {
    const { document } = await importDocx(
      await generateBufferFromJson(source() as never)
    );
    expect(document.props.embedFonts).toBeUndefined();
    expect(document.props.fontRegistry).toBeUndefined();
  });
});
