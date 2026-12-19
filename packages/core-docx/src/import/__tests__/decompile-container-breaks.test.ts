/**
 * A break stays in the container it is in: a text box's or a header's break
 * never reaches the body flow, and a break-only paragraph with nothing else
 * in its container still reaches the output.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import { importDocx, type ImportedDocx } from '../index';

type Node = { name: string; props: Record<string, any>; children?: Node[] };

const PAGE_BREAK = '<w:r><w:br w:type="page"/></w:r>';

async function edited(
  section: Record<string, unknown>,
  children: unknown[],
  part: string,
  rewrite: (xml: string) => string
): Promise<Buffer> {
  const zip = new AdmZip(
    await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [{ name: 'section', props: section, children }],
    } as never)
  );
  const xml = zip.readAsText(part);
  const next = rewrite(xml);
  if (next === xml) throw new Error('The edit changed nothing');
  zip.updateFile(part, Buffer.from(next));
  return zip.toBuffer();
}

function root(imported: ImportedDocx): Node[] {
  return (imported.document as unknown as Node).children ?? [];
}

/** Every node of the document, depth first. */
function everyNode(value: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(value)) value.forEach((entry) => everyNode(entry, out));
  else if (value && typeof value === 'object') {
    const node = value as Node;
    if (typeof node.name === 'string') out.push(node);
    Object.values(node).forEach((entry) => everyNode(entry, out));
  }
  return out;
}

function breaks(imported: ImportedDocx): Node[] {
  return everyNode(imported.document).filter(
    (node) => node.props?.pageBreak === true
  );
}

describe('import: breaks stay in their container', () => {
  it('keeps a text box break out of the body flow and records it', async () => {
    const imported = await importDocx(
      await edited(
        {},
        [
          { name: 'paragraph', props: { text: 'Alpha' } },
          {
            name: 'text-box',
            props: { renderAs: 'shape', width: 200, height: 100 },
            children: [{ name: 'paragraph', props: { text: 'Inside' } }],
          },
          { name: 'paragraph', props: { text: 'Bravo' } },
        ],
        'word/document.xml',
        (xml) =>
          xml.replace(
            '<w:t xml:space="preserve">Inside</w:t></w:r>',
            `<w:t xml:space="preserve">Inside</w:t></w:r>${PAGE_BREAK}`
          )
      )
    );
    expect(breaks(imported)).toEqual([]);
    expect(imported.report.findings).toContainEqual(
      expect.objectContaining({
        construct: 'contained-break',
        outcome: 'drop',
        detail: 'page break inside a text box',
      })
    );
  });

  it('keeps a header break out of the body flow and records it', async () => {
    const imported = await importDocx(
      await edited(
        { header: [{ name: 'paragraph', props: { text: 'Head' } }] },
        [{ name: 'paragraph', props: { text: 'Alpha' } }],
        'word/header1.xml',
        (xml) =>
          xml.replace(/(<w:t[^>]*>Head<\/w:t><\/w:r>)/, `$1${PAGE_BREAK}`)
      )
    );
    expect(breaks(imported)).toEqual([]);
    expect(imported.report.findings).toContainEqual(
      expect.objectContaining({
        construct: 'contained-break',
        outcome: 'drop',
        detail: 'page break inside a header or footer',
      })
    );
  });

  it('records a leading text box break instead of keeping its flag', async () => {
    const imported = await importDocx(
      await edited(
        {},
        [
          { name: 'paragraph', props: { text: 'Alpha' } },
          {
            name: 'text-box',
            props: { renderAs: 'shape', width: 200, height: 100 },
            children: [{ name: 'paragraph', props: { text: 'Inside' } }],
          },
          { name: 'paragraph', props: { text: 'Bravo' } },
        ],
        'word/document.xml',
        (xml) =>
          xml.replace(
            '<w:t xml:space="preserve">Inside</w:t>',
            '<w:br w:type="column"/><w:t xml:space="preserve">Inside</w:t>'
          )
      )
    );
    const flagged = everyNode(imported.document).filter(
      (node) => node.props?.pageBreak || node.props?.columnBreak
    );
    expect(flagged).toEqual([]);
    expect(JSON.stringify(imported.document)).toContain('Inside');
    expect(imported.report.findings).toContainEqual(
      expect.objectContaining({
        construct: 'contained-break',
        outcome: 'drop',
        detail: 'column break inside a text box',
      })
    );
  });

  it('records a leading header break instead of keeping its flag', async () => {
    const imported = await importDocx(
      await edited(
        { header: [{ name: 'paragraph', props: { text: 'Head' } }] },
        [{ name: 'paragraph', props: { text: 'Alpha' } }],
        'word/header1.xml',
        (xml) =>
          xml.replace(/(<w:t[^>]*>Head<\/w:t>)/, '<w:br w:type="page"/>$1')
      )
    );
    expect(breaks(imported)).toEqual([]);
    expect(JSON.stringify(imported.document)).toContain('Head');
    expect(imported.report.findings).toContainEqual(
      expect.objectContaining({
        construct: 'contained-break',
        outcome: 'drop',
        detail: 'page break inside a header or footer',
      })
    );
  });

  it('keeps a leading body break on its paragraph', async () => {
    const imported = await importDocx(
      await edited(
        {},
        [
          { name: 'paragraph', props: { text: 'Alpha' } },
          { name: 'paragraph', props: { text: 'Bravo' } },
        ],
        'word/document.xml',
        (xml) =>
          xml.replace(
            '<w:t xml:space="preserve">Bravo</w:t>',
            '<w:br w:type="page"/><w:t xml:space="preserve">Bravo</w:t>'
          )
      )
    );
    expect(breaks(imported)).toEqual([
      expect.objectContaining({
        name: 'paragraph',
        props: expect.objectContaining({ text: 'Bravo', pageBreak: true }),
      }),
    ]);
    expect(imported.report.findings).not.toContainEqual(
      expect.objectContaining({ construct: 'contained-break' })
    );
  });

  it('keeps a break-only paragraph that is all its container holds', async () => {
    const imported = await importDocx(
      await edited(
        {},
        [{ name: 'paragraph', props: { text: 'Alpha' } }],
        'word/document.xml',
        (xml) =>
          xml.replace(
            '<w:r><w:t xml:space="preserve">Alpha</w:t></w:r>',
            PAGE_BREAK
          )
      )
    );
    const found = breaks(imported);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      name: 'paragraph',
      props: { text: '', pageBreak: true },
    });
    expect(root(imported)).toHaveLength(1);
    expect(JSON.stringify(imported.document)).not.toContain('Alpha');
  });
});
