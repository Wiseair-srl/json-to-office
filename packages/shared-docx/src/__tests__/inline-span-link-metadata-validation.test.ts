/**
 * A link's destination and title are not text to draw: the compiler keeps span
 * syntax there as written, so validation does not read it. Spans in the link's
 * own text are still checked.
 */
import { describe, expect, it } from 'vitest';
import {
  collectInlineSpanIssues,
  scanSpans,
  spansOutsideLinkTargets,
} from '../inlineSpans';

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

describe('link-target classification at scale', () => {
  // Each unit: a span in the text, a link with a span in its destination, a
  // link with a span in its title.
  const unit =
    '[a]{size=1} [l](https://x.test/[d]{size=1}) [m](https://x.test "[t]{size=1}") ';
  const count = 8000;
  const text = unit.repeat(count);

  it('keeps exactly the spans outside link targets', () => {
    const spans = scanSpans(text);
    expect(spans).toHaveLength(count * 3);
    const outside = spansOutsideLinkTargets(text, spans);
    expect(outside).toHaveLength(count);
    expect(outside.every((span) => span.raw === '[a]{size=1}')).toBe(true);
  });

  it('stays linear in the spans and links', () => {
    const spans = scanSpans(text);
    const started = performance.now();
    spansOutsideLinkTargets(text, spans);
    expect(performance.now() - started).toBeLessThan(250);
  });
});
