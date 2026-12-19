/**
 * Regressions from review of `proposeCorrections`: repeated text, section
 * boundaries, replaced images, generated text that reads like authored text,
 * and inputs too large to compare safely.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { PNG_4X2 } from '../../__tests__/fixtures/corpus-blocks';
import { generateBufferFromJson } from '../../core/generator';
import {
  applyCorrections,
  diffWords,
  matchSequences,
  proposeCorrections,
} from '../corrections';

const doc = (...sections: unknown[][]) => ({
  name: 'docx',
  props: { theme: 'minimal' },
  children: sections.map((children) => ({
    name: 'section',
    props: {},
    children,
  })),
});

const paragraph = (text: string, props: Record<string, unknown> = {}) => ({
  name: 'paragraph',
  props: { text, ...props },
});

/** The generated document with its parts rewritten. */
async function edit(
  source: unknown,
  rewrite: (zip: AdmZip, xml: string) => string | void
): Promise<Buffer> {
  const zip = new AdmZip(await generateBufferFromJson(source as never));
  const xml = zip.readAsText('word/document.xml');
  const next = rewrite(zip, xml);
  if (typeof next === 'string') {
    if (next === xml) throw new Error('The edit changed nothing');
    zip.updateFile('word/document.xml', Buffer.from(next));
  }
  return zip.toBuffer();
}

/** Insert a new paragraph right before the paragraph holding `text`. */
function insertBefore(xml: string, text: string, inserted: string): string {
  const at = xml.indexOf(`>${text}<`);
  if (at === -1) throw new Error(`No paragraph holds ${text}`);
  const open = Math.max(
    xml.lastIndexOf('<w:p>', at),
    xml.lastIndexOf('<w:p ', at)
  );
  return (
    xml.slice(0, open) +
    `<w:p><w:r><w:t>${inserted}</w:t></w:r></w:p>` +
    xml.slice(open)
  );
}

describe('proposeCorrections, review regressions', () => {
  it('rewords a paragraph into its neighbour’s text without losing its props', async () => {
    const source = doc([
      paragraph('Alpha', { alignment: 'center' }),
      paragraph('Beta'),
    ]);
    const result = await proposeCorrections(
      source,
      await edit(source, (_, xml) => xml.replace('>Alpha<', '>Beta<'))
    );
    expect(result.patches).toEqual([
      expect.objectContaining({
        op: 'replace',
        path: '/children/0/children/0/props/text',
        before: 'Alpha',
        after: 'Beta',
      }),
    ]);
    const applied = applyCorrections(source, result.patches) as any;
    expect(applied.children[0].children[0].props).toEqual({
      text: 'Beta',
      alignment: 'center',
    });
  });

  it('keeps a paragraph inserted at the start of a section in that section', async () => {
    const source = doc([paragraph('Alpha')], [paragraph('Beta')]);
    const result = await proposeCorrections(
      source,
      await edit(source, (_, xml) => insertBefore(xml, 'Beta', 'New'))
    );
    expect(result.unapplied).toEqual([]);
    expect(result.patches).toEqual([
      expect.objectContaining({
        op: 'add',
        path: '/children/1/children/0',
        after: 'New',
      }),
    ]);
  });

  it('keeps a paragraph inserted at the end of a section in that section', async () => {
    const source = doc([paragraph('Alpha')], [paragraph('Beta')]);
    const result = await proposeCorrections(
      source,
      await edit(source, (_, xml) => {
        // After Alpha: the paragraph that carries the first section's break.
        const end = xml.indexOf('</w:p>', xml.indexOf('>Alpha<'));
        return (
          xml.slice(0, end + 6) +
          '<w:p><w:r><w:t>New</w:t></w:r></w:p>' +
          xml.slice(end + 6)
        );
      })
    );
    // Word puts a paragraph after the one holding the section break in the
    // next section: either way the patch must not cross a section.
    for (const patch of result.patches) {
      expect(patch.op).toBe('add');
      expect(patch.path).toMatch(/^\/children\/1\/children\/0$/);
    }
  });

  it('reports a replaced image instead of dropping it', async () => {
    const source = doc([
      paragraph('Before the figure.'),
      { name: 'image', props: { base64: PNG_4X2 } },
      paragraph('After the figure.'),
    ]);
    const result = await proposeCorrections(
      source,
      await edit(source, (zip) => {
        const media = zip
          .getEntries()
          .find((entry) => entry.entryName.startsWith('word/media/'));
        if (!media) throw new Error('No image in the file');
        const bytes = Buffer.from(media.getData());
        // A different picture of the same size: change one pixel byte in
        // the image data, keeping the header readable.
        bytes[bytes.length - 20] ^= 0xff;
        zip.updateFile(media.entryName, bytes);
      })
    );
    expect(result.patches).toEqual([]);
    expect(result.unapplied).toEqual([
      expect.objectContaining({
        kind: 'changed',
        reason: expect.stringMatching(/image/i),
      }),
    ]);
  });

  it('proposes nothing for an untouched document with an image', async () => {
    const source = doc([
      paragraph('Before the figure.'),
      { name: 'image', props: { base64: PNG_4X2 } },
    ]);
    const result = await proposeCorrections(
      source,
      await generateBufferFromJson(source as never)
    );
    expect(result.patches).toEqual([]);
    expect(result.unapplied).toEqual([]);
  });

  it('does not give generated text the source of authored text that reads the same', async () => {
    const source = doc([
      { name: 'toc', props: { title: 'Summary' } },
      { name: 'heading', props: { text: 'Summary', level: 1 } },
      paragraph('Body text.'),
    ]);
    const result = await proposeCorrections(
      source,
      await edit(source, (_, xml) =>
        // Only the first Summary: the table of contents title.
        xml.replace('>Summary<', '>Overview<')
      )
    );
    // The title belongs to no prop: the heading that reads the same must
    // not be rewritten, removed or used to place it.
    expect(result.patches).toEqual([]);
    expect(result.unapplied).toEqual([
      expect.objectContaining({
        kind: 'changed',
        before: 'Summary',
        after: 'Overview',
      }),
    ]);
  });
});

describe('matchSequences and diffWords, bounded', () => {
  it('still finds the longest common subsequence of small inputs', () => {
    expect(matchSequences(['a', 'b', 'c'], ['a', 'x', 'c'])).toEqual([
      [0, 0],
      [2, 2],
    ]);
  });

  it('refuses inputs too different to compare in bounded memory', () => {
    const a = Array.from({ length: 10_000 }, (_, i) => `a${i}`);
    const b = Array.from({ length: 10_000 }, (_, i) => `b${i}`);
    expect(() => matchSequences(a, b)).toThrow(/too large/i);
  });

  it('diffs two long, unrelated texts without exhausting memory', () => {
    const before = Array.from({ length: 20_000 }, (_, i) => `a${i}`).join(' ');
    const after = Array.from({ length: 20_000 }, (_, i) => `b${i}`).join(' ');
    const changes = diffWords(`Same ${before} end`, `Same ${after} end`);
    expect(changes[0]).toEqual({ type: 'equal', text: 'Same ' });
    expect(changes[changes.length - 1]).toEqual({
      type: 'equal',
      text: ' end',
    });
    const rebuilt = (keep: 'delete' | 'insert') =>
      changes
        .filter((change) => change.type === 'equal' || change.type === keep)
        .map((change) => change.text)
        .join('');
    expect(rebuilt('delete')).toBe(`Same ${before} end`);
    expect(rebuilt('insert')).toBe(`Same ${after} end`);
  });
});
