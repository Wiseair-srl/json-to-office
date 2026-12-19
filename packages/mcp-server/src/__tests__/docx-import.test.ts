/**
 * `jto_docx_import`, as an agent meets it: a Word file goes in, and what comes
 * back is a handle the other tools already understand.
 *
 * The file is generated here rather than checked in, so the suite imports what
 * this build of the generator writes and cannot drift from it.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

import { InMemoryTransport } from '@modelcontextprotocol/server';
import { Client } from '@modelcontextprotocol/client';

import { createServer } from '../server.js';
import { getAdapter } from '../lib/adapters.js';
import { createToolDeps } from '../lib/deps.js';
import { ERROR_CODES } from '../lib/errors.js';
import { createOutputRoot } from '../lib/output-root.js';
import { themeNameFromFileName } from '../tools/import.js';
import { WORKSPACE_ERROR_CODES } from '../workspace/store.js';

const TIMEOUT_MS = 120_000;

/** A 1×1 transparent PNG. */
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/** Small enough that the over-the-cap case is a few kilobytes, not megabytes. */
const MAX_IMPORT_BYTES = 256 * 1024;

let scratch: string;
let outputDir: string;
let client: Client;
let reportPath: string;
let reportBytes: Buffer;

async function docxOf(children: unknown[]): Promise<Buffer> {
  const generator = await getAdapter('docx').createGenerator([], {});
  return generator.generateBuffer({
    name: 'docx',
    props: { theme: 'minimal' },
    children: [{ name: 'section', children }],
  });
}

async function call(
  name: string,
  args: Record<string, unknown> = {}
): Promise<any> {
  const result = await client.callTool({ name, arguments: args });
  expect((result as any).isError).toBeFalsy();
  return (result as any).structuredContent;
}

const codes = (out: any): string[] =>
  out.diagnostics.map((entry: { code: string }) => entry.code);

beforeAll(async () => {
  scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'jto-mcp-import-'));
  outputDir = path.join(scratch, 'out');
  const deps = createToolDeps({
    outputRoot: createOutputRoot({ flagDir: outputDir }),
    serverVersion: '9.9.9-test',
    maxImportBytes: MAX_IMPORT_BYTES,
  });
  const server = createServer(deps);
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'import-test', version: '1.0.0' });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);

  reportBytes = await docxOf([
    { name: 'heading', props: { text: 'Quarterly report', level: 1 } },
    { name: 'paragraph', props: { text: 'Revenue grew.' } },
    { name: 'image', props: { base64: PNG, width: 40, height: 40 } },
    { name: 'image', props: { base64: PNG, width: 40, height: 40 } },
  ]);
  reportPath = path.join(scratch, 'Quarterly Report.docx');
  await fs.writeFile(reportPath, reportBytes);
}, TIMEOUT_MS);

afterAll(async () => {
  await client?.close();
  await fs.rm(scratch, { recursive: true, force: true });
});

