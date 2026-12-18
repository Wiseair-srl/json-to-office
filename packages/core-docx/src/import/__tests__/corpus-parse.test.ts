/**
 * Every corpus document, generated and read back: the parser has to accept
 * all of them and return an IR that passes the IR's own invariants.
 */
import { describe, expect, it } from 'vitest';
import { generateBufferFromJson } from '../../core/generator';
import { validateDocxIr } from '../../ir/validation';
import { CORPUS } from '../../__tests__/fixtures/corpus';
import { parseDocx } from '../parser';

describe('parseDocx over the corpus', () => {
  it.each(CORPUS.map((c) => [c.name, c] as const))(
    '%s',
    async (_name, corpusCase) => {
      const buffer = await generateBufferFromJson(
        structuredClone(corpusCase.document) as never
      );
      const { ir } = parseDocx(buffer);
      expect(validateDocxIr(ir)).toEqual([]);
    }
  );
});
