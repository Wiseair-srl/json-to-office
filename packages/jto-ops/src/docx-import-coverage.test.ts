/**
 * The coverage report: an import comes with a measured score, and with a
 * finding for everything the importer knows it did not carry over.
 */
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '@json-to-office/core-docx';
import {
  formatImportCoverage,
  importDocxWithCoverage,
} from './docx-import-coverage';
import { visualCompareAvailable } from './docx-visual-compare';

const available = await visualCompareAvailable();

const document = {
  name: 'docx',
  props: { theme: 'minimal' },
  children: [
    {
      name: 'section',
      props: {},
      children: [
        { name: 'heading', props: { text: 'Quarterly report' } },
        { name: 'paragraph', props: { text: 'Revenue **grew** 12%.' } },
        { name: 'list', props: { items: ['One', 'Two'] } },
      ],
    },
  ],
} as never;

describe('importDocxWithCoverage', () => {
  it('reports each loss, and says so when the score is not measured', async () => {
    // A text frame has no component of its own: it comes back as a
    // paragraph in the flow, and the report says so.
    const framed = await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          props: {},
          children: [
            {
              name: 'paragraph',
              props: {
                text: 'A note in the margin.',
                floating: {
                  horizontalPosition: { relative: 'margin', align: 'right' },
                  verticalPosition: { relative: 'margin', align: 'top' },
                  width: 2400,
                  height: 1200,
                },
              },
            },
          ],
        },
      ],
    } as never);
    const { report } = await importDocxWithCoverage(framed, { visual: false });
    expect(report.visual).toEqual({ unavailable: expect.any(String) });
    expect(report.summary).toEqual({ approximate: 1, rasterize: 0, drop: 0 });
    expect(report.constructs).toMatchObject([
      { construct: 'text-frame', outcome: 'approximate', count: 1 },
    ]);
    expect(report.findings[0].where).toBe('/children/0/children/0');
    expect(formatImportCoverage(report)).toContain('1 × Text frame');
  });

  it.skipIf(!available)(
    'scores a generated document that round-trips as identical',
    async () => {
      const { report, document: imported } = await importDocxWithCoverage(
        await generateBufferFromJson(document)
      );
      expect(imported.name).toBe('docx');
      expect(report.visual).toMatchObject({ score: 1, perfect: true });
      expect(formatImportCoverage(report)).toContain(
        'Visual score: 100.0% over 1 page(s), identical to the original.'
      );
    },
    180_000
  );
});
