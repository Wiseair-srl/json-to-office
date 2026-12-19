/**
 * A chart part (`c:chartSpace`) read into the IR's chart node.
 *
 * Only what the IR describes is read: one chart type, its series as cached
 * values, a title, a legend and two axis titles. A chart the IR cannot hold
 * (a combination of types, a surface, a stock chart, a stacked chart, bubble
 * sizes) returns nothing, and the caller treats it like any other drawn
 * object it was not given.
 */

import type {
  DocxIrChartLegendPosition,
  DocxIrChartRun,
  DocxIrChartSeries,
  DocxIrChartType,
} from '../ir/types';
import {
  child,
  descend,
  descendants,
  elements,
  textOf,
  type XmlElement,
} from './xml';

const PLOTS: Record<string, DocxIrChartType> = {
  'c:lineChart': 'line',
  'c:line3DChart': 'line',
  'c:areaChart': 'area',
  'c:area3DChart': 'area',
  'c:pieChart': 'pie',
  'c:pie3DChart': 'pie',
  'c:doughnutChart': 'doughnut',
  'c:radarChart': 'radar',
  'c:scatterChart': 'scatter',
  'c:bubbleChart': 'bubble',
};

/**
 * Most points one cache may span. Far beyond any chart Office draws, and a
 * bound on the array a sparse `idx` would otherwise make dense.
 */
const MAX_CHART_POINTS = 100_000;

/** The cache or literal a `c:strRef`/`c:numRef`/literal holder carries. */
function cacheOf(holder: XmlElement | undefined): XmlElement | undefined {
  if (!holder) return undefined;
  return (
    descendants(holder, 'c:strCache')[0] ??
    descendants(holder, 'c:numCache')[0] ??
    descendants(holder, 'c:strLit')[0] ??
    descendants(holder, 'c:numLit')[0]
  );
}

/**
 * The cached points of a `c:strRef`/`c:numRef`/literal, in index order. A
 * slot the cache does not fill stays `undefined`, distinct from any value.
 * Nothing when the cache cannot be read within the bound.
 */
function points(
  holder: XmlElement | undefined
): Array<string | undefined> | undefined {
  const cache = cacheOf(holder);
  if (!cache) return [];
  const pts = elements(cache, 'c:pt');
  const declared = child(cache, 'c:ptCount')?.attrs.val;
  const count = declared === undefined ? pts.length : Number(declared);
  if (!Number.isInteger(count) || count < 0 || count > MAX_CHART_POINTS) {
    return undefined;
  }
  const out: Array<string | undefined> = new Array(count).fill(undefined);
  for (const [position, point] of pts.entries()) {
    const index = Number(point.attrs.idx ?? position);
    if (!Number.isInteger(index) || index < 0 || index >= count) {
      return undefined;
    }
    out[index] = textOf(child(point, 'c:v'));
  }
  return out;
}

function richText(holder: XmlElement | undefined): string | undefined {
  if (!holder) return undefined;
  const text = descendants(holder, 'a:t').map(textOf).join('').trim();
  return text || undefined;
}

function fillColor(properties: XmlElement | undefined): string | undefined {
  const value = descend(properties, 'a:solidFill', 'a:srgbClr')?.attrs.val;
  return value && /^[0-9A-Fa-f]{6}$/.test(value)
    ? value.toUpperCase()
    : undefined;
}

