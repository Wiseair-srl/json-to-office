import { describe, expect, it } from 'vitest';
import { ommlToLatex } from '../omml';
import { parseXml } from '../xml';

const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math';

function nary(depth: number): string {
  if (depth === 0) return '<m:r><m:t>x</m:t></m:r>';
  const inner = nary(depth - 1);
  return `<m:nary><m:sub>${inner}</m:sub><m:sup>${inner}</m:sup><m:e><m:r><m:t>y</m:t></m:r></m:e></m:nary>`;
}

describe('ommlToLatex n-ary limits', () => {
  it('writes non-empty limits and drops empty ones', () => {
    const math = parseXml(
      `<m:oMath xmlns:m="${M}"><m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub><m:r><m:t>i</m:t></m:r></m:sub><m:sup/><m:e><m:r><m:t>a</m:t></m:r></m:e></m:nary></m:oMath>`
    );
    expect(ommlToLatex(math)).toBe('\\sum_{i}{a}');
  });

  it('converts each limit subtree once', () => {
    // Each level holds its child twice (sub and sup), so the output itself
    // grows as 2^depth; a second conversion per limit would make it 4^depth.
    const math = parseXml(`<m:oMath xmlns:m="${M}">${nary(12)}</m:oMath>`);
    const started = performance.now();
    const latex = ommlToLatex(math);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(latex.split('x').length - 1).toBe(2 ** 12);
  });
});

describe('ommlToLatex normal text', () => {
  const run = (rPr: string, text: string): string =>
    ommlToLatex(
      parseXml(
        `<m:oMath xmlns:m="${M}"><m:r><m:rPr>${rPr}</m:rPr><m:t>${text}</m:t></m:r></m:oMath>`
      )
    );

  it('treats m:nor with no value as on', () => {
    expect(run('<m:nor/>', 'ab')).toBe('\\text{ab}');
  });

  it('honours an explicit off value on m:nor', () => {
    expect(run('<m:nor m:val="0"/>', 'x')).toBe('x');
    expect(run('<m:nor m:val="off"/>', 'x')).toBe('x');
  });

  it('escapes literal characters instead of dropping them', () => {
    // The docx.js math parser reads this form back to the literal text:
    // renderers/docxjs/__tests__/omml-text-escape.test.ts.
    const latex = run('<m:nor/>', '{x} 50% a\\b #&amp;_$');
    expect(latex).toBe(
      '\\text{\\{x\\} 50\\% a\\textbackslash{}b \\#\\&\\_\\$}'
    );
  });

  it('keeps repeated spaces inside literal text', () => {
    expect(run('<m:nor/>', 'A  B')).toBe('\\text{A  B}');
  });

  it('still collapses repeated generated separators', () => {
    const math = parseXml(
      `<m:oMath xmlns:m="${M}"><m:r><m:t>α  β</m:t></m:r></m:oMath>`
    );
    expect(ommlToLatex(math)).not.toMatch(/ {2}/);
  });
});

describe('ommlToLatex braces', () => {
  it('never writes `{{` or `}}`, which authoring JSON reads as a slot', () => {
    // A hat over a subscripted beta nests two groups.
    const math = parseXml(
      `<m:oMath xmlns:m="${M}"><m:acc><m:accPr><m:chr m:val="̂"/></m:accPr><m:e><m:sSub><m:e><m:r><m:t>β</m:t></m:r></m:e><m:sub><m:r><m:t>k</m:t></m:r></m:sub></m:sSub></m:e></m:acc></m:oMath>`
    );
    const latex = ommlToLatex(math);
    expect(latex).not.toMatch(/\{\{|\}\}/);
    expect(latex).toContain('\\hat');
  });
});
