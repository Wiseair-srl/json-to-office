import { describe, expect, it } from 'vitest';
import { elements, parseXml } from '../xml';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';

describe('parseXml namespace scopes', () => {
  it('keeps shadowing and sibling isolation', () => {
    const root = parseXml(
      `<x:root xmlns:x="${W}">` +
        `<x:p xmlns:x="${A}"><x:t/></x:p>` +
        `<x:p/>` +
        `</x:root>`
    );
    expect(root.name).toBe('w:root');
    const [shadowed, sibling] = elements(root);
    expect(shadowed.name).toBe('a:p');
    expect(elements(shadowed)[0].name).toBe('a:t');
    expect(sibling.name).toBe('w:p');
  });

  it('does not copy inherited bindings for each local declaration', () => {
    const n = 20_000;
    const decls = Array.from({ length: n }, (_, i) => ` xmlns:p${i}="u${i}"`);
    const kids = Array.from(
      { length: n },
      (_, i) => `<w:p xmlns:q${i}="v${i}"/>`
    );
    const source = `<w:root xmlns:w="${W}"${decls.join('')}>${kids.join('')}</w:root>`;
    const started = performance.now();
    const root = parseXml(source);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(root.children).toHaveLength(n);
    expect((root.children[n - 1] as { name: string }).name).toBe('w:p');
  });
});
