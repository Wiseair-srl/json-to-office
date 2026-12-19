/**
 * Table Component Schema
 */

import { Type, Static, TSchema } from '@sinclair/typebox';
import {
  HexColorSchema,
  HexColorOrTransparentSchema,
  TextFormattingPropertiesSchema,
} from '../font';
import { CommentSchema } from './comment';
import { FloatingPropertiesSchema, LineSpacingSchema } from './common';
import { RevisionMarkSchema, RevisionSchema } from './revision';

/**
 * The components a table cell holds, besides a string.
 *
 * A cell renders one paragraph: a string or a `paragraph` gives its text, an
 * `image` or a `visual` sits in it as a drawing, and a `highcharts` chart
 * arrives as the image it renders to. Anything else — a statistic, a heading,
 * a list, a nested table — has no cell form, and validation refuses it
 * (`unsupported_cell_content`) rather than let the cell paint a placeholder.
 * The live schema narrows cell content to these, and the deep validator
 * checks names against the same list.
 */
export const TABLE_CELL_COMPONENTS = [
  'paragraph',
  'image',
  'visual',
  'highcharts',
] as const;

export type TableCellComponentName = (typeof TABLE_CELL_COMPONENTS)[number];

// Cell content as structure only — plain text or a component definition. The
// static props schema feeds the deep walk and the TypeScript types; which
// components a cell holds is checked by name (`collectUnsupportedCellContent`)
// and narrowed in the live schema, so a statistic in a cell is reported once,
// by the rule that can say what to do instead.
const CellContentSchema = Type.Recursive((This) =>
  Type.Union([
    Type.String(),
    Type.Object(
      {
        name: Type.String(),
        props: Type.Object({}, { additionalProperties: true }),
        children: Type.Optional(Type.Array(This)),
      },
      { additionalProperties: false }
    ),
  ])
);

/**
 * One paragraph of a cell of several: structure only. Its props are checked
 * against the paragraph's by the deep validator rather than here, because a
 * cell's content sits in every table position of the document schema, and
 * the full component union repeated there pushed the served schema past the
 * stdio frame a client reads it through.
 */
const CellParagraphItemSchema = Type.Object(
  {
    name: Type.String({ description: '"paragraph"' }),
    props: Type.Object({}, { additionalProperties: true }),
  },
  { additionalProperties: false }
);

// Horizontal alignment schema
const HorizontalAlignmentSchema = Type.Union(
  [
    Type.Literal('left'),
    Type.Literal('center'),
    Type.Literal('right'),
    Type.Literal('justify'),
  ],
  { description: 'Horizontal text alignment' }
);

// Vertical alignment schema
const VerticalAlignmentSchema = Type.Union(
  [Type.Literal('top'), Type.Literal('middle'), Type.Literal('bottom')],
  { description: 'Vertical cell alignment' }
);

// Font configuration schema
const FontConfigSchema = Type.Object(
  {
    family: Type.Optional(Type.String({ description: 'Font family name' })),
    size: Type.Optional(
      Type.Number({ minimum: 0, description: 'Font size in points' })
    ),
    bold: Type.Optional(Type.Boolean({ description: 'Bold text' })),
    fontWeight: Type.Optional(
      Type.Integer({
        minimum: 100,
        maximum: 900,
        description: 'Per-cell weight (100–900). Overrides `bold` when set.',
      })
    ),
    italic: Type.Optional(Type.Boolean({ description: 'Italic text' })),
    underline: Type.Optional(Type.Boolean({ description: 'Underlined text' })),
    case: TextFormattingPropertiesSchema.properties.case,
    characterSpacing:
      TextFormattingPropertiesSchema.properties.characterSpacing,
    scale: TextFormattingPropertiesSchema.properties.scale,
    lineSpacing: Type.Optional(
      Type.Object(
        { ...LineSpacingSchema.properties },
        {
          description:
            "Line spacing of the cell's paragraph. Overrides the theme's tableCell style; `exactly` gives dense, fixed-height rows.",
          additionalProperties: false,
        }
      )
    ),
  },
  { additionalProperties: false }
);

// Border color - can be a single string or an object with sides
const BorderColorSchema = Type.Union([
  Type.String({ description: 'Border color for all sides (hex without #)' }),
  Type.Object(
    {
      bottom: Type.Optional(
        Type.String({ description: 'Bottom border color (hex without #)' })
      ),
      top: Type.Optional(
        Type.String({ description: 'Top border color (hex without #)' })
      ),
      right: Type.Optional(
        Type.String({ description: 'Right border color (hex without #)' })
      ),
      left: Type.Optional(
        Type.String({ description: 'Left border color (hex without #)' })
      ),
    },
    { additionalProperties: false }
  ),
]);

