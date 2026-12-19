/**
 * Bringing Word corrections back: an edited `.docx` in, proposed patches
 * against the JSON it was generated from out.
 *
 * The "reviewer" here edits `word/document.xml` directly, which is what Word
 * does to the file when someone fixes a sentence.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import { applyCorrections, proposeCorrections } from '../corrections';

const source = () => ({
  name: 'docx',
  props: { theme: 'minimal' },
  children: [
    {
      name: 'section',
      props: {},
      children: [
        { name: 'heading', props: { text: 'Quarterly report', level: 1 } },
        {
          name: 'paragraph',
          props: { text: 'Revenue **grew** by 12% this quarter.' },
        },
        { name: 'paragraph', props: { text: 'Costs were flat.' } },
        {
          name: 'list',
          props: { items: ['Hire two engineers', 'Open the Milan office'] },
        },
        {
          name: 'table',
          props: {
            columns: [
              {
                header: { content: 'Region' },
                cells: [{ content: 'North' }, { content: 'South' }],
              },
              {
                header: { content: 'Uptime' },
                cells: [{ content: '99.4%' }, { content: '98.1%' }],
              },
            ],
          },
        },
        { name: 'toc', props: {} },
      ],
    },
  ],
});

/** The generated document, with `word/document.xml` rewritten. */
async function edited(rewrite: (xml: string) => string): Promise<Buffer> {
  const zip = new AdmZip(await generateBufferFromJson(source() as never));
  const xml = zip.readAsText('word/document.xml');
  const next = rewrite(xml);
  if (next === xml) throw new Error('The edit changed nothing');
  zip.updateFile('word/document.xml', Buffer.from(next));
  return zip.toBuffer();
}

