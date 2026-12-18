/**
 * `.docx` → DocxIR, checked against documents this package generated: what
 * went in as IR has to come back as IR.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import { validateDocxIr } from '../../ir/validation';
import type {
  DocxIrBlock,
  DocxIrInline,
  DocxIrParagraph,
} from '../../ir/types';
import { DocxImportError } from '../package';
import { parseDocx } from '../parser';

const RENDERERS = ['docxjs', 'office-open'] as const;

async function generate(
  children: unknown[],
  renderer: string = 'docxjs',
  props: Record<string, unknown> = {},
  sectionProps: Record<string, unknown> = {}
): Promise<Buffer> {
  return generateBufferFromJson({
    name: 'docx',
    renderer,
    props: { theme: 'minimal', ...props },
    children: [{ name: 'section', props: sectionProps, children }],
  } as never);
}

/** Inline nodes as compact strings: text, with `<kind>` for the rest. */
function shape(nodes: DocxIrInline[]): string[] {
  return nodes.flatMap((node) => {
    switch (node.kind) {
      case 'text':
        return [node.text];
      case 'hyperlink':
        return [
          `<link ${node.target.kind === 'external' ? node.target.url : `#${node.target.anchor}`}>`,
          ...shape(node.children),
          '</link>',
        ];
      case 'field':
        return [`<field ${node.instruction}=${node.cachedText ?? ''}>`];
      case 'bookmarkStart':
      case 'bookmarkEnd':
        return [];
      default:
        return [`<${node.kind}>`];
    }
  });
}

function paragraphs(blocks: DocxIrBlock[]): DocxIrParagraph[] {
  return blocks.filter((b): b is DocxIrParagraph => b.kind === 'paragraph');
}

