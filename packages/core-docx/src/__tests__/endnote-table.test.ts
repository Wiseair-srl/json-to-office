/**
 * A table in an endnote, through both renderers.
 *
 * An endnote may hold a table under its text: the `table` component's props,
 * with cells of text only. It reaches `word/endnotes.xml` after the note's
 * paragraphs, which is where the note's number is, takes the theme's table
 * defaults, and is as wide as the text its note belongs to.
 *
 * A footnote may not. Word lays a table out in one, but LibreOffice, which
 * draws the preview and the PDF, sets every row of it on the same line, so the
 * schema has no `table` on a footnote and one that reaches the compiler anyway
 * is left out with a warning rather than written.
 */

import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import type { GenerationWarning } from '@json-to-office/shared';
import {
  compileDocumentToIr,
  generateBufferViaIr,
} from '../core/generateFromIr';
import type { ReportComponentDefinition } from '../types';

const TABLE = {
  columns: [
    {
      header: { content: 'Wave' },
      cells: [{ content: 'First' }, { content: 'Second' }],
    },
    {
      header: { content: 'Answers' },
      cells: [{ content: '1,204' }, { content: '**1,377**' }],
    },
  ],
};

function document(paragraphProps: Record<string, unknown>) {
  return {
    name: 'docx',
    props: { theme: 'minimal' },
    children: [
      {
        name: 'section',
        children: [{ name: 'paragraph', props: paragraphProps }],
      },
    ],
  } as unknown as ReportComponentDefinition;
}

const WITH_TABLE = {
  text: 'The method is unchanged.[^m]',
  endnotes: [{ id: 'm', text: 'Survey waves:', table: TABLE }],
};

describe('an endnote table in the IR', () => {
  it('follows the paragraphs of its note', async () => {
    const { ir, required } = await compileDocumentToIr(document(WITH_TABLE));
    const [note] = ir.endnotes;

    expect(note.children.map((child) => child.kind)).toEqual([
      'paragraph',
      'table',
    ]);
    const table = note.children[1];
    if (table.kind !== 'table') throw new Error('not a table');
    expect(table.path).toBe('endnotes[1].children[1]');
    // A header row and two body rows of two cells.
    expect(table.rows.map((row) => row.cells.length)).toEqual([2, 2, 2]);
    expect(
      required.some(
        (requirement) =>
          requirement.feature === 'tables' &&
          requirement.path === 'endnotes[1].children[1]'
      )
    ).toBe(true);
  });

  it('is as wide as the text its note belongs to', async () => {
    const { ir } = await compileDocumentToIr(document(WITH_TABLE));
    const table = ir.endnotes[0].children[1];
    if (table.kind !== 'table') throw new Error('not a table');

    const { page } = ir.sections[0].properties;
    const measure =
      page.widthTwips - page.margins.leftTwips - page.margins.rightTwips;
    expect(table.columnGrid.values.reduce((sum, w) => sum + w, 0)).toBe(
      measure
    );
  });

  it('leaves the table of a footnote out, and says why', async () => {
    const warnings: GenerationWarning[] = [];
    const { ir } = await compileDocumentToIr(
      document({
        text: 'Car use fell.[^car]',
        footnotes: [{ id: 'car', text: 'Share by year:', table: TABLE }],
      }),
      { warnings }
    );

    expect(ir.footnotes[0].children.map((child) => child.kind)).toEqual([
      'paragraph',
    ]);
    expect(warnings.map((warning) => warning.message).join('\n')).toMatch(
      /footnote.*left out.*endnote/s
    );
  });

  it('leaves out a table whose cell holds a component', async () => {
    const warnings: GenerationWarning[] = [];
    const { ir } = await compileDocumentToIr(
      document({
        text: 'The method is unchanged.[^m]',
        endnotes: [
          {
            id: 'm',
            text: 'Survey waves:',
            table: {
              columns: [
                {
                  cells: [
                    {
                      content: {
                        name: 'paragraph',
                        props: {
                          text: 'A note in a note.[^n]',
                          footnotes: [{ id: 'n', text: 'No.' }],
                        },
                      },
                    },
                  ],
                },
              ],
            },
          },
        ],
      }),
      { warnings }
    );

    expect(ir.endnotes[0].children.map((child) => child.kind)).toEqual([
      'paragraph',
    ]);
    expect(ir.footnotes).toEqual([]);
    expect(warnings.map((warning) => warning.message).join('\n')).toMatch(
      /holds text only/
    );
  });
});

describe.each(['docxjs', 'office-open'] as const)(
  'an endnote table under %s',
  (renderer) => {
    async function endnotes(props: Record<string, unknown>): Promise<string> {
      const { buffer } = await generateBufferViaIr(document(props), {
        renderer,
      });
      const zip = await JSZip.loadAsync(buffer);
      const xml = await zip.file('word/endnotes.xml')!.async('string');
      // The authored note, without the separators the part also holds.
      return xml.match(/<w:endnote w:id="1">[\s\S]*?<\/w:endnote>/)![0];
    }

    it('writes the table after the paragraph that carries the number', async () => {
      const note = await endnotes(WITH_TABLE);

      expect(note.match(/<w:tbl>/g)).toHaveLength(1);
      expect(note.match(/<w:tr\b/g)).toHaveLength(3);
      expect(note.match(/<w:tc>/g)).toHaveLength(6);
      // The number and the text come first, in the note's own paragraph.
      const beforeTable = note.slice(0, note.indexOf('<w:tbl>'));
      expect(beforeTable).toContain('<w:endnoteRef/>');
      expect(beforeTable).toContain('Survey waves:');
      // Every cell's text, with its inline formatting read.
      for (const text of ['Wave', 'Answers', 'First', 'Second', '1,204']) {
        expect(note).toContain(`>${text}</w:t>`);
      }
      expect(note).toContain('>1,377</w:t>');
      expect(note).not.toContain('**');
    });

    it('leaves a note without a table as it was', async () => {
      const note = await endnotes({
        text: 'The method is unchanged.[^m]',
        endnotes: [{ id: 'm', text: 'See Annex B.' }],
      });
      expect(note).not.toContain('<w:tbl>');
      expect(note).toContain('See Annex B.');
    });
  }
);
