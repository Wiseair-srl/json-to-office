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

describe('parseDocx native chart contract', () => {
  it('reads a supported chart back as a chart node, not a finding', async () => {
    const labels = ['Q1', 'Q2', 'Q3'];
    const buffer = await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'section',
          props: {},
          children: [
            {
              name: 'chart',
              props: {
                type: 'column',
                data: [
                  { name: 'Revenue', labels, values: [12, 18, 15] },
                  { name: 'Cost', labels, values: [7, 9, 8] },
                ],
              },
            },
          ],
        },
      ],
    } as never);
    const { ir, findings } = parseDocx(buffer);
    const charts: Array<Record<string, unknown>> = [];
    const visit = (node: unknown): void => {
      if (Array.isArray(node)) node.forEach(visit);
      else if (node && typeof node === 'object') {
        if ((node as { kind?: unknown }).kind === 'chart') {
          charts.push(node as Record<string, unknown>);
        }
        Object.values(node).forEach(visit);
      }
    };
    visit(ir);
    expect(charts).toHaveLength(1);
    expect(charts[0].chartType).toBe('column');
    expect(charts[0].series).toEqual([
      { name: 'Revenue', labels, values: [12, 18, 15] },
      { name: 'Cost', labels, values: [7, 9, 8] },
    ]);
    expect(findings.filter((finding) => finding.construct === 'chart')).toEqual(
      []
    );
  });
});
