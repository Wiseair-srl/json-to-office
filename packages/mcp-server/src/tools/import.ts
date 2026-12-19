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
  diagnostic,
  failure,
  failureFrom,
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

/** How much of the file one read asks for. */
const READ_CHUNK_BYTES = 1024 * 1024;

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

  const oversized = (bytes: number): Failure =>
    tooLarge(
      bytes,
      maxBytes,
      `Reduce the file, or raise the cap with ${MAX_IMPORT_BYTES_ENV} on the server.`
    );

  // One handle for the size and the bytes, and a read that stops one byte
  // past the cap: a file that grows between the two is refused at the cap
  // rather than read to wherever it has got to.
  let handle: Awaited<ReturnType<typeof fs.open>>;
  try {
    // Non-blocking, so opening a FIFO that happens to be named `*.docx`
    // returns at once and is refused below as "not a file", instead of
    // holding a threadpool thread until a writer turns up. The flag does not
    // exist on Windows, and changes nothing for a regular file.
    handle = await fs.open(
      resolved,
      fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0)
    );
  } catch (error) {
    return unreadable(
      (error as NodeJS.ErrnoException).code === 'ENOENT'
        ? 'no such file'
        : (error as Error).message
    );
  }
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) return unreadable('it is not a file');
    if (stat.size > maxBytes) return oversized(stat.size);

    const chunks: Buffer[] = [];
    let total = 0;
    for (;;) {
      const chunk = Buffer.allocUnsafe(
        Math.min(READ_CHUNK_BYTES, maxBytes + 1 - total)
      );
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
      if (bytesRead === 0) break;
      chunks.push(chunk.subarray(0, bytesRead));
      total += bytesRead;
      if (total > maxBytes) return oversized(total);
    }
    return {
      ok: true,
      bytes: new Uint8Array(Buffer.concat(chunks, total)),
      fileName: path.basename(resolved),
    };
  } catch (error) {
    return unreadable((error as Error).message);
  } finally {
    await handle.close().catch(() => undefined);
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
 * Move each inline raster image to a file in `dir`, under the output root.
 *
 * The document is edited in place: `base64` becomes `path`, absolute, so the
 * workspace renders with no `baseDir` to remember. A picture used twice is
 * written once. A type the loader does not name by extension stays inline.
 */
async function externalizeImages(
  document: unknown,
  dir: string,
  deps: ToolDeps
): Promise<{ ok: true; stats: ImageStats } | Failure> {
  const sources = inlineImages(document);
  const stats: ImageStats = { count: sources.length, files: 0, bytes: 0 };
  const written = new Map<string, string>();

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

/**
 * What one import has put on disk, so a refusal can take exactly that back.
 *
 * An import writes before it knows whether a workspace will come of it, and
 * two imports can run at once on one connection. So every name is claimed by
 * creating it — exclusively, which is the one check another import cannot
 * pass at the same moment — and everything claimed is recorded here before
 * the next step can fail. `rollback` removes what this import created and puts
 * back the one thing it may have replaced: a theme the caller named. It
 * touches nothing else — a theme file this import neither claimed nor wrote
 * is somebody else's, however the import ended.
 */
interface Staging {
  themeName: string;
  themePath: string;
  /** This import created the theme file, empty, to hold a derived name. */
  themeClaimed: boolean;
  /** This import has started writing the theme, so the file is its doing. */
  themeWritten: boolean;
  /**
   * What this import last put in the theme file: nothing after a claim, the
   * theme once written. Rollback acts on the file only while it still holds
   * this, so a write by anything else in the meantime is left standing.
   */
  ownTheme: Buffer;
  /** The theme a caller-given name replaces, as it was before this import. */
  previousTheme?: { bytes: Buffer; mode: number };
  /** The media directory this import created, relative to the output root. */
  mediaDirName?: string;
  mediaDir?: string;
  /** Take the files back; answers with what could not be put right. */
  rollback(): Promise<Diagnostic[]>;
}

const errorCode = (error: unknown): string | undefined =>
  (error as NodeJS.ErrnoException | undefined)?.code;

const isExisting = (error: unknown): boolean => errorCode(error) === 'EEXIST';

/**
 * One import at a time per output root.
 *
 * Claiming names exclusively keeps two imports apart, but a theme the caller
 * named is replaced rather than claimed, and a replacement that overlaps
 * another import's write of the same file has no good ending. Imports are
 * short and an agent rarely starts two, so they simply take turns: from the
 * first file touched to the workspace opened or the files taken back.
 */
const importQueues = new Map<string, Promise<unknown>>();

/**
 * Keyed by the directory, not by the `OutputRoot` that names it: two servers
 * in one process may each hold their own root for the same place, and it is
 * the place they would collide in. Separate processes sharing a directory are
 * not covered; the exclusive claims still are.
 */
async function inTurn<T>(
  outputRoot: ToolDeps['outputRoot'],
  run: () => Promise<T>
): Promise<T> {
  const key = await outputRoot.ensure();
  const turn = (importQueues.get(key) ?? Promise.resolve()).then(run, run);
  const settled = turn.catch(() => undefined);
  importQueues.set(key, settled);
  void settled.then(() => {
    // The last import through leaves no entry behind for its directory.
    if (importQueues.get(key) === settled) importQueues.delete(key);
  });
  return turn;
}

/** `base`, then `base-2`, `base-3`, … cut so the suffix always fits. */
const numbered = (base: string, n: number): string =>
  n === 1 ? base : `${base.slice(0, 72)}-${n}`;

/**
 * A replaced theme that could not be put back.
 *
 * Said out loud, beside the refusal that caused the rollback: an earlier
 * workspace renders with this file, and it may now hold another document's
 * theme with nothing else in the answer to show for it.
 */
function notRestored(staging: Staging, cause: unknown): Diagnostic {
  const reason =
    cause instanceof Error
      ? cause.message
      : (cause as Failure | undefined)?.diagnostics[0]?.message;
  return diagnostic(
    ERROR_CODES.IMPORT_THEME_NOT_RESTORED,
    `The theme "${staging.themeName}" was replaced by this import and could not be put back${
      reason ? `: ${reason}` : '.'
    }`,
    {
      suggestion:
        'The file may now hold the theme of the document that was refused. Import the earlier document again under this `themeName` to restore it, and use another `themeName` for this one.',
      context: { themeName: staging.themeName, path: staging.themePath },
    }
  );
}

/**
 * Settle the theme's name and claim its file.
 *
 * A name derived from the file is claimed by creating an empty theme file
 * exclusively, moving to the next number while one exists: two imports of the
 * same document cannot both be handed `report`. A name the caller gave is
 * theirs to replace, so nothing is claimed and the file's current bytes are
 * kept in case the import is refused.
 */
async function stageTheme(
  args: ImportArgs,
  fileName: string | undefined,
  deps: ToolDeps
): Promise<{ ok: true; staging: Staging } | Failure> {
  const staging: Staging = {
    themeName: '',
    themePath: '',
    themeClaimed: false,
    themeWritten: false,
    ownTheme: Buffer.alloc(0),
    async rollback() {
      if (staging.mediaDir !== undefined) {
        await fs
          .rm(staging.mediaDir, { recursive: true, force: true })
          .catch(() => undefined);
      }
      // A caller-named theme this import never got as far as writing is left
      // exactly as it is: whatever is there now, this import did not put it.
      if (!staging.themeClaimed && !staging.themeWritten) return [];
      // Still this import's? A write that failed part-way leaves the start
      // of it, which counts; anything else was put there by someone else —
      // another tool naming the same file, another process — and is theirs.
      const current = await fs
        .readFile(staging.themePath)
        .catch(() => undefined);
      if (
        current !== undefined &&
        !staging.ownTheme.subarray(0, current.length).equals(current)
      ) {
        return [];
      }
      const { previousTheme } = staging;
      if (previousTheme === undefined) {
        await fs.rm(staging.themePath, { force: true }).catch(() => undefined);
        return [];
      }
      // Put back through the same guarded write every artifact takes, so a
      // link planted at the path since is refused rather than followed.
      try {
        const restored = await deliverArtifact(previousTheme.bytes, {
          filename: themeFileName(staging.themeName),
          mimeType: 'application/json',
          outputRoot: deps.outputRoot,
        });
        if (restored.ok && restored.artifact.mode === 'path') {
          await fs.chmod(restored.artifact.path, previousTheme.mode);
          return [];
        }
        return [notRestored(staging, restored.ok ? undefined : restored)];
      } catch (error) {
        return [notRestored(staging, error)];
      }
    },
  };

  if (args.themeName !== undefined) {
    const resolved = await deps.outputRoot.resolveOutputPath(
      themeFileName(args.themeName)
    );
    if (!resolved.ok) return resolved;
    // Only "not there" means there is nothing to put back. A theme that
    // exists and cannot be read cannot be restored either, so it is not
    // replaced at all.
    try {
      const [bytes, stat] = await Promise.all([
        fs.readFile(resolved.path),
        fs.stat(resolved.path),
      ]);
      staging.previousTheme = { bytes, mode: stat.mode & 0o777 };
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') {
        return failure(
          ERROR_CODES.IMPORT_UNREADABLE,
          `The theme already filed as "${args.themeName}" cannot be read, so it is not replaced: ${(error as Error).message}.`,
          {
            suggestion:
              'Pass another `themeName`, or omit it to derive a free one from the file name.',
            context: { themeName: args.themeName, path: resolved.path },
          }
        );
      }
    }
    staging.themeName = args.themeName;
    staging.themePath = resolved.path;
    return { ok: true, staging };
  }

  const base =
    fileName === undefined ? FALLBACK_NAME : themeNameFromFileName(fileName);
  for (let n = 1; ; n += 1) {
    const candidate = numbered(base, n);
    const resolved = await deps.outputRoot.resolveOutputPath(
      themeFileName(candidate)
    );
    if (!resolved.ok) return resolved;
    let claim: Awaited<ReturnType<typeof fs.open>>;
    try {
      claim = await fs.open(resolved.path, 'wx', 0o600);
    } catch (error) {
      if (isExisting(error)) continue;
      throw error;
    }
    // The file exists from here, so it is recorded before anything else can
    // fail — closing the handle included.
    staging.themeName = candidate;
    staging.themePath = resolved.path;
    staging.themeClaimed = true;
    try {
      await claim.close();
    } catch (error) {
      await staging.rollback();
      throw error;
    }
    return { ok: true, staging };
  }
}

/**
 * Create a media directory no other import has.
 *
 * One per import, never one per theme name: an earlier workspace names its
 * pictures by absolute path, so a later import under the same name must not
 * empty or refill the directory they live in.
 */
async function stageMediaDir(
  staging: Staging,
  deps: ToolDeps
): Promise<Failure | undefined> {
  for (let n = 1; ; n += 1) {
    const name =
      n === 1
        ? mediaDirName(staging.themeName)
        : `${mediaDirName(staging.themeName)}-${n}`;
    const resolved = await deps.outputRoot.resolveOutputPath(name);
    if (!resolved.ok) return resolved;
    try {
      await fs.mkdir(resolved.path);
    } catch (error) {
      if (isExisting(error)) continue;
      throw error;
    }
    staging.mediaDirName = name;
    staging.mediaDir = resolved.path;
    return undefined;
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
        'Start from an existing .docx: import it as authoring JSON and open a workspace on it. Returns the workspace `handle`, the path of a theme derived from the file\'s styles, and a report of every construct that was approximated, replaced by a picture or dropped. The document itself is not returned — read it with jto_workspace_inspect and edit it with jto_workspace_patch. The document names the derived theme, which is not a built-in: pass the returned `themePath` to jto_validate, jto_preview and jto_generate so it resolves. DOCX only. Give exactly one of `path` (a file on the server\'s machine, the normal way in) or `base64` (small files only, up to jto_info.import.maxBase64Bytes). Raster images (PNG, JPEG, GIF, BMP) are written under the output root and named by path unless `images: "inline"`; other image types stay inline.',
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
              '`files` (default) writes each raster image under the output root and names it by absolute path, which keeps the workspace small and those pictures out of jto_workspace_inspect; other image types (WebP, SVG) stay inline. `inline` keeps every image in the JSON as a data URL: self-contained, and refused with E_DOCUMENT_TOO_LARGE when the result is over the workspace limit.',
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

          return inTurn(deps.outputRoot, async () => {
            const staged = await stageTheme(args, source.fileName, deps);
            if (!staged.ok) return staged;
            const { staging } = staged;
            const { themeName } = staging;

            // Everything from here has files to answer for. A refusal takes them
            // back and so does a throw — a full disk part-way through the
            // pictures is as much a refused import as a document too large.
            const refused = async <T extends Failure>(
              result: T
            ): Promise<T> => {
              const unrestored = await staging.rollback();
              return unrestored.length === 0
                ? result
                : {
                    ...result,
                    diagnostics: [...result.diagnostics, ...unrestored],
                  };
            };
            let imported: DocxImportResult;
            let images: ImageStats;
            let themePath: string;
            let created: Awaited<ReturnType<typeof store.create>> & {
              ok: true;
            };
            try {
              try {
                imported = await importDocx(source.bytes, {
                  themeName,
                  limits: { maxArchiveBytes: deps.maxImportBytes },
                });
              } catch (error) {
                const refusal = importRefusal(error);
                if (refusal) return await refused(refusal);
                throw error;
              }

              if (args.images === 'inline') {
                images = {
                  count: inlineImages(imported.document).length,
                  files: 0,
                  bytes: 0,
                };
              } else {
                const unstaged = await stageMediaDir(staging, deps);
                if (unstaged) return await refused(unstaged);
                const moved = await externalizeImages(
                  imported.document,
                  staging.mediaDirName as string,
                  deps
                );
                if (!moved.ok) return await refused(moved);
                images = moved.stats;
                if (images.files === 0 && staging.mediaDir !== undefined) {
                  // Nothing to keep: a document without pictures leaves no
                  // empty directory behind.
                  // It stays recorded unless it is really gone, so a refusal
                  // further on still takes it back.
                  const gone = await fs.rmdir(staging.mediaDir).then(
                    () => true,
                    (error) => errorCode(error) === 'ENOENT'
                  );
                  if (gone) delete staging.mediaDir;
                }
              }

              staging.themeWritten = true;
              staging.ownTheme = Buffer.from(
                `${JSON.stringify(imported.theme, null, 2)}\n`
              );
              const theme = await deliverArtifact(staging.ownTheme, {
                filename: themeFileName(themeName),
                mimeType: 'application/json',
                outputRoot: deps.outputRoot,
              });
              if (!theme.ok) return await refused(theme);
              if (theme.artifact.mode !== 'path') {
                return await refused(
                  failure(ERROR_CODES.INTERNAL, 'The theme was not written.')
                );
              }
              themePath = theme.artifact.path;

              const opened = await store.create({
                format: 'docx',
                document: imported.document,
                title: args.title ?? source.fileName ?? `${FALLBACK_NAME}.docx`,
              });
              if (!opened.ok) return await refused(opened);
              created = opened;
            } catch (error) {
              const unrestored = await staging.rollback();
              if (unrestored.length === 0) throw error;
              return failureFrom([
                diagnostic(
                  ERROR_CODES.INTERNAL,
                  error instanceof Error ? error.message : String(error)
                ),
                ...unrestored,
              ]);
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
              themePath,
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
              next: `Pass themePath "${themePath}" to jto_validate, jto_preview and jto_generate with this handle, so the derived theme "${themeName}" resolves. Read report.constructs before editing: it lists what the import approximated, rasterized or dropped.`,
            };
          });
        })
      )
  );
}
