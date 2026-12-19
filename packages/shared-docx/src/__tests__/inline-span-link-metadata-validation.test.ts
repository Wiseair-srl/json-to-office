/**
 * A link's destination and title are not text to draw: the compiler keeps span
 * syntax there as written, so validation does not read it. Spans in the link's
 * own text are still checked.
 */
import { describe, expect, it } from 'vitest';
import { collectInlineSpanIssues } from '../inlineSpans';

const paragraph = (text: string) => ({
  name: 'docx',
  children: [{ name: 'paragraph', props: { text } }],
});

describe('span validation and link metadata', () => {
  it('does not check a span in a link title', () => {
    expect(
      collectInlineSpanIssues(
        paragraph('[guide](https://example.test "[draft]{size=nope}")')
      )
    ).toEqual([]);
  });

  it('does not check a span in a link destination', () => {
    expect(
      collectInlineSpanIssues(
        paragraph('[guide](https://example.test/[x]{size=nope})')
      )
    ).toEqual([]);
  });

  it('does not read a span in the title of a link a span wraps as nested', () => {
    expect(
      collectInlineSpanIssues(
        paragraph(
          '[[guide](https://example.test "[draft]{size=1}")]{color=FF0000}'
        )
      )
    ).toEqual([]);
  });

  it('still checks a span in the link text', () => {
    const issues = collectInlineSpanIssues(
      paragraph('[[guide]{size=nope}](https://example.test "t")')
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toMatch(/size="nope"/);
  });

  it('still checks a span after the link', () => {
    const issues = collectInlineSpanIssues(
      paragraph('[guide](https://example.test) [x]{size=nope}')
    );
    expect(issues).toHaveLength(1);
  });

  it('checks a would-be title span when a placeholder turns links off', () => {
    const issues = collectInlineSpanIssues(
      paragraph('{PAGE} [guide](https://example.test "[draft]{size=nope}")')
    );
    expect(issues).toHaveLength(1);
  });
});
