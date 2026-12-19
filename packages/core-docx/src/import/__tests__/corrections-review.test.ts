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
    expect(result.patches).toEqual([
      expect.objectContaining({
        op: 'add',
        path: '/children/1/children/0',
        after: 'New',
      }),
    ]);
    expect(result.unapplied).toEqual([]);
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

  it('places an item inserted before the first of a list in that list, not the one before', async () => {
    const source = doc([
      { name: 'list', props: { format: 'decimal', items: ['Alpha'] } },
      { name: 'list', props: { format: 'bullet', items: ['Beta'] } },
    ]);
    const result = await proposeCorrections(
      source,
      await edit(source, (_, xml) => {
        // A copy of Beta's paragraph, numbering included, renamed Gamma.
        const at = xml.indexOf('>Beta<');
        const open = Math.max(
          xml.lastIndexOf('<w:p>', at),
          xml.lastIndexOf('<w:p ', at)
        );
        const close = xml.indexOf('</w:p>', at) + 6;
        const copy = xml.slice(open, close).replace('>Beta<', '>Gamma<');
        return xml.slice(0, open) + copy + xml.slice(open);
      })
    );
    expect(result.patches).toEqual([
      expect.objectContaining({
        op: 'add',
        path: '/children/0/children/1/props/items/0',
        after: 'Gamma',
      }),
    ]);
    const applied = applyCorrections(source, result.patches) as any;
    expect(applied.children[0].children[0].props.items).toEqual(['Alpha']);
    expect(applied.children[0].children[1].props.items).toEqual([
      'Gamma',
      'Beta',
    ]);
  });

  it('keeps review confidence when one of two cells that read the same is gone', async () => {
    const source = doc([
      {
        name: 'table',
        props: {
          columns: [
            {
              header: { content: 'Name' },
              cells: [{ content: 'Beta' }, { content: 'Beta' }],
            },
          ],
        },
      },
    ]);
    const result = await proposeCorrections(
      source,
      await edit(source, (_, xml) => {
        // The first row that holds Beta, gone with its cell.
        const at = xml.indexOf('>Beta<');
        const open = Math.max(
          xml.lastIndexOf('<w:tr>', at),
          xml.lastIndexOf('<w:tr ', at)
        );
        const close = xml.indexOf('</w:tr>', at) + '</w:tr>'.length;
        return xml.slice(0, open) + xml.slice(close);
      })
    );
    expect(result.patches).toEqual([
      expect.objectContaining({
        op: 'replace',
        before: 'Beta',
        after: '',
        confidence: 'review',
      }),
    ]);
  });

  it('reports an edited footnote instead of dropping it', async () => {
    const source = doc([
      paragraph('Claim[^a].', {
        footnotes: [{ id: 'a', text: 'The original source.' }],
      }),
    ]);
    const result = await proposeCorrections(
      source,
      await edit(source, (zip) => {
        const notes = zip.readAsText('word/footnotes.xml');
        const next = notes.replace('original source', 'revised source');
        if (next === notes) throw new Error('No note to edit');
        zip.updateFile('word/footnotes.xml', Buffer.from(next));
      })
    );
    expect(result.patches).toEqual([]);
    expect(result.unapplied).toEqual([
      expect.objectContaining({
        kind: 'changed',
        before: expect.stringContaining('The original source.'),
        after: expect.stringContaining('The revised source.'),
        reason: expect.stringMatching(/footnote/i),
        near: '/children/0/children/0',
      }),
    ]);
  });

  it('reports an image added to a footnote', async () => {
    const source = doc([
      paragraph('Claim[^a].', {
        footnotes: [{ id: 'a', text: 'See the figure.' }],
      }),
      { name: 'image', props: { base64: PNG_4X2 } },
    ]);
    const result = await proposeCorrections(
      source,
      await edit(source, (zip, xml) => {
        // The body's picture, drawn a second time inside the note.
        const drawing = /<w:drawing>.*?<\/w:drawing>/s.exec(xml)?.[0];
        const embed = drawing && /r:embed="([^"]+)"/.exec(drawing)?.[1];
        if (!drawing || !embed) throw new Error('No picture in the body');
        const rels = zip.readAsText('word/_rels/document.xml.rels');
        const target =
          new RegExp(`Id="${embed}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ??
          new RegExp(`Target="([^"]+)"[^>]*Id="${embed}"`).exec(rels)?.[1];
        if (!target) throw new Error('No relationship for the picture');
        const notesRels = 'word/_rels/footnotes.xml.rels';
        const existing =
          zip.getEntry(notesRels) !== null
            ? zip.readAsText(notesRels)
            : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
        const rel = `<Relationship Id="rIdNoteImage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${target}"/>`;
        // The part may be written empty, as one self-closing element.
        const nextRels = existing.includes('</Relationships>')
          ? existing.replace('</Relationships>', `${rel}</Relationships>`)
          : existing.replace(
              /<Relationships([^>]*)\/>/,
              `<Relationships$1>${rel}</Relationships>`
            );
        if (zip.getEntry(notesRels)) {
          zip.updateFile(notesRels, Buffer.from(nextRels));
        } else zip.addFile(notesRels, Buffer.from(nextRels));
        const notes = zip.readAsText('word/footnotes.xml');
        const at = notes.indexOf('See the figure.');
        const close = notes.indexOf('</w:p>', at);
        const picture = drawing.replace(
          `r:embed="${embed}"`,
          'r:embed="rIdNoteImage"'
        );
        zip.updateFile(
          'word/footnotes.xml',
          Buffer.from(
            `${notes.slice(0, close)}<w:r>${picture}</w:r>${notes.slice(close)}`
          )
        );
      })
    );
    expect(result.patches).toEqual([]);
    expect(result.unapplied).toEqual([
      expect.objectContaining({
        kind: 'inserted',
        reason: expect.stringMatching(/image/i),
        near: '/children/0/children/0',
      }),
    ]);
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