// Border size - can be a single number or an object with sides
const BorderSizeSchema = Type.Union([
  Type.Number({
    minimum: 0,
    description: 'Border size for all sides in points',
  }),
  Type.Object(
    {
      bottom: Type.Optional(
        Type.Number({ minimum: 0, description: 'Bottom border size in points' })
      ),
      top: Type.Optional(
        Type.Number({ minimum: 0, description: 'Top border size in points' })
      ),
      right: Type.Optional(
        Type.Number({ minimum: 0, description: 'Right border size in points' })
      ),
      left: Type.Optional(
        Type.Number({ minimum: 0, description: 'Left border size in points' })
      ),
    },
    { additionalProperties: false }
  ),
]);

// Hide borders - can be a boolean or an object with sides. A side named in a
// cell's or column's per-side borderColor/borderSize keeps its border.
const HideBordersSchema = Type.Union([
  Type.Boolean({
    description:
      'Hide all borders when true. A side named in a cell/column per-side borderColor or borderSize keeps its border',
  }),
  Type.Object(
    {
      bottom: Type.Optional(
        Type.Boolean({ description: 'Hide bottom border' })
      ),
      top: Type.Optional(Type.Boolean({ description: 'Hide top border' })),
      right: Type.Optional(Type.Boolean({ description: 'Hide right border' })),
      left: Type.Optional(Type.Boolean({ description: 'Hide left border' })),
      insideHorizontal: Type.Optional(
        Type.Boolean({ description: 'Hide horizontal borders between rows' })
      ),
      insideVertical: Type.Optional(
        Type.Boolean({ description: 'Hide vertical borders between columns' })
      ),
    },
    {
      description: 'Selectively hide specific borders',
      additionalProperties: false,
    }
  ),
]);

// Padding - can be a single number or an object with sides
const PaddingSchema = Type.Union([
  Type.Number({ minimum: 0, description: 'Padding for all sides in points' }),
  Type.Object(
    {
      bottom: Type.Optional(
        Type.Number({ minimum: 0, description: 'Bottom padding in points' })
      ),
      top: Type.Optional(
        Type.Number({ minimum: 0, description: 'Top padding in points' })
      ),
      right: Type.Optional(
        Type.Number({ minimum: 0, description: 'Right padding in points' })
      ),
      left: Type.Optional(
        Type.Number({ minimum: 0, description: 'Left padding in points' })
      ),
    },
    { additionalProperties: false }
  ),
]);

// Space before and after a cell's paragraph
const CellSpacingSchema = Type.Object(
  {
    before: Type.Optional(
      Type.Number({ minimum: 0, description: 'Space before, in points' })
    ),
    after: Type.Optional(
      Type.Number({ minimum: 0, description: 'Space after, in points' })
    ),
  },
  {
    additionalProperties: false,
    description:
      "Space before and after the cell's paragraph, in points. Overrides the theme's tableCell style",
  }
);

// Cell defaults configuration
const CellDefaultsSchema = Type.Object(
  {
    color: Type.Optional(HexColorSchema),
    backgroundColor: Type.Optional(HexColorOrTransparentSchema),
    horizontalAlignment: Type.Optional(HorizontalAlignmentSchema),
    verticalAlignment: Type.Optional(VerticalAlignmentSchema),
    font: Type.Optional(FontConfigSchema),
    borderColor: Type.Optional(BorderColorSchema),
    borderSize: Type.Optional(BorderSizeSchema),
    padding: Type.Optional(PaddingSchema),
    spacing: Type.Optional(CellSpacingSchema),
    height: Type.Optional(
      Type.Number({ minimum: 0, description: 'Cell height in points' })
    ),
  },
  { additionalProperties: false }
);

/**
 * Build TablePropsSchema with a given cell-content type.
 *
 * `componentRef` is what a cell's `content` may hold besides a string:
 * `CellContentSchema` for the static export below, and at schema-generation
 * time the union of the {@link TABLE_CELL_COMPONENTS} branches (plus plugins)
 * the schema builder narrows it to. It stays a union of its own inside the
 * content union — a pure component union is what `jto_describe_component`
 * collapses to a list of names, where a string branch beside the components
 * would have it inline every branch instead.
 *
 * `textOnly` is the table an endnote holds (`note.ts`): its cells are text
 * and carry no comment or revision, and neither do its rows. A component in
 * such a cell could declare notes of its own, and a note cannot hold a note.
 */