export function readChart(
  space: XmlElement,
  size: { widthEmu: number; heightEmu: number }
): Omit<DocxIrChartRun, 'altText' | 'floating'> | undefined {
  const chart = child(space, 'c:chart');
  const plotArea = child(chart, 'c:plotArea');
  if (!chart || !plotArea) return undefined;

  const plots = elements(plotArea).filter((node) => /Chart$/.test(node.name));
  if (plots.length !== 1) return undefined;
  const [plot] = plots;
  let chartType = PLOTS[plot.name];
  if (plot.name === 'c:barChart' || plot.name === 'c:bar3DChart') {
    chartType = child(plot, 'c:barDir')?.attrs.val === 'bar' ? 'bar' : 'column';
  }
  if (!chartType) return undefined;
  // The IR has no grouping: every bar is clustered and every line or area
  // standard. A stacked chart drawn that way would show other totals, so it
  // is left to the caller's fallback rather than imported as another chart.
  const grouping = child(plot, 'c:grouping')?.attrs.val;
  if (grouping === 'stacked' || grouping === 'percentStacked') {
    return undefined;
  }

  const series: DocxIrChartSeries[] = [];
  const colors: string[] = [];
  for (const ser of elements(plot, 'c:ser')) {
    const categories = child(ser, 'c:cat') ?? child(ser, 'c:xVal');
    const labels = points(categories);
    const hasCategories = cacheOf(categories) !== undefined;
    const cached = points(child(ser, 'c:val') ?? child(ser, 'c:yVal'));
    // A gap is not a zero: the IR has no blank point, so such a chart is
    // left to the caller's fallback rather than given a value it never had.
    if (
      !labels ||
      !cached ||
      cached.length === 0 ||
      cached.some((value) => value === undefined || value.trim() === '')
    ) {
      return undefined;
    }
    const values = cached.map(Number);
    if (values.some((value) => !Number.isFinite(value))) return undefined;
    // Nor has it bubble sizes: a bubble chart's third dimension would be
    // dropped without a word, so it too goes to the fallback, cached or not.
    if (child(ser, 'c:bubbleSize')) return undefined;
    const name = points(child(ser, 'c:tx'))?.[0];
    series.push({
      ...(name ? { name } : {}),
      // A series is whole by the time it is IR: one label per value. Only a
      // series with no category cache is numbered; a slot its cache leaves
      // empty, or a cache with no points at all, stays a blank category, as
      // Word draws it.
      labels: values.map((_, index) =>
        hasCategories ? labels[index] ?? '' : String(index + 1)
      ),
      values,
    });
    const own = fillColor(child(ser, 'c:spPr'));
    // A pie colours its slices, not its one series.
    const slices = elements(ser, 'c:dPt')
      .map((point) => fillColor(child(point, 'c:spPr')))
      .filter((color): color is string => color !== undefined);
    if (slices.length > 0 && colors.length === 0) colors.push(...slices);
    else if (own && slices.length === 0) {
      colors.push(own);
    } else if (!own && slices.length === 0) {
      const line = fillColor(descend(ser, 'c:spPr', 'a:ln'));
      if (line) colors.push(line);
    }
  }
  if (series.length === 0) return undefined;

  const title = richText(child(chart, 'c:title'));
  const titleDeleted = ['1', 'true'].includes(
    child(chart, 'c:autoTitleDeleted')?.attrs.val ?? ''
  );
  const legend = child(chart, 'c:legend');
  const position = child(legend, 'c:legendPos')?.attrs.val;
  const axisTitle = (name: string): string | undefined =>
    richText(child(child(plotArea, name), 'c:title'));
  const categoryAxisTitle = axisTitle('c:catAx') ?? axisTitle('c:dateAx');
  const valueAxes = elements(plotArea, 'c:valAx');
  // A scatter chart has two value axes: the first lies along the bottom.
  const scatter = chartType === 'scatter' || chartType === 'bubble';
  const valueAxisTitle = richText(child(valueAxes[scatter ? 1 : 0], 'c:title'));
  const scatterCategoryTitle = scatter
    ? richText(child(valueAxes[0], 'c:title'))
    : undefined;

  // The chart-wide text style, then the axes': Word often leaves the
  // chart-wide one bare and styles the tick labels instead.
  const textStyles = [
    child(space, 'c:txPr'),
    ...['c:catAx', 'c:dateAx', 'c:valAx'].flatMap((name) =>
      plotArea
        ? elements(plotArea, name).map((axis) => child(axis, 'c:txPr'))
        : []
    ),
  ]
    .map((txPr) => (txPr ? descendants(txPr, 'a:defRPr')[0] : undefined))
    .filter((style): style is NonNullable<typeof style> => Boolean(style));
  const stated = (has: (style: (typeof textStyles)[number]) => boolean) =>
    textStyles.find(has);
  const size100 = Number(
    stated((style) => Number(style.attrs.sz) > 0)?.attrs.sz
  );
  const typeface = stated((style) =>
    Boolean(child(style, 'a:latin')?.attrs.typeface)
  );
  const colored = stated((style) => fillColor(style) !== undefined);
  const weighted = stated((style) => style.attrs.b !== undefined);
  return {
    kind: 'chart',
    chartType,
    series,
    colors,
    widthEmu: size.widthEmu,
    heightEmu: size.heightEmu,
    ...(title ? { title } : {}),
    showTitle: Boolean(title) && !titleDeleted,
    showLegend: Boolean(legend),
    ...(position && ['b', 'l', 'r', 't', 'tr'].includes(position)
      ? { legendPosition: position as DocxIrChartLegendPosition }
      : {}),
    ...(categoryAxisTitle ?? scatterCategoryTitle
      ? { categoryAxisTitle: categoryAxisTitle ?? scatterCategoryTitle }
      : {}),
    ...(valueAxisTitle ? { valueAxisTitle } : {}),
    textFont: {
      fontFamily: child(typeface, 'a:latin')?.attrs.typeface || 'Calibri',
      fontSize: Number.isFinite(size100) && size100 > 0 ? size100 / 100 : 10,
      bold: weighted?.attrs.b === '1',
      color: (colored && fillColor(colored)) ?? '595959',
    },
    statedTextFont: {
      ...(child(typeface, 'a:latin')?.attrs.typeface
        ? { fontFamily: child(typeface, 'a:latin')!.attrs.typeface }
        : {}),
      ...(Number.isFinite(size100) && size100 > 0
        ? { fontSize: size100 / 100 }
        : {}),
      ...(weighted ? { bold: weighted.attrs.b === '1' } : {}),
      ...(colored && fillColor(colored) ? { color: fillColor(colored)! } : {}),
    },
  };
}
