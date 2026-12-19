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

  it('states only the font keys a table cell accepts', async () => {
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
    const text = JSON.stringify(flow(imported));
    expect(text).not.toContain('characterSpacing');
    await expect(regenerate(imported)).resolves.toBeInstanceOf(Buffer);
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
