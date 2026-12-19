/**
 * Decompiler and derived-theme edge cases: reference stand-ins against
 * literal text, reference targets met only in a footer, columns of equal
 * width with unequal gaps, a paragraph's own border, renamed paragraph style
 * keys, and promotion of spans that are literal text.
 */
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import { importDocx, type ImportedDocx } from '../index';
import { promoteRepeatedSpans } from '../promote';

type Node = {
  name: string;
  id?: string;
  props: Record<string, any>;
  children?: Node[];
};

async function generated(
  children: unknown[],
  sectionProps: Record<string, unknown> = {},
  rewrite?: (zip: AdmZip) => void
): Promise<Buffer> {
  const zip = new AdmZip(
    await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [{ name: 'section', props: sectionProps, children }],
    } as never)
  );
  rewrite?.(zip);
  return zip.toBuffer();
}

function editDocument(zip: AdmZip, edit: (xml: string) => string): void {
  const xml = zip.readAsText('word/document.xml');
  const next = edit(xml);
  if (next === xml) throw new Error('The edit changed nothing');
  zip.updateFile('word/document.xml', Buffer.from(next));
}

function section(imported: ImportedDocx): Node {
  return (imported.document as unknown as Node).children![0];
}

describe('cross-reference stand-ins', () => {
  it('leaves literal private-use text that looks like one alone', async () => {
    const literal = '\uE0000\uE000';
    const imported = await importDocx(
      await generated([
        {
          name: 'heading',
          id: 'methods',
          props: { text: 'Methods', level: 1 },
        },
        { name: 'paragraph', props: { text: `Code ${literal} here.` } },
        { name: 'paragraph', props: { text: 'See [@methods:none].' } },
      ])
    );
    const [, literalParagraph, reference] = section(imported).children!;
    expect(literalParagraph.props.text).toBe(`Code ${literal} here.`);
    expect(reference.props.text).toBe('See [@methods:none].');
  });

  it('keeps the id of a heading only a footer refers to', async () => {
    const imported = await importDocx(
      await generated(
        [
          {
            name: 'heading',
            id: 'methods',
            props: { text: 'Methods', level: 1 },
          },
          { name: 'paragraph', props: { text: 'Body.' } },
        ],
        {
          footer: [
            { name: 'paragraph', props: { text: 'See [@methods:none]' } },
          ],
        }
      )
    );
    const root = section(imported);
    expect(root.children![0].id).toBe('methods');
    expect(JSON.stringify(root.props.footer)).toContain('[@methods:none]');
    expect(
      imported.report.findings.filter((entry) => entry.construct === 'field')
    ).toEqual([]);
  });
});

describe('columns', () => {
  it('keeps every gap when equal-width columns have different gaps', async () => {
    const imported = await importDocx(
      await generated(
        [
          {
            name: 'columns',
            props: { columns: 3, gap: 20 },
            children: [{ name: 'paragraph', props: { text: 'a' } }],
          },
        ],
        {},
        (zip) =>
          editDocument(zip, (xml) =>
            xml.replace(
              /<w:cols w:num="3"[^]*?<\/w:cols>/,
              '<w:cols w:num="3" w:equalWidth="false">' +
                '<w:col w:w="2500" w:space="400"/>' +
                '<w:col w:w="2500" w:space="800"/>' +
                '<w:col w:w="2500"/></w:cols>'
            )
          )
      )
    );
    const columns = section(imported).children!.find(
      (node) => node.name === 'columns'
    );
    expect(columns?.props.columns).toEqual([
      { width: 125, gap: 20 },
      { width: 125, gap: 40 },
      { width: 125 },
    ]);
  });

  it('still writes a count and one gap when the gaps agree', async () => {
    const imported = await importDocx(
      await generated(
        [
          {
            name: 'columns',
            props: { columns: 3, gap: 20 },
            children: [{ name: 'paragraph', props: { text: 'a' } }],
          },
        ],
        {},
        (zip) =>
          editDocument(zip, (xml) =>
            xml.replace(
              /<w:cols w:num="3"[^]*?<\/w:cols>/,
              '<w:cols w:num="3" w:equalWidth="false">' +
                '<w:col w:w="2500" w:space="400"/>' +
                '<w:col w:w="2500" w:space="400"/>' +
                '<w:col w:w="2500"/></w:cols>'
            )
          )
      )
    );
    const columns = section(imported).children!.find(
      (node) => node.name === 'columns'
    );
    expect(columns?.props).toMatchObject({ columns: 3, gap: 20 });
  });
});

