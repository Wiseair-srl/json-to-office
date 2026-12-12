/**
 * Browser-side sketches of what the renderers produce, for the hero demo only.
 *
 * These are not the renderers: they read the same JSON and draw an HTML
 * approximation of a small subset (the components the demo script uses, plus a
 * few neighbours), with palettes and type copied from the bundled themes. The
 * real output is one click away, in the playground the demo links to.
 */
import { defineComponent, h, type PropType, type VNode } from 'vue';

type Node = {
  name?: string;
  props?: Record<string, unknown>;
  children?: Node[];
  enabled?: boolean;
};

const str = (v: unknown, fallback = ''): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback;
const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const kids = (n: Node | undefined): Node[] =>
  Array.isArray(n?.children)
    ? n.children.filter(
        (c) => c && typeof c === 'object' && c.enabled !== false
      )
    : [];

/** `**bold**` and `*italic*`, the emphasis the paragraph component parses. */
function inline(text: string): (VNode | string)[] {
  return text
    .split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
    .filter(Boolean)
    .map((part) =>
      part.startsWith('**') && part.endsWith('**') && part.length > 4
        ? h('strong', part.slice(2, -2))
        : part.startsWith('*') && part.endsWith('*') && part.length > 2
          ? h('em', part.slice(1, -1))
          : part
    );
}

const vars = (theme: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(theme).map(([k, v]) => [`--p-${k}`, v]));

/* ── DOCX ─────────────────────────────────────────────────────────────── */

const ARIAL = 'Arial, Helvetica, sans-serif';
const CALIBRI = 'Calibri, Carlito, "Segoe UI", system-ui, sans-serif';

const DOCX_THEMES: Record<string, Record<string, string>> = {
  consulting: {
    ink: '#1A1F26',
    muted: '#6B7280',
    heading: '#1A1F26',
    stat: '#1A1F26',
    rule: '#D1D5DB',
    'head-font': ARIAL,
    'body-font': CALIBRI,
    h1: '16',
    track: '0',
    body: '10.5',
  },
  minimal: {
    ink: '#2B302B',
    muted: '#6E7F71',
    heading: '#2B302B',
    stat: '#4A5B4E',
    rule: 'transparent',
    'head-font': CALIBRI,
    'body-font': CALIBRI,
    h1: '21',
    track: '-0.01em',
    body: '10',
  },
  devportal: {
    ink: '#12191F',
    muted: '#46494C',
    heading: '#12191F',
    stat: '#E35B3F',
    rule: '#E35B3F',
    'head-font': '"Helvetica Neue", Helvetica, Arial, sans-serif',
    'body-font': '"Helvetica Neue", Helvetica, Arial, sans-serif',
    h1: '23',
    track: '-0.01em',
    body: '9.5',
  },
  vermilion: {
    ink: '#282829',
    muted: '#58595B',
    heading: '#EF4130',
    stat: '#EF4130',
    rule: 'transparent',
    'head-font': ARIAL,
    'body-font': CALIBRI,
    h1: '24',
    track: '0.04em',
    body: '10.5',
  },
};

function docxNode(node: Node, key: number): VNode | null {
  const p = node.props ?? {};
  switch (node.name) {
    case 'heading': {
      const level = Math.min(Math.max(num(p.level, 1), 1), 6);
      return h(
        'div',
        { key, class: `jh-pg-heading jh-pg-heading--${level} jh-pg-in` },
        str(p.text)
      );
    }
    case 'paragraph':
      return h('p', { key, class: 'jh-pg-p jh-pg-in' }, inline(str(p.text)));
    case 'list': {
      const items = Array.isArray(p.items) ? p.items : [];
      return h(
        'ul',
        { key, class: 'jh-pg-list jh-pg-in' },
        items.map((item, i) =>
          h(
            'li',
            {
              key: i,
              style: {
                marginLeft: `${num((item as { level?: number })?.level, 0) * 1.4}em`,
              },
            },
            inline(
              str(
                typeof item === 'object' && item
                  ? (item as { text?: unknown }).text
                  : item
              )
            )
          )
        )
      );
    }
    case 'columns': {
      const children = kids(node);
      const count = num(p.columns, children.length || 1);
      return h(
        'div',
        {
          key,
          class: 'jh-pg-columns jh-pg-in',
          style: {
            gridTemplateColumns: `repeat(${Math.max(1, Math.min(count, 6))}, minmax(0, 1fr))`,
          },
        },
        children.map(docxNode)
      );
    }
    case 'statistic': {
      const trend = str(p.trend);
      return h('div', { key, class: 'jh-pg-stat jh-pg-in' }, [
        h('div', { class: 'jh-pg-stat-n' }, [
          str(p.number),
          h('span', { class: 'jh-pg-stat-unit' }, str(p.unit)),
        ]),
        h('div', { class: 'jh-pg-stat-d' }, [
          str(p.description),
          trend === 'up' || trend === 'down'
            ? h(
                'span',
                { class: 'jh-pg-stat-t' },
                ` ${trend === 'up' ? '▲' : '▼'} ${str(p.trendValue)}`
              )
            : null,
        ]),
      ]);
    }
    default:
      return null;
  }
}

