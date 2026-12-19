/**
 * `.docx` → authoring JSON, a derived theme and a report.
 *
 * Checked the way the feature is meant to be used: generate a document,
 * import it, and the JSON that comes back is plain components that say the
 * same thing and generate again.
 */
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import { importDocx, type ImportedDocx } from '../index';
import { crossReferenceFor } from '../inlineText';
import JSZip from 'jszip';

type Node = { name: string; props: Record<string, any>; children?: Node[] };

async function generate(
  children: unknown[],
  props: Record<string, unknown> = {},
  sectionProps: Record<string, unknown> = {}
): Promise<Buffer> {
  return generateBufferFromJson({
    name: 'docx',
    props: { theme: 'minimal', ...props },
    children: [{ name: 'section', props: sectionProps, children }],
  } as never);
}

/** The flow components of the first section. */
function flow(imported: ImportedDocx): Node[] {
  const root = imported.document as unknown as Node;
  return root.children![0].children ?? [];
}

async function regenerate(imported: ImportedDocx): Promise<Buffer> {
  return generateBufferFromJson(
    structuredClone(imported.document) as never,
    {
      customThemes: { [imported.theme.name]: imported.theme },
    } as never
  );
}

describe('importDocx', () => {
  it('returns standard components that generate again', async () => {
    const imported = await importDocx(
      await generate([
        { name: 'heading', props: { text: 'Overview', level: 2 } },
        { name: 'paragraph', props: { text: 'Revenue **grew** by *12%*.' } },
      ])
    );
    const [heading, paragraph] = flow(imported);
    expect(heading).toMatchObject({
      name: 'heading',
      props: { text: 'Overview', level: 2 },
    });
    expect(paragraph).toMatchObject({
      name: 'paragraph',
      props: { text: 'Revenue **grew** by *12%*.' },
    });
    expect((imported.document as unknown as Node).props.theme).toBe(
      imported.theme.name
    );
    // Importing what was just regenerated says the same thing again.
    const again = await importDocx(await regenerate(imported));
    expect(flow(again).map((n) => [n.name, n.props.text])).toEqual([
      ['heading', 'Overview'],
      ['paragraph', 'Revenue **grew** by *12%*.'],
    ]);
  });
  it('brings cross-references back as tokens, with the ids they point at', async () => {
    const imported = await importDocx(
      await generate([
        {
          name: 'heading',
          id: 'methods',
          props: { text: 'Methods', level: 1 },
        },
        {
          name: 'list',
          props: {
            format: 'numbered',
            items: ['Plain', { text: 'Sampling', id: 'sampling' }],
          },
        },
        {
          name: 'paragraph',
          props: {
            text: 'See [@methods:none], [@sampling] and [@sampling:no_context].',
          },
        },
      ])
    );
    const [heading, list, paragraph] = flow(imported) as Array<
      Node & { id?: string }
    >;
    expect(heading.id).toBe('methods');
    expect(list.props.items).toEqual([
      'Plain',
      { text: 'Sampling', id: 'sampling' },
    ]);
    expect(paragraph.props.text).toBe(
      'See [@methods:none], [@sampling] and [@sampling:no_context].'
    );
    expect(
      imported.report.findings.filter((entry) => entry.construct === 'field')
    ).toEqual([]);
  });

  it('reads only the REF switches a cross-reference can say', () => {
    expect(crossReferenceFor('REF methods \\h')).toEqual({
      id: 'methods',
      format: 'none',
    });
    // LibreOffice repeats the switch when it saves.
    expect(crossReferenceFor(' REF methods \\r \\r \\h ')).toEqual({
      id: 'methods',
      format: 'relative',
    });
    expect(crossReferenceFor('REF methods \\p \\h')).toBeUndefined();
    expect(crossReferenceFor('REF methods \\r \\w')).toBeUndefined();
    expect(crossReferenceFor('PAGEREF methods \\h')).toBeUndefined();
  });

  it('writes a heading the way the generator reads it', async () => {
    const imported = await importDocx(
      await generate([
        { name: 'heading', props: { text: 'Scope [draft] {v2}', level: 1 } },
        { name: 'heading', props: { text: 'Scope *and* [limits]', level: 2 } },
      ])
    );
    const [literal, decorated] = flow(imported);
    // No decorator: generated character for character, so nothing is escaped.
    expect(literal.props.text).toBe('Scope [draft] {v2}');
    // A decorator sends it through the inline parser, where escapes are read.
    expect(decorated.props.text).toBe('Scope *and* \\[limits\\]');
  });

  it('numbers note markers in the order they appear', async () => {
    const imported = await importDocx(
      await generate([
        {
          name: 'paragraph',
          props: {
            text: 'First[^b] then second[^a].',
            footnotes: [
              { id: 'a', text: 'Declared first, used second.' },
              { id: 'b', text: 'Declared second, used first.' },
            ],
          },
        },
      ])
    );
    const [paragraph] = flow(imported);
    expect(paragraph.props.text).toBe('First[^fn1] then second[^fn2].');
    expect(paragraph.props.footnotes).toEqual([
      { id: 'fn1', text: 'Declared second, used first.' },
      { id: 'fn2', text: 'Declared first, used second.' },
    ]);
  });

  it('leaves a column unstated when it shared what the others left', async () => {
    const column = (width: number | string | undefined, text: string) => ({
      ...(width !== undefined ? { width } : {}),
      header: { content: text },
      cells: [{ content: text.toLowerCase() }],
    });
    const imported = await importDocx(
      await generate([
        {
          name: 'table',
          props: {
            columns: [
              column(150, 'Fixed'),
              column(undefined, 'Auto'),
              column(undefined, 'Also'),
              column('20%', 'Share'),
            ],
          },
        },
      ])
    );
    const widths = flow(imported)[0].props.columns.map(
      (entry: { width?: number }) => entry.width
    );
    expect(widths).toEqual([150, undefined, undefined, 85.05]);
  });

  it('keeps a table on one page as the source did', async () => {
    const table = (props: Record<string, unknown>) => ({
      name: 'table',
      props: {
        columns: [
          {
            header: { content: 'Case' },
            cells: [{ content: 'a' }, { content: 'b' }, { content: 'c' }],
          },
        ],
        ...props,
      },
    });
    const imported = await importDocx(
      await generate([
        table({ keepInOnePage: true, keepNext: true }),
        table({}),
      ])
    );
    const [kept, loose] = flow(imported).filter((n) => n.name === 'table');
    expect(kept.props).toMatchObject({ keepInOnePage: true, keepNext: true });
    expect(loose.props.keepInOnePage).toBeUndefined();
    expect(loose.props.keepNext).toBeUndefined();
  });

  it('keeps a floating table where it was placed', async () => {
    const floating = {
      horizontalPosition: { relative: 'page', offset: 1440 },
      verticalPosition: { relative: 'page', offset: 8000 },
      wrap: { type: 'square', margins: { top: 120, bottom: 240 } },
      allowOverlap: false,
    };
    const imported = await importDocx(
      await generate([
        {
          name: 'table',
          props: {
            floating,
            columns: [
              { header: { content: 'Credits' }, cells: [{ content: 'x' }] },
            ],
          },
        },
      ])
    );
    const table = flow(imported).find((n) => n.name === 'table')!;
    expect(table.props.floating).toMatchObject(floating);
    expect(
      imported.report.findings.some((f) => f.detail === 'floating table')
    ).toBe(false);
    const again = await importDocx(await regenerate(imported));
    expect(flow(again).find((n) => n.name === 'table')!.props.floating).toEqual(
      table.props.floating
    );
  });

  it('keeps a border set on the paragraph itself, through a theme style', async () => {
    const source = await generate([
      { name: 'paragraph', props: { text: 'Boxed note' } },
      { name: 'paragraph', props: { text: 'Plain text' } },
    ]);
    // Word puts a border on the paragraph, not on its style.
    const zip = await JSZip.loadAsync(source);
    const xml = await zip.file('word/document.xml')!.async('string');
    const bordered = xml.replace(
      /(<w:p>(?:(?!<\/w:p>).)*?<w:pPr>)((?:(?!<\/w:p>).)*?Boxed note)/s,
      '$1<w:pBdr><w:top w:val="single" w:sz="8" w:space="4" w:color="586CC9"/><w:bottom w:val="single" w:sz="8" w:space="4" w:color="586CC9"/></w:pBdr>$2'
    );
    expect(bordered).not.toBe(xml);
    zip.file('word/document.xml', bordered);
    const imported = await importDocx(
      await zip.generateAsync({ type: 'uint8array' })
    );
    const [boxed, plain] = flow(imported);
    expect(boxed.props.themeStyle).toBeTruthy();
    expect(plain.props.themeStyle).toBeUndefined();
    const style = (imported.theme.styles as Record<string, any>)[
      boxed.props.themeStyle
    ];
    expect(style.borders.top).toMatchObject({
      style: 'single',
      size: 8,
      color: '#586CC9',
    });
    expect(
      imported.report.findings.some((f) => f.construct === 'paragraph-border')
    ).toBe(false);
    const again = await importDocx(await regenerate(imported));
    expect(flow(again)[0].props.themeStyle).toBeTruthy();
  });

  it("keeps a chart's text font", async () => {
    const font = { family: 'Arial', size: 8, color: '#112233' };
    const imported = await importDocx(
      await generate([
        {
          name: 'chart',
          props: {
            type: 'bar',
            font,
            data: [{ name: 'Total', labels: ['a', 'b'], values: [1, 2] }],
          },
        },
      ])
    );
    const chart = flow(imported).find((n) => n.name === 'chart')!;
    expect(chart.props.font).toMatchObject(font);
  });

  it('keeps a different first page header and footer', async () => {
    const source = await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          props: {
            header: [{ name: 'paragraph', props: { text: 'Running head' } }],
            footer: [{ name: 'paragraph', props: { text: 'Page foot' } }],
            firstPageHeader: [],
            firstPageFooter: [
              { name: 'paragraph', props: { text: 'Cover foot' } },
            ],
          },
          children: [{ name: 'paragraph', props: { text: 'Body' } }],
        },
      ],
    } as never);
    const imported = await importDocx(source);
    const section = (imported.document as unknown as Node).children![0];
    expect(section.props.firstPageHeader).toEqual([]);
    expect(JSON.stringify(section.props.firstPageFooter)).toContain(
      'Cover foot'
    );
    expect(JSON.stringify(section.props.header)).toContain('Running head');
    expect(
      imported.report.findings.some((f) => f.construct === 'header-variant')
    ).toBe(false);
    const again = await importDocx(await regenerate(imported));
    const back = (again.document as unknown as Node).children![0];
    expect(JSON.stringify(back.props.firstPageFooter)).toContain('Cover foot');
  });

  it('draws a run of paragraphs with one border as Word does', async () => {
    const source = await generate([
      { name: 'paragraph', props: { text: 'First' } },
      { name: 'paragraph', props: { text: '' } },
      { name: 'paragraph', props: { text: '' } },
      { name: 'paragraph', props: { text: '' } },
      { name: 'paragraph', props: { text: 'After' } },
    ]);
    const zip = await JSZip.loadAsync(source);
    const xml = await zip.file('word/document.xml')!.async('string');
    // The three empty paragraphs share a bottom border: Word draws it once,
    // under the last of them.
    let seen = 0;
    const ruled = xml.replace(
      /<w:p>((?:(?!<\/w:p>).)*?)<\/w:p>/gs,
      (whole, body) => {
        seen += 1;
        if (seen < 2 || seen > 4) return whole;
        const border =
          '<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="1" w:color="586CC9"/></w:pBdr>';
        return body.includes('<w:pPr>')
          ? whole.replace('<w:pPr>', `<w:pPr>${border}`)
          : whole.replace('<w:p>', `<w:p><w:pPr>${border}</w:pPr>`);
      }
    );
    zip.file('word/document.xml', ruled);
    const imported = await importDocx(
      await zip.generateAsync({ type: 'uint8array' })
    );
    const nodes = flow(imported);
    // The empty lines keep their height, and the border is drawn once,
    // under the last of them, through a bordered copy of its style.
    expect(nodes.map((n) => [n.props.text, n.props.themeStyle])).toEqual([
      ['First', undefined],
      ['', undefined],
      ['', undefined],
      ['', 'normalBordered'],
      ['After', undefined],
    ]);
  });

  it('imports the table a one-cell wrapper holds, where the wrapper was', async () => {
    const imported = await importDocx(
      await generate([
        {
          name: 'text-box',
          props: {
            floating: {
              horizontalPosition: { relative: 'margin', offset: 0 },
              verticalPosition: { relative: 'page', offset: 9000 },
            },
          },
          children: [
            {
              name: 'table',
              props: {
                columns: [
                  {
                    header: { content: 'Hosted by' },
                    cells: [{ content: 'A' }],
                  },
                  { header: { content: 'Date' }, cells: [{ content: 'B' }] },
                ],
              },
            },
          ],
        },
      ])
    );
    const table = flow(imported).find((n) => n.name === 'table');
    expect(table?.props.columns).toHaveLength(2);
    expect(table?.props.floating?.verticalPosition).toMatchObject({
      relative: 'page',
      offset: 9000,
    });
  });

  it('keeps letter spacing in a table cell', async () => {
    const imported = await importDocx(
      await generate([
        {
          name: 'table',
          props: {
            columns: [
              {
                header: { content: 'Header' },
                cells: [{ content: '[Spaced out]{spacing=40}' }],
              },
            ],
          },
        },
      ])
    );
    const table = flow(imported).find((n) => n.name === 'table')!;
    const font =
      table.props.columns[0].cells[0].font ?? table.props.cellDefaults?.font;
    expect(font.characterSpacing).toMatchObject({ type: 'expanded' });
    expect(imported.report.findings).toHaveLength(0);
    const again = await importDocx(await regenerate(imported));
    const back = flow(again).find((n) => n.name === 'table')!;
    const backFont =
      back.props.columns[0].cells[0].font ?? back.props.cellDefaults.font;
    expect(backFont.characterSpacing).toEqual(font.characterSpacing);
  });

  it('reads a shape outline in the pixels it was authored in', async () => {
    const imported = await importDocx(
      await generate([
        {
          name: 'text-box',
          props: {
            renderAs: 'shape',
            width: 220,
            height: 100,
            style: {
              border: { top: { style: 'solid', width: 2, color: '#112233' } },
            },
          },
          children: [{ name: 'paragraph', props: { text: 'Boxed.' } }],
        },
      ])
    );
    const box = flow(imported).find((node) => node.name === 'text-box')!;
    expect(box.props.style.border.top.width).toBe(2);
  });
});
