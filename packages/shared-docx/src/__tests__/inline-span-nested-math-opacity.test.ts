/**
 * A formula inside a span stays opaque to the nested-span check, as it is to
 * the outer scan; a real span inside a span is still refused.
 */
import { describe, expect, it } from 'vitest';
import { collectInlineSpanIssues } from '../inlineSpans';

const paragraph = (text: string) => ({
  name: 'docx',
  children: [{ name: 'paragraph', props: { text } }],
});

describe('nested-span check inside a span holding a formula', () => {
  it('does not read span-like LaTeX inside the formula as a nested span', () => {
    expect(
      collectInlineSpanIssues(paragraph('[\\([x]{a=b}\\)]{color=FF0000}'))
    ).toEqual([]);
  });

  it('still refuses a nested span outside the formula', () => {
    const issues = collectInlineSpanIssues(
      paragraph('[\\(x\\) [y]{size=10}]{color=FF0000}')
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toMatch(/cannot hold another span/);
  });
});
