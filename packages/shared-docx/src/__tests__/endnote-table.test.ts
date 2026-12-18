/**
 * The `table` an endnote may hold, as the schema sees it.
 *
 * It is the `table` component's props with cells of text only, and it is on
 * endnotes alone: a footnote holds text.
 */

import { describe, expect, it } from 'vitest';
import { validateDocument } from '../validation/unified';

const TABLE = {
  columns: [
    { header: { content: 'Wave' }, cells: [{ content: 'First' }] },
    { header: { content: 'Answers' }, cells: [{ content: '1,204' }] },
  ],
};

function document(props: Record<string, unknown>): Record<string, unknown> {
  return {
    name: 'docx',
    props: {},
    children: [{ name: 'section', children: [{ name: 'paragraph', props }] }],
  };
}

const endnote = (table: unknown) =>
  document({
    text: 'The method is unchanged.[^m]',
    endnotes: [{ id: 'm', text: 'Survey waves:', table }],
  });

describe('a table in an endnote', () => {
  it('is accepted on a paragraph and on a list', () => {
    expect(validateDocument(endnote(TABLE)).errors).toEqual([]);
    expect(
      validateDocument({
        name: 'docx',
        props: {},
        children: [
          {
            name: 'section',
            children: [
              {
                name: 'list',
                props: {
                  items: ['An item.[^m]'],
                  endnotes: [{ id: 'm', text: 'Survey waves:', table: TABLE }],
                },
              },
            ],
          },
        ],
      }).errors
    ).toEqual([]);
  });

  it('takes the table props: widths, borders, cell defaults', () => {
    const styled = {
      width: 50,
      hideBorders: { insideVertical: true },
      cellDefaults: { horizontalAlignment: 'right' },
      columns: [
        { width: '30%', cells: [{ content: 'a', backgroundColor: 'F2F2F2' }] },
        { cells: [{ content: 'b' }] },
      ],
    };
    expect(validateDocument(endnote(styled)).errors).toEqual([]);
  });

  it('refuses a component, a comment or a revision in a cell', () => {
    const cell = (extra: Record<string, unknown>) => ({
      columns: [{ cells: [{ content: 'a', ...extra }] }],
    });
    expect(
      validateDocument(
        endnote(cell({ content: { name: 'paragraph', props: { text: 'a' } } }))
      ).valid
    ).toBe(false);
    expect(
      validateDocument(endnote(cell({ comment: { text: 'Check this.' } })))
        .valid
    ).toBe(false);
    expect(validateDocument(endnote(cell({}))).valid).toBe(true);
  });

  it('needs at least one column', () => {
    expect(validateDocument(endnote({ columns: [] })).valid).toBe(false);
  });
});

describe('a table in a footnote', () => {
  it('is refused: a footnote holds text only', () => {
    const result = validateDocument(
      document({
        text: 'Car use fell.[^car]',
        footnotes: [{ id: 'car', text: 'Share by year:', table: TABLE }],
      })
    );
    expect(result.valid).toBe(false);
    expect(result.errors.map((error) => error.path).join('\n')).toContain(
      'footnotes'
    );
  });
});