describe('a paragraph border of its own', () => {
  it('is kept through a copy of its style that has it', async () => {
    const imported = await importDocx(
      await generated(
        [{ name: 'paragraph', props: { text: 'Ruled.' } }],
        {},
        (zip) =>
          editDocument(zip, (xml) =>
            xml.replace(
              /(<w:p>\s*<w:pPr>)/,
              '$1<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="1" w:color="FF0000"/></w:pBdr>'
            )
          )
      )
    );
    expect(
      imported.report.findings.some(
        (entry) => entry.construct === 'paragraph-border'
      )
    ).toBe(false);
    const paragraph = (
      imported.document as unknown as {
        children: Array<{ children: Array<{ props: Record<string, any> }> }>;
      }
    ).children[0].children[0];
    const style = (imported.theme.styles as Record<string, any>)[
      paragraph.props.themeStyle
    ];
    expect(style.borders.bottom).toMatchObject({
      style: 'single',
      size: 8,
      color: '#FF0000',
    });
  });
});

describe('renamed paragraph style keys', () => {
  it('does not give a moved-aside style the key of another style', async () => {
    const style = (id: string, name: string, color: string) =>
      `<w:style w:type="paragraph" w:customStyle="1" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="${color}"/></w:rPr></w:style>`;
    const paragraph = (id: string, text: string) =>
      `<w:p><w:pPr><w:pStyle w:val="${id}"/></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
    const imported = await importDocx(
      await generated(
        [{ name: 'paragraph', props: { text: 'x' } }],
        {},
        (zip) => {
          zip.updateFile(
            'word/styles.xml',
            Buffer.from(
              zip
                .readAsText('word/styles.xml')
                .replace(
                  '</w:styles>',
                  `${style('title', 'Body A', 'FF0000')}${style('titleStyle', 'Body B', '0000FF')}</w:styles>`
                )
            )
          );
          editDocument(zip, (xml) =>
            xml.replace(
              /<w:body>[\s\S]*?(<w:sectPr)/,
              `<w:body>${paragraph('title', 'Red')}${paragraph('titleStyle', 'Blue')}$1`
            )
          );
        }
      )
    );
    const [red, blue] = (
      imported.document as unknown as Node
    ).children!.flatMap((node) =>
      node.name === 'section' ? node.children! : [node]
    );
    expect(red.props.themeStyle).toBeDefined();
    expect(blue.props.themeStyle).toBe('titleStyle');
    expect(red.props.themeStyle).not.toBe(blue.props.themeStyle);
    const styles = (
      imported.theme as unknown as { styles: Record<string, any> }
    ).styles;
    expect(JSON.stringify(styles[red.props.themeStyle])).toContain('FF0000');
    expect(JSON.stringify(styles.titleStyle)).toContain('0000FF');
  });
});

describe('span promotion', () => {
  const span = '[sample]{color=C00000 caps=small}';

  it('leaves comment bodies and tracked segments literal', () => {
    const literal = {
      text: span,
      comment: { text: span, replies: [{ text: span }] },
    };
    const document = {
      name: 'docx',
      props: {},
      children: [
        { name: 'paragraph', props: { ...literal } },
        { name: 'paragraph', props: { ...literal } },
        {
          name: 'paragraph',
          props: {
            text: span,
            revision: { segments: [{ type: 'insert', text: span }] },
          },
        },
        {
          name: 'paragraph',
          props: {
            text: 'x',
            footnotes: [{ id: 'fn1', text: span }],
          },
        },
      ],
    };
    const theme = promoteRepeatedSpans(
      document as never,
      { name: 't' } as never,
      3
    );
    // Only the two paragraph texts read spans: below the threshold.
    expect((theme as { characterStyles?: unknown }).characterStyles).toBe(
      undefined
    );
    expect(JSON.stringify(document)).not.toContain('.inline1');

    promoteRepeatedSpans(document as never, { name: 't' } as never, 2);
    const [first, second, tracked, noted] = document.children as Array<{
      props: Record<string, any>;
    }>;
    expect(first.props.text).toBe('[sample]{.inline1}');
    expect(second.props.text).toBe('[sample]{.inline1}');
    expect(first.props.comment.text).toBe(span);
    expect(first.props.comment.replies[0].text).toBe(span);
    expect(tracked.props.text).toBe(span);
    expect(tracked.props.revision.segments[0].text).toBe(span);
    expect(noted.props.footnotes[0].text).toBe(span);
  });

  it('keeps a zero spacing and a 100% scale on the promoted style', () => {
    const text = '[a]{color=C00000 spacing=0 scale=100}';
    const document = {
      name: 'docx',
      props: {},
      children: [1, 2, 3].map(() => ({ name: 'paragraph', props: { text } })),
    };
    const theme = promoteRepeatedSpans(
      document as never,
      { name: 't' } as never,
      3
    ) as { characterStyles?: Record<string, Record<string, unknown>> };
    expect(theme.characterStyles?.inline1).toMatchObject({
      color: '#C00000',
      spacing: 0,
      scale: 100,
    });
  });
});
