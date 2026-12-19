/**
 * Where an imported break lands, and whether every origin still points at
 * the text it came from once breaks and objects take slots of their own.
 *
 * The documents are generated, then `word/document.xml` is edited the way a
 * word processor would write the construct under test.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import { importDocx, type ImportedDocx } from '../index';

type Node = { name: string; props: Record<string, any>; children?: Node[] };

async function edited(
  children: unknown[],
  rewrite: (xml: string) => string
): Promise<Buffer> {
  const zip = new AdmZip(
    await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [{ name: 'section', props: {}, children }],
    } as never)
  );
  const xml = zip.readAsText('word/document.xml');
  const next = rewrite(xml);
  if (next === xml) throw new Error('The edit changed nothing');
  zip.updateFile('word/document.xml', Buffer.from(next));
  return zip.toBuffer();
}

function flow(imported: ImportedDocx): Node[] {
  return (imported.document as unknown as Node).children![0].children ?? [];
}

/** RFC 6901 lookup in the imported document. */
function resolve(imported: ImportedDocx, pointer: string): unknown {
  return pointer
    .split('/')
    .slice(1)
    .reduce<any>(
      (value, key) => value?.[key.replace(/~1/g, '/').replace(/~0/g, '~')],
      imported.document
    );
}

/** Every origin's text, as the imported document has it. */
function originTexts(imported: ImportedDocx): unknown[] {
  return imported.origins.map((origin) =>
    resolve(imported, origin.textPointer)
  );
}

const PAGE_BREAK = '<w:r><w:br w:type="page"/></w:r>';
const BREAK_PARAGRAPH = `<w:p>${PAGE_BREAK}</w:p>`;

describe('import: breaks and origins', () => {
  it('starts the next paragraph on a new page for a break that ends one', async () => {
    const imported = await importDocx(
      await edited(
        [
          { name: 'paragraph', props: { text: 'Alpha' } },
          { name: 'paragraph', props: { text: 'Bravo' } },
        ],
        (xml) =>
          xml.replace(
            '<w:t xml:space="preserve">Alpha</w:t></w:r>',
            `<w:t xml:space="preserve">Alpha</w:t></w:r>${PAGE_BREAK}`
          )
      )
    );
    const [alpha, bravo] = flow(imported);
    expect(alpha.props.text).toBe('Alpha');
    expect(alpha.props.pageBreak).toBeUndefined();
    expect(bravo).toMatchObject({
      name: 'paragraph',
      props: { text: 'Bravo', pageBreak: true },
    });
  });

  it('keeps table-cell origins on the table after a break-only paragraph', async () => {
    const imported = await importDocx(
      await edited(
        [
          { name: 'paragraph', props: { text: 'Alpha' } },
          {
            name: 'table',
            props: {
              columns: [
                {
                  header: { content: 'Region' },
                  cells: [{ content: 'North' }],
                },
              ],
            },
          },
        ],
        (xml) => xml.replace('<w:tbl>', `${BREAK_PARAGRAPH}<w:tbl>`)
      )
    );
    const nodes = flow(imported);
    expect(nodes.map((node) => node.name)).toEqual([
      'paragraph',
      'paragraph',
      'table',
    ]);
    expect(nodes[1].props).toMatchObject({ text: '', pageBreak: true });
    const texts = originTexts(imported);
    expect(texts).toEqual(expect.arrayContaining(['Region', 'North']));
    expect(texts.every((text) => typeof text === 'string')).toBe(true);
  });

  it('keeps list-item origins on the list after a break-only paragraph', async () => {
    const imported = await importDocx(
      await edited(
        [
          { name: 'paragraph', props: { text: 'Alpha' } },
          { name: 'list', props: { items: ['One', 'Two'] } },
        ],
        (xml) => {
          const at = xml.indexOf('<w:p>', xml.indexOf('Alpha'));
          return `${xml.slice(0, at)}${BREAK_PARAGRAPH}${xml.slice(at)}`;
        }
      )
    );
    const nodes = flow(imported);
    expect(nodes.map((node) => node.name)).toEqual([
      'paragraph',
      'paragraph',
      'list',
    ]);
    // The break paragraph is a manual page break, kept as an empty paragraph.
    const texts = originTexts(imported);
    expect(texts).toEqual(['Alpha', '', 'One', 'Two']);
  });

  it('addresses a text box’s text from the slot the box takes', async () => {
    const imported = await importDocx(
      await edited(
        [
          { name: 'paragraph', props: { text: 'Alpha' } },
          {
            name: 'text-box',
            props: { renderAs: 'shape', width: 200, height: 100 },
            children: [{ name: 'paragraph', props: { text: 'Inside' } }],
          },
        ],
        (xml) =>
          xml.replace(
            /(Alpha<\/w:t><\/w:r>)<\/w:p><w:p>(?:(?!<w:p>).)*?(<w:r><w:drawing>)/s,
            '$1$2'
          )
      )
    );
    const nodes = flow(imported);
    expect(nodes.map((node) => node.name)).toEqual(['paragraph', 'text-box']);
    expect(originTexts(imported)).toEqual(['Alpha', 'Inside']);
  });
});
