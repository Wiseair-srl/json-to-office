/**
 * A link's destination and title are not text to draw: span syntax there stays
 * the characters the author wrote, while the link's own text still takes spans.
 */
import { describe, expect, it } from 'vitest';
import { parseInline } from '../inline';

describe('span syntax in a link destination or title', () => {
  it('keeps the tooltip as authored', () => {
    const [link] = parseInline(
      '[guide](https://example.test "[draft]{color=FF0000}")',
      { base: {}, hyperlinks: true }
    );
    expect(link).toMatchObject({
      kind: 'hyperlink',
      target: { kind: 'external', url: 'https://example.test' },
      tooltip: '[draft]{color=FF0000}',
    });
  });

  it('keeps the destination as authored, with spans in the label still read', () => {
    const [link] = parseInline(
      '[[a]{size=10}](https://example.test/[x]{size=1} "t")',
      { base: {}, hyperlinks: true }
    );
    expect(link).toMatchObject({
      kind: 'hyperlink',
      target: { kind: 'external', url: 'https://example.test/[x]{size=1}' },
      tooltip: 't',
      children: [
        { kind: 'text', text: 'a', formatting: { sizeHalfPoints: 20 } },
      ],
    });
  });
});

describe('a span wrapping a link with span syntax in its title', () => {
  it('is not refused as a nested span', () => {
    const [link] = parseInline(
      '[[guide](https://example.test "[draft]{size=1}")]{color=FF0000}',
      { base: {}, hyperlinks: true }
    );
    expect(link).toMatchObject({
      kind: 'hyperlink',
      tooltip: '[draft]{size=1}',
      children: [
        {
          kind: 'text',
          text: 'guide',
          formatting: { color: { hex: 'FF0000' } },
        },
      ],
    });
  });

  it('keeps a formula in the title out of the math pass', () => {
    const nodes = parseInline(
      '[[guide](https://example.test "[\\(x\\)]{size=1}")]{color=FF0000}',
      { base: {}, hyperlinks: true, math: true }
    );
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({
      kind: 'hyperlink',
      target: { kind: 'external', url: 'https://example.test' },
      tooltip: '[\\(x\\)]{size=1}',
      children: [
        {
          kind: 'text',
          text: 'guide',
          formatting: { color: { hex: 'FF0000' } },
        },
      ],
    });
  });

  it('still refuses a span in the link text', () => {
    expect(() =>
      parseInline('[[[a]{size=1}](https://example.test)]{color=FF0000}', {
        base: {},
        hyperlinks: true,
      })
    ).toThrow(/cannot hold another span/);
  });
});