export const DocxPage = defineComponent({
  name: 'DocxPage',
  props: { doc: { type: Object as PropType<Node | null>, default: null } },
  setup(props) {
    return () => {
      const root = props.doc?.name === 'docx' ? props.doc : undefined;
      const theme =
        DOCX_THEMES[str(root?.props?.theme)] ?? DOCX_THEMES.consulting!;
      return h('div', { class: 'jh-pg-wrap' }, [
        h(
          'div',
          {
            class: 'jh-pg',
            style: vars(theme),
            role: 'img',
            'aria-label': 'Sketch of the generated Word page',
          },
          kids(root).map(docxNode)
        ),
      ]);
    };
  },
});

/* ── PPTX ─────────────────────────────────────────────────────────────── */

const HELVETICA = '"Helvetica Neue", Helvetica, Arial, sans-serif';

type DeckTheme = { css: Record<string, string>; series: string[] };

const PPTX_THEMES: Record<string, DeckTheme> = {
  consulting: {
    css: {
      bg: '#FFFFFF',
      ink: '#1A1F26',
      muted: '#4B5563',
      heading: '#1A1F26',
      title: '#1A1F26',
      grid: '#E5E7EB',
      'head-font': ARIAL,
      'body-font': CALIBRI,
      'title-size': '32',
      'title-align': 'left',
    },
    series: ['#1B4F8A', '#5B8DC9', '#A9C4E4', '#7B8794'],
  },
  dark: {
    css: {
      bg: '#2D2D2D',
      ink: '#FFFFFF',
      muted: '#CCCCCC',
      heading: '#5B9BD5',
      title: '#FFFFFF',
      grid: '#4A4A4A',
      'head-font': ARIAL,
      'body-font': ARIAL,
      'title-size': '36',
      'title-align': 'center',
    },
    series: ['#5B9BD5', '#FF6F61', '#6BCB77', '#FFB347'],
  },
  minimal: {
    css: {
      bg: '#FFFFFF',
      ink: '#000000',
      muted: '#444444',
      heading: '#000000',
      title: '#000000',
      grid: '#E5E5E5',
      'head-font': HELVETICA,
      'body-font': HELVETICA,
      'title-size': '36',
      'title-align': 'center',
    },
    series: ['#000000', '#666666', '#999999', '#BBBBBB'],
  },
  vermilion: {
    css: {
      bg: '#FFFFFF',
      ink: '#282829',
      muted: '#58595B',
      heading: '#EF4130',
      title: '#EF4130',
      grid: '#E7E2DE',
      'head-font': ARIAL,
      'body-font': CALIBRI,
      'title-size': '32',
      'title-align': 'left',
    },
    series: ['#EF4130', '#58595B', '#F4857A', '#939598'],
  },
  devportal: {
    css: {
      bg: '#FFFFFF',
      ink: '#232323',
      muted: '#46494C',
      heading: '#12191F',
      title: '#12191F',
      grid: '#EADFD9',
      'head-font': HELVETICA,
      'body-font': HELVETICA,
      'title-size': '30',
      'title-align': 'left',
    },
    series: ['#E35B3F', '#46494C', '#8A9299', '#E8A18D'],
  },
};

const TEXT_STYLES = new Set([
  'title',
  'subtitle',
  'heading1',
  'heading2',
  'heading3',
  'body',
  'caption',
]);

type Series = { name: string; labels: string[]; values: number[] };

function readSeries(data: unknown): Series[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((s) => s && typeof s === 'object')
    .map((s) => ({
      name: str(s.name),
      labels: Array.isArray(s.labels)
        ? s.labels.map((l: unknown) => str(l))
        : [],
      values: Array.isArray(s.values)
        ? s.values.map((v: unknown) => num(v, 0))
        : [],
    }))
    .filter((s) => s.values.length > 0);
}

