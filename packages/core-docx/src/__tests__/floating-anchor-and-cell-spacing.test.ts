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
