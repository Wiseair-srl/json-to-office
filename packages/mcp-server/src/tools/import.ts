/**
 * `jto_docx_import` — an existing Word file in, a workspace out.
 *
 * The importer turns a `.docx` into authoring JSON, a theme derived from the
 * file's styles and a report of what it could not carry over exactly. This
 * tool is the way in for an agent: it reads the file, files the theme under
 * the output root, opens a workspace on the document and answers with the
 * handle. The document itself never comes back — a report of photographs is
 * megabytes of JSON, and the workspace tools exist so nobody has to move it.
 *
 * Two things here are decisions rather than plumbing.
 *
 * Pictures leave the document. The importer inlines every image as a data
 * URL, which is right for a library call and wrong for a workspace: a 12.6 MB
 * report of 132 photographs imports to 22.7 MB of JSON, over the 16 MiB a
 * workspace holds and a third of the connection's whole budget, and one
 * `jto_workspace_inspect` of a paragraph beside a picture would put the
 * picture through the model. So by default each raster image is written under
 * the output root and the document names it by path. `images: "inline"` keeps
 * the importer's own form for a caller that wants one self-contained JSON.
 *
 * `base64` is held to the inline artifact ceiling. It is the same payload
 * travelling the other way, with the same two limits: the stdio frame and the
 * context of whoever is holding the string. A file that large has a path.
 */

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

import type { McpServer } from '@modelcontextprotocol/server';

import { deliverArtifact } from '../lib/artifacts.js';
import {
  loadDocxImporter,
  type DocxImportFinding,
  type DocxImportResult,
} from '../lib/core.js';
import type { ToolDeps } from '../lib/deps.js';
import {
  DEFAULT_MAX_DIAGNOSTICS,
  MAX_DIAGNOSTICS_LIMIT,
} from '../lib/diagnostic-budget.js';
import {
  ERROR_CODES,
  failure,
  guarded,
  toolResult,
  type Diagnostic,
  type Failure,
} from '../lib/errors.js';
import { MAX_IMPORT_BYTES_ENV } from '../lib/import-limits.js';
import { S, outputSchema, renderOptionProperties } from '../lib/schema.js';

import { workspaceSchema } from './workspace.js';

/** A theme name the playground's import route accepts, and so this one too. */
const THEME_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,79}$/;

/** What an import with no file name to go by is called. */
const FALLBACK_NAME = 'imported';

interface ImportArgs {
  path?: string;
  base64?: string;
  themeName?: string;
  title?: string;
  baseDir?: string;
  images?: 'files' | 'inline';
  maxFindings?: number;
}

/**
 * A theme name from a file name: the playground's `themeNameFromDocumentName`,
 * so the same Word file is filed under the same name wherever it is imported.
 */
export function themeNameFromFileName(fileName: string): string {
  const name = fileName
    .replace(/\.docx$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
    .replace(/-+$/g, '');
  return name || FALLBACK_NAME;
}

const themeFileName = (themeName: string): string =>
  `${themeName}.docx.theme.json`;

const mediaDirName = (themeName: string): string => `${themeName}.docx.media`;

/** Decoded size of a base64 string, from its length alone. */
function decodedLength(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

type ReadSource = { ok: true; bytes: Uint8Array; fileName?: string } | Failure;

const tooLarge = (bytes: number, limit: number, suggestion: string): Failure =>
  failure(
    'E_IMPORT_TOO_LARGE',
    `The file is ${bytes} bytes; this server imports at most ${limit}.`,
    { suggestion, context: { bytes, maxBytes: limit } }
  );

/** The bytes named by `path`, refused before they are read when too many. */
async function readPath(
  args: ImportArgs,
  maxBytes: number
): Promise<ReadSource> {
  const given = args.path as string;
  if (!/\.docx$/i.test(given)) {
    return failure(
      ERROR_CODES.IMPORT_EXTENSION,
      `Only .docx files are imported, not "${path.basename(given)}".`,
      {
        suggestion:
          'Save the file as a Word document (.docx) first. Macro-enabled (.docm), template (.dotx) and legacy (.doc) files are not imported.',
        context: { path: given },
      }
    );
  }
  const root =
    args.baseDir === undefined ? process.cwd() : path.resolve(args.baseDir);
  const resolved = path.resolve(root, given);
  const unreadable = (reason: string): Failure =>
    failure(
      ERROR_CODES.IMPORT_UNREADABLE,
      `Cannot read "${resolved}": ${reason}.`,
      {
        suggestion:
          'Pass a path that exists on the machine this server runs on — absolute, or relative to `baseDir`. A client that cannot share a path sends the bytes as `base64`.',
        context: { path: resolved },
      }
    );

  let size: number;
  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) return unreadable('it is not a file');
    size = stat.size;
  } catch (error) {
    return unreadable(
      (error as NodeJS.ErrnoException).code === 'ENOENT'
        ? 'no such file'
        : (error as Error).message
    );
  }
  if (size > maxBytes) {
    return tooLarge(
      size,
      maxBytes,
      `Reduce the file, or raise the cap with ${MAX_IMPORT_BYTES_ENV} on the server.`
    );
  }
  try {
    return {
      ok: true,
      bytes: new Uint8Array(await fs.readFile(resolved)),
      fileName: path.basename(resolved),
    };
  } catch (error) {
    return unreadable((error as Error).message);
  }
}

