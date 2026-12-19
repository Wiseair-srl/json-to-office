import { describe, expect, it } from 'vitest';
import { readParagraphProperties, readRunProperties } from '../properties';
import { parseXml } from '../xml';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const el = (inner: string, name = 'w:pPr') =>
  parseXml(`<${name} xmlns:w="${W}">${inner}</${name}>`);

describe('readRunProperties w:vertAlign', () => {
  const read = (value: string) =>
    readRunProperties(el(`<w:vertAlign w:val="${value}"/>`, 'w:rPr'), {})
      .formatting;

  it('states both flags for every explicit alignment', () => {
    expect(read('superscript')).toMatchObject({
      superScript: true,
      subScript: false,
    });
    expect(read('subscript')).toMatchObject({
      superScript: false,
      subScript: true,
    });
    expect(read('baseline')).toMatchObject({
      superScript: false,
      subScript: false,
    });
  });

  it('leaves both flags to inheritance when absent', () => {
    const formatting = readRunProperties(el('<w:b/>', 'w:rPr'), {}).formatting;
    expect(formatting).not.toHaveProperty('superScript');
    expect(formatting).not.toHaveProperty('subScript');
  });
});

describe('readParagraphProperties lookups', () => {
  it('ignores inherited keys such as toString', () => {
    const { formatting } = readParagraphProperties(
      el(
        '<w:jc w:val="toString"/><w:tabs><w:tab w:val="constructor" w:pos="100"/><w:tab w:val="left" w:pos="200" w:leader="hasOwnProperty"/></w:tabs>'
      )
    );
    expect(formatting?.alignment).toBeUndefined();
    expect(formatting?.tabStops).toEqual([
      { positionTwips: 200, type: 'left' },
    ]);
  });

  it('keeps valid tokens', () => {
    const { formatting } = readParagraphProperties(
      el(
        '<w:jc w:val="both"/><w:tabs><w:tab w:val="decimal" w:pos="100" w:leader="dot"/></w:tabs>'
      )
    );
    expect(formatting?.alignment).toBe('justified');
    expect(formatting?.tabStops).toEqual([
      { positionTwips: 100, type: 'decimal', leader: 'dot' },
    ]);
  });
});

describe('readParagraphProperties frames', () => {
  const frame = (attrs: string) =>
    readParagraphProperties(el(`<w:framePr ${attrs}/>`)).frame;

  it('keeps a frame placed by alignment alone', () => {
    expect(frame('w:xAlign="center" w:yAlign="top"')).toMatchObject({
      widthTwips: 0,
      heightTwips: 0,
      xAlign: 'center',
      yAlign: 'top',
    });
    expect(frame('w:y="200" w:vAnchor="page"')).toMatchObject({
      yTwips: 200,
      anchorVertical: 'page',
    });
  });

  it('still skips a drop cap', () => {
    expect(
      frame('w:dropCap="drop" w:lines="3" w:hAnchor="text"')
    ).toBeUndefined();
    expect(frame('w:dropCap="margin" w:w="400"')).toBeUndefined();
  });

  it('keeps a sized frame', () => {
    expect(frame('w:w="2000" w:h="1000"')).toMatchObject({
      widthTwips: 2000,
      heightTwips: 1000,
    });
  });
});
