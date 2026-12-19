/**
 * Character style ids that sanitise to the same theme key (`A.B` and `AB`)
 * each keep a definition of their own: neither overwrites the other.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import { importDocx } from '../index';

async function twoCharacterStyles(): Promise<Buffer> {
  const zip = new AdmZip(
    await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [{ name: 'paragraph', props: { text: 'x' } }],
    } as never)
  );
  const style = (id: string, color: string) =>
    `<w:style w:type="character" w:styleId="${id}"><w:name w:val="${id} name"/><w:rPr><w:color w:val="${color}"/></w:rPr></w:style>`;
  zip.updateFile(
    'word/styles.xml',
    Buffer.from(
      zip
        .readAsText('word/styles.xml')
        .replace(
          '</w:styles>',
          `${style('A.B', 'FF0000')}${style('AB', '0000FF')}</w:styles>`
        )
    )
  );
  const run = (id: string, text: string) =>
    `<w:r><w:rPr><w:rStyle w:val="${id}"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const document = zip.readAsText('word/document.xml');
  zip.updateFile(
    'word/document.xml',
    Buffer.from(
      document.replace(
        /<w:body>[\s\S]*?(<w:sectPr)/,
        `<w:body><w:p>${run('A.B', 'red ')}${run('AB', 'blue')}</w:p>$1`
      )
    )
  );
  return zip.toBuffer();
}

describe('character style theme keys', () => {
  it('gives colliding sanitised ids distinct keys', async () => {
    const imported = await importDocx(await twoCharacterStyles());
    const characterStyles = (
      imported.theme as unknown as {
        characterStyles?: Record<string, { name?: string; color?: string }>;
      }
    ).characterStyles;
    expect(characterStyles).toBeDefined();
    const keys = Object.keys(characterStyles!);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
    const names = keys.map((key) => characterStyles![key].name);
    const text = JSON.stringify(imported.document);
    for (const key of keys) expect(text).toContain(`.${key}`);
    expect(names).toEqual(expect.arrayContaining(['A.B name', 'AB name']));
  });
});