describe('proposeCorrections, notes', () => {
  /** Rewrite the footnotes part of the generated document. */
  const editNotes = (source: unknown, rewrite: (xml: string) => string) =>
    edit(source, (zip) => {
      const notes = zip.readAsText('word/footnotes.xml');
      const next = rewrite(notes);
      if (next === notes) throw new Error('The edit changed nothing');
      zip.updateFile('word/footnotes.xml', Buffer.from(next));
    });

  it('counts a tracked change inside a footnote as tracked', async () => {
    const source = doc([
      paragraph('Claim[^a].', {
        footnotes: [{ id: 'a', text: 'The original source.' }],
      }),
    ]);
    const result = await proposeCorrections(
      source,
      await editNotes(source, (notes) => {
        const at = notes.indexOf('The original source.');
        if (at === -1) throw new Error('No note to edit');
        const close = notes.indexOf('</w:p>', at);
        return (
          notes.slice(0, close) +
          '<w:ins w:id="902" w:author="Dana" w:date="2026-03-01T10:00:00Z"><w:r><w:t xml:space="preserve"> Checked.</w:t></w:r></w:ins>' +
          notes.slice(close)
        );
      })
    );
    expect(result.tracked).toBe(true);
    expect(result.patches).toEqual([]);
  });

  it('reports two footnotes that swap text as two edits, each at its paragraph', async () => {
    const source = doc([
      paragraph('First claim[^a].', {
        footnotes: [{ id: 'a', text: 'Source one.' }],
      }),
      paragraph('Second claim[^b].', {
        footnotes: [{ id: 'b', text: 'Source two.' }],
      }),
      paragraph('Third claim[^c].', {
        footnotes: [{ id: 'c', text: 'Source three.' }],
      }),
    ]);
    const result = await proposeCorrections(
      source,
      await editNotes(source, (notes) =>
        notes
          .replace('Source one.', '\u0000')
          .replace('Source two.', 'Source one.')
          .replace('\u0000', 'Source two.')
      )
    );
    expect(result.patches).toEqual([]);
    expect(result.unapplied).toEqual([
      expect.objectContaining({
        kind: 'changed',
        before: expect.stringContaining('Source one.'),
        after: expect.stringContaining('Source two.'),
        reason: expect.stringMatching(/footnote/i),
        near: '/children/0/children/0',
      }),
      expect.objectContaining({
        kind: 'changed',
        before: expect.stringContaining('Source two.'),
        after: expect.stringContaining('Source one.'),
        reason: expect.stringMatching(/footnote/i),
        near: '/children/0/children/1',
      }),
    ]);
  });
});
