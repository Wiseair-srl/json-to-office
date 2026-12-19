/**
 * One header part referenced by many sections is parsed once and charged
 * against an expansion budget each time a section expands it, so a small part
 * cannot be multiplied past the importer's element limit.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import { parseDocx } from '../parser';

/** A document whose `sections` sections all reference one large header. */
async function sharedHeader(sections: number): Promise<Buffer> {
  const zip = new AdmZip(
    await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          props: { header: [{ name: 'paragraph', props: { text: 'Head' } }] },
          children: [{ name: 'paragraph', props: { text: 'Body' } }],
        },
      ],
    } as never)
  );
  const xml = zip.readAsText('word/document.xml');
  const sectPr = /<w:sectPr[\s\S]*?<\/w:sectPr>/.exec(xml)![0];
  const headerPath = zip
    .getEntries()
    .map((entry) => entry.entryName)
    .find((name) => /^word\/header\d*\.xml$/.test(name))!;
  // A header of 2,000 paragraphs: about 6,000 elements.
  const header = zip.readAsText(headerPath);
  zip.updateFile(
    headerPath,
    Buffer.from(
      header.replace(
        /(<w:hdr[^>]*>)/,
        `$1${'<w:p><w:r><w:t>x</w:t></w:r></w:p>'.repeat(2000)}`
      )
    )
  );
  const breaks = `<w:p><w:pPr>${sectPr}</w:pPr></w:p>`.repeat(sections - 1);
  zip.updateFile(
    'word/document.xml',
    Buffer.from(xml.replace(/<w:body>/, `<w:body>${breaks}`))
  );
  return zip.toBuffer();
}

describe('header and footer expansion budget', () => {
  it('imports a shared header within the budget', async () => {
    const { ir } = parseDocx(await sharedHeader(3), {
      limits: { xml: { maxDepth: 256, maxElements: 100_000 } },
    });
    expect(ir.sections).toHaveLength(3);
    for (const section of ir.sections) {
      expect(section.headers?.default?.children.length).toBeGreaterThan(2000);
    }
  });

  it('refuses a shared header expanded past the budget', async () => {
    const bytes = await sharedHeader(40);
    expect(() =>
      parseDocx(bytes, {
        limits: { xml: { maxDepth: 256, maxElements: 100_000 } },
      })
    ).toThrow(
      expect.objectContaining({
        code: 'E_IMPORT_TOO_LARGE',
        message: expect.stringMatching(/Headers and footers/),
      })
    );
  });
});
