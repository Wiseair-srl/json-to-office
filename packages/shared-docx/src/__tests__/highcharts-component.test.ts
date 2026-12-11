/**
 * The `highcharts` component's paragraph controls.
 *
 * A chart becomes an image in a paragraph of its own, so it takes the two
 * flags that bind that paragraph to the page: `keepNext` and `keepLines`,
 * spelled as `image`, `chart` and `visual` spell them. They have to be in the
 * schema, not merely tolerated by it: cleaning a document drops every prop
 * the schema does not name, and the flags would go with them.
 */

import { Value } from '@sinclair/typebox/value';
import { describe, expect, it } from 'vitest';
import { HighchartsPropsSchema } from '../schemas/components/highcharts';
import { validateDocument } from '../validation/unified';

const options = {
  chart: { width: 600, height: 400 },
  series: [{ type: 'column', data: [1, 2, 3] }],
};

function document(props: Record<string, unknown>) {
  return {
    name: 'docx',
    props: {},
    children: [
      {
        name: 'section',
        children: [
          { name: 'highcharts', props: { options, ...props } },
          { name: 'paragraph', props: { text: 'What the chart shows.' } },
        ],
      },
    ],
  };
}

describe('highcharts component schema', () => {
  it('declares keepNext and keepLines', () => {
    expect(Object.keys(HighchartsPropsSchema.properties)).toEqual(
      expect.arrayContaining(['keepNext', 'keepLines'])
    );
  });

  it('keeps the flags when a document is cleaned', () => {
    const cleaned = Value.Clean(
      HighchartsPropsSchema,
      Value.Clone({ options, keepNext: true, keepLines: true })
    );

    expect(cleaned).toMatchObject({ keepNext: true, keepLines: true });
  });

  it('accepts a chart bound to the paragraph after it', () => {
    expect(
      validateDocument(document({ keepNext: true, keepLines: true })).valid
    ).toBe(true);
  });

  it.each(['keepNext', 'keepLines'])(
    'refuses a %s that is not a boolean',
    (flag) => {
      expect(validateDocument(document({ [flag]: 'yes' })).valid).toBe(false);
    }
  );
});
