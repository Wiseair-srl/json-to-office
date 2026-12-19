/**
 * `jto_docx_import`, as an agent meets it: a Word file goes in, and what comes
 * back is a handle the other tools already understand.
 *
 * The file is generated here rather than checked in, so the suite imports what
 * this build of the generator writes and cannot drift from it.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { execFile } from 'node:child_process';
import { promises as fsPromises } from 'node:fs';
import { promisify } from 'node:util';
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
    const filesBefore = await fs.readdir(outputDir, { recursive: true });
    const out = await call('jto_docx_import', args);
    expect(out.ok).toBe(false);
    // Nor does it leave anything in the output root.
    expect(await fs.readdir(outputDir, { recursive: true })).toEqual(
      filesBefore
    );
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

  it.skipIf(process.platform === 'win32')(
    'refuses a FIFO named like a Word file without waiting on it',
    async () => {
      const fifo = path.join(scratch, 'pipe.docx');
      await promisify(execFile)('mkfifo', [fifo]);
      // Nothing ever writes to it: a blocking open would hang right here.
      const out = await refused({ path: fifo });
      expect(codes(out)).toEqual([ERROR_CODES.IMPORT_UNREADABLE]);
      expect(out.diagnostics[0].message).toContain('not a file');
    },
    10_000
  );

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

  it('reads a file of exactly the cap, and lets the importer judge it', async () => {
    const file = path.join(scratch, 'at-the-cap.docx');
    await fs.writeFile(file, Buffer.alloc(MAX_IMPORT_BYTES));
    expect(codes(await refused({ path: file }))).toEqual(['E_IMPORT_NOT_DOCX']);
  });

  it('refuses a theme name no file can carry', async () => {
    const out = await refused({ path: reportPath, themeName: '../escape' });
    expect(codes(out)).toEqual([ERROR_CODES.IMPORT_THEME_NAME]);
  });

  it('writes nothing outside the output root, whatever was refused', async () => {
    const stray = (await fs.readdir(scratch)).filter(
      (entry) =>
        !entry.endsWith('.docx') &&
        !/\.(txt|docm|doc|json)$/.test(entry) &&
        !entry.startsWith('root-') &&
        !entry.startsWith('small-')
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

/**
 * What an import leaves on disk, when imports overlap or are refused.
 *
 * Each case stands up its own server on its own root, so what is on disk at
 * the end is exactly what the calls in that case put there.
 */