/** A round axis maximum just above the data: 4.2 → 5, 5.6 → 6, 168 → 200. */
function niceMax(max: number): number {
  if (max <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const step =
    [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => max / magnitude <= s) ?? 10;
  return step * magnitude;
}

function chartNode(p: Record<string, unknown>, palette: string[]): VNode {
  const series = readSeries(p.data);
  const type = str(p.type, 'bar');
  const linear = type === 'line' || type === 'area';
  const labels = series[0]?.labels ?? [];
  const top = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const ticks = [1, 0.75, 0.5, 0.25, 0].map((f) => {
    const value = top * f;
    return Number.isInteger(value)
      ? String(value)
      : value.toFixed(value < 10 ? 1 : 0);
  });
  const points = labels.length || series[0]?.values.length || 0;

  const plot = linear
    ? h(
        'svg',
        {
          class: 'jh-ch-lines',
          viewBox: '0 0 100 100',
          preserveAspectRatio: 'none',
        },
        series.map((s, i) => {
          const coords = s.values.map(
            (v, j) =>
              `${((j + 0.5) / Math.max(points, 1)) * 100},${100 - (v / top) * 100}`
          );
          return h('g', { key: i }, [
            type === 'area'
              ? h('polygon', {
                  points: `${coords[0]?.split(',')[0]},100 ${coords.join(' ')} ${coords.at(-1)?.split(',')[0]},100`,
                  fill: palette[i % palette.length],
                  'fill-opacity': 0.18,
                })
              : null,
            h('polyline', {
              points: coords.join(' '),
              stroke: palette[i % palette.length],
            }),
          ]);
        })
      )
    : h(
        'div',
        { class: 'jh-ch-bars' },
        Array.from({ length: points }, (_, j) =>
          h(
            'div',
            { key: j, class: 'jh-ch-group' },
            series.map((s, i) =>
              h('div', {
                key: i,
                class: 'jh-ch-bar',
                style: {
                  height: `${Math.max(0, Math.min(1, (s.values[j] ?? 0) / top)) * 100}%`,
                  background: palette[i % palette.length],
                },
              })
            )
          )
        )
      );

  return h('div', { class: 'jh-ch' }, [
    h(
      'div',
      { class: 'jh-ch-y' },
      ticks.map((t, i) => h('span', { key: i }, t))
    ),
    h('div', { class: 'jh-ch-plot' }, [plot]),
    h(
      'div',
      { class: 'jh-ch-x' },
      labels.map((l, i) => h('span', { key: i }, l))
    ),
    h(
      'div',
      { class: 'jh-ch-legend' },
      series.map((s, i) =>
        h('span', { key: i }, [
          h('i', { style: { background: palette[i % palette.length] } }),
          s.name,
        ])
      )
    ),
  ]);
}

function placement(p: Record<string, unknown>): Record<string, string> {
  const g = (p.grid && typeof p.grid === 'object' ? p.grid : {}) as Record<
    string,
    unknown
  >;
  return {
    gridColumn: `${num(g.column, 0) + 1} / span ${Math.max(1, num(g.columnSpan, 1))}`,
    gridRow: `${num(g.row, 0) + 1} / span ${Math.max(1, num(g.rowSpan, 1))}`,
  };
}

function slideNode(node: Node, key: number, theme: DeckTheme): VNode | null {
  const p = node.props ?? {};
  switch (node.name) {
    case 'text': {
      const style = TEXT_STYLES.has(str(p.style)) ? str(p.style) : 'body';
      return h(
        'div',
        {
          key,
          class: `jh-sl-text jh-sl-text--${style} jh-sl-in`,
          style: placement(p),
        },
        str(p.text)
      );
    }
    case 'chart':
      return h(
        'div',
        { key, class: 'jh-sl-cell jh-sl-in', style: placement(p) },
        [chartNode(p, theme.series)]
      );
    default:
      return null;
  }
}

export const PptxSlide = defineComponent({
  name: 'PptxSlide',
  props: { doc: { type: Object as PropType<Node | null>, default: null } },
  setup(props) {
    return () => {
      const root = props.doc?.name === 'pptx' ? props.doc : undefined;
      const p = root?.props ?? {};
      const theme = PPTX_THEMES[str(p.theme)] ?? PPTX_THEMES.consulting!;
      const width = Math.max(4, num(p.slideWidth, 10));
      const height = Math.max(3, num(p.slideHeight, 7.5));
      const grid = (
        p.grid && typeof p.grid === 'object' ? p.grid : {}
      ) as Record<string, unknown>;
      const columns = Math.max(1, Math.min(num(grid.columns, 12), 24));
      const rows = Math.max(1, Math.min(num(grid.rows, 6), 24));
      const slide = kids(root).find((c) => c.name === 'slide');
      return h('div', { class: 'jh-sl-wrap' }, [
        h(
          'div',
          {
            class: 'jh-sl',
            role: 'img',
            'aria-label': 'Sketch of the generated PowerPoint slide',
            style: {
              ...vars(theme.css),
              '--sl-w': String(width),
              aspectRatio: `${width} / ${height}`,
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
            },
          },
          kids(slide).map((c, i) => slideNode(c, i, theme))
        ),
      ]);
    };
  },
});
