/**
 * The visual yardstick: two `.docx` files in, a per-page difference and a
 * score out. The arithmetic is pinned on hand-made pages; the rendering is
 * pinned on real documents when LibreOffice and pdftoppm are installed.
 */
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '@json-to-office/core-docx';
import {
  compareDocx,
  comparePageImages,
  parsePpm,
  visualCompareAvailable,
  type PageImage,
} from './docx-visual-compare';

/** A white page with black pixels at the given `[x, y]` positions. */
function page(
  width: number,
  height: number,
  ink: Array<[number, number]>
): PageImage {
  const data = new Uint8Array(width * height * 3).fill(255);
  for (const [x, y] of ink)
    data.fill(0, (y * width + x) * 3, (y * width + x) * 3 + 3);
  return { width, height, data };
}

describe('comparePageImages', () => {
  it('scores two identical pages as perfect', () => {
    const a = page(4, 4, [
      [1, 1],
      [2, 2],
    ]);
    expect(
      comparePageImages(
        a,
        page(4, 4, [
          [1, 1],
          [2, 2],
        ])
      )
    ).toMatchObject({
      score: 1,
      differingPixels: 0,
      identical: true,
    });
  });

  it('scores against the ink, not the white of the page', () => {
    // Four inked pixels in either page, two of them different: half the ink.
    const result = comparePageImages(
      page(100, 100, [
        [1, 1],
        [2, 2],
        [3, 3],
      ]),
      page(100, 100, [
        [1, 1],
        [2, 2],
        [4, 4],
      ])
    );
    expect(result.differingPixels).toBe(2);
    expect(result.inkPixels).toBe(4);
    expect(result.score).toBe(0.5);
  });

  it('scores two blank pages as perfect and a size change as zero', () => {
    expect(comparePageImages(page(3, 3, []), page(3, 3, [])).score).toBe(1);
    expect(comparePageImages(page(3, 3, []), page(3, 4, [])).score).toBe(0);
  });

  it('ignores a difference below the tolerance', () => {
    const a = page(2, 2, []);
    const b = page(2, 2, []);
    b.data[0] = 250;
    expect(comparePageImages(a, b, { tolerance: 8 }).identical).toBe(true);
    expect(comparePageImages(a, b, { tolerance: 2 }).identical).toBe(false);
  });
});

describe('parsePpm', () => {
  it('reads a binary pixmap, comments and all', () => {
    const header = Buffer.from('P6\n# made by hand\n2 1\n255\n', 'ascii');
    const image = parsePpm(
      Buffer.concat([header, Buffer.from([1, 2, 3, 4, 5, 6])])
    );
    expect(image).toMatchObject({ width: 2, height: 1 });
    expect([...image.data]).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

const available = await visualCompareAvailable();
if (!available && process.env.JTO_REQUIRE_LIBREOFFICE === '1') {
  throw new Error(
    'JTO_REQUIRE_LIBREOFFICE=1 but LibreOffice or pdftoppm is missing'
  );
}

const document = (text: string) =>
  ({
    name: 'docx',
    props: { theme: 'minimal' },
    children: [
      {
        name: 'section',
        props: {},
        children: [
          { name: 'heading', props: { text: 'Quarterly report' } },
          { name: 'paragraph', props: { text } },
        ],
      },
    ],
  }) as never;

describe.skipIf(!available)('compareDocx', () => {
  it('scores a document against itself as perfect on every page', async () => {
    const bytes = await generateBufferFromJson(document('Revenue grew 12%.'));
    const result = await compareDocx(bytes, bytes);
    expect(result.perfect).toBe(true);
    expect(result.score).toBe(1);
    expect(result.pages).toHaveLength(1);
    expect(result.pages[0]).toMatchObject({ page: 1, score: 1 });
  }, 180_000);

  it('scores a changed sentence below perfect, and can draw where', async () => {
    const result = await compareDocx(
      await generateBufferFromJson(document('Revenue grew 12%.')),
      await generateBufferFromJson(document('Revenue fell 40% this year.')),
      { diffImages: true }
    );
    expect(result.perfect).toBe(false);
    expect(result.pages[0].score).toBeLessThan(1);
    expect(result.pages[0].score).toBeGreaterThan(0);
    // A PNG: the heading matched, the sentence did not.
    expect(result.pages[0].diffPng?.subarray(1, 4).toString('ascii')).toBe(
      'PNG'
    );
  }, 180_000);

  it('counts a page only one side has as a page with nothing in common', async () => {
    const long = Array.from({ length: 80 }, (_, i) => `Line ${i}`).join('\n');
    const result = await compareDocx(
      await generateBufferFromJson(document('Short.')),
      await generateBufferFromJson(document(long))
    );
    expect(result.pageCounts.a).toBe(1);
    expect(result.pageCounts.b).toBeGreaterThan(1);
    expect(result.pages).toHaveLength(result.pageCounts.b);
    expect(result.pages[1]).toMatchObject({ page: 2, score: 0 });
    expect(result.perfect).toBe(false);
  }, 180_000);
});
