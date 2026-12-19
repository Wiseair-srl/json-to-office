/**
 * A formula inside a span stays a formula when another formula sits outside
 * the span: the prose around formulas is parsed with math off, but a span's
 * own text keeps the capability the whole text had.
 */
import { describe, expect, it } from 'vitest';
import { parseInline } from '../inline';

describe('span holding a formula beside another formula', () => {
  it('makes both formulas math nodes', () => {
    const nodes = parseInline('[a \\(x\\)]{color=FF0000} \\(y\\)', {
      base: {},
      math: true,
    });
    expect(nodes.filter((node) => node.kind === 'math')).toEqual([
      { kind: 'math', latex: 'x' },
      { kind: 'math', latex: 'y' },
    ]);
  });

  it('leaves the delimiters as text where math is off', () => {
    const nodes = parseInline('[a \\(x\\)]{color=FF0000} \\(y\\)', {
      base: {},
    });
    expect(nodes.some((node) => node.kind === 'math')).toBe(false);
  });
});
