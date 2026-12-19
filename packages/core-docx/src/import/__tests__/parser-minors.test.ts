/**
 * Edge cases of the parser found in review: malformed values are reported or
 * read leniently, never thrown as raw errors or carried into the IR.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import type {
  DocxIrBlock,
  DocxIrInline,
  DocxIrTable,
  DocxIrTableOfContents,
} from '../../ir/types';
import { parseDocx } from '../parser';

const NS = {
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
  mc: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
  v: 'urn:schemas-microsoft-com:vml',
};
const xmlns = Object.entries(NS)
  .map(([prefix, uri]) => ` xmlns:${prefix}="${uri}"`)
  .join('');

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';

/** A generated package with one image, its body replaced by `body`. */
async function withBody(
  body: string,
  edit?: (zip: AdmZip) => void
): Promise<Buffer> {
  const zip = new AdmZip(
    await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [{ name: 'image', props: { svg, width: 10 } }],
    } as never)
  );
  const xml = zip.readAsText('word/document.xml');
  zip.updateFile(
    'word/document.xml',
    Buffer.from(
      xml.replace(
        /<w:body>[\s\S]*?(<w:sectPr)/,
        `<w:body><w:p xmlns:w="${NS.w}"/>${body}$1`
      )
    )
  );
  edit?.(zip);
  return zip.toBuffer();
}

/** The relationship id of the generated image, to point new markup at it. */
async function imageRelId(): Promise<string> {
  const zip = new AdmZip(await withBody(''));
  const rels = zip.readAsText('word/_rels/document.xml.rels');
  const match = /Id="([^"]+)"[^>]*Target="media\/[^"]+"/.exec(rels);
  if (!match) throw new Error('no image relationship');
  return match[1];
}

const run = (inner: string) => `<w:p${xmlns}><w:r>${inner}</w:r></w:p>`;

function inlines(blocks: DocxIrBlock[]): DocxIrInline[] {
  return blocks.flatMap((b) => (b.kind === 'paragraph' ? b.children : []));
}

function table(blocks: DocxIrBlock[]): DocxIrTable {
  const found = blocks.find((b): b is DocxIrTable => b.kind === 'table');
  if (!found) throw new Error('no table');
  return found;
}

const tbl = (tblPr: string) =>
  `<w:tbl${xmlns}><w:tblPr>${tblPr}</w:tblPr><w:tblGrid><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc><w:p><w:r><w:t>x</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`;

