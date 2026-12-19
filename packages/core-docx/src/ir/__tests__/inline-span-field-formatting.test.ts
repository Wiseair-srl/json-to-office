/**
 * A placeholder that resolves to a field inside a span shows the visible
 * formatting the span states; outside a span, a field keeps the formatting it
 * always had.
 */
import { describe, expect, it } from 'vitest';
import { parseInline } from '../inline';

const resolvePlaceholder = (name: string) =>
  name === 'PAGE' ? { kind: 'field' as const, instruction: 'PAGE' } : undefined;

describe('field formatting inside a span', () => {
  it('carries the span highlight and script onto the field', () => {
    const [field] = parseInline('[{PAGE}]{highlight=yellow script=super}', {
      base: { sizeHalfPoints: 22 },
      resolvePlaceholder,
    });
    expect(field).toEqual({
      kind: 'field',
      instruction: 'PAGE',
      formatting: {
        sizeHalfPoints: 22,
        highlight: 'yellow',
        superScript: true,
      },
    });
  });

  it('carries the visible formatting of the span character style', () => {
    const [field] = parseInline('[{PAGE}]{.Marked}', {
      base: {},
      resolvePlaceholder,
      resolveCharacterStyle: (name) =>
        name === 'Marked'
          ? {
              styleId: 'Marked',
              formatting: { allCaps: true, language: 'en-GB' },
            }
          : undefined,
    });
    expect(field).toEqual({
      kind: 'field',
      instruction: 'PAGE',
      formatting: { allCaps: true },
    });
  });

  it('leaves a field outside a span as it was', () => {
    const [field] = parseInline('{PAGE}', {
      base: {
        highlight: 'yellow',
        superScript: true,
        color: { hex: '112233' },
      },
      resolvePlaceholder,
    });
    expect(field).toEqual({
      kind: 'field',
      instruction: 'PAGE',
      formatting: { color: { hex: '112233' } },
    });
  });
});
