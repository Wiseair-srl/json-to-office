/**
 * A visual comparison that fails after a successful import costs the score,
 * not the import.
 */
import { describe, expect, it, vi } from 'vitest';
import { generateBufferFromJson } from '@json-to-office/core-docx';

vi.mock('./docx-visual-compare', () => ({
  visualCompareAvailable: async () => true,
  compareDocx: async () => {
    throw new Error('soffice timed out');
  },
}));

const { importDocxWithCoverage } = await import('./docx-import-coverage');

describe('importDocxWithCoverage when the comparison fails', () => {
  it('returns the import, with the score unavailable', async () => {
    const bytes = await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          props: {},
          children: [{ name: 'paragraph', props: { text: 'Hello.' } }],
        },
      ],
    } as never);
    const result = await importDocxWithCoverage(bytes);
    expect(result.document.name).toBe('docx');
    expect(result.regenerated).toBeInstanceOf(Buffer);
    expect(result.report.visual).toEqual({
      unavailable: expect.stringContaining('soffice timed out'),
    });
  });

  it('still fails on a file the importer refuses', async () => {
    await expect(
      importDocxWithCoverage(Buffer.from('not a zip'))
    ).rejects.toThrow();
  });
});
