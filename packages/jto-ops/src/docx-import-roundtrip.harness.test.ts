/**
 * The import's acceptance test: every corpus document is generated,
 * imported, generated again from the imported JSON, and the two files are
 * compared page by page.
 *
 * The target is a perfect score on every page of every document. The ones
 * that are not there yet are listed, with a floor, in
 * `docx-import-roundtrip.gaps.ts`; everything else must be perfect.
 *
 * Renders through LibreOffice, so it runs on demand:
 * `pnpm --filter @json-to-office/jto-ops test:ground-truth`.
 */
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson, importDocx } from '@json-to-office/core-docx';
// The corpus is core-docx's test fixture; it is not part of its package.
import { CORPUS } from '../../core-docx/src/__tests__/fixtures/corpus';
import {
  compareDocxPairs,
  visualCompareAvailable,
} from './docx-visual-compare';
import { DOCX_IMPORT_KNOWN_GAPS } from './docx-import-roundtrip.gaps';

const available = await visualCompareAvailable();
if (!available && process.env.JTO_REQUIRE_LIBREOFFICE === '1') {
  throw new Error(
    'JTO_REQUIRE_LIBREOFFICE=1 but LibreOffice or pdftoppm is missing'
  );
}

describe.skipIf(!available)('generate, import, regenerate', () => {
  it('looks the same on every page, except where a gap is recorded', async () => {
    const pairs: Array<{ name: string; pair: [Buffer, Buffer] }> = [];
    const failed: string[] = [];
    for (const corpusCase of CORPUS) {
      try {
        const original = await generateBufferFromJson(
          structuredClone(corpusCase.document) as never
        );
        const imported = await importDocx(original);
        const regenerated = await generateBufferFromJson(
          structuredClone(imported.document) as never,
          { customThemes: { [imported.theme.name]: imported.theme } } as never
        );
        pairs.push({ name: corpusCase.name, pair: [original, regenerated] });
      } catch (error) {
        failed.push(`${corpusCase.name}: ${(error as Error).message}`);
      }
    }
    // An import that does not generate again is worse than any score.
    expect(failed).toEqual([]);

    const scores = new Map<string, number>();
    for (let at = 0; at < pairs.length; at += 30) {
      const chunk = pairs.slice(at, at + 30);
      const results = await compareDocxPairs(chunk.map((entry) => entry.pair));
      results.forEach((result, index) =>
        scores.set(
          chunk[index].name,
          result.perfect ? 1 : Math.min(result.score, 0.9999)
        )
      );
    }

    const regressed: string[] = [];
    const stale: string[] = [];
    for (const [name, score] of scores) {
      const floor = DOCX_IMPORT_KNOWN_GAPS[name];
      if (floor === undefined) {
        if (score < 1)
          regressed.push(`${name}: ${score.toFixed(4)}, expected 1`);
      } else if (score === 1) {
        stale.push(name);
      } else if (score < floor) {
        regressed.push(
          `${name}: ${score.toFixed(4)}, below its floor ${floor}`
        );
      }
    }
    expect(regressed).toEqual([]);
    // Perfect now: take these out of the gap list.
    expect(stale).toEqual([]);
    for (const name of Object.keys(DOCX_IMPORT_KNOWN_GAPS)) {
      expect(scores.has(name), `${name} is not a corpus document`).toBe(true);
    }
  }, 1_800_000);
});