describe('files on disk', () => {
  async function connect(
    options: Parameters<typeof createToolDeps>[0] = {},
    sharedRoot?: string
  ): Promise<{
    root: string;
    import: (args: Record<string, unknown>) => Promise<any>;
    callTool: (name: string, args: Record<string, unknown>) => Promise<any>;
    close: () => Promise<void>;
  }> {
    const root = sharedRoot ?? (await fs.mkdtemp(path.join(scratch, 'root-')));
    const server = createServer(
      createToolDeps({
        outputRoot: createOutputRoot({ flagDir: root }),
        serverVersion: '9.9.9-test',
        ...options,
      })
    );
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    const local = new Client({ name: 'import-files', version: '1.0.0' });
    await Promise.all([
      server.connect(serverTransport),
      local.connect(clientTransport),
    ]);
    const callTool = async (name: string, args: Record<string, unknown>) =>
      ((await local.callTool({ name, arguments: args })) as any)
        .structuredContent;
    return {
      root,
      import: (args) => callTool('jto_docx_import', args),
      callTool,
      close: () => local.close(),
    };
  }

  it(
    'gives two imports running at once a theme and a media directory each',
    async () => {
      const session = await connect();
      try {
        const results = await Promise.all(
          Array.from({ length: 4 }, () => session.import({ path: reportPath }))
        );
        for (const out of results) {
          expect(out.ok, JSON.stringify(out.diagnostics)).toBe(true);
          // Each theme file is the one its own import wrote.
          const theme = JSON.parse(await fs.readFile(out.themePath, 'utf8'));
          expect(theme.name).toBe(out.themeName);
          expect(await fs.readdir(out.imagesDir)).toEqual(['image-001.png']);
        }
        expect(results.map((out) => out.themeName).sort()).toEqual([
          'quarterly-report',
          'quarterly-report-2',
          'quarterly-report-3',
          'quarterly-report-4',
        ]);
        expect(new Set(results.map((out) => out.imagesDir)).size).toBe(4);
      } finally {
        await session.close();
      }
    },
    TIMEOUT_MS
  );

  it(
    'keeps two servers on one directory apart',
    async () => {
      // Each server builds its own output root for the same place.
      const first = await connect();
      const second = await connect({}, first.root);
      try {
        const results = await Promise.all([
          first.import({ path: reportPath }),
          second.import({ path: reportPath, themeName: 'house' }),
          first.import({ path: reportPath, themeName: 'house' }),
          second.import({ path: reportPath }),
        ]);
        for (const out of results) {
          expect(out.ok, JSON.stringify(out.diagnostics)).toBe(true);
          const theme = JSON.parse(await fs.readFile(out.themePath, 'utf8'));
          expect(theme.name).toBe(out.themeName);
          expect(await fs.readdir(out.imagesDir)).toEqual(['image-001.png']);
        }
        expect(results.map((out) => out.themeName).sort()).toEqual([
          'house',
          'house',
          'quarterly-report',
          'quarterly-report-2',
        ]);
        expect(new Set(results.map((out) => out.imagesDir)).size).toBe(4);
      } finally {
        await first.close();
        await second.close();
      }
    },
    TIMEOUT_MS
  );

  it(
    "does not let one server's refusal take another server's theme",
    async () => {
      const { createMemoryWorkspaceStore } = await import(
        '../workspace/store.js'
      );
      // Server A writes its theme, then sits in `create` until released, and
      // is refused: the window in which B, left to run, would replace the
      // theme and then lose it to A's rollback.
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let entered: () => void = () => undefined;
      const inCreate = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const store = createMemoryWorkspaceStore({ maxDocumentBytes: 64 });
      const first = await connect({
        workspaces: () => ({
          ...store,
          available: true,
          create: async (input) => {
            entered();
            await gate;
            return store.create(input);
          },
        }),
      });
      const second = await connect({}, first.root);
      try {
        const refusedImport = first.import({
          path: reportPath,
          themeName: 'house',
        });
        await inCreate;
        const competing = second.import({
          path: reportPath,
          themeName: 'house',
          title: 'theirs',
        });
        // Time for B to run to the end, were nothing holding it back.
        await new Promise((resolve) => setTimeout(resolve, 300));
        release();

        const [refusedOut, competingOut] = await Promise.all([
          refusedImport,
          competing,
        ]);
        expect(codes(refusedOut)).toEqual([
          WORKSPACE_ERROR_CODES.DOCUMENT_TOO_LARGE,
        ]);
        expect(competingOut.ok, JSON.stringify(competingOut.diagnostics)).toBe(
          true
        );
        // B's theme is where B was told it is, and still what B wrote.
        const bytes = await fs.readFile(competingOut.themePath, 'utf8');
        expect(JSON.parse(bytes).name).toBe('house');
        const generated = await second.callTool('jto_generate', {
          format: 'docx',
          handle: competingOut.handle,
          themePath: competingOut.themePath,
        });
        expect(generated.ok, JSON.stringify(generated.diagnostics)).toBe(true);
      } finally {
        release();
        await first.close();
        await second.close();
      }
    },
    TIMEOUT_MS
  );

  it.each([
    { name: 'a named theme it had replaced', themeName: 'house' },
    { name: 'a derived theme it had claimed', themeName: undefined },
  ])(
    'leaves $name alone when something else has written the file since',
    async ({ themeName }) => {
      const { createMemoryWorkspaceStore } = await import(
        '../workspace/store.js'
      );
      const store = createMemoryWorkspaceStore({ maxDocumentBytes: 64 });
      const theirs = '{"name":"written-by-another-tool"}\n';
      let themeFile = '';
      const session = await connect({
        workspaces: () => ({
          ...store,
          available: true,
          // The import has written its theme by now and is about to be
          // refused: the moment another tool's write would land.
          create: async (input) => {
            await fs.writeFile(themeFile, theirs);
            return store.create(input);
          },
        }),
      });
      try {
        const name = themeName ?? 'quarterly-report';
        themeFile = path.join(session.root, `${name}.docx.theme.json`);
        if (themeName !== undefined) {
          await fs.writeFile(themeFile, '{"name":"house","old":true}\n');
        }
        const refused = await session.import({
          path: reportPath,
          ...(themeName !== undefined && { themeName }),
        });
        expect(codes(refused)).toEqual([
          WORKSPACE_ERROR_CODES.DOCUMENT_TOO_LARGE,
        ]);
        // Neither deleted nor overwritten with the theme saved earlier.
        expect(await fs.readFile(themeFile, 'utf8')).toBe(theirs);
      } finally {
        await session.close();
      }
    },
    TIMEOUT_MS
  );

  it(
    'says so when a replaced theme could not be put back',
    async () => {
      const { createMemoryWorkspaceStore } = await import(
        '../workspace/store.js'
      );
      const store = createMemoryWorkspaceStore({ maxDocumentBytes: 64 });
      const session = await connect({ workspaces: () => store });
      const theirs = path.join(session.root, 'house.docx.theme.json');
      await fs.writeFile(theirs, '{"name":"house"}\n');
      // The last step of putting the theme back is the one made to fail.
      const spy = vi
        .spyOn(fsPromises, 'chmod')
        .mockRejectedValue(new Error('read-only file system'));
      try {
        const refused = await session.import({
          path: reportPath,
          themeName: 'house',
        });
        expect(refused.ok).toBe(false);
        expect(codes(refused)).toEqual([
          WORKSPACE_ERROR_CODES.DOCUMENT_TOO_LARGE,
          ERROR_CODES.IMPORT_THEME_NOT_RESTORED,
        ]);
        const note = refused.diagnostics[1];
        expect(note.message).toContain('read-only file system');
        expect(note.context.themeName).toBe('house');
        expect(note.context.path).toContain('house.docx.theme.json');
        expect(note.suggestion).toContain('themeName');
      } finally {
        spy.mockRestore();
        await session.close();
      }
    },
    TIMEOUT_MS
  );

  it(
    "keeps an earlier workspace's pictures when a theme name is reused",
    async () => {
      const session = await connect();
      try {
        const first = await session.import({
          path: reportPath,
          themeName: 'house',
        });
        const second = await session.import({
          path: reportPath,
          themeName: 'house',
        });
        expect(second.ok).toBe(true);
        // The named theme is replaced, as documented; the pictures are not.
        expect(second.themePath).toBe(first.themePath);
        expect(second.imagesDir).not.toBe(first.imagesDir);
        expect(await fs.readdir(first.imagesDir)).toEqual(['image-001.png']);

        const generated = await session.callTool('jto_generate', {
          format: 'docx',
          handle: first.handle,
          themePath: first.themePath,
        });
        expect(generated.ok, JSON.stringify(generated.diagnostics)).toBe(true);
      } finally {
        await session.close();
      }
    },
    TIMEOUT_MS
  );

  it(
    'puts a replaced theme back, and keeps earlier pictures, when refused',
    async () => {
      const { createMemoryWorkspaceStore } = await import(
        '../workspace/store.js'
      );
      const store = createMemoryWorkspaceStore({ maxWorkspaces: 1 });
      const session = await connect({ workspaces: () => store });
      try {
        const first = await session.import({
          path: reportPath,
          themeName: 'house',
        });
        expect(first.ok).toBe(true);
        // Edited since the import, as a theme on disk is meant to be.
        const edited = '{"name":"house","edited":true}\n';
        await fs.writeFile(first.themePath, edited);
        const before = (await fs.readdir(session.root)).sort();

        for (const images of ['files', 'inline']) {
          const refused = await session.import({
            path: reportPath,
            themeName: 'house',
            images,
          });
          expect(refused.ok).toBe(false);
          expect(codes(refused)).toEqual([WORKSPACE_ERROR_CODES.LIMIT]);
          expect(await fs.readFile(first.themePath, 'utf8')).toBe(edited);
          expect(await fs.readdir(first.imagesDir)).toEqual(['image-001.png']);
          expect((await fs.readdir(session.root)).sort()).toEqual(before);
        }
      } finally {
        await session.close();
      }
    },
    TIMEOUT_MS
  );

  it(
    'leaves a named theme alone when refused before writing it',
    async () => {
      const session = await connect();
      try {
        const fake = path.join(scratch, 'not-word.docx');
        await fs.writeFile(fake, 'this is not a zip archive');

        // No theme of that name yet: the refusal must not have made one.
        const fresh = await session.import({ path: fake, themeName: 'house' });
        expect(codes(fresh)).toEqual(['E_IMPORT_NOT_DOCX']);
        expect(await fs.readdir(session.root)).toEqual([]);

        // A theme of that name filed by someone else: still theirs, untouched.
        const theirs = path.join(session.root, 'house.docx.theme.json');
        await fs.writeFile(theirs, '{"name":"house","theirs":true}\n');
        const refused = await session.import({
          path: fake,
          themeName: 'house',
        });
        expect(codes(refused)).toEqual(['E_IMPORT_NOT_DOCX']);
        expect(await fs.readFile(theirs, 'utf8')).toBe(
          '{"name":"house","theirs":true}\n'
        );
      } finally {
        await session.close();
      }
    },
    TIMEOUT_MS
  );

  it.skipIf(process.platform === 'win32')(
    'restores the mode of a theme it put back',
    async () => {
      const { createMemoryWorkspaceStore } = await import(
        '../workspace/store.js'
      );
      const store = createMemoryWorkspaceStore({ maxDocumentBytes: 64 });
      const session = await connect({ workspaces: () => store });
      try {
        const theirs = path.join(session.root, 'house.docx.theme.json');
        await fs.writeFile(theirs, '{"name":"house"}\n');
        await fs.chmod(theirs, 0o644);

        const refused = await session.import({
          path: reportPath,
          themeName: 'house',
        });
        expect(codes(refused)).toEqual([
          WORKSPACE_ERROR_CODES.DOCUMENT_TOO_LARGE,
        ]);
        expect(await fs.readFile(theirs, 'utf8')).toBe('{"name":"house"}\n');
        expect((await fs.stat(theirs)).mode & 0o777).toBe(0o644);
        expect(await fs.readdir(session.root)).toEqual([
          'house.docx.theme.json',
        ]);
      } finally {
        await session.close();
      }
    },
    TIMEOUT_MS
  );

  // Root reads through any mode, and Windows has no such mode to set.
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'does not replace a named theme it cannot read',
    async () => {
      const session = await connect();
      const theirs = path.join(session.root, 'house.docx.theme.json');
      try {
        await fs.writeFile(theirs, '{"name":"house"}\n');
        await fs.chmod(theirs, 0o000);

        const refused = await session.import({
          path: reportPath,
          themeName: 'house',
        });
        expect(refused.ok).toBe(false);
        expect(codes(refused)).toEqual([ERROR_CODES.IMPORT_UNREADABLE]);
        expect(refused.diagnostics[0].suggestion).toContain('themeName');
        expect(await fs.readdir(session.root)).toEqual([
          'house.docx.theme.json',
        ]);
      } finally {
        await fs.chmod(theirs, 0o600).catch(() => undefined);
        await session.close();
      }
    },
    TIMEOUT_MS
  );

  it(
    'takes back a claimed theme name when closing the claim fails',
    async () => {
      const session = await connect();
      // The claim is really made, and only then does closing it fail: the
      // one moment the file exists and nothing has recorded it yet.
      const open = fsPromises.open.bind(fsPromises);
      const spy = vi
        .spyOn(fsPromises, 'open')
        .mockImplementation(async (...args: Parameters<typeof open>) => {
          const handle = await open(...args);
          if (args[1] !== 'wx') return handle;
          await handle.close();
          return {
            close: async () => {
              throw new Error('close failed');
            },
          } as unknown as typeof handle;
        });
      try {
        const out = await session.import({ path: reportPath });
        expect(out.ok).toBe(false);
        expect(codes(out)).toEqual([ERROR_CODES.INTERNAL]);
        expect(await fs.readdir(session.root)).toEqual([]);
      } finally {
        spy.mockRestore();
      }
      try {
        // The name was given back, so the next import gets it unnumbered.
        const next = await session.import({ path: reportPath });
        expect(next.themeName).toBe('quarterly-report');
      } finally {
        await session.close();
      }
    },
    TIMEOUT_MS
  );

  it(
    'leaves nothing behind when a step throws',
    async () => {
      const { createMemoryWorkspaceStore } = await import(
        '../workspace/store.js'
      );
      const store = createMemoryWorkspaceStore();
      const session = await connect({
        workspaces: () => ({
          ...store,
          available: true,
          create: async () => {
            throw new Error('disk full');
          },
        }),
      });
      try {
        const out = await session.import({ path: reportPath });
        expect(out.ok).toBe(false);
        expect(codes(out)).toEqual([ERROR_CODES.INTERNAL]);
        expect(await fs.readdir(session.root)).toEqual([]);
      } finally {
        await session.close();
      }
    },
    TIMEOUT_MS
  );

  it(
    'leaves no empty media directory for a document without pictures',
    async () => {
      const session = await connect();
      try {
        const plain = path.join(scratch, 'plain.docx');
        await fs.writeFile(
          plain,
          await docxOf([{ name: 'paragraph', props: { text: 'No pictures.' } }])
        );
        const out = await session.import({ path: plain });
        expect(out.ok).toBe(true);
        expect(out.imagesDir).toBeUndefined();
        expect(await fs.readdir(session.root)).toEqual([
          'plain.docx.theme.json',
        ]);
      } finally {
        await session.close();
      }
    },
    TIMEOUT_MS
  );
});

/**
 * `jto_validate` stops reporting an unknown `props.theme` only when the theme
 * file is one the render will apply — which each format decides its own way.
 */
describe('a themePath the render would not apply', () => {
  const cases = [
    {
      format: 'docx',
      document: {
        name: 'docx',
        props: { theme: 'no-such-theme' },
        children: [{ name: 'paragraph', props: { text: 'Hello.' } }],
      },
    },
    {
      format: 'pptx',
      document: {
        name: 'pptx',
        props: { theme: 'no-such-theme', slideWidth: 13.333, slideHeight: 7.5 },
        children: [
          {
            name: 'slide',
            props: {},
            children: [{ name: 'text', props: { text: 'Hello.' } }],
          },
        ],
      },
    },
  ];

  it.each(cases)(
    'still reports the unknown theme of a $format document',
    async ({ format, document }) => {
      const empty = path.join(scratch, `empty-${format}.theme.json`);
      await fs.writeFile(empty, '{}');
      const validated = await call('jto_validate', {
        format,
        document,
        themePath: empty,
      });
      expect(codes(validated)).toContain(ERROR_CODES.UNKNOWN_THEME);
    },
    TIMEOUT_MS
  );
});
