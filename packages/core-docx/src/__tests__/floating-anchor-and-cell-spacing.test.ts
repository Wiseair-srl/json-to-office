/**
 * Two things an imported document needs from the generator: a floating
 * drawing placed against the page anchors in the paragraph before it rather
 * than in an empty one, and a table cell can state its paragraph spacing.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../core/generator';

const documentXml = async (children: unknown[]): Promise<string> =>
  new AdmZip(
    await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [{ name: 'section', children }],
    } as never)
  ).readAsText('word/document.xml');

const box = (relative: string) => ({
  name: 'text-box',
  props: {
    renderAs: 'shape',
    width: 200,
    height: 50,
    floating: {
      horizontalPosition: { relative: 'margin', offset: 0 },
      verticalPosition: { relative, offset: 2000 },
      wrap: { type: 'none' },
    },
  },
  children: [{ name: 'paragraph', props: { text: 'Watermark' } }],
});

/** The body's top-level paragraphs, the text boxes' own taken out. */
const bodyParagraphs = (xml: string): string[] =>
  xml
    .replace(/<w:txbxContent>.*?<\/w:txbxContent>/gs, '')
    .replace(/<mc:Fallback>.*?<\/mc:Fallback>/gs, '')
    .match(/<w:p>.*?<\/w:p>|<w:p [^>]*>.*?<\/w:p>/gs) ?? [];

describe('a floating drawing placed against the page', () => {
  it('anchors in the paragraph before it, adding no line', async () => {
    const xml = await documentXml([
      { name: 'paragraph', props: { text: 'Before' } },
      box('page'),
      { name: 'paragraph', props: { text: 'After' } },
    ]);
    const paragraphs = bodyParagraphs(xml);
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]).toContain('>Before<');
    expect(paragraphs[0]).toContain('<wp:anchor');
  });

  it('keeps a paragraph of its own when placed against its paragraph', async () => {
    const xml = await documentXml([
      { name: 'paragraph', props: { text: 'Before' } },
      box('paragraph'),
      { name: 'paragraph', props: { text: 'After' } },
    ]);
    expect(bodyParagraphs(xml)).toHaveLength(3);
  });
});

describe('a table cell spacing', () => {
  it('overrides the theme tableCell style, cell over defaults', async () => {
    const xml = await documentXml([
      {
        name: 'table',
        props: {
          cellDefaults: { spacing: { before: 3 } },
          columns: [
            {
              cells: [
                { content: 'Default' },
                { content: 'Own', spacing: { before: 0, after: 6 } },
              ],
            },
          ],
        },
      },
    ]);
    const cell = (text: string) =>
      new RegExp(`<w:spacing[^>]*/>(?:(?!</w:p>).)*>${text}<`, 's')
        .exec(xml)?.[0]
        .match(/<w:spacing[^>]*\/>/)?.[0];
    expect(cell('Default')).toMatch(/w:before="60"/);
    expect(cell('Own')).toMatch(/w:before="0"/);
    expect(cell('Own')).toMatch(/w:after="120"/);
  });
});

describe('a table cell of several paragraphs', () => {
  const cellXml = async (content: unknown, cell: object = {}) => {
    const xml = await documentXml([
      {
        name: 'table',
        props: { columns: [{ cells: [{ content, ...cell }] }] },
      },
    ]);
    return /<w:tc>.*?<\/w:tc>/s.exec(xml)![0];
  };

  it('writes one paragraph per item, each with the cell spacing', async () => {
    const tc = await cellXml(['First', 'Second'], {
      spacing: { before: 0, after: 4 },
    });
    const paragraphs = tc.match(/<w:p>.*?<\/w:p>/gs)!;
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]).toContain('>First<');
    expect(paragraphs[1]).toContain('>Second<');
    for (const p of paragraphs) expect(p).toMatch(/w:after="80"/);
  });

  it('lets a paragraph item state its spacing, alignment and line', async () => {
    const tc = await cellXml([
      'Label',
      {
        name: 'paragraph',
        props: {
          text: 'Body',
          spacing: { before: 6, after: 0 },
          alignment: 'center',
          font: { lineSpacing: { type: 'exactly', value: 20 } },
        },
      },
    ]);
    const body = tc.match(/<w:p>.*?<\/w:p>/gs)![1];
    expect(body).toMatch(/w:before="120"/);
    expect(body).toMatch(/w:line="400"/);
    expect(body).toMatch(/<w:jc w:val="center"\/>/);
  });

  it('keeps a paragraph item with the next when it says so', async () => {
    const tc = await cellXml([
      { name: 'paragraph', props: { text: 'Label', keepNext: true } },
      'Body',
    ]);
    const [label, body] = tc.match(/<w:p>.*?<\/w:p>/gs)!;
    expect(label).toContain('<w:keepNext/>');
    expect(body).not.toContain('<w:keepNext/>');
  });
});

describe('a list whose items each carry space before and after', () => {
  it('writes them on every item, as Word does', async () => {
    const xml = await documentXml([
      {
        name: 'list',
        props: {
          items: ['One', 'Two', 'Three'],
          spacing: { before: 4, after: 3, item: 3, itemBefore: 4 },
        },
      },
    ]);
    const spacing = (text: string) =>
      new RegExp(`<w:spacing[^>]*/>(?:(?!</w:p>).)*>${text}<`, 's')
        .exec(xml)?.[0]
        .match(/<w:spacing[^>]*\/>/)?.[0];
    for (const text of ['One', 'Two', 'Three']) {
      expect(spacing(text)).toMatch(/w:before="80"/);
      expect(spacing(text)).toMatch(/w:after="60"/);
    }
  });
});

describe('a paragraph that ends in a line break', () => {
  it('gives its mark the text before the break, which sets the last line', async () => {
    const xml = await documentXml([
      { name: 'paragraph', props: { text: 'Title\n', font: { size: 20 } } },
    ]);
    const paragraph = /<w:p>(?:(?!<\/w:p>).)*>Title<.*?<\/w:p>/s.exec(xml)![0];
    const mark = /<w:pPr>.*?<w:rPr>(.*?)<\/w:rPr>.*?<\/w:pPr>/s.exec(
      paragraph
    )?.[1];
    expect(mark).toContain('<w:sz w:val="40"/>');
  });
});
