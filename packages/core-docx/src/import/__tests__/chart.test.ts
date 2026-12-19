import { describe, expect, it } from 'vitest';
import { readChart } from '../chart';
import { parseXml } from '../xml';

const C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const size = { widthEmu: 1, heightEmu: 1 };

function cache(points: string, count?: number): string {
  const ptCount = count === undefined ? '' : `<c:ptCount val="${count}"/>`;
  return `<c:numRef><c:numCache>${ptCount}${points}</c:numCache></c:numRef>`;
}

function line(values: string): ReturnType<typeof readChart> {
  return readChart(
    parseXml(
      `<c:chartSpace xmlns:c="${C}"><c:chart><c:plotArea><c:lineChart><c:ser><c:val>${values}</c:val></c:ser></c:lineChart></c:plotArea></c:chart></c:chartSpace>`
    ),
    size
  );
}

const pt = (idx: number, v: string): string =>
  `<c:pt idx="${idx}"><c:v>${v}</c:v></c:pt>`;

describe('readChart cached points', () => {
  it('keeps out-of-order points at their indices, and a real zero', () => {
    const chart = line(cache(pt(2, '3') + pt(0, '0') + pt(1, '2'), 3));
    expect(chart?.series[0].values).toEqual([0, 2, 3]);
  });

  it('refuses a sparse index far beyond the cache without allocating it', () => {
    const started = performance.now();
    expect(line(cache(pt(0, '1') + pt(4_000_000_000, '2')))).toBeUndefined();
    expect(line(cache(pt(0, '1'), 4_000_000_000))).toBeUndefined();
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('refuses an index outside the declared count', () => {
    expect(line(cache(pt(0, '1') + pt(5, '2'), 3))).toBeUndefined();
  });

  it('does not import a missing point as zero', () => {
    // A gap between two cached values: the IR has no blank point.
    expect(line(cache(pt(0, '1') + pt(2, '3'), 3))).toBeUndefined();
    expect(line(cache(pt(0, '1') + pt(1, '') + pt(2, '3'), 3))).toBeUndefined();
  });

  it('keeps a gap in the category cache blank, not numbered', () => {
    const labelled = (categories: string): ReturnType<typeof readChart> =>
      readChart(
        parseXml(
          `<c:chartSpace xmlns:c="${C}"><c:chart><c:plotArea><c:lineChart><c:ser>${categories}<c:val>${cache(pt(0, '1') + pt(1, '2') + pt(2, '3'), 3)}</c:val></c:ser></c:lineChart></c:plotArea></c:chart></c:chartSpace>`
        ),
        size
      );
    const gap = `<c:cat><c:strRef><c:strCache><c:ptCount val="3"/>${pt(0, 'A')}${pt(2, 'C')}</c:strCache></c:strRef></c:cat>`;
    expect(labelled(gap)?.series[0].labels).toEqual(['A', '', 'C']);
    // A cache that is present but holds no points is still a cache.
    const empty = `<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$4</c:f><c:strCache><c:ptCount val="0"/></c:strCache></c:strRef></c:cat>`;
    expect(labelled(empty)?.series[0].labels).toEqual(['', '', '']);
    // Numbered labels are only for a series with no category cache at all,
    // a reference without one included.
    expect(labelled('')?.series[0].labels).toEqual(['1', '2', '3']);
    const uncached = `<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$4</c:f></c:strRef></c:cat>`;
    expect(labelled(uncached)?.series[0].labels).toEqual(['1', '2', '3']);
  });
});

describe('readChart what the IR cannot hold', () => {
  const values = cache(pt(0, '1') + pt(1, '2'), 2);
  const bar = (grouping: string): ReturnType<typeof readChart> =>
    readChart(
      parseXml(
        `<c:chartSpace xmlns:c="${C}"><c:chart><c:plotArea><c:barChart><c:barDir val="col"/>${grouping}<c:ser><c:val>${values}</c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>`
      ),
      size
    );

  it('imports a clustered column chart', () => {
    expect(bar('')?.chartType).toBe('column');
    expect(bar('<c:grouping val="clustered"/>')?.chartType).toBe('column');
  });

  it('leaves a stacked chart to the fallback', () => {
    expect(bar('<c:grouping val="stacked"/>')).toBeUndefined();
    expect(bar('<c:grouping val="percentStacked"/>')).toBeUndefined();
    expect(
      readChart(
        parseXml(
          `<c:chartSpace xmlns:c="${C}"><c:chart><c:plotArea><c:areaChart><c:grouping val="stacked"/><c:ser><c:val>${values}</c:val></c:ser></c:areaChart></c:plotArea></c:chart></c:chartSpace>`
        ),
        size
      )
    ).toBeUndefined();
  });

  it('leaves a bubble chart with sizes to the fallback', () => {
    const bubble = (extra: string): ReturnType<typeof readChart> =>
      readChart(
        parseXml(
          `<c:chartSpace xmlns:c="${C}"><c:chart><c:plotArea><c:bubbleChart><c:ser><c:xVal>${values}</c:xVal><c:yVal>${values}</c:yVal>${extra}</c:ser></c:bubbleChart></c:plotArea></c:chart></c:chartSpace>`
        ),
        size
      );
    expect(bubble('')?.chartType).toBe('bubble');
    expect(bubble(`<c:bubbleSize>${values}</c:bubbleSize>`)).toBeUndefined();
    // A reference with no cache still names a third dimension.
    expect(
      bubble(
        '<c:bubbleSize><c:numRef><c:f>Sheet1!$C$2:$C$3</c:f></c:numRef></c:bubbleSize>'
      )
    ).toBeUndefined();
    expect(bubble('<c:bubbleSize/>')).toBeUndefined();
  });
});