export function createTablePropsSchema(
  componentRef: TSchema,
  options: { textOnly?: boolean } = {}
): TSchema {
  const textOnly = options.textOnly === true;
  const cellContent = textOnly
    ? Type.String({
        description:
          'Plain text (with inline formatting). A cell of a table in a note holds text only.',
      })
    : Type.Union(
        [
          Type.String(),
          componentRef,
          Type.Array(Type.Union([Type.String(), CellParagraphItemSchema]), {
            minItems: 1,
            description:
              'Several paragraphs, one per item: a string or a paragraph, which may state its own spacing.',
          }),
        ],
        {
          description:
            'Text (inline formatting), one paragraph, image, visual or highcharts, or an array of strings and paragraphs. No statistic, heading, list or table: use columns for statistics side by side.',
        }
      );

  const cellFields = {
    color: Type.Optional(HexColorSchema),
    backgroundColor: Type.Optional(HexColorOrTransparentSchema),
    horizontalAlignment: Type.Optional(HorizontalAlignmentSchema),
    verticalAlignment: Type.Optional(VerticalAlignmentSchema),
    font: Type.Optional(FontConfigSchema),
    borderColor: Type.Optional(BorderColorSchema),
    borderSize: Type.Optional(BorderSizeSchema),
    padding: Type.Optional(PaddingSchema),
    spacing: Type.Optional(CellSpacingSchema),
    height: Type.Optional(
      Type.Number({ minimum: 0, description: 'Cell height in points' })
    ),
    ...(textOnly
      ? {}
      : {
          comment: Type.Optional(CommentSchema),
          revision: Type.Optional(RevisionSchema),
        }),
  };

  const headerSchema = Type.Object(
    {
      ...cellFields,
      content: Type.Optional(cellContent),
    },
    { additionalProperties: false }
  );

  const cellSchema = Type.Object(
    {
      ...cellFields,
      content: Type.Optional(cellContent),
    },
    { additionalProperties: false }
  );

  const columnSchema = Type.Object(
    {
      width: Type.Optional(
        Type.Union([
          Type.Number({
            minimum: 0,
            description:
              'Column width in points. When set on some columns, remaining columns will automatically share the leftover table space equally. Leave undefined to distribute space evenly among unspecified columns.',
          }),
          Type.String({
            pattern: '^\\d+(\\.\\d+)?%$',
            description:
              'Column width as percentage of available width (e.g., "40%")',
          }),
        ])
      ),
      cellDefaults: Type.Optional(CellDefaultsSchema),
      header: Type.Optional(headerSchema),
      cells: Type.Optional(Type.Array(cellSchema)),
    },
    { additionalProperties: false }
  );

  return Type.Object(
    {
      borderColor: Type.Optional(BorderColorSchema),
      borderSize: Type.Optional(BorderSizeSchema),
      hideBorders: Type.Optional(HideBordersSchema),
      cellDefaults: Type.Optional(CellDefaultsSchema),
      headerCellDefaults: Type.Optional(CellDefaultsSchema),
      width: Type.Optional(
        Type.Number({
          minimum: 0,
          maximum: 100,
          description: 'Table width in percentage (0-100)',
        })
      ),
      columns: Type.Array(columnSchema, {
        description: 'Table columns with headers and cells',
        minItems: 1,
      }),
      rows: Type.Optional(
        Type.Array(
          Type.Object(
            {
              ...(textOnly
                ? {}
                : { revision: Type.Optional(RevisionMarkSchema) }),
              cantSplit: Type.Optional(
                Type.Boolean({
                  description: 'Keep this row on one page',
                })
              ),
              keepNext: Type.Optional(
                Type.Boolean({
                  description:
                    'Keep this row on the same page as the next one. On the first row it keeps the header row with it too. `keepInOnePage` does this for every row',
                })
              ),
              tableHeader: Type.Optional(
                Type.Boolean({
                  description: 'Repeat this row as a header on each page',
                })
              ),
            },
            { additionalProperties: false }
          ),
          {
            description:
              'Row-parallel properties, indexed like `columns[].cells`. The model is column-major, so anything that belongs to a whole row lives here.',
          }
        )
      ),
      floating: Type.Optional(
        Type.Object(
          { ...FloatingPropertiesSchema.properties },
          {
            description:
              'Position the table on the page instead of in the text flow, as Word does with a table moved by its handle. Offsets are in twips; text wraps around it.',
            additionalProperties: false,
          }
        )
      ),
      keepInOnePage: Type.Optional(
        Type.Boolean({
          description:
            'Keep table rows together on the same page by setting keepNext on all paragraphs',
        })
      ),
      keepNext: Type.Optional(
        Type.Boolean({
          description:
            'Set keepNext on the last row to keep it connected to the next element. Works independently of keepInOnePage. Defaults to false.',
        })
      ),
      repeatHeaderOnPageBreak: Type.Optional(
        Type.Boolean({
          description:
            'Repeat the header row on each page when the table spans multiple pages. Defaults to true.',
          default: true,
        })
      ),
    },
    {
      description: textOnly
        ? "A table under the endnote's text, for the figures behind a claim: the props of the `table` component, with cells of text only. It is as wide as the text the note belongs to, and takes the theme's table defaults."
        : 'Table component props with column-based structure',
      additionalProperties: false,
    }
  );
}

// Static version for validators, type inference, and theme defaults.
export const TablePropsSchema = createTablePropsSchema(CellContentSchema);

/**
 * The table an endnote holds under its text: the `table` component's props,
 * with cells of text only.
 */
export const NoteTablePropsSchema = createTablePropsSchema(CellContentSchema, {
  textOnly: true,
});

export type TableProps = Static<typeof TablePropsSchema>;
