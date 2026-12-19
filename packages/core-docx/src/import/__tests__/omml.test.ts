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