describe.each(RENDERERS)('parseDocx on %s output', (renderer) => {
  it('reads paragraphs with their style, formatting and runs', async () => {
    const { ir } = parseDocx(
      await generate(
        [
          { name: 'heading', props: { text: 'Overview', level: 2 } },
          {
            name: 'paragraph',
            props: {
              text: 'Revenue **grew** by *12%*.',
              alignment: 'justify',
              spacing: { before: 6, after: 12 },
              indent: { left: 720, firstLine: 360 },
              keepNext: true,
            },
          },
        ],
        renderer
      )
    );
    const [heading, body] = paragraphs(ir.sections[0].children);
    expect(heading.styleId).toBe('Heading2');
    expect(shape(heading.children)).toEqual(['Overview']);
    expect(body.formatting).toMatchObject({
      alignment: 'justified',
      spacing: { beforeTwips: 120, afterTwips: 240 },
      indent: { leftTwips: 720, firstLineTwips: 360 },
      keepNext: true,
    });
    expect(
      body.children
        .filter((n) => n.kind !== 'bookmarkEnd')
        .map((n) =>
          n.kind === 'text'
            ? `${n.text}|${n.formatting?.bold ? 'b' : ''}${n.formatting?.italic ? 'i' : ''}`
            : n.kind
        )
    ).toEqual(['Revenue |', 'grew|b', ' by |', '12%|i', '.|']);
    expect(validateDocxIr(ir)).toEqual([]);
  });

  it('reads links, fields and notes as nodes, not as text', async () => {
    const { ir } = parseDocx(
      await generate(
        [
          {
            name: 'paragraph',
            props: {
              text: 'See [the docs](https://x.test/a).[^n]',
              footnotes: [{ id: 'n', text: 'A note.' }],
            },
          },
          { name: 'paragraph', props: { text: 'Page {PAGE}' } },
        ],
        renderer
      )
    );
    const [body, page] = paragraphs(ir.sections[0].children);
    expect(shape(body.children)).toEqual([
      'See ',
      '<link https://x.test/a>',
      'the docs',
      '</link>',
      '.',
      '<noteReference>',
    ]);
    expect(shape(page.children)).toEqual([
      'Page ',
      expect.stringMatching(/^<field PAGE=/),
    ]);
    expect(ir.footnotes).toHaveLength(1);
    expect(
      paragraphs(ir.footnotes[0].children)
        .flatMap((p) => shape(p.children))
        .join('')
        .trim()
    ).toBe('A note.');
  });

  it('reads list paragraphs with the numbering definition they use', async () => {
    const { ir } = parseDocx(
      await generate(
        [
          {
            name: 'list',
            props: {
              format: 'numbered',
              items: ['First', { text: 'Nested', level: 1 }, 'Second'],
            },
          },
        ],
        renderer
      )
    );
    const items = paragraphs(ir.sections[0].children);
    const numbering = items.map((p) => p.numbering);
    expect(numbering.map((n) => (n && !n.none ? n.level : -1))).toEqual([
      0, 1, 0,
    ]);
    const reference =
      numbering[0] && !numbering[0].none && numbering[0].reference;
    const definition = ir.numbering.find((n) => n.reference === reference);
    expect(definition?.levels[0]).toMatchObject({
      level: 0,
      format: 'decimal',
      text: '%1.',
    });
    expect(validateDocxIr(ir)).toEqual([]);
  });

  it('reads a table as rows of cells holding blocks', async () => {
    const { ir } = parseDocx(
      await generate(
        [
          {
            name: 'table',
            props: {
              columns: [
                {
                  width: '40%',
                  header: { content: 'Region' },
                  cells: [
                    { content: 'North' },
                    { content: 'South', backgroundColor: '#F2F2F2' },
                  ],
                },
                {
                  header: { content: 'Uptime' },
                  cells: [{ content: '99' }, { content: '98' }],
                },
              ],
            },
          },
        ],
        renderer
      )
    );
    const table = ir.sections[0].children.find((b) => b.kind === 'table');
    if (table?.kind !== 'table') throw new Error('no table');
    expect(table.columnGrid.values).toHaveLength(2);
    expect(
      table.rows.map((row) =>
        row.cells.map((cell) =>
          paragraphs(cell.children)
            .flatMap((p) => shape(p.children))
            .join('')
        )
      )
    ).toEqual([
      ['Region', 'Uptime'],
      ['North', '99'],
      ['South', '98'],
    ]);
    expect(table.rows[0].isHeader).toBe(true);
    expect(table.rows[2].cells[0].shading?.fill.hex).toBe('F2F2F2');
    expect(table.rows[1].cells[0].children[0].id).toMatch(/\.r1\.c0\.b0$/);
    expect(validateDocxIr(ir)).toEqual([]);
  });

  it('reads page setup, a header and a footer from the section', async () => {
    const { ir } = parseDocx(
      await generate(
        [{ name: 'paragraph', props: { text: 'Body' } }],
        renderer,
        {},
        {
          page: {
            size: 'A4',
            margins: { top: 1000, bottom: 1100, left: 1200, right: 1300 },
          },
          header: [{ name: 'paragraph', props: { text: 'Report' } }],
          footer: [
            {
              name: 'paragraph',
              props: { text: 'Page {PAGE} of {TOTAL_PAGES}' },
            },
          ],
        }
      )
    );
    const [section] = ir.sections;
    expect(section.properties.page).toMatchObject({
      widthTwips: 11906,
      heightTwips: 16838,
      orientation: 'portrait',
      margins: {
        topTwips: 1000,
        bottomTwips: 1100,
        leftTwips: 1200,
        rightTwips: 1300,
      },
    });
    const text = (blocks: DocxIrBlock[] | undefined) =>
      paragraphs(blocks ?? []).flatMap((p) => shape(p.children));
    expect(text(section.headers?.default?.children)).toEqual(['Report']);
    expect(text(section.footers?.default?.children)).toEqual([
      'Page ',
      expect.stringMatching(/^<field PAGE=/),
      ' of ',
      expect.stringMatching(/^<field NUMPAGES=/),
    ]);
  });

  it('reads an embedded image as a resource, by content', async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="red"/></svg>';
    const { ir } = parseDocx(
      await generate(
        [
          { name: 'image', props: { svg, width: 200 } },
          { name: 'image', props: { svg, width: 100 } },
        ],
        renderer
      )
    );
    const images = paragraphs(ir.sections[0].children).flatMap((p) =>
      p.children.filter((n) => n.kind === 'image')
    );
    expect(images).toHaveLength(2);
    if (images[0].kind !== 'image' || images[1].kind !== 'image') throw 0;
    // The same picture twice is one resource.
    expect(images[0].resourceId).toBe(images[1].resourceId);
    expect(images[0].widthEmu).toBe(200 * 9525);
    const resource = ir.resources.find((r) => r.id === images[0].resourceId);
    expect(resource?.mediaType).toBe('image/svg+xml');
    expect(resource?.fallbackResourceId).toBeDefined();
    expect(validateDocxIr(ir)).toEqual([]);
  });

  it('reads a table of contents as one block with its cached entries', async () => {
    const { ir } = parseDocx(
      await generate(
        [
          { name: 'toc', props: {} },
          { name: 'heading', props: { text: 'Overview', level: 1 } },
          { name: 'heading', props: { text: 'Detail', level: 2 } },
        ],
        renderer
      )
    );
    const toc = ir.sections[0].children.find((b) => b.kind === 'toc');
    if (toc?.kind !== 'toc') throw new Error('no toc');
    expect(toc.cachedEntries?.map((e) => [e.text, e.level])).toEqual([
      ['Overview', 1],
      ['Detail', 2],
    ]);
    expect(toc.hyperlink).toBe(true);
  });

  it('gives the same IR for the same bytes', async () => {
    const bytes = await generate(
      [
        { name: 'heading', props: { text: 'A' } },
        { name: 'paragraph', props: { text: 'B **c**' } },
      ],
      renderer
    );
    expect(parseDocx(bytes).ir).toEqual(parseDocx(bytes).ir);
  });
});

