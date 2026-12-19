/**
 * The inline writer's edge cases: REF switches, SEQ fields it cannot say,
 * breaks after text inside a link or an insertion, font names the attribute
 * grammar has to quote or escape, and fields inside a link label.
 */
import { parseSpanAttributes, scanSpans } from '@json-to-office/shared-docx';
import { describe, expect, it } from 'vitest';
import type { DocxIrInline } from '../../ir/types';
import {
  crossReferenceFor,
  placeholderFor,
  spanAttributes,
  writeInline,
  type InlineWriterContext,
} from '../inlineText';

function context(overrides: Partial<InlineWriterContext> = {}): {
  ctx: InlineWriterContext;
  losses: string[];
  breaks: Array<[string, boolean]>;
} {
  const losses: string[] = [];
  const breaks: Array<[string, boolean]> = [];
  return {
    losses,
    breaks,
    ctx: {
      base: {},
      effective: (formatting) => formatting ?? {},
      characterStyle: () => undefined,
      links: true,
      math: true,
      onBreak: (kind, atStart) => breaks.push([kind, atStart]),
      onLoss: (construct, detail) => losses.push(`${construct}: ${detail}`),
      ...overrides,
    },
  };
}

const text = (value: string): DocxIrInline => ({ kind: 'text', text: value });
const revision = (
  type: 'insert' | 'delete',
  children: DocxIrInline[]
): DocxIrInline => ({
  kind: 'revision',
  type,
  id: 1,
  author: 'A',
  date: '2024-01-01T00:00:00Z',
  children,
});
const link = (children: DocxIrInline[]): DocxIrInline => ({
  kind: 'hyperlink',
  target: { kind: 'external', url: 'https://example.com' },
  children,
});

describe('crossReferenceFor', () => {
  it('rejects a switch that is only an inherited property name', () => {
    expect(crossReferenceFor('REF methods constructor')).toBeUndefined();
    expect(crossReferenceFor('REF methods toString \\h')).toBeUndefined();
    expect(crossReferenceFor('REF methods __proto__')).toBeUndefined();
  });

  it('still reads a repeated supported switch', () => {
    expect(crossReferenceFor('REF methods \\n \\n \\h')).toEqual({
      id: 'methods',
      format: 'no_context',
    });
  });
});

describe('SEQ fields', () => {
  it('keeps plain and Arabic sequences dynamic', () => {
    expect(placeholderFor('SEQ Figure')).toBe('SEQ:Figure');
    expect(placeholderFor(' SEQ Figure \\* ARABIC ')).toBe('SEQ:Figure');
    expect(placeholderFor('SEQ Figure \\n \\* MERGEFORMAT')).toBe('SEQ:Figure');
  });

  it('does not make a placeholder of a sequence it cannot say', () => {
    expect(placeholderFor('SEQ Figure \\r 5')).toBeUndefined();
    expect(placeholderFor('SEQ Figure \\c')).toBeUndefined();
    expect(placeholderFor('SEQ Figure \\* ROMAN')).toBeUndefined();
  });

  it('keeps the cached result of a reset, and reports it', () => {
    const { ctx, losses } = context();
    const written = writeInline(
      [
        text('Figure '),
        { kind: 'field', instruction: 'SEQ Figure \\r 5', cachedText: '5' },
      ],
      ctx
    );
    expect(written).toBe('Figure 5');
    expect(losses).toEqual(['field: SEQ']);
  });
});

