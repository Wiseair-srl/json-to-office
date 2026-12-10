/**
 * `visual` and `highcharts` end to end.
 *
 * Neither can be in the golden corpus: one needs LibreOffice and the other an
 * export server, so a recorded hash would depend on the machine that recorded
 * it. With the service stubbed to return fixed pixels the rest is checkable —
 * that a document holding one builds, that identical visuals are rasterized
 * once and embedded once, and that a visual is found wherever it hides.
 */

import { describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import { generateBufferFromJson } from '../core/generator';

/** A real, decodable 1×1 PNG, so image measurement has something to read. */
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** The image parts of a package, which all live under `word/media/`. */
async function mediaParts(buffer: Buffer): Promise<string[]> {
  const zip = await JSZip.loadAsync(buffer);
  return Object.values(zip.files)
    .filter((file) => !file.dir && file.name.startsWith('word/media/'))
    .map((file) => file.name);
}

const visual = (text: string) => ({
  name: 'visual',
  props: {
    canvas: { width: 4, height: 2 },
    elements: [{ name: 'text', props: { text, x: 1, y: 1, w: 2, h: 0.5 } }],
  },
});

function pptxService() {
  return {
    render: vi.fn(async () => ({
      base64DataUri: PNG,
      width: 1,
      height: 1,
    })),
  };
}

describe('visual components', () => {
  it('embeds one image per distinct visual, however many times it appears', async () => {
    const service = pptxService();
    const buffer = await generateBufferFromJson(
      {
        name: 'docx',
        props: { title: 'Visuals' },
        children: [
          { name: 'paragraph', props: { text: 'Before.' } },
          visual('one'),
          visual('two'),
          // A duplicate must not rasterize twice, and must embed once.
          visual('one'),
          { name: 'paragraph', props: { text: 'After.' } },
        ],
      } as never,
      { validation: { enabled: false }, services: { pptx: service } }
    );

    expect(service.render).toHaveBeenCalledTimes(2);
    // Both visuals rasterize to the same stub PNG, so one part covers them.
    expect(await mediaParts(buffer)).toHaveLength(1);
  }, 60_000);

  it('finds a visual inside a table cell', async () => {
    const service = pptxService();
    await generateBufferFromJson(
      {
        name: 'docx',
        props: {},
        children: [
          {
            name: 'table',
            props: {
              columns: [
                {
                  header: { content: 'Chart' },
                  cells: [{ content: visual('in a cell') }],
                },
              ],
            },
          },
        ],
      } as never,
      { validation: { enabled: false }, services: { pptx: service } }
    );

    expect(service.render).toHaveBeenCalledOnce();
  }, 60_000);

  it('finds a visual inside a section header', async () => {
    const service = pptxService();
    await generateBufferFromJson(
      {
        name: 'docx',
        props: {},
        children: [
          {
            name: 'section',
            props: { header: [visual('in a header')] },
            children: [{ name: 'paragraph', props: { text: 'Body.' } }],
          },
        ],
      } as never,
      { validation: { enabled: false }, services: { pptx: service } }
    );

    expect(service.render).toHaveBeenCalledOnce();
  }, 60_000);
});

describe('highcharts components', () => {
  const chartDocument = {
    name: 'docx',
    props: { title: 'Charts' },
    children: [
      { name: 'paragraph', props: { text: 'Before.' } },
      {
        name: 'highcharts',
        props: {
          options: {
            chart: { width: 400, height: 300 },
            series: [{ type: 'column', data: [1, 2, 3] }],
          },
        },
      },
    ],
  };

  function stubExportServer(): void {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () => PNG.replace('data:image/png;base64,', ''),
      }))
    );
  }

  it('embeds the chart it exported', async () => {
    stubExportServer();
    const buffer = await generateBufferFromJson(chartDocument as never, {
      validation: { enabled: false },
    });

    vi.unstubAllGlobals();
    expect(await mediaParts(buffer)).toHaveLength(1);
  }, 60_000);

  /** The paragraph of `word/document.xml` that holds the chart's drawing. */
  async function chartParagraph(buffer: Buffer): Promise<string> {
    const zip = await JSZip.loadAsync(buffer);
    const xml = await zip.file('word/document.xml')!.async('string');
    const paragraph = (xml.match(/<w:p[ >].*?<\/w:p>/gs) ?? []).find((p) =>
      p.includes('<w:drawing>')
    );
    if (!paragraph) throw new Error('no paragraph holds a drawing');
    return paragraph;
  }

  const boundChart = (flags: Record<string, boolean>) => ({
    name: 'docx',
    props: {},
    children: [
      {
        name: 'highcharts',
        props: {
          ...flags,
          options: {
            chart: { width: 400, height: 300 },
            series: [{ type: 'column', data: [1, 2, 3] }],
          },
        },
      },
      { name: 'paragraph', props: { text: 'What the chart shows.' } },
    ],
  });

  // A comment printed under a chart has to stay on the chart's page, which is
  // the chart's paragraph to say. Validation stays on here: it is the path a
  // caller takes by default, and the flags have to survive it.
  it.each(['docxjs', 'office-open'] as const)(
    'binds the chart to the paragraph after it under %s',
    async (renderer) => {
      stubExportServer();
      const buffer = await generateBufferFromJson(
        boundChart({ keepNext: true }) as never,
        { renderer }
      );
      vi.unstubAllGlobals();

      const paragraph = await chartParagraph(buffer);
      expect(paragraph).toContain('<w:keepNext/>');
      expect(paragraph).not.toContain('<w:keepLines/>');
    },
    60_000
  );

  it.each(['docxjs', 'office-open'] as const)(
    'keeps the lines of the chart paragraph together under %s',
    async (renderer) => {
      stubExportServer();
      const buffer = await generateBufferFromJson(
        boundChart({ keepLines: true }) as never,
        { renderer }
      );
      vi.unstubAllGlobals();

      const paragraph = await chartParagraph(buffer);
      expect(paragraph).toContain('<w:keepLines/>');
      expect(paragraph).not.toContain('<w:keepNext/>');
    },
    60_000
  );

  it('leaves a chart that states no flag unbound', async () => {
    stubExportServer();
    const buffer = await generateBufferFromJson(boundChart({}) as never);
    vi.unstubAllGlobals();

    const paragraph = await chartParagraph(buffer);
    expect(paragraph).not.toContain('<w:keepNext/>');
    expect(paragraph).not.toContain('<w:keepLines/>');
  }, 60_000);
});

