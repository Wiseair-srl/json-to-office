/**
 * A table row wrapped in a row-level content control (`w:tbl/w:sdt/w:sdtContent/w:tr`)
 * keeps its cells: the wrapper is dropped with a finding, the row is not.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import type { DocxIrTable } from '../../ir/types';
import { parseDocx } from '../parser';

const row = (text: string) =>
  `<w:tr><w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc></w:tr>`;

async function withBody(body: string): Promise<Buffer> {
  const zip = new AdmZip(
    await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [{ name: 'paragraph', props: { text: 'x' } }],
    } as never)
  );
  const xml = zip.readAsText('word/document.xml');
  zip.updateFile(
    'word/document.xml',
    Buffer.from(xml.replace(/<w:body>[\s\S]*?(<w:sectPr)/, `<w:body>${body}$1`))
  );
  return zip.toBuffer();
}

describe('rows inside row-level content controls', () => {
  it('reads the wrapped rows and notes the control', async () => {
    const { ir, findings } = parseDocx(
      await withBody(
        `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2000"/></w:tblGrid>${row('first')}<w:sdt><w:sdtPr/><w:sdtContent>${row('second')}${row('third')}</w:sdtContent></w:sdt></w:tbl><w:p/>`
      )
    );
    const table = ir.sections[0].children.find(
      (block): block is DocxIrTable => block.kind === 'table'
    );
    expect(table).toBeDefined();
    const texts = table!.rows.map((r) =>
      r.cells.flatMap((cell) =>
        cell.children.flatMap((block) =>
          block.kind === 'paragraph'
            ? block.children.flatMap((n) => (n.kind === 'text' ? [n.text] : []))
            : []
        )
      )
    );
    expect(texts).toEqual([['first'], ['second'], ['third']]);
    expect(findings.map((f) => f.construct)).toContain('content-control');
  });
});
