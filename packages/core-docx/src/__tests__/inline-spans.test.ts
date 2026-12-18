/**
 * Inline spans, from authored text to the runs in `word/document.xml`, on both
 * renderers: the grammar is pinned in `ir/__tests__/inline.test.ts`; this pins
 * that what it produces reaches the file.
 */
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../core/generator';

async function part(buffer: Buffer, name: string): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  return zip.file(name)!.async('string');
}

const document = (text: string, renderer: string, props = {}) =>
  ({
    name: 'docx',
    renderer,
    props: { theme: 'minimal', ...props },
    children: [{ name: 'paragraph', props: { text } }],
  }) as never;

/** The `w:rPr` of the run whose text is `text`. */
function runProperties(xml: string, text: string): string {
  const run = new RegExp(
    `<w:r>(?:(?!</w:r>).)*<w:t[^>]*>${text}</w:t></w:r>`,
    's'
  ).exec(xml)?.[0];
  if (!run) throw new Error(`No run holds "${text}"`);
  return /<w:rPr>.*<\/w:rPr>/s.exec(run)?.[0] ?? '';
}

describe.each(['docxjs', 'office-open'])('inline spans on %s', (renderer) => {
  it('writes direct attributes onto the run', async () => {
    const xml = await part(
      await generateBufferFromJson(
        document(
          'CO[2]{script=sub} is [high]{color=C00000 highlight=yellow strike=double shade=EEEEEE}',
          renderer
        )
      ),
      'word/document.xml'
    );
    expect(runProperties(xml, '2')).toContain('w:val="subscript"');
    const high = runProperties(xml, 'high');
    expect(high).toContain('<w:color w:val="C00000"/>');
    expect(high).toContain('<w:highlight w:val="yellow"/>');
    expect(high).toContain('<w:dstrike');
    expect(high).toMatch(/<w:shd [^>]*w:fill="EEEEEE"/);
  });

  it('defines a theme character style and points the run at it', async () => {
    const buffer = await generateBufferFromJson(
      document('The value [exceeds]{.warning} it', renderer, {
        themeOverrides: {
          characterStyles: { warning: { color: '#C00000', caps: 'small' } },
        },
      })
    );
    const styles = await part(buffer, 'word/styles.xml');
    expect(styles).toMatch(
      /<w:style w:type="character"[^>]*w:styleId="warning"/
    );
    expect(
      runProperties(await part(buffer, 'word/document.xml'), 'exceeds')
    ).toContain('<w:rStyle w:val="warning"/>');
  });

  it('refuses a style the theme does not define, naming the node', async () => {
    await expect(
      generateBufferFromJson(document('[x]{.missing}', renderer))
    ).rejects.toThrow(/Unknown character style "missing"/);
  });

  it('refuses a misspelt key at validation, with the path of the text', async () => {
    await expect(
      generateBufferFromJson(document('[x]{colour=C00000}', renderer))
    ).rejects.toMatchObject({
      validationErrors: [
        expect.objectContaining({
          path: '/children/0/props/text',
          code: 'invalid_inline_span',
        }),
      ],
    });
  });
});
