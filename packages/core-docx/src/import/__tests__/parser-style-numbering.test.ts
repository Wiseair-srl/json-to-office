/**
 * Numbering a paragraph style applies — `w:numPr` in the style, none on the
 * paragraph — reaches the imported paragraph; direct `numId` 0 still detaches.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import type { DocxIrParagraph } from '../../ir/types';
import { parseDocx } from '../parser';

async function withStyleNumbering(): Promise<{ bytes: Buffer; numId: string }> {
  const zip = new AdmZip(
    await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'list',
          props: { format: 'numbered', items: ['One', 'Two'] },
        },
      ],
    } as never)
  );
  const document = zip.readAsText('word/document.xml');
  const numId = /<w:numId w:val="(\d+)"\/>/.exec(document)![1];
  const styles = zip.readAsText('word/styles.xml');
  const style = (id: string, body: string) =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${id}"/>${body}</w:style>`;
  zip.updateFile(
    'word/styles.xml',
    Buffer.from(
      styles.replace(
        '</w:styles>',
        style(
          'Steps',
          `<w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="${numId}"/></w:numPr></w:pPr>`
        ) +
          style('StepsChild', '<w:basedOn w:val="Steps"/>') +
          style(
            'StepsOff',
            '<w:basedOn w:val="Steps"/><w:pPr><w:numPr><w:numId w:val="0"/></w:numPr></w:pPr>'
          ) +
          '</w:styles>'
      )
    )
  );
  const p = (styleId: string, text: string, extra = '') =>
    `<w:p><w:pPr><w:pStyle w:val="${styleId}"/>${extra}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
  zip.updateFile(
    'word/document.xml',
    Buffer.from(
      document.replace(
        /<w:body>[\s\S]*?(<w:sectPr)/,
        `<w:body>${p('Steps', 'styled')}${p('StepsChild', 'inherited')}${p('StepsOff', 'off')}${p('Steps', 'detached', '<w:numPr><w:numId w:val="0"/></w:numPr>')}$1`
      )
    )
  );
  return { bytes: zip.toBuffer(), numId };
}

describe('numbering inherited from a paragraph style', () => {
  it('resolves the style numbering unless the paragraph detaches', async () => {
    const { bytes, numId } = await withStyleNumbering();
    const { ir } = parseDocx(bytes);
    const byText = new Map(
      ir.sections[0].children
        .filter((b): b is DocxIrParagraph => b.kind === 'paragraph')
        .map((p) => [
          p.children.map((n) => (n.kind === 'text' ? n.text : '')).join(''),
          p.numbering,
        ])
    );
    expect(byText.get('styled')).toEqual({
      reference: `num${numId}`,
      level: 1,
    });
    expect(byText.get('inherited')).toEqual({
      reference: `num${numId}`,
      level: 1,
    });
    expect(byText.get('off')).toBeUndefined();
    expect(byText.get('detached')).toEqual({ none: true });
  });
});
