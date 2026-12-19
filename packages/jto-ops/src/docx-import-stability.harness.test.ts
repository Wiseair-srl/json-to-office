/**
 * The return path's acceptance test: every corpus document is generated,
 * opened and saved again in LibreOffice with no edit, and the saved file is
 * read for corrections against its own source. There are none to find, so
 * any patch or unapplied edit is noise the importer let through.
 *
 * The documents that are not there yet are listed in
 * `docx-import-stability.gaps.ts`; everything else must come back clean.
 *
 * Goes through LibreOffice, so it runs on demand:
 * `pnpm --filter @json-to-office/jto-ops test:ground-truth`.
 */
import { describe, expect, it } from 'vitest';
import {
  generateBufferFromJson,
  proposeCorrections,
} from '@json-to-office/core-docx';
// The corpus is core-docx's test fixture; it is not part of its package.
import { CORPUS } from '../../core-docx/src/__tests__/fixtures/corpus';
import { resaveDocx, visualCompareAvailable } from './docx-visual-compare';
import { DOCX_IMPORT_UNSTABLE } from './docx-import-stability.gaps';

const available = await visualCompareAvailable();
if (!available && process.env.JTO_REQUIRE_LIBREOFFICE === '1') {
  throw new Error(
    'JTO_REQUIRE_LIBREOFFICE=1 but LibreOffice or pdftoppm is missing'
  );
}

describe.skipIf(!available)('generate, save in LibreOffice, read back', () => {
  it('proposes no correction, except where a gap is recorded', async () => {
    const originals: Buffer[] = [];
    for (const corpusCase of CORPUS) {
      originals.push(
        await generateBufferFromJson(
          structuredClone(corpusCase.document) as never
        )
      );
    }
    const saved: Array<Uint8Array | undefined> = [];
    for (let at = 0; at < originals.length; at += 25) {
      saved.push(...(await resaveDocx(originals.slice(at, at + 25))));
    }

    const failed: string[] = [];
    const unstable: string[] = [];
    const stale: string[] = [];
    for (const [index, corpusCase] of CORPUS.entries()) {
      const bytes = saved[index];
      // A run that did not get as far as a comparison is a failure, listed or
      // not: the gap list only excuses comparisons that found noise.
      if (!bytes) {
        failed.push(`${corpusCase.name}: LibreOffice did not save it`);
        continue;
      }
      let noise: string | undefined;
      try {
        const result = await proposeCorrections(corpusCase.document, bytes);
        const found = result.patches.length + result.unapplied.length;
        if (found > 0) {
          noise = `${result.patches.length} patches, ${result.unapplied.length} unapplied`;
        }
      } catch (error) {
        failed.push(`${corpusCase.name}: ${(error as Error).message}`);
        continue;
      }
      const listed = corpusCase.name in DOCX_IMPORT_UNSTABLE;
      if (noise && !listed) unstable.push(`${corpusCase.name}: ${noise}`);
      if (!noise && listed) stale.push(corpusCase.name);
    }
    expect(failed).toEqual([]);
    expect(unstable).toEqual([]);
    // Stable now: take these out of the gap list.
    expect(stale).toEqual([]);
    for (const name of Object.keys(DOCX_IMPORT_UNSTABLE)) {
      expect(
        CORPUS.some((corpusCase) => corpusCase.name === name),
        `${name} is not a corpus document`
      ).toBe(true);
    }
  }, 1_800_000);
});