describe('importing by path', () => {
  let imported: any;

  it(
    'opens a workspace and files the derived theme under the output root',
    async () => {
      imported = await call('jto_docx_import', { path: reportPath });

      expect(imported.ok, JSON.stringify(imported.diagnostics)).toBe(true);
      expect(imported.handle).toMatch(/\S/);
      expect(imported.revision).toBe(1);
      expect(imported.workspace.title).toBe('Quarterly Report.docx');
      expect(imported.themeName).toBe('quarterly-report');
      expect(imported.stats.bytesIn).toBe(reportBytes.byteLength);
      expect(imported.stats.documentBytes).toBe(imported.workspace.bytes);
      expect(imported.next).toContain(imported.themePath);
      // The document stays on the server: only the handle travels.
      expect(imported.document).toBeUndefined();

      const root = await fs.realpath(outputDir);
      expect(imported.themePath).toBe(
        path.join(root, 'quarterly-report.docx.theme.json')
      );
      const theme = JSON.parse(await fs.readFile(imported.themePath, 'utf8'));
      expect(theme.name).toBe('quarterly-report');
    },
    TIMEOUT_MS
  );

  it('reports what was not carried over, capped', async () => {
    const { report } = imported;
    expect(report.summary).toEqual({
      approximate: expect.any(Number),
      rasterize: expect.any(Number),
      drop: expect.any(Number),
    });
    expect(Array.isArray(report.constructs)).toBe(true);
    expect(report.findingsTotal).toBe(
      report.summary.approximate +
        report.summary.rasterize +
        report.summary.drop
    );
    expect(report.findings.length + report.findingsOmitted).toBe(
      report.findingsTotal
    );
  });

  it('lets jto_workspace_inspect read the text', async () => {
    const inspected = await call('jto_workspace_inspect', {
      handle: imported.handle,
    });
    expect(inspected.ok).toBe(true);
    const json = JSON.stringify(inspected.document);
    expect(json).toContain('Quarterly report');
    expect(json).toContain('Revenue grew.');
    expect(inspected.document.props.theme).toBe('quarterly-report');
  });

  it('writes images to files, once per picture, and names them by path', async () => {
    expect(imported.stats.images).toBe(2);
    expect(imported.stats.imageFiles).toBe(1);
    const root = await fs.realpath(outputDir);
    expect(imported.imagesDir).toBe(
      path.join(root, 'quarterly-report.docx.media')
    );
    expect(await fs.readdir(imported.imagesDir)).toEqual(['image-001.png']);

    const inspected = await call('jto_workspace_inspect', {
      handle: imported.handle,
    });
    const json = JSON.stringify(inspected.document);
    expect(json).not.toContain('data:image/');
    // Compared as JSON writes it: a Windows path's backslashes are escaped in
    // the serialized document, so the raw path is not a substring of it.
    const file = path.join(imported.imagesDir, 'image-001.png');
    expect(json).toContain(JSON.stringify(file).slice(1, -1));
  });

  it(
    'validates with the derived theme, and names it unknown without',
    async () => {
      const without = await call('jto_validate', {
        format: 'docx',
        handle: imported.handle,
      });
      expect(codes(without)).toContain(ERROR_CODES.UNKNOWN_THEME);

      const validated = await call('jto_validate', {
        format: 'docx',
        handle: imported.handle,
        themePath: imported.themePath,
      });
      expect(validated.ok, JSON.stringify(validated.diagnostics)).toBe(true);
      expect(validated.generationReady).toBe(true);
      expect(codes(validated)).not.toContain(ERROR_CODES.UNKNOWN_THEME);
    },
    TIMEOUT_MS
  );

  it(
    'still reports the theme when the theme file does not load',
    async () => {
      const validated = await call('jto_validate', {
        format: 'docx',
        handle: imported.handle,
        themePath: path.join(scratch, 'missing.theme.json'),
      });
      expect(codes(validated)).toContain(ERROR_CODES.UNKNOWN_THEME);
    },
    TIMEOUT_MS
  );

  it(
    'generates with the derived theme',
    async () => {
      const generated = await call('jto_generate', {
        format: 'docx',
        handle: imported.handle,
        themePath: imported.themePath,
        filename: 'roundtrip.docx',
      });
      expect(generated.ok, JSON.stringify(generated.diagnostics)).toBe(true);
      expect(codes(generated)).not.toContain(ERROR_CODES.UNKNOWN_THEME);
      const bytes = await fs.readFile(generated.artifact.path);
      expect(bytes.subarray(0, 4).equals(ZIP_MAGIC)).toBe(true);
    },
    TIMEOUT_MS
  );

  it(
    'files a second import of the same file under a free name',
    async () => {
      const again = await call('jto_docx_import', { path: reportPath });
      expect(again.ok).toBe(true);
      expect(again.themeName).toBe('quarterly-report-2');
      expect(again.handle).not.toBe(imported.handle);
      // The first import's theme and pictures are still its own.
      await expect(fs.access(imported.themePath)).resolves.toBeUndefined();
      await expect(
        fs.access(path.join(imported.imagesDir, 'image-001.png'))
      ).resolves.toBeUndefined();
    },
    TIMEOUT_MS
  );

  it(
    'resolves a relative path against baseDir, and takes a name and a title',
    async () => {
      const out = await call('jto_docx_import', {
        path: 'Quarterly Report.docx',
        baseDir: scratch,
        themeName: 'house_style',
        title: 'Q3',
        images: 'inline',
        maxFindings: 0,
      });
      expect(out.ok, JSON.stringify(out.diagnostics)).toBe(true);
      expect(out.themeName).toBe('house_style');
      expect(out.workspace.title).toBe('Q3');
      expect(out.report.findings).toEqual([]);
      expect(out.report.findingsOmitted).toBe(out.report.findingsTotal);
      // Inline: nothing written beside the theme, the pictures stay in the JSON.
      expect(out.imagesDir).toBeUndefined();
      expect(out.stats.images).toBe(2);
      const inspected = await call('jto_workspace_inspect', {
        handle: out.handle,
      });
      expect(JSON.stringify(inspected.document)).toContain('data:image/png');
    },
    TIMEOUT_MS
  );
});

describe('importing by base64', () => {
  it(
    'opens the same document, named "imported"',
    async () => {
      const out = await call('jto_docx_import', {
        base64: reportBytes.toString('base64'),
      });
      expect(out.ok, JSON.stringify(out.diagnostics)).toBe(true);
      expect(out.themeName).toBe('imported');
      expect(out.workspace.title).toBe('imported.docx');
      expect(out.stats.bytesIn).toBe(reportBytes.byteLength);

      const inspected = await call('jto_workspace_inspect', {
        handle: out.handle,
      });
      expect(JSON.stringify(inspected.document)).toContain('Revenue grew.');
    },
    TIMEOUT_MS
  );

  it('refuses a payload over the cap before decoding it', async () => {
    const out = await call('jto_docx_import', {
      base64: 'A'.repeat(Math.ceil((MAX_IMPORT_BYTES * 4) / 3) + 8),
    });
    expect(out.ok).toBe(false);
    expect(codes(out)).toEqual(['E_IMPORT_TOO_LARGE']);
    expect(out.diagnostics[0].suggestion).toContain('`path`');
  });

  it('refuses text that is not base64', async () => {
    const out = await call('jto_docx_import', { base64: 'not base64!' });
    expect(out.ok).toBe(false);
    expect(codes(out)).toEqual([ERROR_CODES.IMPORT_UNREADABLE]);
  });
});

