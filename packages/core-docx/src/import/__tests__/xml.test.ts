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

describe('parseXml unknown namespaces', () => {
  it('does not let a known prefix bound to an unknown URI pass as known', () => {
    const root = parseXml(
      `<w:body xmlns:w="${W}"><w:p xmlns:w="urn:custom" w:val="1"><w:r/></w:p></w:body>`
    );
    expect(root.name).toBe('w:body');
    const [custom] = elements(root);
    expect(custom.name).toBe('{urn:custom}p');
    expect(custom.attrs).toEqual({ '{urn:custom}val': '1' });
    expect(elements(custom)[0].name).toBe('{urn:custom}r');
  });

  it('names an element in an unknown default namespace by its URI', () => {
    const root = parseXml(`<Types xmlns="urn:custom"><Override/></Types>`);
    expect(root.name).toBe('{urn:custom}Types');
    expect(elements(root)[0].name).toBe('{urn:custom}Override');
  });

  it('keeps an unknown namespace under a prefix of its own as written', () => {
    const root = parseXml(
      `<w:p xmlns:w="${W}" xmlns:w16du="urn:w16du"><w16du:dateUtc w16du:x="1"/></w:p>`
    );
    const [unknown] = elements(root);
    expect(unknown.name).toBe('w16du:dateUtc');
    expect(unknown.attrs).toEqual({ 'w16du:x': '1' });
  });

  it('still reads strict, transitional and no-namespace names as before', () => {
    const strict = parseXml(
      `<s:p xmlns:s="http://purl.oclc.org/ooxml/wordprocessingml/main"/>`
    );
    expect(strict.name).toBe('w:p');
    expect(parseXml('<w:p/>').name).toBe('w:p');
    expect(parseXml('<p xmlns=""/>').name).toBe('p');
    const mc = parseXml(
      `<x:AlternateContent xmlns:x="http://schemas.openxmlformats.org/markup-compatibility/2006"><x:Choice Requires="wps"/></x:AlternateContent>`
    );
    expect(mc.name).toBe('mc:AlternateContent');
    expect(elements(mc)[0].attrs).toEqual({ Requires: 'wps' });
  });
});

describe('parseXml whitespace normalisation', () => {
  it('normalises literal CRLF and CR to LF, in text and CDATA', () => {
    const root = parseXml('<a>A\r\nB\rC<![CDATA[D\r\nE]]></a>');
    expect(root.children.join('')).toBe('A\nB\nCD\nE');
  });

  it('keeps a carriage return written as a character reference', () => {
    const root = parseXml('<a>A&#13;B</a>');
    expect(root.children.join('')).toBe('A\rB');
  });

  it('turns literal tabs and line breaks in attributes into spaces', () => {
    const root = parseXml('<a v="Times\tNew\r\nRoman" r="Times&#9;New"/>');
    expect(root.attrs.v).toBe('Times New Roman');
    expect(root.attrs.r).toBe('Times\tNew');
  });
});
