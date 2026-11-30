/**
 * Drawings must end up with `wp:docPr/@id` values that are unique across the
 * package and the same on every build.
 *
 * docx 9.7.1 wrote `id="1"` on every drawing outside `document.xml`; 9.8.0 to
 * 9.16.1 drew ids from one counter shared by the whole process, so they
 * depended on what was built before; 9.16.2 numbers them per document as it
 * packs. Nothing in jto renumbers them any more, so this is what notices if
 * docx.js stops: Word shows a repair prompt while everything else stays green.
 */
import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { generateBufferFromJson } from '../core/generator';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function floatingImage(offset: number) {
  return {
    name: 'image',
    props: {
      base64: PNG,
      width: 80,
      height: 80,
      floating: {
        horizontalPosition: { relative: 'page', offset: 1000 },
        verticalPosition: { relative: 'page', offset: offset },
        wrap: { type: 'none' },
      },
    },
  };
}

function docPrIds(xml: string): string[] {
  return Array.from(xml.matchAll(/<wp:docPr\b[^>]*?\sid="(\d+)"/g)).map(
    (m) => m[1]
  );
}

describe('floating image wp:docPr ids', () => {
  it('gives every floating image a unique id', async () => {
    const buf = await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        floatingImage(1000),
        floatingImage(3000),
        floatingImage(5000),
        floatingImage(7000),
      ],
    } as any);

    const zip = await JSZip.loadAsync(buf);
    const xml = await zip.file('word/document.xml')!.async('string');
    const ids = docPrIds(xml);

    expect(ids.length).toBeGreaterThanOrEqual(4);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives header and footer drawings ids of their own, whatever ran before', async () => {
    const withChrome = {
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          props: {
            header: [floatingImage(500), floatingImage(900)],
            footer: [floatingImage(15000)],
          },
          children: [floatingImage(3000)],
        },
      ],
    } as any;
    const ids = async () => {
      const zip = await JSZip.loadAsync(
        await generateBufferFromJson(structuredClone(withChrome))
      );
      const read = async (name: string) =>
        docPrIds((await zip.file(name)?.async('string')) ?? '');
      return [
        ...(await read('word/document.xml')),
        ...(await read('word/header1.xml')),
        ...(await read('word/footer1.xml')),
      ];
    };

    const first = await ids();
    // Move docx's process-wide drawing counter on before building again.
    await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: Array.from({ length: 5 }, (_, i) => floatingImage(i * 1000)),
    } as any);
    const second = await ids();

    expect(first).toEqual(['1', '2', '3', '4']);
    expect(second).toEqual(first);
  }, 60_000);
});
