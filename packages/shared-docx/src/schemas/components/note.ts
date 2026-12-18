/**
 * Note Schemas (footnotes and endnotes)
 *
 * A note is authored in two halves: an inline `[^id]` marker in the text and a
 * body declared on the paragraph that carries it.
 *
 *   { "text": "Revenue grew 12%.[^rev]",
 *     "footnotes": [{ "id": "rev", "text": "Source: FY26 audited accounts." }] }
 *
 * Footnotes and endnotes share the marker syntax and differ only in where Word
 * puts the body — the foot of the page, or the end of the document. An id is
 * resolved against the paragraph's `footnotes` first, then its `endnotes`.
 *
 * `[^id]` is only treated as a marker when `id` matches a declared note, so
 * text that merely looks like one — a regex character class in a code sample,
 * say — is left exactly as written.
 *
 * An endnote may hold a table under its text, the `table` component's props
 * with cells of text only. The text comes first because the note's number
 * starts its first paragraph. A footnote may not: LibreOffice, which draws the
 * preview and the PDF, sets every row of a table in a footnote on one line,
 * while a table in an endnote is laid out as one in the body.
 */

import { Type, Static } from '@sinclair/typebox';
import { NoteTablePropsSchema } from './table';

const noteFields = {
  id: Type.String({
    minLength: 1,
    pattern: '^[^\\]\\s]+$',
    description:
      'Marker id referenced from the text as `[^id]`. Any characters except whitespace and "]".',
  }),
  text: Type.String({
    minLength: 1,
    description:
      'Note body. Newlines split it into separate paragraphs where the note is placed.',
  }),
};

export const NoteSchema = Type.Object(noteFields, {
  description: 'A note body bound to an inline `[^id]` marker',
  additionalProperties: false,
});

export const EndnoteSchema = Type.Object(
  {
    ...noteFields,
    table: Type.Optional(NoteTablePropsSchema),
  },
  {
    description:
      'An endnote body bound to an inline `[^id]` marker: its text, and optionally a table under it',
    additionalProperties: false,
  }
);

export const FootnotesSchema = Type.Array(NoteSchema, {
  description:
    'Footnote bodies for `[^id]` markers in this paragraph, placed at the foot of the page. An unreferenced body is not emitted. A footnote holds text only; a note that needs a table is an endnote.',
  minItems: 1,
});

export const EndnotesSchema = Type.Array(EndnoteSchema, {
  description:
    'Endnote bodies for `[^id]` markers in this paragraph, collected at the end of the document. An unreferenced body is not emitted. An endnote may hold a `table` under its text.',
  minItems: 1,
});

export type Note = Static<typeof NoteSchema>;
export type Endnote = Static<typeof EndnoteSchema>;
