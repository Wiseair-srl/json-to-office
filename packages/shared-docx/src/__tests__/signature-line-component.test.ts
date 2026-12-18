/**
 * The `signature-line` component, as the schema sees it.
 *
 * Every prop is optional — a bare line with nobody named under it is what
 * Word's own dialog makes when it is left empty — and the component is scoped
 * to `docxjs`, the one renderer with a signature line.
 */

import { Value } from '@sinclair/typebox/value';
import { describe, expect, it } from 'vitest';
import { getStandardComponent } from '../schemas/component-registry';
import { generateUnifiedDocumentSchema } from '../schemas/generator';
import { collectDocxRendererErrors } from '../schemas/renderer';
import { validateDocument } from '../validation/unified';

function document(
  children: unknown[],
  renderer?: 'docxjs' | 'office-open'
): Record<string, unknown> {
  return {
    name: 'docx',
    ...(renderer ? { renderer } : {}),
    props: {},
    children: [{ name: 'section', children }],
  };
}

const jane = {
  name: 'signature-line',
  props: {
    signer: 'Jane Doe',
    signerTitle: 'Chief Executive Officer',
    signerEmail: 'jane@example.com',
  },
};

describe('signature-line schema', () => {
  const schema = generateUnifiedDocumentSchema();

  it('accepts a line with its signer, options and placement', () => {
    const node = {
      name: 'signature-line',
      props: {
        ...jane.props,
        showSignDate: false,
        allowComments: true,
        alignment: 'right',
        spacing: { before: 24 },
      },
    };
    expect(Value.Check(schema, document([node]))).toBe(true);
    expect(validateDocument(document([node])).errors).toEqual([]);
  });

  it('needs no props', () => {
    expect(
      validateDocument(document([{ name: 'signature-line' }])).errors
    ).toEqual([]);
    expect(
      validateDocument(document([{ name: 'signature-line', props: {} }])).errors
    ).toEqual([]);
  });

  it('refuses props it does not declare', () => {
    // Word draws every new line at one size, so there is none to set.
    const node = { name: 'signature-line', props: { width: 300 } };
    expect(validateDocument(document([node])).valid).toBe(false);
  });

  it('is flow content, so two can stand side by side in columns', () => {
    const columns = {
      name: 'columns',
      props: { columns: 2 },
      children: [jane, { name: 'signature-line', props: { signer: 'Mario' } }],
    };
    expect(validateDocument(document([columns])).errors).toEqual([]);
  });

  it('is drawn by docxjs only', () => {
    expect(getStandardComponent('signature-line')?.renderers).toEqual([
      'docxjs',
    ]);
    expect(collectDocxRendererErrors(document([jane], 'docxjs'))).toEqual([]);

    const errors = collectDocxRendererErrors(
      document([{ name: 'columns', children: [jane] }], 'office-open')
    );
    expect(errors.map((error) => [error.path, error.code])).toEqual([
      ['/children/0/children/0/children/0', 'unsupported_renderer_feature'],
    ]);
    expect(errors[0]!.message).toContain('docxjs');
  });
});
