import { describe, it, expect, beforeAll } from 'vitest';
import { Hono } from 'hono';
import { createFormatRouter } from '../format';
import { Container } from '../../container';
import { DocxFormatAdapter, PptxFormatAdapter } from '@json-to-office/jto-cli';
import { generateBufferFromJson } from '@json-to-office/core-docx';

// A 1×1 transparent PNG.
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

async function docxOf(children: unknown[]): Promise<Uint8Array> {
  const buffer = await generateBufferFromJson({
    name: 'docx',
    props: { theme: 'minimal' },
    children: [{ name: 'section', children }],
  } as never);
  return new Uint8Array(buffer);
}

// Hono's body-limit middleware reads Content-Length; tests must set it.
async function upload(
  app: Hono,
  file: { bytes: Uint8Array; name: string } | undefined,
  fields: Record<string, string> = {}
) {
  const form = new FormData();
  if (file) form.append('file', new File([file.bytes], file.name));
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  const request = new Response(form);
  const body = await request.arrayBuffer();
  return app.request('/import', {
    method: 'POST',
    headers: {
      'Content-Type': request.headers.get('content-type')!,
      'Content-Length': String(body.byteLength),
    },
    body,
  });
}

describe('/api/docx/import', () => {
  let app: Hono;
  let report: Uint8Array;

  beforeAll(async () => {
    Container.initialize(new DocxFormatAdapter());
    app = new Hono();
    app.route('/', createFormatRouter(new DocxFormatAdapter()) as any);
    report = await docxOf([
      { name: 'heading', props: { text: 'Quarterly report', level: 1 } },
      { name: 'paragraph', props: { text: 'Revenue grew.' } },
    ]);
  });

  it('returns the document, a theme named as asked and the report', async () => {
    const res = await upload(
      app,
      { bytes: report, name: 'Report.docx' },
      { themeName: 'my-report' }
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.success).toBe(true);
    expect(body.data.document.name).toBe('docx');
    expect(body.data.document.props.theme).toBe('my-report');
    expect(body.data.theme.name).toBe('my-report');
    expect(body.data.report.summary).toEqual(
      expect.objectContaining({ approximate: expect.any(Number) })
    );
    expect(JSON.stringify(body.data.document)).toContain('Revenue grew.');
  });

  it('names the theme "imported" when no name is given', async () => {
    const res = await upload(app, { bytes: report, name: 'report.DOCX' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data.theme.name).toBe('imported');
  });

  it('inlines images as data URLs', async () => {
    const bytes = await docxOf([
      { name: 'image', props: { base64: PNG, width: 40, height: 40 } },
    ]);
    const res = await upload(app, { bytes, name: 'image.docx' });
    expect(res.status).toBe(200);
    const text = JSON.stringify(((await res.json()) as any).data.document);
    expect(text).toContain('data:image/png;base64,');
  });

  it('accepts a Word file past the 10 MB upload cap', async () => {
    // A picture that does not compress: a real PNG with 12 MB of random bytes
    // after its end, which readers ignore and the archive cannot shrink.
    const png = Buffer.from(PNG.split(',')[1], 'base64');
    const padding = new Uint8Array(12 * 1024 * 1024);
    for (let i = 0; i < padding.length; i += 65536) {
      crypto.getRandomValues(padding.subarray(i, i + 65536));
    }
    const big = await docxOf([
      {
        name: 'image',
        props: {
          base64: `data:image/png;base64,${Buffer.concat([png, padding]).toString('base64')}`,
          width: 10,
          height: 10,
        },
      },
    ]);
    expect(big.byteLength).toBeGreaterThan(10 * 1024 * 1024);
    const res = await upload(app, { bytes: big, name: 'photos.docx' });
    expect(res.status).toBe(200);
  }, 60_000);

  it('rejects a request with no file', async () => {
    const res = await upload(app, undefined, { themeName: 'x' });
    expect(res.status).toBe(400);
  });

  it('rejects a file that is not named .docx', async () => {
    const res = await upload(app, { bytes: report, name: 'report.pdf' });
    expect(res.status).toBe(400);
  });

  it('rejects bytes that are not a Word package, with the code', async () => {
    const res = await upload(app, {
      bytes: new TextEncoder().encode('not a zip at all'),
      name: 'fake.docx',
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.success).toBe(false);
    expect(body.code).toBe('E_IMPORT_NOT_DOCX');
  });

  it('rejects a theme name the playground cannot file', async () => {
    const res = await upload(
      app,
      { bytes: report, name: 'report.docx' },
      { themeName: 'My Theme!' }
    );
    expect(res.status).toBe(400);
  });
});

describe('/api/pptx/import', () => {
  it('is not mounted for pptx', async () => {
    Container.initialize(new PptxFormatAdapter());
    const app = new Hono();
    app.route('/', createFormatRouter(new PptxFormatAdapter()) as any);
    const res = await upload(app, {
      bytes: new Uint8Array([0x50, 0x4b]),
      name: 'deck.pptx',
    });
    expect(res.status).toBe(404);
  });
});
