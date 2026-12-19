/**
 * Word behaviours the importer has to apply itself, because no prop states
 * them: contextual spacing, the paragraph mark's size, theme fonts named
 * beside a fallback, and an author's spacer that carries a section bookmark.
 * Each is found by a round trip of a real document and checked here on a
 * generated one, edited the way Word writes it.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import { importDocx, type ImportedDocx } from '../index';

type Node = { name: string; props: Record<string, any> };

async function generated(
  children: unknown[],
  edit: (xml: string) => string
): Promise<Buffer> {
  const zip = new AdmZip(
    await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [{ name: 'section', children }],
    } as never)
  );
  const xml = zip.readAsText('word/document.xml');
  const next = edit(xml);
  if (next === xml) throw new Error('The edit changed nothing');
  zip.updateFile('word/document.xml', Buffer.from(next));
  return zip.toBuffer();
}

function flow(imported: ImportedDocx): Node[] {
  return (
    (imported.document as unknown as { children: Array<{ children: Node[] }> })
      .children[0].children ?? []
  );
}

const paragraphs = (texts: string[]) =>
  texts.map((text) => ({ name: 'paragraph', props: { text } }));

describe('contextual spacing', () => {
  it('drops the space between paragraphs of one style, not around them', async () => {
    const imported = await importDocx(
      await generated(paragraphs(['One', 'Two', 'Three']), (xml) =>
        xml.replaceAll(
          '<w:spacing/>',
          '<w:contextualSpacing/><w:spacing w:before="120" w:after="240"/>'
        )
      )
    );
    // A side left out is the generated style's, which has none.
    const space = (node: Node) => ({
      before: node.props.spacing?.before ?? 0,
      after: node.props.spacing?.after ?? 0,
    });
    const [one, two, three] = flow(imported);
    expect(space(one)).toEqual({ before: 6, after: 0 });
    expect(space(two)).toEqual({ before: 0, after: 0 });
    expect(space(three)).toEqual({ before: 0, after: 12 });
  });
});

describe('an empty paragraph', () => {
  it('is as tall as its paragraph mark says', async () => {
    const imported = await importDocx(
      await generated(paragraphs(['Above', 'x', 'Below']), (xml) =>
        xml.replace(
          /<w:p><w:pPr>(<w:pStyle w:val="Normal"\/><w:spacing\/>)<\/w:pPr><w:r><w:t xml:space="preserve">x<\/w:t><\/w:r><\/w:p>/,
          '<w:p><w:pPr>$1<w:rPr><w:sz w:val="40"/></w:rPr></w:pPr></w:p>'
        )
      )
    );
    expect(flow(imported)[1].props).toMatchObject({
      text: '',
      font: { size: 20 },
    });
  });
});

describe('a theme font named beside a fallback', () => {
  it('takes the theme font, as Word does', async () => {
    const imported = await importDocx(
      await generated(paragraphs(['Themed']), (xml) =>
        xml.replace(
          '<w:t xml:space="preserve">Themed',
          '<w:rPr><w:rFonts w:ascii="Fallback Sans" w:hAnsi="Fallback Sans" w:asciiTheme="majorHAnsi" w:hAnsiTheme="majorHAnsi"/></w:rPr><w:t xml:space="preserve">Themed'
        )
      )
    );
    expect(JSON.stringify(flow(imported))).not.toContain('Fallback Sans');
  });
});

describe('a section bookmark on an author spacer', () => {
  it('keeps the spacer, which the generator never writes', async () => {
    const imported = await importDocx(
      await generated(paragraphs(['Spacer', 'Text']), (xml) =>
        xml.replace(
          /<w:p><w:pPr><w:pStyle w:val="Normal"\/><w:spacing\/><\/w:pPr>(<w:bookmarkStart[^>]*_Section_1[^>]*\/>)<w:r><w:t xml:space="preserve">Spacer<\/w:t><\/w:r><\/w:p>/,
          '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="1200" w:lineRule="exact"/></w:pPr>$1</w:p>'
        )
      )
    );
    const nodes = flow(imported);
    expect(nodes).toHaveLength(2);
    expect(nodes[0].props.text).toBe('');
    expect(JSON.stringify(nodes[0].props)).toContain('"value":60');
  });
});

describe('a border written on every heading of a level', () => {
  it('goes into that level’s theme style', async () => {
    const imported = await importDocx(
      await generated(
        [
          { name: 'heading', props: { text: 'One', level: 1 } },
          { name: 'paragraph', props: { text: 'Body' } },
          { name: 'heading', props: { text: 'Two', level: 1 } },
        ],
        (xml) =>
          xml.replaceAll(
            '<w:pStyle w:val="Heading1"/>',
            '<w:pStyle w:val="Heading1"/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="586CC9"/></w:pBdr>'
          )
      )
    );
    const styles = imported.theme.styles as Record<string, any>;
    expect(styles.heading1.borders.bottom).toMatchObject({
      style: 'single',
      size: 12,
      color: '#586CC9',
    });
    expect(
      imported.report.findings.some((f) => f.construct === 'paragraph-border')
    ).toBe(false);
  });
});

describe('a table style with a header row and bands', () => {
  it('gives each cell the part of the style its row turns on', async () => {
    const source = await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          children: [
            {
              name: 'table',
              props: {
                columns: [
                  {
                    header: { content: 'Head' },
                    cells: [
                      { content: 'a' },
                      { content: 'b' },
                      { content: 'c' },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    } as never);
    const zip = new AdmZip(source);
    const style =
      '<w:style w:type="table" w:styleId="Banded"><w:name w:val="Banded"/>' +
      '<w:tblStylePr w:type="firstRow"><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="112233"/></w:tcPr></w:tblStylePr>' +
      '<w:tblStylePr w:type="band1Horz"><w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="EEEEEE"/></w:tcPr></w:tblStylePr>' +
      '</w:style>';
    zip.updateFile(
      'word/styles.xml',
      Buffer.from(
        zip
          .readAsText('word/styles.xml')
          .replace('</w:styles>', `${style}</w:styles>`)
      )
    );
    zip.updateFile(
      'word/document.xml',
      Buffer.from(
        zip
          .readAsText('word/document.xml')
          .replace(
            '<w:tblPr>',
            '<w:tblPr><w:tblStyle w:val="Banded"/><w:tblLook w:firstRow="1" w:noHBand="0"/>'
          )
      )
    );
    const imported = await importDocx(zip.toBuffer());
    const table = flow(imported).find((n) => n.name === 'table')!;
    const column = table.props.columns[0];
    const fill = (cell: Record<string, any>, defaults?: Record<string, any>) =>
      cell.backgroundColor ?? defaults?.backgroundColor;
    expect(fill(column.header, table.props.headerCellDefaults)).toBe('#112233');
    expect(
      column.cells.map((cell: Record<string, any>) =>
        fill(cell, table.props.cellDefaults)
      )
    ).toEqual(['#EEEEEE', 'transparent', '#EEEEEE']);
  });
});

describe("Word's compatibility mode", () => {
  const generate = (props: Record<string, unknown>) =>
    generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal', ...props },
      children: [
        {
          name: 'section',
          children: [{ name: 'paragraph', props: { text: 'x' } }],
        },
      ],
    } as never);

  it('comes back when it is an older one', async () => {
    const imported = await importDocx(
      await generate({ compatibilityMode: 14 })
    );
    expect((imported.document as unknown as Node).props.compatibilityMode).toBe(
      14
    );
  });

  it('is left out when it is the current one', async () => {
    const imported = await importDocx(await generate({}));
    expect(
      (imported.document as unknown as Node).props.compatibilityMode
    ).toBeUndefined();
  });
});

describe('rows kept with the next one by one', () => {
  it('come back row by row when the whole table is not kept', async () => {
    const source = await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          children: [
            {
              name: 'table',
              props: {
                columns: [
                  {
                    header: { content: 'Head' },
                    cells: ['a', 'b', 'c', 'd'].map((content) => ({ content })),
                  },
                ],
                rows: [{ keepNext: true }, { keepNext: true }, {}, {}],
              },
            },
          ],
        },
      ],
    } as never);
    const imported = await importDocx(source);
    const table = flow(imported).find((n) => n.name === 'table')!;
    expect(table.props.keepInOnePage).toBeUndefined();
    expect(
      table.props.rows.map((row: Record<string, unknown>) => row.keepNext)
    ).toEqual([true, true, undefined, undefined]);
  });
});

describe('lists', () => {
  const listDocument = (props: Record<string, unknown>) =>
    generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          children: [
            {
              name: 'list',
              props: { items: ['One', 'Two', 'Three'], ...props },
            },
          ],
        },
      ],
    } as never);
  const items = (xml: string) =>
    xml.match(/<w:p>(?:(?!<\/w:p>).)*?<w:numPr>(?:(?!<\/w:p>).)*?<\/w:p>/gs) ??
    [];

  it('writes the list font line spacing on every item', async () => {
    const zip = new AdmZip(
      await listDocument({
        font: { lineSpacing: { type: 'exactly', value: 16.5 } },
      })
    );
    const written = items(zip.readAsText('word/document.xml'));
    expect(written).toHaveLength(3);
    for (const item of written) {
      expect(item).toMatch(/w:line="330"/);
      expect(item).toMatch(/w:lineRule="exact"/);
    }
  });

  it('gives a stated list font to the markers, through the mark', async () => {
    const zip = new AdmZip(
      await listDocument({ font: { family: 'Georgia', size: 9 } })
    );
    for (const item of items(zip.readAsText('word/document.xml'))) {
      const mark = /<w:pPr>.*?<w:rPr>(.*?)<\/w:rPr>.*?<\/w:pPr>/s.exec(item);
      expect(mark?.[1]).toContain('Georgia');
      expect(mark?.[1]).toContain('<w:sz w:val="18"/>');
    }
  });

  it("keeps each item's space after and before as written", async () => {
    const imported = await importDocx(
      await generated(
        [{ name: 'list', props: { items: ['One', 'Two', 'Three'] } }],
        (xml) =>
          xml.replace(
            /(<w:p><w:pPr>)((?:(?!<\/w:pPr>).)*?<w:numPr>)/gs,
            '$1<w:spacing w:before="80" w:after="60"/>$2'
          )
      )
    );
    const list = flow(imported).find((n) => n.name === 'list')!;
    expect(list.props.spacing).toEqual({
      before: 4,
      after: 3,
      item: 3,
      itemBefore: 4,
    });
  });
});

describe('a page break in one section', () => {
  const regenerate = async (imported: ImportedDocx): Promise<string> =>
    new AdmZip(
      await generateBufferFromJson(
        imported.document as never,
        {
          customThemes: { [imported.theme.name]: imported.theme },
        } as never
      )
    ).readAsText('word/document.xml');

  it('keeps a manual page break as the paragraph Word wrote', async () => {
    const imported = await importDocx(
      await generated(paragraphs(['One', 'x', 'Two']), (xml) =>
        xml.replace(
          /<w:r><w:t xml:space="preserve">x<\/w:t><\/w:r>/,
          '<w:r><w:br w:type="page"/></w:r>'
        )
      )
    );
    expect(
      flow(imported).map((n) => [n.props.text, n.props.pageBreak])
    ).toEqual([
      ['One', undefined],
      ['', true],
      ['Two', undefined],
    ]);
    const again = await regenerate(imported);
    expect(again.match(/<w:sectPr\b/g)).toHaveLength(1);
    expect(again).not.toContain('<w:pageBreakBefore/>');
    expect(again).toMatch(/<w:br w:type="page"\/>(?:(?!<w:p>).)*?<\/w:p>/s);
  });

  it('breaks before a paragraph with text inside the section', async () => {
    const imported = await importDocx(
      await generated(paragraphs(['One', 'Two']), (xml) =>
        xml.replace(
          /(<w:r><w:t xml:space="preserve">Two)/,
          '<w:r><w:br w:type="page"/></w:r>$1'
        )
      )
    );
    expect(flow(imported).map((n) => n.props.pageBreak)).toEqual([
      undefined,
      true,
    ]);
    const again = await regenerate(imported);
    expect(again.match(/<w:sectPr\b/g)).toHaveLength(1);
    expect(again).toMatch(/<w:pageBreakBefore\/>(?:(?!<\/w:p>).)*>Two</s);
  });
});

describe('a table cell in a paragraph style of its own', () => {
  it('keeps the spacing of that style', async () => {
    const zip = new AdmZip(
      await generated(
        [
          {
            name: 'table',
            props: {
              columns: [
                {
                  cells: [
                    { content: 'One' },
                    { content: 'Two' },
                    { content: 'Dense' },
                  ],
                },
              ],
            },
          },
        ],
        (xml) =>
          xml.replace(
            /(<w:tc>(?:(?!<w:tc>).)*?<w:p>)<w:pPr>((?:(?!<\/w:pPr>).)*)<\/w:pPr>/gs,
            (_all, head: string, body: string) =>
              `${head}<w:pPr>${body.replace(/<w:spacing[^>]*\/>/, '')}<w:spacing w:before="120" w:after="120"/></w:pPr>`
          )
      )
    );
    const xml = zip
      .readAsText('word/document.xml')
      .replace(
        /<w:spacing w:before="120" w:after="120"\/>(<\/w:pPr>(?:(?!<\/w:p>).)*>Dense<)/s,
        '<w:pStyle w:val="Dense"/>$1'
      );
    zip.updateFile('word/document.xml', Buffer.from(xml));
    zip.updateFile(
      'word/styles.xml',
      Buffer.from(
        zip
          .readAsText('word/styles.xml')
          .replace(
            '</w:styles>',
            '<w:style w:type="paragraph" w:styleId="Dense"><w:name w:val="Dense"/><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:style></w:styles>'
          )
      )
    );
    const imported = await importDocx(zip.toBuffer());
    expect((imported.theme.styles as any).tableCell.spacing).toEqual({
      before: 6,
      after: 6,
    });
    const table = flow(imported).find((n) => n.name === 'table')!;
    const cells = table.props.columns[0].cells;
    expect(cells.map((cell: any) => cell.spacing)).toEqual([
      undefined,
      undefined,
      { before: 0, after: 0 },
    ]);
  });
});

describe('an empty paragraph that draws a bottom border', () => {
  const ruled = (line: string) =>
    generated(paragraphs(['Above', 'x', 'Below']), (xml) =>
      xml.replace(
        /<w:p><w:pPr>(<w:pStyle w:val="Normal"\/>)<w:spacing\/><\/w:pPr><w:r><w:t xml:space="preserve">x<\/w:t><\/w:r><\/w:p>/,
        `<w:p><w:pPr>$1<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="0E7C86"/></w:pBdr><w:spacing ${line}/></w:pPr></w:p>`
      )
    );

  it('is a divider when its line is a hairline', async () => {
    const imported = await importDocx(
      await ruled('w:line="20" w:lineRule="exact"')
    );
    expect(flow(imported).map((n) => n.name)).toEqual([
      'paragraph',
      'divider',
      'paragraph',
    ]);
  });

  it('keeps its line when the line has height', async () => {
    const imported = await importDocx(await ruled('w:after="200"'));
    expect(flow(imported).map((n) => n.name)).toEqual([
      'paragraph',
      'paragraph',
      'paragraph',
    ]);
    expect(flow(imported)[1].props.text).toBe('');
  });
});

describe('a table cell of several paragraphs', () => {
  it('comes back as one item per paragraph, and generates as many', async () => {
    const source = await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          children: [
            {
              name: 'table',
              props: {
                columns: [
                  {
                    cells: [
                      {
                        content: [
                          'Label',
                          {
                            name: 'paragraph',
                            props: { text: 'Body', spacing: { before: 4 } },
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    } as never);
    const imported = await importDocx(source);
    const table = flow(imported).find((n) => n.name === 'table')!;
    const content = table.props.columns[0].cells[0].content;
    expect(Array.isArray(content)).toBe(true);
    expect(content).toHaveLength(2);
    expect(JSON.stringify(content[0])).toContain('Label');
    expect(content[1]).toMatchObject({
      name: 'paragraph',
      props: { spacing: { before: 4 } },
    });
    expect(
      imported.report.findings.filter(
        (f) => f.construct === 'table-cell-blocks'
      )
    ).toEqual([]);
    const again = new AdmZip(
      await generateBufferFromJson(
        imported.document as never,
        {
          customThemes: { [imported.theme.name]: imported.theme },
        } as never
      )
    ).readAsText('word/document.xml');
    const tc = /<w:tc>.*?<\/w:tc>/s.exec(again)![0];
    expect(tc.match(/<w:p>/g)).toHaveLength(2);
  });
});

describe('a table of contents whose entries are formatted directly', () => {
  it('gives its TOC style the look of the entries', async () => {
    const imported = await importDocx(
      await generated(
        [
          { name: 'toc', props: { title: 'Contents' } },
          { name: 'heading', props: { text: 'Alpha', level: 1 } },
          { name: 'heading', props: { text: 'Beta', level: 1 } },
        ],
        // Each entry's text run, inside its link to the heading.
        (xml) =>
          xml.replace(
            /(<w:hyperlink [^>]*w:anchor="_Toc\d+"[^>]*><w:r>)(<w:t)/g,
            '$1<w:rPr><w:b/><w:sz w:val="30"/></w:rPr>$2'
          )
      )
    );
    expect(imported.theme.styles?.TOC1).toMatchObject({ size: 15, bold: true });
  });
});

describe('the paragraph that ends a section', () => {
  it('stays when it draws a rule', async () => {
    const imported = await importDocx(
      await generated(
        [
          { name: 'paragraph', props: { text: 'Above' } },
          { name: 'paragraph', props: { text: 'x' } },
          { name: 'paragraph', props: { text: 'Below' } },
        ],
        (xml) =>
          xml.replace(
            /<w:p><w:pPr>(<w:pStyle w:val="Normal"\/>)<w:spacing\/><\/w:pPr><w:r><w:t xml:space="preserve">x<\/w:t><\/w:r><\/w:p>/,
            '<w:p><w:pPr>$1<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="0" w:color="ECEFF2"/></w:pBdr><w:spacing w:before="400" w:after="200" w:line="20" w:lineRule="exact"/><w:sectPr><w:type w:val="continuous"/></w:sectPr></w:pPr></w:p>'
          )
      )
    );
    const nodes = (
      imported.document as unknown as {
        children: Array<{ children: Node[] }>;
      }
    ).children.flatMap((section) => section.children ?? []);
    expect(nodes.map((n) => n.name)).toContain('divider');
  });
});

describe('a table cell whose text uses a tab', () => {
  it('keeps the tab stop it goes to', async () => {
    const imported = await importDocx(
      await generated(
        [
          {
            name: 'table',
            props: { columns: [{ cells: [{ content: 'Left\tRight' }] }] },
          },
        ],
        (xml) =>
          xml.replace(
            /(<w:tc>(?:(?!<w:tc>).)*?<w:p>)<w:pPr>/s,
            '$1<w:pPr><w:tabs><w:tab w:val="right" w:pos="3000"/></w:tabs>'
          )
      )
    );
    const table = flow(imported).find((n) => n.name === 'table')!;
    expect(table.props.columns[0].cells[0].content).toMatchObject({
      name: 'paragraph',
      props: { tabStops: [{ type: 'right', position: 3000 }] },
    });
    const again = new AdmZip(
      await generateBufferFromJson(
        imported.document as never,
        {
          customThemes: { [imported.theme.name]: imported.theme },
        } as never
      )
    ).readAsText('word/document.xml');
    expect(again).toMatch(/<w:tab w:val="right" w:pos="3000"\/>/);
  });
});

describe('a picture floated above a break that clears it', () => {
  it('comes back inline, with the cleared line after it', async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="20"><rect width="100" height="20"/></svg>';
    const imported = await importDocx(
      await generated(
        [
          {
            name: 'image',
            props: {
              svg,
              width: 100,
              height: 20,
              floating: {
                horizontalPosition: { relative: 'column', align: 'left' },
                verticalPosition: { relative: 'paragraph', align: 'top' },
                wrap: { type: 'square' },
              },
            },
          },
          { name: 'paragraph', props: { text: 'Title' } },
        ],
        (xml) =>
          xml.replace(
            /(<\/w:drawing><\/w:r>)(<\/w:p>)/,
            '$1<w:r><w:br w:type="textWrapping" w:clear="all"/></w:r>$2'
          )
      )
    );
    const [first, second] = flow(imported);
    expect(first.name).toBe('image');
    expect(first.props.floating).toBeUndefined();
    expect(second).toMatchObject({ name: 'paragraph', props: { text: '' } });
  });
});

describe('a chart that states no text style of its own', () => {
  it("comes back without a font, keeping the generator's own", async () => {
    const source = await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          children: [
            {
              name: 'chart',
              props: {
                type: 'pie',
                data: [{ name: 'Share', labels: ['A', 'B'], values: [3, 7] }],
              },
            },
          ],
        },
      ],
    } as never);
    const imported = await importDocx(source);
    const chart = flow(imported).find((n) => n.name === 'chart')!;
    expect(chart.props.font?.color).not.toBe('#595959');
  });
});

describe('a one-cell table that pads the table it holds', () => {
  it('comes back as a text-box around it, not as the table alone', async () => {
    const source = await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          children: [
            {
              name: 'text-box',
              props: {
                style: { padding: { top: 6, right: 6, bottom: 6, left: 6 } },
              },
              children: [
                {
                  name: 'columns',
                  props: { columns: 2 },
                  children: [
                    { name: 'paragraph', props: { text: 'Left' } },
                    { name: 'paragraph', props: { text: 'Right' } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    } as never);
    const imported = await importDocx(source);
    const [box] = flow(imported) as Array<Node & { children?: Node[] }>;
    expect(box.name).toBe('text-box');
    expect(box.props.style.padding).toEqual({
      top: 6,
      right: 6,
      bottom: 6,
      left: 6,
    });
    expect(box.children?.[0].name).toBe('table');
  });
});