describe('refusals', () => {
  async function refused(args: Record<string, unknown>): Promise<any> {
    const before = await call('jto_workspace_list');
    const out = await call('jto_docx_import', args);
    expect(out.ok).toBe(false);
    expect(out.handle).toBeUndefined();
    for (const entry of out.diagnostics) {
      expect(entry.suggestion ?? '', entry.code).not.toBe('');
    }
    // A refused import opens nothing.
    const after = await call('jto_workspace_list');
    expect(after.workspaces.length).toBe(before.workspaces.length);
    return out;
  }

  it('names a missing source', async () => {
    expect(codes(await refused({}))).toEqual([
      ERROR_CODES.IMPORT_SOURCE_MISSING,
    ]);
  });

  it('names an ambiguous source', async () => {
    const out = await refused({
      path: reportPath,
      base64: reportBytes.toString('base64'),
    });
    expect(codes(out)).toEqual([ERROR_CODES.IMPORT_SOURCE_AMBIGUOUS]);
  });

  it.each(['notes.txt', 'macro.docm', 'legacy.doc'])(
    'refuses "%s" by its extension',
    async (name) => {
      const file = path.join(scratch, name);
      await fs.writeFile(file, reportBytes);
      expect(codes(await refused({ path: file }))).toEqual([
        ERROR_CODES.IMPORT_EXTENSION,
      ]);
    }
  );

  it('names a file that is not there', async () => {
    const out = await refused({ path: path.join(scratch, 'absent.docx') });
    expect(codes(out)).toEqual([ERROR_CODES.IMPORT_UNREADABLE]);
  });

  it('passes the importer code through for bytes that are no Word package', async () => {
    const file = path.join(scratch, 'fake.docx');
    await fs.writeFile(file, 'this is not a zip archive');
    expect(codes(await refused({ path: file }))).toEqual(['E_IMPORT_NOT_DOCX']);
  });

  it('refuses a file over the cap without reading it', async () => {
    const file = path.join(scratch, 'huge.docx');
    await fs.writeFile(file, Buffer.alloc(MAX_IMPORT_BYTES + 1));
    const out = await refused({ path: file });
    expect(codes(out)).toEqual(['E_IMPORT_TOO_LARGE']);
    expect(out.diagnostics[0].context).toEqual({
      bytes: MAX_IMPORT_BYTES + 1,
      maxBytes: MAX_IMPORT_BYTES,
    });
  });

  it('refuses a theme name no file can carry', async () => {
    const out = await refused({ path: reportPath, themeName: '../escape' });
    expect(codes(out)).toEqual([ERROR_CODES.IMPORT_THEME_NAME]);
  });

  it('writes nothing outside the output root, whatever was refused', async () => {
    const stray = (await fs.readdir(scratch)).filter(
      (entry) => !entry.endsWith('.docx') && !/\.(txt|docm|doc)$/.test(entry)
    );
    expect(stray).toEqual(['out']);
  });
});

describe('a document over the workspace limit', () => {
  it(
    'is refused with the store code, and leaves no files behind',
    async () => {
      const local = await fs.mkdtemp(path.join(scratch, 'small-'));
      const { createMemoryWorkspaceStore } = await import(
        '../workspace/store.js'
      );
      const store = createMemoryWorkspaceStore({ maxDocumentBytes: 64 });
      const deps = createToolDeps({
        outputRoot: createOutputRoot({ flagDir: local }),
        serverVersion: '9.9.9-test',
        workspaces: () => store,
      });
      const server = createServer(deps);
      const [clientTransport, serverTransport] =
        InMemoryTransport.createLinkedPair();
      const small = new Client({ name: 'import-small', version: '1.0.0' });
      await Promise.all([
        server.connect(serverTransport),
        small.connect(clientTransport),
      ]);
      try {
        const result = await small.callTool({
          name: 'jto_docx_import',
          arguments: { path: reportPath },
        });
        const out = (result as any).structuredContent;
        expect(out.ok).toBe(false);
        expect(codes(out)).toEqual([WORKSPACE_ERROR_CODES.DOCUMENT_TOO_LARGE]);
        expect(await fs.readdir(local)).toEqual([]);
      } finally {
        await small.close();
      }
    },
    TIMEOUT_MS
  );
});

describe('themeNameFromFileName', () => {
  it.each([
    ['Quarterly Report.docx', 'quarterly-report'],
    ['PSCL.DOCX', 'pscl'],
    ['Relazione attività 2025.docx', 'relazione-attivita-2025'],
    ['___.docx', 'imported'],
  ])('%s → %s', (file, expected) => {
    expect(themeNameFromFileName(file)).toBe(expected);
  });
});
