/**
 * Chart Component Schema (DOCX) — a native Word chart, drawn by both renderers:
 * `docxjs` through docx's `ChartRun`, `office-open` through its own chart run.
 *
 * The sibling of the pptx `chart` component, and deliberately spelled the same
 * way: `type`, `data`, `title`, `showLegend`, `chartColors` carry identical
 * names and shapes here, so an author who has charted a slide can chart a
 * document without relearning the vocabulary. What differs is placement, and
 * only placement — a slide chart is positioned with `x`/`y`/`w`/`h`, a document
 * chart flows, so it takes the `width`/`height`/`alignment`/`caption` props
 * `image` and `highcharts` already use. The slide coordinates are refused
 * rather than ignored, because a chart that silently lands somewhere other than
 * where it was told to is worse than one that fails.
 *
 * Distinct from `highcharts`, which is a PNG from an export server. This is a
 * real chart part: editable, vector, and reachable without a service.
 */

import { Type, Static } from '@sinclair/typebox';
import {
  AlignmentSchema,
  SpacingSchema,
  FloatingPropertiesSchema,
} from './common';

/**
 * The chart types v1 draws.
 *
 * Both backends reach more; these are the ones the pptx `chart` component also
 * offers, so the two formats agree, plus `column` — which PowerPoint spells as
 * a bar with a vertical direction and Word spells as its own type. `stock`,
 * `surface`, `ofPie` and the 3-D variants are left out until there is a
 * counterpart to be consistent with.
 *
 * `bubble` is left out for a harder reason: a bubble needs a size for every
 * point, and a series here is labels and values, with nowhere to put one. The
 * pptx component refuses it by name for the same reason; here the type simply
 * does not exist, and the compiler refuses it for a caller that skipped
 * validation.
 */
const ChartTypeSchema = Type.Union(
  [
    Type.Literal('area'),
    Type.Literal('bar'),
    Type.Literal('column'),
    Type.Literal('doughnut'),
    Type.Literal('line'),
    Type.Literal('pie'),
    Type.Literal('radar'),
    Type.Literal('scatter'),
  ],
  { description: 'Chart type' }
);

/**
 * One series.
 *
 * `labels` and `values` are needed on EVERY series, not just the first, and the
 * same rule and wording as the pptx component: a series missing either drops
 * the whole chart. They stay schema-optional because the compiler owns that
 * refusal and names the series that caused it.
 */
const ChartDataSeriesSchema = Type.Object(
  {
    name: Type.Optional(Type.String({ description: 'Series name' })),
    labels: Type.Optional(
      Type.Array(Type.String(), {
        description:
          "Category labels. Needed on every series, not just the first, and the same length as `values`; a series without both `labels` and `values` drops the whole chart. On a scatter chart each label is the point's x and should be a number.",
      })
    ),
    values: Type.Optional(
      Type.Array(Type.Number(), {
        description:
          'Data values, one per label. Needed on every series — see `labels`.',
      })
    ),
  },
  { additionalProperties: false }
);

export const ChartPropsSchema = Type.Object(
  {
    type: ChartTypeSchema,
    data: Type.Array(ChartDataSeriesSchema, {
      description: 'Chart data series',
      minItems: 1,
    }),

    // Title
    title: Type.Optional(Type.String({ description: 'Chart title text' })),
    showTitle: Type.Optional(
      Type.Boolean({
        description:
          'Show the chart title. Defaults to true when `title` is set.',
      })
    ),

    // Legend
    showLegend: Type.Optional(
      Type.Boolean({ description: 'Show chart legend' })
    ),
    legendPos: Type.Optional(
      Type.Union(
        [
          Type.Literal('b'),
          Type.Literal('l'),
          Type.Literal('r'),
          Type.Literal('t'),
          Type.Literal('tr'),
        ],
        { description: 'Legend position' }
      )
    ),

    // Series colors
    chartColors: Type.Optional(
      Type.Array(Type.String(), {
        description:
          'Series colors (hex or semantic theme names). Defaults to the theme palette.',
      })
    ),

    // Text of the axes, labels and legend
    font: Type.Optional(
      Type.Object(
        {
          family: Type.Optional(
            Type.String({ description: 'Font family of the chart text' })
          ),
          size: Type.Optional(
            Type.Number({
              minimum: 1,
              maximum: 72,
              description: 'Size of the chart text in points',
            })
          ),
          bold: Type.Optional(Type.Boolean()),
          color: Type.Optional(
            Type.String({
              description:
                'Colour of the chart text (hex or semantic theme name)',
            })
          ),
        },
        {
          description:
            "Font of the chart's axis labels, legend and titles. Defaults to the theme's body font, at most 10pt.",
          additionalProperties: false,
        }
      )
    ),

    // Axis titles
    catAxisTitle: Type.Optional(
      Type.String({ description: 'Category axis title' })
    ),
    valAxisTitle: Type.Optional(
      Type.String({ description: 'Value axis title' })
    ),

    // Flow placement — the same vocabulary as `image` and `highcharts`.
    width: Type.Optional(
      Type.Number({
        minimum: 0,
        exclusiveMinimum: 0,
        description:
          'Chart width in inches. Defaults to the width it stands in: the text column, or the text box or column that holds it.',
      })
    ),
    height: Type.Optional(
      Type.Number({
        minimum: 0,
        exclusiveMinimum: 0,
        description: 'Chart height in inches. Defaults to 3.',
      })
    ),
    alignment: Type.Optional(AlignmentSchema),
    caption: Type.Optional(
      Type.String({
        description:
          'Chart caption (supports rich text with **bold**, *italic*, ***both***)',
      })
    ),
    alt: Type.Optional(
      Type.String({ description: 'Alternative text for accessibility' })
    ),
    spacing: Type.Optional(SpacingSchema),
    floating: Type.Optional(FloatingPropertiesSchema),
    keepNext: Type.Optional(
      Type.Boolean({
        description: 'Keep paragraph with next paragraph on same page',
      })
    ),
    keepLines: Type.Optional(
      Type.Boolean({
        description: 'Keep all lines of paragraph together on same page',
      })
    ),
  },
  {
    description:
      'Native Word chart - editable, scalable, no export server needed.',
    additionalProperties: false,
  }
);

export type ChartProps = Static<typeof ChartPropsSchema>;