/** The bytes carried in `base64`, refused before they are decoded when too many. */
function readBase64(args: ImportArgs, maxBytes: number): ReadSource {
  // A data URL is what a browser hands over; the prefix carries nothing.
  const text = (args.base64 as string)
    .replace(/^data:[^,]*,/, '')
    .replace(/\s+/g, '');
  const bytes = decodedLength(text);
  if (bytes > maxBytes) {
    return tooLarge(
      bytes,
      maxBytes,
      'Pass the file as `path` instead: `base64` is for small files from clients that cannot share one.'
    );
  }
  if (text === '' || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) {
    return failure(
      ERROR_CODES.IMPORT_UNREADABLE,
      '`base64` is not base64-encoded data.',
      {
        suggestion:
          'Send the bytes of the .docx in standard base64, or pass the file as `path`.',
      }
    );
  }
  return { ok: true, bytes: new Uint8Array(Buffer.from(text, 'base64')) };
}

const IMPORT_SUGGESTIONS: Record<string, string> = {
  E_IMPORT_NOT_DOCX:
    'The bytes are not a Word package. Check that the file opens in Word and was saved as .docx.',
  E_IMPORT_TOO_LARGE: `Reduce the file, or raise the cap with ${MAX_IMPORT_BYTES_ENV} on the server.`,
  E_IMPORT_COMPRESSION_RATIO:
    'The archive inflates far beyond what Office produces and is refused as unsafe. Re-save the document from Word.',
  E_IMPORT_MACRO_ENABLED:
    'Save the document without macros, as a plain .docx, and import that.',
  E_IMPORT_MALFORMED:
    'Open the file in Word, let it repair the document, save it and import the saved copy.',
};

/**
 * A refusal by the importer, in this server's vocabulary.
 *
 * Matched on the code and not on `instanceof`: the class crosses a dynamic
 * import, where identity is not something to rely on.
 */
function importRefusal(error: unknown): Failure | undefined {
  const code = (error as { code?: unknown } | undefined)?.code;
  if (typeof code !== 'string' || !code.startsWith('E_IMPORT_')) {
    return undefined;
  }
  const suggestion = IMPORT_SUGGESTIONS[code];
  return failure(code, (error as Error).message, {
    ...(suggestion !== undefined && { suggestion }),
  });
}

/** Raster types the DOCX image loader names by extension. */
const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
};

const DATA_URL = /^data:([a-z0-9.+/-]+);base64,/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Every `image` node that carries its picture inline, wherever it sits. */
function inlineImages(
  node: unknown,
  out: Record<string, unknown>[] = []
): Record<string, unknown>[] {
  if (Array.isArray(node)) {
    for (const child of node) inlineImages(child, out);
    return out;
  }
  if (!isRecord(node)) return out;
  if (
    node.name === 'image' &&
    isRecord(node.props) &&
    typeof node.props.base64 === 'string'
  ) {
    out.push(node.props);
  }
  for (const value of Object.values(node)) inlineImages(value, out);
  return out;
}

interface ImageStats {
  /** Images in the document, inline or not. */
  count: number;
  /** Files written; fewer than `count` when a picture repeats. */
  files: number;
  bytes: number;
  dir?: string;
}

/**
 * Move each inline raster image to a file under the output root.
 *
 * The document is edited in place: `base64` becomes `path`, absolute, so the
 * workspace renders with no `baseDir` to remember. A picture used twice is
 * written once. A type the loader does not name by extension stays inline.
 */
