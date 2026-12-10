/**
 * Highcharts Component Schema
 *
 * Standard component for rendering charts using Highcharts export server.
 */

import { Type, Static } from '@sinclair/typebox';

/**
 * Highcharts component props schema
 * Accepts options that will be passed to Highcharts export server
 */
export const HighchartsPropsSchema = Type.Object({
  // Highcharts chart options - can be anything but must at least have chart.width and chart.height
  options: Type.Intersect([
    Type.Record(Type.String(), Type.Unknown()),
    Type.Object({
      chart: Type.Object({
        width: Type.Number(),
        height: Type.Number(),
      }),
    }),
  ]),
  // Optional scale factor for export
  scale: Type.Optional(Type.Number()),
  // Optional resources forwarded verbatim to the export server (CSS/JS/files).
  // Notably enables @font-face rules so charts render in custom fonts.
  resources: Type.Optional(
    Type.Object({
      css: Type.Optional(Type.String()),
      js: Type.Optional(Type.String()),
      files: Type.Optional(Type.Array(Type.String())),
    })
  ),
  // Optional Highcharts Export Server URL override
  serverUrl: Type.Optional(
    Type.String({
      description:
        'Highcharts Export Server URL (default: http://localhost:7801)',
    })
  ),
  // Optional width for rendering (overrides chart width)
  width: Type.Optional(
    Type.Union(
      [
        Type.Number({
          minimum: 1,
          description: 'Image width in pixels',
        }),
        Type.String({
          pattern: '^\\d+(\\.\\d+)?%$',
          description:
            'Image width as percentage (e.g., "90%") relative to content width',
        }),
      ],
      {
        description:
          'Rendered image width in pixels (number) or as percentage string (e.g., "90%")',
      }
    )
  ),
  // Optional height for rendering (overrides chart height)
  height: Type.Optional(
    Type.Union(
      [
        Type.Number({
          minimum: 1,
          description: 'Image height in pixels',
        }),
        Type.String({
          pattern: '^\\d+(\\.\\d+)?%$',
          description:
            'Image height as percentage (e.g., "90%") relative to content height',
        }),
      ],
      {
        description:
          'Rendered image height in pixels (number) or as percentage string (e.g., "90%")',
      }
    )
  ),
  // The chart is placed as an image in a paragraph of its own; these bind
  // that paragraph to the page the way `image`, `chart` and `visual` do.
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
});

export type HighchartsProps = Static<typeof HighchartsPropsSchema>;