describe('highcharts theme options end to end', () => {
  function stubExportServer(): ReturnType<typeof vi.fn> {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => PNG.replace('data:image/png;base64,', ''),
    }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  const posted = (fetchMock: ReturnType<typeof vi.fn>) =>
    JSON.parse(
      (fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string
    ).infile;

  it("merges the document's block over the theme's and posts it beneath the chart", async () => {
    const fetchMock = stubExportServer();
    const buffer = await generateBufferFromJson(
      {
        name: 'docx',
        props: {
          theme: 'minimal',
          componentDefaults: {
            highcharts: {
              options: {
                legend: { align: 'right' },
                tooltip: { formatter: 'whatever the document wrote' },
              },
            },
          },
        },
        children: [
          {
            name: 'highcharts',
            props: {
              options: {
                chart: { width: 400, height: 300 },
                series: [{ type: 'column', data: [1, 2, 3] }],
              },
            },
          },
        ],
      } as never,
      { validation: { enabled: false } }
    );
    vi.unstubAllGlobals();

    expect(await mediaParts(buffer)).toHaveLength(1);
    const infile = posted(fetchMock);
    expect(infile.legend.align).toBe('right');
    expect(infile.tooltip.formatter).toBe('whatever the document wrote');
  }, 60_000);
});