async function externalizeImages(
  document: unknown,
  themeName: string,
  deps: ToolDeps
): Promise<{ ok: true; stats: ImageStats } | Failure> {
  const sources = inlineImages(document);
  const stats: ImageStats = { count: sources.length, files: 0, bytes: 0 };
  const written = new Map<string, string>();
  const dir = mediaDirName(themeName);

  for (const props of sources) {
    const dataUrl = props.base64 as string;
    const extension = IMAGE_EXTENSIONS[DATA_URL.exec(dataUrl)?.[1] ?? ''];
    if (extension === undefined) continue;

    const buffer = Buffer.from(
      dataUrl.slice(dataUrl.indexOf(',') + 1),
      'base64'
    );
    const digest = createHash('sha256').update(buffer).digest('hex');
    let file = written.get(digest);
    if (file === undefined) {
      const index = String(written.size + 1).padStart(3, '0');
      const delivered = await deliverArtifact(buffer, {
        filename: `${dir}/image-${index}.${extension}`,
        mimeType: `image/${extension}`,
        outputRoot: deps.outputRoot,
      });
      if (!delivered.ok) return delivered;
      if (delivered.artifact.mode !== 'path') continue;
      file = delivered.artifact.path;
      written.set(digest, file);
      stats.files += 1;
      stats.bytes += buffer.byteLength;
      stats.dir ??= path.dirname(file);
    }
    delete props.base64;
    props.path = file;
  }
  return { ok: true, stats };
}

/** `base` when no theme is filed under it, else the first free `base-2`, … */
async function freeThemeName(base: string, deps: ToolDeps): Promise<string> {
  const root = await deps.outputRoot.ensure();
  for (let n = 1; ; n += 1) {
    const candidate = n === 1 ? base : `${base.slice(0, 72)}-${n}`;
    try {
      await fs.access(path.join(root, themeFileName(candidate)));
    } catch {
      return candidate;
    }
  }
}

/** What the import left on disk, removed when no workspace came of it. */
async function discard(files: readonly string[]): Promise<void> {
  for (const file of files) {
    await fs.rm(file, { recursive: true, force: true }).catch(() => undefined);
  }
}

function cappedReport(
  report: DocxImportResult['report'],
  limit: number
): {
  summary: DocxImportResult['report']['summary'];
  constructs: DocxImportResult['report']['constructs'];
  findings: DocxImportFinding[];
  findingsTotal: number;
  findingsOmitted: number;
} {
  const findings = report.findings.slice(0, limit);
  return {
    summary: report.summary,
    constructs: report.constructs,
    findings,
    findingsTotal: report.findings.length,
    findingsOmitted: report.findings.length - findings.length,
  };
}

const outcomeSchema = {
  type: 'string' as const,
  enum: ['approximate', 'rasterize', 'drop'],
  description:
    '`approximate`: the nearest construct that exists, still editable. `rasterize`: the picture the file already carried. `drop`: missing from the document.',
};

const reportSchema = {
  type: 'object' as const,
  description:
    'What the import could not carry over exactly. Fidelity is measured per document, not promised.',
  properties: {
    summary: {
      type: 'object' as const,
      description: 'Findings by outcome. Always complete.',
      properties: {
        approximate: { type: 'integer' as const },
        rasterize: { type: 'integer' as const },
        drop: { type: 'integer' as const },
      },
      required: ['approximate', 'rasterize', 'drop'],
      additionalProperties: false,
    },
    constructs: {
      type: 'array' as const,
      description:
        'The same findings grouped by construct, most frequent first. Always complete.',
      items: {
        type: 'object' as const,
        properties: {
          construct: { type: 'string' as const },
          label: { type: 'string' as const },
          outcome: outcomeSchema,
          count: { type: 'integer' as const },
        },
        required: ['construct', 'label', 'outcome', 'count'],
        additionalProperties: false,
      },
    },
    findings: {
      type: 'array' as const,
      description:
        'One entry per occurrence, capped by `maxFindings`. `where` is a JSON Pointer into the document, or a part of the source file.',
      items: {
        type: 'object' as const,
        properties: {
          construct: { type: 'string' as const },
          outcome: outcomeSchema,
          label: { type: 'string' as const },
          where: { type: 'string' as const },
          detail: { type: 'string' as const },
        },
        required: ['construct', 'outcome', 'label', 'where'],
        additionalProperties: true,
      },
    },
    findingsTotal: { type: 'integer' as const },
    findingsOmitted: {
      type: 'integer' as const,
      description: 'Findings past the cap; `constructs` still counts them.',
    },
  },
  required: [
    'summary',
    'constructs',
    'findings',
    'findingsTotal',
    'findingsOmitted',
  ],
  additionalProperties: false,
};

