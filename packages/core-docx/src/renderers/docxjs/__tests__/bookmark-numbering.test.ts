/**
 * Bookmarks numbered by docx.js as it packs (docx 9.16.2).
 *
 * A contents field's `_Toc` bookmarks take their ids from a counter the whole
 * process shares, which starts at 1, and docx.js pairs a start with an end by
 * those ids when it renumbers them. A section's last heading closes after its
 * section does, so a section bookmark sharing an id with that heading's had its
 * end swapped with it — in the documents where the counter happened to agree,
 * and in no others.
 *
 * A file of its own: the first render has to meet a counter nothing has moved.
 */

import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { generateBufferFromJson } from '../../../core/generator';
import type { ReportComponentDefinition } from '../../../types';

const heading = (text: string, id?: string) => ({
  name: 'heading',
  ...(id ? { id } : {}),
  props: { text, level: 1 },
});

/** Section N's only heading gets the Nth `_Toc` bookmark. */
const sections = (first: unknown[] = []): ReportComponentDefinition =>
  ({
    name: 'docx',
    props: { theme: 'minimal' },
    children: Array.from({ length: 4 }, (_, index) => ({
      name: 'section',
      props: {},
      children: [
        ...(index === 0
          ? [{ name: 'toc', props: { scope: 'document' } }, ...first]
          : []),
        heading(`Part ${index + 1}`),
      ],
    })),
  }) as unknown as ReportComponentDefinition;

async function render(
  document: ReportComponentDefinition
): Promise<{ buffer: Buffer; xml: string }> {
  const buffer = await generateBufferFromJson(structuredClone(document), {
    renderer: 'docxjs',
    generatedAt: '2024-01-01T00:00:00Z',
  });
  const zip = await JSZip.loadAsync(buffer);
  return { buffer, xml: await zip.file('word/document.xml')!.async('string') };
}

/** Every bookmark's name and id, in the order they start. */
const starts = (xml: string): { name: string; id: string }[] =>
  [...xml.matchAll(/<w:bookmarkStart ([^>]*)\/>/g)].map(([, attributes]) => ({
    name: /w:name="([^"]*)"/.exec(attributes!)![1]!,
    id: /w:id="(-?\d+)"/.exec(attributes!)![1]!,
  }));

/** The names of the bookmarks that end in the document, in order. */
function endOrder(xml: string): (string | undefined)[] {
  const names = new Map(starts(xml).map(({ name, id }) => [id, name]));
  return [...xml.matchAll(/<w:bookmarkEnd w:id="(-?\d+)"\/>/g)].map(([, id]) =>
    names.get(id!)
  );
}

describe('bookmark numbering on docxjs', () => {
  it('does not depend on where the process-wide counter stands', async () => {
    const first = await render(sections());
    const second = await render(sections());

    expect(endOrder(second.xml)).toEqual(endOrder(first.xml));
    expect(second.buffer.equals(first.buffer)).toBe(true);
  }, 60_000);

  it('builds the same bytes when two documents build at once', async () => {
    const [a, b] = await Promise.all([render(sections()), render(sections())]);

    expect(b.buffer.equals(a.buffer)).toBe(true);
  }, 60_000);

  it('numbers from 1 in document order, pairing every start with one end', async () => {
    const { xml } = await render(sections());
    const ids = starts(xml).map(({ id }) => Number(id));

    expect(ids.length).toBeGreaterThanOrEqual(12);
    expect(ids).toEqual(ids.map((_, index) => index + 1));
    expect([...endOrder(xml)].sort()).toEqual(
      starts(xml)
        .map(({ name }) => name)
        .sort()
    );
  }, 60_000);

  it('keeps an authored bookmark spelled like a contents one', async () => {
    const { xml } = await render(sections([heading('Mine', '_Toc2')]));
    const names = starts(xml).map(({ name }) => name);

    expect(names.filter((name) => name === '_Toc2')).toHaveLength(1);
    expect(new Set(names).size).toBe(names.length);
    // It is the authored one: the heading's own contents bookmark wraps it.
    const mine = names.indexOf('_Toc2');
    expect(names[mine - 1]).toMatch(/^_Toc\d+$/);
  }, 60_000);
});
