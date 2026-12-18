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
});