describe('proposeCorrections', () => {
  it('proposes nothing for a document nobody touched', async () => {
    const result = await proposeCorrections(
      source(),
      await generateBufferFromJson(source() as never)
    );
    expect(result.patches).toEqual([]);
    expect(result.unapplied).toEqual([]);
  });

  it('reads the source once, so a change made while it runs is not seen', async () => {
    const changing = source();
    const pending = proposeCorrections(
      changing,
      await generateBufferFromJson(source() as never)
    );
    changing.children[0].children[2].props.text = 'Costs rose.';
    const result = await pending;
    expect(result.patches).toEqual([]);
    expect(result.unapplied).toEqual([]);
  });

  it('takes what a word processor rewrites on save for no edit at all', async () => {
    const result = await proposeCorrections(
      source(),
      await edited((xml) =>
        xml
          // A proofing language on every run.
          .replace(
            /<w:r><w:t/g,
            '<w:r><w:rPr><w:lang w:val="en-US"/></w:rPr><w:t'
          )
          // The name the table of contents is filed under.
          .replace(/<w:alias [^>]*\/>/g, '')
      )
    );
    expect(result.patches).toEqual([]);
    expect(result.unapplied).toEqual([]);
  });

  it('turns a reworded sentence into a patch on the prop that holds it', async () => {
    const result = await proposeCorrections(
      source(),
      await edited((xml) =>
        xml.replace('Costs were flat.', 'Costs fell slightly.')
      )
    );
    expect(result.patches).toEqual([
      expect.objectContaining({
        op: 'replace',
        path: '/children/0/children/2/props/text',
        component: 'paragraph',
        before: 'Costs were flat.',
        after: 'Costs fell slightly.',
        confidence: 'exact',
      }),
    ]);
    expect(result.patches[0].changes).toEqual([
      { type: 'equal', text: 'Costs ' },
      { type: 'delete', text: 'were flat.' },
      { type: 'insert', text: 'fell slightly.' },
    ]);
  });

  it('keeps the markup the edit did not touch', async () => {
    const result = await proposeCorrections(
      source(),
      await edited((xml) =>
        xml.replace(' by 12% this quarter.', ' by 14% this quarter.')
      )
    );
    expect(result.patches).toMatchObject([
      {
        path: '/children/0/children/1/props/text',
        before: 'Revenue **grew** by 12% this quarter.',
        after: 'Revenue **grew** by 14% this quarter.',
      },
    ]);
  });

  it('maps a list item and a table cell back to their own strings', async () => {
    const result = await proposeCorrections(
      source(),
      await edited((xml) =>
        xml
          .replace('Open the Milan office', 'Open the Turin office')
          .replace('98.1%', '98.7%')
      )
    );
    expect(result.patches.map((p) => [p.path, p.after])).toEqual([
      ['/children/0/children/3/props/items/1', 'Open the Turin office'],
      ['/children/0/children/4/props/columns/1/cells/1/content', '98.7%'],
    ]);
  });

  it('proposes an added paragraph and a removed one as nodes', async () => {
    const added = await proposeCorrections(
      source(),
      await edited((xml) =>
        xml.replace(
          /(<w:p>(?:(?!<w:p>).)*Costs were flat\.(?:(?!<\/w:p>).)*<\/w:p>)/s,
          '$1<w:p><w:r><w:t>Margins improved.</w:t></w:r></w:p>'
        )
      )
    );
    expect(added.patches).toMatchObject([
      {
        op: 'add',
        path: '/children/0/children/3',
        value: { name: 'paragraph', props: { text: 'Margins improved.' } },
      },
    ]);

    const removed = await proposeCorrections(
      source(),
      await edited((xml) =>
        xml.replace(
          /<w:p>(?:(?!<w:p>).)*Costs were flat\.(?:(?!<\/w:p>).)*<\/w:p>/s,
          ''
        )
      )
    );
    expect(removed.patches).toMatchObject([
      {
        op: 'remove',
        path: '/children/0/children/2',
        before: 'Costs were flat.',
      },
    ]);
  });

  it('reports an edit to generated text instead of inventing a patch', async () => {
    // The table of contents repeats the heading: editing the entry edits
    // text no prop holds.
    const result = await proposeCorrections(
      source(),
      await edited((xml) => {
        const at = xml.lastIndexOf('Quarterly report');
        return `${xml.slice(0, at)}Quarterly review${xml.slice(at + 'Quarterly report'.length)}`;
      })
    );
    expect(result.patches).toEqual([]);
    expect(result.unapplied).toMatchObject([
      { kind: 'changed', after: expect.stringContaining('Quarterly review') },
    ]);
    expect(result.unapplied[0].reason).toMatch(/generated/i);
  });

  it('reads tracked changes, with who made them', async () => {
    const result = await proposeCorrections(
      source(),
      await edited((xml) =>
        xml.replace(
          /<w:r>((?:(?!<w:r>).)*?)<w:t xml:space="preserve">Costs were flat\.<\/w:t><\/w:r>/s,
          '<w:r>$1<w:t xml:space="preserve">Costs were </w:t></w:r>' +
            '<w:del w:id="900" w:author="Dana" w:date="2026-03-01T10:00:00Z"><w:r><w:delText>flat.</w:delText></w:r></w:del>' +
            '<w:ins w:id="901" w:author="Dana" w:date="2026-03-01T10:00:00Z"><w:r><w:t>down 3%.</w:t></w:r></w:ins>'
        )
      )
    );
    expect(result.tracked).toBe(true);
    expect(result.patches).toMatchObject([
      {
        path: '/children/0/children/2/props/text',
        before: 'Costs were flat.',
        after: 'Costs were down 3%.',
        author: 'Dana',
      },
    ]);
  });

  it('gives patches that apply to the source, in any subset', async () => {
    const result = await proposeCorrections(
      source(),
      await edited((xml) =>
        xml
          .replace('Costs were flat.', 'Costs fell slightly.')
          .replace('Hire two engineers', 'Hire three engineers')
      )
    );
    const all = applyCorrections(source(), result.patches) as ReturnType<
      typeof source
    >;
    const flow = all.children[0].children as Array<{ props: any }>;
    expect(flow[2].props.text).toBe('Costs fell slightly.');
    expect(flow[3].props.items[0]).toBe('Hire three engineers');
    const one = applyCorrections(source(), [result.patches[0]]) as ReturnType<
      typeof source
    >;
    expect(
      (one.children[0].children as Array<{ props: any }>)[3].props.items[0]
    ).toBe('Hire two engineers');
  });
});
