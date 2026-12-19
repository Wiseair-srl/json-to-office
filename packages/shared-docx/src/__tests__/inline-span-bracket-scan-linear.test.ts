/**
 * Bracket matching is one pass: many unbalanced `[` before a span must not make
 * the scan rescan the rest of the text once per bracket.
 */
import { describe, expect, it } from 'vitest';
import { scanSpans } from '../inlineSpans';

describe('scanSpans on bracket-heavy text', () => {
  it('finds the one balanced span after many open brackets, quickly', () => {
    const n = 50_000;
    const text = '['.repeat(n) + 'x]{color=FF0000}';
    const started = performance.now();
    const spans = scanSpans(text);
    const elapsed = performance.now() - started;
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ start: n - 1, inner: 'x' });
    // Quadratic rescanning takes seconds at this size.
    expect(elapsed).toBeLessThan(1000);
  });

  it('keeps nesting, escapes and opaque ranges as before', () => {
    expect(scanSpans('[[a](u)]{size=1}').map((s) => s.inner)).toEqual([
      '[a](u)',
    ]);
    expect(scanSpans('[a \\] b]{size=1}').map((s) => s.inner)).toEqual([
      'a \\] b',
    ]);
    // `]` inside the opaque range does not close the bracket.
    const text = '[a XX] b]{size=1}';
    expect(
      scanSpans(text, [{ index: 3, length: 3 }]).map((s) => s.inner)
    ).toEqual(['a XX] b']);
    expect(scanSpans('[[x]{size=1}')).toMatchObject([{ start: 1 }]);
  });
});