describe('breaks after text inside other inline nodes', () => {
  it('places a break after inserted text', () => {
    const { ctx, breaks } = context();
    writeInline(
      [revision('insert', [text('new')]), { kind: 'pageBreak' }],
      ctx
    );
    expect(breaks).toEqual([['page', false]]);
  });

  it('places a break after a link written as its text', () => {
    const { ctx, breaks } = context({ links: false });
    expect(
      writeInline([link([text('label')]), { kind: 'columnBreak' }], ctx)
    ).toBe('label');
    expect(breaks).toEqual([['column', false]]);
  });

  it('counts a break inside an insertion after the text before it', () => {
    const { ctx, breaks } = context();
    writeInline(
      [text('old '), revision('insert', [{ kind: 'pageBreak' }])],
      ctx
    );
    expect(breaks).toEqual([['page', false]]);
  });

  it('does not count deleted or empty children as text', () => {
    const { ctx, breaks } = context({ links: false });
    writeInline(
      [
        revision('delete', [text('gone')]),
        revision('insert', []),
        link([]),
        { kind: 'pageBreak' },
      ],
      ctx
    );
    expect(breaks).toEqual([['page', true]]);
  });
});

describe('font names in span attributes', () => {
  const roundTrip = (fontFamily: string): string | undefined => {
    const losses: string[] = [];
    const block = spanAttributes({ fontFamily }, ['fontFamily'], (detail) =>
      losses.push(detail)
    ).join(' ');
    if (!block) return undefined;
    const written = `[x]{${block}}`;
    const [span] = scanSpans(written);
    expect(span?.raw).toBe(written);
    return parseSpanAttributes(span.attributes, span.raw).formatting.fontFamily;
  };

  it('writes names with metacharacters and quotes so they read back', () => {
    for (const name of [
      'A{B}',
      'Font [x]',
      'Back\\slash',
      'Say "Hi"',
      "O'Neil Sans",
      'Plain',
    ]) {
      expect(roundTrip(name)).toBe(name);
    }
  });

  it('reports a name with both quotes instead of changing it', () => {
    const losses: string[] = [];
    expect(
      spanAttributes({ fontFamily: `It's "x"` }, ['fontFamily'], (detail) =>
        losses.push(detail)
      )
    ).toEqual([]);
    expect(losses).toEqual([`the font It's "x"`]);
  });
});

describe('fields inside a link label', () => {
  const page: DocxIrInline = {
    kind: 'field',
    instruction: 'PAGE',
    cachedText: '3',
  };

  it('writes the cached text, so the link is still read', () => {
    const { ctx } = context();
    expect(writeInline([link([text('Page '), page])], ctx)).toBe(
      '[Page 3](https://example.com)'
    );
  });

  it('keeps a placeholder where the paragraph has no link', () => {
    const { ctx } = context();
    expect(writeInline([text('Page '), page], ctx)).toBe('Page {PAGE}');
  });
});

describe('breaks after a note marker or a drawing', () => {
  const pageBreak: DocxIrInline = { kind: 'pageBreak' };
  const columnBreak: DocxIrInline = { kind: 'columnBreak' };
  const note: DocxIrInline = {
    kind: 'noteReference',
    noteKind: 'footnote',
    id: 1,
  };
  const image: DocxIrInline = {
    kind: 'image',
    resourceId: 'r1',
    widthEmu: 1,
    heightEmu: 1,
  };

  it('treats a break after an emitted note marker as trailing', () => {
    const { ctx, breaks } = context({ note: () => 'fn1' });
    expect(writeInline([note, pageBreak, note, columnBreak], ctx)).toBe(
      '[^fn1][^fn1]'
    );
    expect(breaks).toEqual([
      ['page', false],
      ['column', false],
    ]);
  });

  it('does not count a note that is not found', () => {
    const { ctx, breaks } = context({ note: () => undefined });
    writeInline([note, pageBreak], ctx);
    expect(breaks).toEqual([['page', true]]);
  });

  it('treats a break after a taken drawing as trailing', () => {
    const objects: unknown[] = [];
    const { ctx, breaks } = context({
      onObject: (object) => objects.push(object),
    });
    writeInline([image, pageBreak, image, columnBreak], ctx);
    expect(objects).toHaveLength(2);
    expect(breaks).toEqual([
      ['page', false],
      ['column', false],
    ]);
  });

  it('does not count a drawing nobody takes', () => {
    const { ctx, breaks } = context();
    writeInline([image, pageBreak], ctx);
    expect(breaks).toEqual([['page', true]]);
  });
});
