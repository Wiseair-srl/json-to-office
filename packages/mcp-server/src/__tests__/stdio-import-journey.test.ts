/**
 * Starting from a Word file, end to end over stdio.
 *
 * The in-process suite shows the tool is right; this one shows the journey an
 * agent actually makes survives the real server: import a `.docx`, change one
 * paragraph by pointer, and generate — with the document itself never crossing
 * the wire in either direction.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';

import { getAdapter } from '../lib/adapters.js';
import {
  makeScratch,
  parentDirOf,
  RawStdioServer,
  realRoot,
  ZIP_MAGIC,
  type JsonRpcMessage,
} from './fixtures/stdio-harness.js';

const CONNECT_TIMEOUT_MS = 120_000;
const JOURNEY_TIMEOUT_MS = 180_000;

const PARAGRAPHS = 400;
const ORIGINAL = 'Paragraph 7: the sentence the review asked to change.';
const REVISED = 'Paragraph 7: the sentence as the review wanted it.';

let server: RawStdioServer;
let outputRoot: string;
let sourceDir: string;
let sourcePath: string;
let sourceBytes: number;

function structured(message: JsonRpcMessage): Record<string, any> {
  expect(
    message.error,
    `unexpected JSON-RPC error: ${JSON.stringify(message.error)}`
  ).toBeUndefined();
  expect(message.result?.isError).toBeFalsy();
  return message.result?.structuredContent as Record<string, any>;
}

/** Bytes the last frame in a direction occupied on the wire. */
const lastSentBytes = (): number =>
  server.sent[server.sent.length - 1].length + 1;

/** The pointer of the first node whose `props.text` is exactly `text`. */
function pointerOfText(
  node: unknown,
  text: string,
  pointer = ''
): string | undefined {
  if (Array.isArray(node)) {
    for (const [index, child] of node.entries()) {
      const found = pointerOfText(child, text, `${pointer}/${index}`);
      if (found) return found;
    }
    return undefined;
  }
  if (typeof node !== 'object' || node === null) return undefined;
  const record = node as Record<string, unknown>;
  const props = record.props as Record<string, unknown> | undefined;
  if (props?.text === text) return `${pointer}/props/text`;
  for (const [key, value] of Object.entries(record)) {
    const found = pointerOfText(value, text, `${pointer}/${key}`);
    if (found) return found;
  }
  return undefined;
}

beforeAll(async () => {
  outputRoot = await makeScratch('jto-mcp-import-out');
  sourceDir = await makeScratch('jto-mcp-import-src');

  const generator = await getAdapter('docx').createGenerator([], {});
  const bytes = await generator.generateBuffer({
    name: 'docx',
    props: { theme: 'minimal' },
    children: [
      {
        name: 'section',
        children: [
          { name: 'heading', props: { text: 'Field report', level: 1 } },
          ...Array.from({ length: PARAGRAPHS }, (_, index) => ({
            name: 'paragraph',
            props: {
              text:
                index === 7
                  ? ORIGINAL
                  : `Paragraph ${index}: enough words here to weigh something on the wire.`,
            },
          })),
        ],
      },
    ],
  });
  sourcePath = path.join(sourceDir, 'Field Report.docx');
  await fs.writeFile(sourcePath, bytes);
  sourceBytes = bytes.byteLength;

  server = await RawStdioServer.start(outputRoot);
  await server.openLegacy();
}, CONNECT_TIMEOUT_MS);

