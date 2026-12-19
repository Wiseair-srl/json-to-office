import { describe, expect, it } from 'vitest';
import type { DocxIrRunFormatting, DocxIrStyles } from '../../ir/types';
import { runDifference, runSignature, StyleResolver } from '../styles';

const shaded = (
  pattern: string | undefined,
  color: string | undefined
): DocxIrRunFormatting => ({
  shading: {
    fill: { hex: 'ffff00' },
    ...(pattern ? { pattern } : {}),
    ...(color ? { color: { hex: color } } : {}),
  },
});

describe('run shading comparison', () => {
  it('tells patterned shadings apart by their foreground', () => {
    const a = shaded('pct20', 'FF0000');
    const b = shaded('pct20', '0000FF');
    expect(runDifference(a, b)).toEqual(['shading']);
    expect(runSignature(a)).not.toBe(runSignature(b));
  });

  it('ignores foreground case', () => {
    expect(
      runDifference(shaded('pct20', 'ff0000'), shaded('pct20', 'FF0000'))
    ).toEqual([]);
  });

  it('keeps clear shadings equal whatever their foreground', () => {
    expect(
      runDifference(shaded('clear', 'FF0000'), shaded('clear', '0000FF'))
    ).toEqual([]);
    expect(
      runDifference(shaded(undefined, 'FF0000'), shaded(undefined, undefined))
    ).toEqual([]);
  });
});

describe('StyleResolver lookup', () => {
  const styles: DocxIrStyles = {
    defaults: { run: {}, paragraph: {} },
    paragraph: [
      { id: 'Base', name: 'Base', run: { bold: true }, paragraph: {} },
      {
        id: 'Child',
        name: 'Child',
        basedOn: 'Base',
        run: { italic: true },
        paragraph: {},
      },
      { id: 'Base', name: 'Duplicate', run: { strike: true }, paragraph: {} },
      { id: 'LoopA', name: 'LoopA', basedOn: 'LoopB', run: {}, paragraph: {} },
      { id: 'LoopB', name: 'LoopB', basedOn: 'LoopA', run: {}, paragraph: {} },
    ],
    character: [{ id: 'Em', name: 'Emphasis', run: { italic: true } }],
  } as DocxIrStyles;

  it('resolves through basedOn, the first of a repeated id winning', () => {
    const resolver = new StyleResolver(styles);
    expect(resolver.paragraph('Child').run).toEqual({
      bold: true,
      italic: true,
    });
    expect(resolver.styleName('Base')).toBe('Base');
    expect(resolver.styleName('Em')).toBe('Emphasis');
    expect(resolver.character('Em')).toEqual({ italic: true });
  });

  it('stops at a basedOn cycle', () => {
    expect(new StyleResolver(styles).paragraph('LoopA').run).toEqual({});
  });
});
