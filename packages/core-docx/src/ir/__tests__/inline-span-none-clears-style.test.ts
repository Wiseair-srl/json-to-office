/**
 * A span's `none` beats its character style: the run still names the style,
 * so a cleared flag has to be stated off rather than left unset.
 */
import { describe, expect, it } from 'vitest';
import { parseInline } from '../inline';
import type { DocxIrRunFormatting } from '../types';

const withStyle = (formatting: DocxIrRunFormatting) => ({
  base: {},
  resolveCharacterStyle: () => ({ styleId: 'Raised', formatting }),
});

describe('span none against a character style', () => {
  it.each([
    ['script=none', { superScript: true }, { superScript: false }],
    ['script=none', { subScript: true }, { subScript: false }],
    ['caps=none', { allCaps: true }, { allCaps: false }],
    ['caps=none', { smallCaps: true }, { smallCaps: false }],
    [
      'strike=false',
      { doubleStrike: true },
      { doubleStrike: false, strike: false },
    ],
    ['strike=double', { strike: true }, { strike: false, doubleStrike: true }],
  ])('[x]{.raised %s} over %j', (attribute, style, expected) => {
    const [run] = parseInline(`[x]{.raised ${attribute}}`, withStyle(style));
    expect(run).toMatchObject({ styleId: 'Raised', formatting: expected });
  });

  it('switches one flag on while stating the other off', () => {
    const [run] = parseInline(
      '[x]{.raised script=sub}',
      withStyle({ superScript: true })
    );
    expect(run).toMatchObject({
      formatting: { subScript: true, superScript: false },
    });
  });

  it('leaves flags the span does not touch to the style', () => {
    const [run] = parseInline(
      '[x]{.raised color=00FF00}',
      withStyle({ superScript: true })
    );
    expect(run).toMatchObject({
      formatting: { superScript: true, color: { hex: '00FF00' } },
    });
  });

  it('states nothing off when there is no style to override', () => {
    const [run] = parseInline('[x]{script=none}', {
      base: { superScript: true },
    });
    expect(run.kind === 'text' && run.formatting).toBeFalsy();
  });
});