afterAll(async () => {
  await server?.close();
  for (const dir of [outputRoot, sourceDir]) {
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('import a Word file, patch a paragraph, generate', () => {
  let handle: string;
  let themePath: string;
  let documentBytes: number;
  let pointer: string;

  it(
    'lists the tool on a real connection',
    async () => {
      const listed = await server.call('tools/list', {});
      const names = (listed.result?.tools as { name: string }[]).map(
        (tool) => tool.name
      );
      expect(names).toContain('jto_docx_import');
    },
    JOURNEY_TIMEOUT_MS
  );

  it(
    'imports by path and answers with a handle, not with the document',
    async () => {
      const message = await server.callTool('jto_docx_import', {
        path: sourcePath,
      });
      const imported = structured(message);

      expect(imported.ok, JSON.stringify(imported.diagnostics)).toBe(true);
      expect(imported.revision).toBe(1);
      expect(imported.themeName).toBe('field-report');
      expect(imported.stats.bytesIn).toBe(sourceBytes);
      handle = imported.handle;
      themePath = imported.themePath;
      documentBytes = imported.stats.documentBytes;

      // Neither direction carried the document: the request named a path, and
      // the answer is a fraction of the JSON the workspace now holds.
      expect(lastSentBytes()).toBeLessThan(1_000);
      expect(documentBytes).toBeGreaterThan(20_000);
      expect(JSON.stringify(message).length).toBeLessThan(documentBytes / 2);

      // The theme landed in the output root, where every artifact does.
      expect(await parentDirOf(themePath)).toBe(await realRoot(outputRoot));
      expect(JSON.parse(await fs.readFile(themePath, 'utf8')).name).toBe(
        'field-report'
      );
    },
    JOURNEY_TIMEOUT_MS
  );

  it(
    'finds the paragraph and patches it by pointer',
    async () => {
      const inspected = structured(
        await server.callTool('jto_workspace_inspect', { handle })
      );
      expect(inspected.ok).toBe(true);
      const found = pointerOfText(inspected.document, ORIGINAL);
      expect(found, 'the imported document lost the paragraph').toBeDefined();
      pointer = found as string;

      const patched = structured(
        await server.callTool('jto_workspace_patch', {
          handle,
          baseRevision: 1,
          operations: [
            { op: 'test', path: pointer, value: ORIGINAL },
            { op: 'replace', path: pointer, value: REVISED },
          ],
        })
      );
      expect(patched.ok, JSON.stringify(patched.diagnostics)).toBe(true);
      expect(patched.workspace.revision).toBe(2);
      // The edit is the size of the edit.
      expect(lastSentBytes()).toBeLessThan(1_000);
    },
    JOURNEY_TIMEOUT_MS
  );

  it(
    'validates and generates on the derived theme',
    async () => {
      const validated = structured(
        await server.callTool('jto_validate', {
          format: 'docx',
          handle,
          themePath,
        })
      );
      expect(validated.ok, JSON.stringify(validated.diagnostics)).toBe(true);
      expect(
        validated.diagnostics.map((entry: { code: string }) => entry.code)
      ).not.toContain('W_UNKNOWN_THEME');

      const generated = structured(
        await server.callTool('jto_generate', {
          format: 'docx',
          handle,
          themePath,
          filename: 'field-report.docx',
        })
      );
      expect(generated.ok, JSON.stringify(generated.diagnostics)).toBe(true);
      expect(generated.source).toEqual({
        origin: 'workspace',
        handle,
        revision: 2,
      });
      expect(
        generated.diagnostics.map((entry: { code: string }) => entry.code)
      ).not.toContain('W_UNKNOWN_THEME');

      const bytes = await fs.readFile(generated.artifact.path);
      expect(bytes.subarray(0, 4).equals(ZIP_MAGIC)).toBe(true);
    },
    JOURNEY_TIMEOUT_MS
  );

  it(
    'wrote the revised sentence, which a second import reads back',
    async () => {
      const again = structured(
        await server.callTool('jto_docx_import', {
          path: 'field-report.docx',
          baseDir: outputRoot,
          themeName: 'field-report-check',
        })
      );
      expect(again.ok, JSON.stringify(again.diagnostics)).toBe(true);
      const inspected = structured(
        await server.callTool('jto_workspace_inspect', {
          handle: again.handle,
        })
      );
      const json = JSON.stringify(inspected.document);
      expect(json).toContain(REVISED);
      expect(json).not.toContain(ORIGINAL);
    },
    JOURNEY_TIMEOUT_MS
  );
});