describe('what the importer refuses', () => {
  const repack = async (edit: (zip: AdmZip) => void): Promise<Buffer> => {
    const zip = new AdmZip(
      await generate([{ name: 'paragraph', props: { text: 'x' } }])
    );
    edit(zip);
    return zip.toBuffer();
  };

  it('refuses a file that is not a ZIP archive', () => {
    expect(() => parseDocx(Buffer.from('not a docx'))).toThrow(
      expect.objectContaining({ code: 'E_IMPORT_NOT_DOCX' })
    );
  });

  it('refuses a macro-enabled package', async () => {
    const bytes = await repack((zip) =>
      zip.addFile('word/vbaProject.bin', Buffer.from([1, 2, 3]))
    );
    expect(() => parseDocx(bytes)).toThrow(DocxImportError);
    expect(() => parseDocx(bytes)).toThrow(
      expect.objectContaining({ code: 'E_IMPORT_MACRO_ENABLED' })
    );
  });

  it('refuses a document type declaration, so no entity is ever expanded', async () => {
    const bytes = await repack((zip) => {
      const xml = zip.readAsText('word/document.xml');
      zip.updateFile(
        'word/document.xml',
        Buffer.from(
          xml.replace(
            /<\?xml[^>]*\?>/,
            '$&<!DOCTYPE d [<!ENTITY x SYSTEM "file:///etc/passwd">]>'
          )
        )
      );
    });
    expect(() => parseDocx(bytes)).toThrow(
      expect.objectContaining({ code: 'E_IMPORT_MALFORMED' })
    );
  });

  it('refuses a part that inflates past the cap', async () => {
    const bytes = await repack((zip) =>
      zip.updateFile(
        'word/document.xml',
        Buffer.from(
          `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${'<w:p/>'.repeat(200_000)}</w:body></w:document>`
        )
      )
    );
    expect(() =>
      parseDocx(bytes, {
        limits: { maxPartBytes: 64 * 1024 },
      })
    ).toThrow(expect.objectContaining({ code: 'E_IMPORT_TOO_LARGE' }));
  });
});