const statsSchema = {
  type: 'object' as const,
  properties: {
    bytesIn: { type: 'integer' as const, description: 'Size of the .docx.' },
    documentBytes: {
      type: 'integer' as const,
      description: 'Size of the document JSON the workspace holds.',
    },
    images: {
      type: 'integer' as const,
      description: 'Images in the document.',
    },
    imageFiles: {
      type: 'integer' as const,
      description:
        'Image files written under the output root; fewer than `images` when a picture repeats.',
    },
    imageBytes: { type: 'integer' as const },
  },
  required: ['bytesIn', 'documentBytes', 'images'],
  additionalProperties: false,
};

export function register(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'jto_docx_import',
    {
      title: 'Import a Word file into a workspace',
      description:
        'Start from an existing .docx: import it as authoring JSON and open a workspace on it. Returns the workspace `handle`, the path of a theme derived from the file\'s styles, and a report of every construct that was approximated, replaced by a picture or dropped. The document itself is not returned — read it with jto_workspace_inspect and edit it with jto_workspace_patch. The document names the derived theme, which is not a built-in: pass the returned `themePath` to jto_validate, jto_preview and jto_generate so it resolves. DOCX only. Give exactly one of `path` (a file on the server\'s machine, the normal way in) or `base64` (small files only, up to jto_info.import.maxBase64Bytes). Images are written under the output root and named by path unless `images: "inline"`.',
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
      inputSchema: S<ImportArgs>({
        type: 'object',
        properties: {
          path: {
            type: 'string',
            minLength: 1,
            description:
              'Path of the .docx on the machine this server runs on, resolved against `baseDir` (or the server working directory). Mutually exclusive with `base64`. Files over jto_info.import.maxFileBytes are refused.',
          },
          base64: {
            type: 'string',
            minLength: 1,
            description:
              'The bytes of the .docx, base64-encoded, for a client that cannot share a path. Mutually exclusive with `path`. Refused above jto_info.import.maxBase64Bytes.',
          },
          themeName: {
            type: 'string',
            description:
              "Name of the derived theme and of the document's `props.theme`: lowercase letters, digits, `-` or `_`, at most 80 characters. Omit to derive it from the file name (`imported` for `base64`), with a numeric suffix when a theme of that name is already filed; a name you give replaces the theme filed under it.",
          },
          title: {
            type: 'string',
            description: 'Workspace title. Defaults to the file name.',
          },
          baseDir: {
            ...renderOptionProperties.baseDir,
            description: 'Directory a relative `path` resolves against.',
          },
          images: {
            type: 'string',
            enum: ['files', 'inline'],
            description:
              '`files` (default) writes each raster image under the output root and names it by absolute path, which keeps the workspace small and its pictures out of jto_workspace_inspect. `inline` keeps every image in the JSON as a data URL: self-contained, and refused with E_DOCUMENT_TOO_LARGE when the result is over the workspace limit.',
          },
          maxFindings: {
            type: 'integer',
            minimum: 0,
            maximum: MAX_DIAGNOSTICS_LIMIT,
            description: `Cap on \`report.findings\` (default ${DEFAULT_MAX_DIAGNOSTICS}). \`report.summary\` and \`report.constructs\` are always complete.`,
          },
        },
        additionalProperties: false,
      }),
      outputSchema: S(
        outputSchema({
          handle: {
            type: 'string',
            description:
              'The open workspace, for every tool that takes `handle`.',
          },
          revision: { type: 'integer' },
          workspace: workspaceSchema,
          themeName: {
            type: 'string',
            description:
              "The derived theme's name; the document's `props.theme`.",
          },
          themePath: {
            type: 'string',
            description:
              'Absolute path of the derived theme under the output root. Pass it as `themePath` to jto_validate, jto_preview and jto_generate.',
          },
          imagesDir: {
            type: 'string',
            description:
              'Directory the images were written to, when `images` is `files` and the document has any.',
          },
          report: reportSchema,
          stats: statsSchema,
          next: { type: 'string', description: 'What to do with the result.' },
        })
      ),
    },
    async (args) =>
      toolResult(
        await guarded(async () => {
          const hasPath = typeof args.path === 'string' && args.path !== '';
          const hasBase64 =
            typeof args.base64 === 'string' && args.base64 !== '';
          if (hasPath && hasBase64) {
            return failure(
              ERROR_CODES.IMPORT_SOURCE_AMBIGUOUS,
              'Both `path` and `base64` were supplied.',
              { suggestion: 'Supply exactly one: `path` when you have one.' }
            );
          }
          if (!hasPath && !hasBase64) {
            return failure(
              ERROR_CODES.IMPORT_SOURCE_MISSING,
              'Neither `path` nor `base64` was supplied.',
              {
                suggestion:
                  'Pass `path`, the .docx on the machine this server runs on, or `base64`, its bytes, for a small file.',
              }
            );
          }
          if (
            args.themeName !== undefined &&
            !THEME_NAME_PATTERN.test(args.themeName)
          ) {
            return failure(
              ERROR_CODES.IMPORT_THEME_NAME,
              `"${args.themeName}" cannot name a theme.`,
              {
                suggestion:
                  'Use lowercase letters, digits, "-" or "_", at most 80 characters, starting with a letter or digit — or omit `themeName` to derive it from the file name.',
                context: { themeName: args.themeName },
              }
            );
          }

          const store = deps.workspaces();
          if (!store.available) {
            // Asked before the file is read: an import with nowhere to put the
            // document would do all the work and then have to throw it away.
            const refused = await store.create({
              format: 'docx',
              document: {},
            });
            if (!refused.ok) return refused;
          }

          const source = hasPath
            ? await readPath(args, deps.maxImportBytes)
            : readBase64(
                args,
                Math.min(deps.maxInlineArtifactBytes, deps.maxImportBytes)
              );
          if (!source.ok) return source;

          const importDocx = await loadDocxImporter();
          if (!importDocx) {
            return failure(
              ERROR_CODES.DEPENDENCY_MISSING,
              'The DOCX core on this host has no importer.',
              { suggestion: 'Update @json-to-office/core-docx.' }
            );
          }

          const themeName =
            args.themeName ??
            (await freeThemeName(
              source.fileName === undefined
                ? FALLBACK_NAME
                : themeNameFromFileName(source.fileName),
              deps
            ));

          let imported: DocxImportResult;
          try {
            imported = await importDocx(source.bytes, {
              themeName,
              limits: { maxArchiveBytes: deps.maxImportBytes },
            });
          } catch (error) {
            const refusal = importRefusal(error);
            if (refusal) return refusal;
            throw error;
          }

          const written: string[] = [];
          let images: ImageStats;
          if (args.images === 'inline') {
            images = {
              count: inlineImages(imported.document).length,
              files: 0,
              bytes: 0,
            };
          } else {
            // A re-import under the same name starts from an empty directory,
            // so a picture the new file no longer has does not linger.
            const stale = await deps.outputRoot.resolveOutputPath(
              mediaDirName(themeName)
            );
            if (!stale.ok) return stale;
            await discard([stale.path]);
            const moved = await externalizeImages(
              imported.document,
              themeName,
              deps
            );
            if (!moved.ok) {
              await discard([stale.path]);
              return moved;
            }
            images = moved.stats;
            if (images.dir !== undefined) written.push(images.dir);
          }

          const theme = await deliverArtifact(
            Buffer.from(`${JSON.stringify(imported.theme, null, 2)}\n`),
            {
              filename: themeFileName(themeName),
              mimeType: 'application/json',
              outputRoot: deps.outputRoot,
            }
          );
          if (!theme.ok || theme.artifact.mode !== 'path') {
            await discard(written);
            return theme.ok
              ? failure(ERROR_CODES.INTERNAL, 'The theme was not written.')
              : theme;
          }
          written.push(theme.artifact.path);

          const title =
            args.title ?? source.fileName ?? `${FALLBACK_NAME}.docx`;
          const created = await store.create({
            format: 'docx',
            document: imported.document,
            title,
          });
          if (!created.ok) {
            await discard(written);
            return created;
          }

          const diagnostics: Diagnostic[] = [...(created.warnings ?? [])];
          const { record } = created;
          return {
            ok: true,
            diagnostics,
            handle: record.handle,
            revision: record.revision,
            workspace: record,
            themeName,
            themePath: theme.artifact.path,
            ...(images.dir !== undefined && { imagesDir: images.dir }),
            report: cappedReport(
              imported.report,
              args.maxFindings ?? DEFAULT_MAX_DIAGNOSTICS
            ),
            stats: {
              bytesIn: source.bytes.byteLength,
              documentBytes: record.bytes,
              images: images.count,
              ...(images.files > 0 && {
                imageFiles: images.files,
                imageBytes: images.bytes,
              }),
            },
            next: `Pass themePath "${theme.artifact.path}" to jto_validate, jto_preview and jto_generate with this handle, so the derived theme "${themeName}" resolves. Read report.constructs before editing: it lists what the import approximated, rasterized or dropped.`,
          };
        })
      )
  );
}