describe('parser review edge cases', () => {
  it('refuses a main part without w:body with the documented error', async () => {
    const zip = new AdmZip(await withBody(''));
    const xml = zip.readAsText('word/document.xml');
    zip.updateFile(
      'word/document.xml',
      Buffer.from(xml.replace(/<w:body>[\s\S]*<\/w:body>/, ''))
    );
    expect(() => parseDocx(zip.toBuffer())).toThrow(
      expect.objectContaining({ code: 'E_IMPORT_MALFORMED' })
    );
  });

  it('reads a fixed table layout from w:type', async () => {
    const { ir } = parseDocx(
      await withBody(
        tbl('<w:tblLayout w:type="fixed"/>') + tbl('') + `<w:p${xmlns}/>`
      )
    );
    const tables = ir.sections[0].children.filter(
      (b): b is DocxIrTable => b.kind === 'table'
    );
    expect(tables.map((t) => t.layout)).toEqual(['fixed', 'autofit']);
  });

  it('reads a percent-suffixed table width and a fiftieths one alike', async () => {
    for (const w of ['40%', '2000']) {
      const { ir } = parseDocx(
        await withBody(
          tbl(`<w:tblW w:w="${w}" w:type="pct"/>`) + `<w:p${xmlns}/>`
        )
      );
      expect(table(ir.sections[0].children).width).toEqual({
        kind: 'percent',
        value: 40,
      });
    }
  });

  it('keeps a later TOC entry free of its page number without a tab', async () => {
    const pageRef = (page: string) =>
      `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PAGEREF _Toc1 \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>${page}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`;
    const body =
      `<w:p${xmlns}><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> TOC \\o "1-3" \\p "-" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>First</w:t></w:r><w:r><w:t>-</w:t></w:r>${pageRef('1')}</w:p>` +
      `<w:p${xmlns}><w:r><w:t>Second</w:t></w:r><w:r><w:t xml:space="preserve"> - </w:t></w:r>${pageRef('2')}</w:p>` +
      `<w:p${xmlns}><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
    const { ir } = parseDocx(await withBody(body));
    const toc = ir.sections[0].children.find(
      (b): b is DocxIrTableOfContents => b.kind === 'toc'
    );
    expect(toc?.cachedEntries?.map((e) => e.text)).toEqual([
      'First-',
      'Second -',
    ]);
  });

  it('drops an out-of-range symbol code with a finding instead of throwing', async () => {
    const { ir, findings } = parseDocx(
      await withBody(
        run('<w:sym w:font="Wingdings" w:char="FFFFFFF"/>') +
          run('<w:sym w:font="Wingdings" w:char="F0A7zz"/>') +
          run('<w:sym w:font="Symbol" w:char="F0A7"/>')
      )
    );
    const texts = inlines(ir.sections[0].children).flatMap((n) =>
      n.kind === 'text' ? [n.text] : []
    );
    expect(texts).toEqual(['\u00A7']);
    const symbols = findings.filter((f) => f.construct === 'symbol');
    expect(symbols).toHaveLength(3);
    expect(symbols.filter((f) => /dropped/.test(f.detail ?? ''))).toHaveLength(
      2
    );
  });

  it('reports art borders in paragraph defaults, paragraph styles and table styles', async () => {
    const bytes = await withBody('', (zip) => {
      const styles = zip.readAsText('word/styles.xml');
      const art = '<w:top w:val="apples" w:sz="4"/>';
      zip.updateFile(
        'word/styles.xml',
        Buffer.from(
          styles
            .replace(/<w:docDefaults>[\s\S]*?<\/w:docDefaults>/, '')
            .replace(
              /(<w:styles[^>]*>)/,
              `$1<w:docDefaults><w:pPrDefault><w:pPr><w:pBdr>${art}</w:pBdr></w:pPr></w:pPrDefault></w:docDefaults>` +
                `<w:style w:type="paragraph" w:styleId="ArtPara"><w:name w:val="Art Para"/><w:pPr><w:pBdr>${art}</w:pBdr></w:pPr></w:style>` +
                `<w:style w:type="table" w:styleId="ArtTable"><w:name w:val="Art Table"/><w:tblPr><w:tblBorders>${art}</w:tblBorders></w:tblPr></w:style>`
            )
        )
      );
    });
    const { findings } = parseDocx(bytes);
    const details = findings
      .filter((f) => f.construct === 'art-border')
      .map((f) => f.detail);
    expect(details).toEqual(
      expect.arrayContaining([
        'paragraph defaults (w:docDefaults)',
        'style ArtPara',
        'table style ArtTable',
      ])
    );
  });

  it('never carries a non-numeric drawing size into the IR', async () => {
    const id = await imageRelId();
    const drawing = `<w:drawing><wp:inline><wp:extent cx="abc" cy="9525"/><wp:docPr id="1" name="p"/><a:graphic><a:graphicData uri="${NS.pic}"><pic:pic><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
    const vml = `<w:pict><v:shape style="width:1.2.3pt;height:10pt"><v:imagedata r:id="${id}"/></v:shape></w:pict>`;
    const { ir, findings } = parseDocx(await withBody(run(drawing) + run(vml)));
    const images = inlines(ir.sections[0].children).filter(
      (n) => n.kind === 'image'
    );
    expect(images).toHaveLength(2);
    for (const image of images) {
      if (image.kind !== 'image') throw 0;
      expect(Number.isFinite(image.widthEmu)).toBe(true);
      expect(Number.isFinite(image.heightEmu)).toBe(true);
    }
    expect(images.map((i) => (i.kind === 'image' ? i.widthEmu : -1))).toEqual([
      0, 0,
    ]);
    expect(
      findings.filter(
        (f) =>
          f.construct === 'unknown-element' &&
          /malformed drawing size/.test(f.detail ?? '')
      )
    ).toHaveLength(2);
  });

  it('reports a w-prefixed paragraph in an unknown namespace', async () => {
    const custom = `<w:p xmlns:w="urn:custom"><w:r><w:t>hidden</w:t></w:r></w:p>`;
    const { ir, findings } = parseDocx(await withBody(custom));
    expect(JSON.stringify(ir.sections[0].children)).not.toContain('hidden');
    expect(
      findings
        .filter((f) => f.construct === 'unknown-element')
        .map((f) => f.detail)
    ).toContain('{urn:custom}p');
  });

  it('uses the VML preview when the modern picture has no image', async () => {
    const id = await imageRelId();
    const alternate = (fallbackId: string) =>
      `<mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:inline><wp:extent cx="9525" cy="9525"/><wp:docPr id="1" name="p"/><a:graphic><a:graphicData uri="${NS.pic}"><pic:pic><pic:blipFill><a:blip r:embed="rIdMissing"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></mc:Choice><mc:Fallback>${fallbackId ? `<w:pict><v:shape style="width:10pt;height:10pt"><v:imagedata r:id="${fallbackId}"/></v:shape></w:pict>` : ''}</mc:Fallback></mc:AlternateContent>`;

    const kept = parseDocx(await withBody(run(alternate(id))));
    expect(
      inlines(kept.ir.sections[0].children).filter((n) => n.kind === 'image')
    ).toHaveLength(1);

    const lost = parseDocx(await withBody(run(alternate(''))));
    expect(
      inlines(lost.ir.sections[0].children).filter((n) => n.kind === 'image')
    ).toHaveLength(0);
    expect(lost.findings.map((f) => f.construct)).toContain(
      'unsupported-image'
    );
  });
});
