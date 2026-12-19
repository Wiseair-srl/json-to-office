/**
 * `jto docx import`, `jto docx corrections` and `jto docx compare`: bringing
 * a Word file into authoring JSON, bringing a reviewer's edits back to the
 * JSON a file was generated from, and measuring two files against each other.
 */
import { Command } from 'commander';
import {
  closeSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'fs';
import { randomBytes } from 'crypto';
import { basename, dirname, extname, join, resolve } from 'path';
import chalk from 'chalk';
import {
  formatError,
  renderLines,
  runTask,
  shortPath,
  writeJson,
  EXIT_CODES,
  type UiLine,
} from './ui.js';
import type { ProposeCorrectionsOptions } from '@json-to-office/core-docx';
import { exitAfterFlush } from './exit.js';
import { parseGeneratedAt } from './generate.js';

type OutputFormat = 'pretty' | 'json';

function readBytes(label: string, filePath: string): Buffer {
  try {
    return readFileSync(filePath);
  } catch {
    throw new Error(`Cannot read ${label}: ${filePath}`);
  }
}

function readJson(label: string, filePath: string): unknown {
  const content = readBytes(label, filePath).toString('utf-8');
  try {
    return JSON.parse(content);
  } catch (error: any) {
    throw new Error(
      `${label} is not valid JSON (${filePath}): ${error.message}`
    );
  }
}

/** Swap the case of every letter, so a lookup can tell whether case matters. */
function swapCase(text: string): string {
  return text.replace(/[a-zA-Z]/g, (c) =>
    c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()
  );
}

/** The file-system calls `caseInsensitiveDir` makes, replaceable in tests. */
export interface CaseProbeFs {
  /** Names of the entries in a directory. */
  list(directory: string): string[];
  /** Device and inode of a path, without following a final symlink. */
  identity(path: string): { dev: number; ino: number };
  /** Create an empty file, failing if anything already has that name. */
  createExclusive(path: string): void;
  remove(path: string): void;
}

const nodeCaseProbeFs: CaseProbeFs = {
  list: (directory) => readdirSync(directory),
  identity: (path) => lstatSync(path),
  createExclusive: (path) => closeSync(openSync(path, 'wx')),
  remove: (path) => unlinkSync(path),
};

function sameEntry(fs: CaseProbeFs, a: string, b: string): boolean {
  try {
    const x = fs.identity(a);
    const y = fs.identity(b);
    return x.dev === y.dev && x.ino === y.ino;
  } catch {
    return false;
  }
}

/**
 * Whether names inside an existing directory are matched without regard to
 * case. Decided by a lookup in the directory itself, never by its own name in
 * its parent, so `/` and a mount point whose file system has other case rules
 * than its parent's are judged by their own rules. An existing entry with
 * letters is looked up under a case-swapped name; with none, a uniquely named
 * probe file is created, looked up the same way and removed. A directory with
 * no such entry that cannot be written to gives no evidence, and counts as
 * case-sensitive: the check then refuses fewer collisions, never more.
 */
export function caseInsensitiveDir(
  directory: string,
  fs: CaseProbeFs = nodeCaseProbeFs
): boolean {
  // A directory may deny listing yet allow creating files: then only the
  // probe below can tell.
  let entries: string[] = [];
  try {
    entries = fs.list(directory);
  } catch {
    // Fall through to the probe.
  }
  const names = new Set(entries);
  for (const name of entries) {
    const swapped = swapCase(name);
    if (swapped === name) continue;
    // Two entries differing only in case: the directory tells them apart.
    if (names.has(swapped)) return false;
    return sameEntry(fs, join(directory, name), join(directory, swapped));
  }
  const probe = join(
    directory,
    `.jto-case-probe-${process.pid}-${randomBytes(6).toString('hex')}`
  );
  try {
    fs.createExclusive(probe);
  } catch {
    return false;
  }
  try {
    return sameEntry(fs, probe, join(directory, swapCase(basename(probe))));
  } finally {
    try {
      fs.remove(probe);
    } catch {
      // Best effort: a probe that cannot be removed changes no answer.
    }
  }
}

/**
 * What identifies the file a path names. An existing file is its device and
 * inode, so symlinks and hard links to it compare equal. A file that does not
 * exist yet is its path through its directory's real path, case-folded where
 * that directory ignores case.
 */
function fileKey(filePath: string): string {
  const absolute = resolve(process.cwd(), filePath);
  try {
    const stats = statSync(absolute);
    return `inode:${stats.dev}:${stats.ino}`;
  } catch {
    // Not there yet: fall through to the path.
  }
  let directory: string;
  try {
    directory = realpathSync.native(dirname(absolute));
  } catch {
    return `path:${absolute}`;
  }
  const name = basename(absolute);
  return `path:${join(
    directory,
    caseInsensitiveDir(directory) ? name.toLowerCase() : name
  )}`;
}

/**
 * Refuse a set of destinations where one would overwrite an input or another
 * destination. Checked before anything is written, so a refused run leaves
 * every file as it was.
 */
export function assertDistinctPaths(
  inputs: Array<{ label: string; path: string | undefined }>,
  outputs: Array<{ label: string; path: string | undefined }>
): void {
  const taken = new Map<string, string>();
  for (const { label, path } of inputs) {
    if (path === undefined) continue;
    const key = fileKey(path);
    if (!taken.has(key)) taken.set(key, label);
  }
  for (const { label, path } of outputs) {
    if (path === undefined) continue;
    const key = fileKey(path);
    const other = taken.get(key);
    if (other !== undefined) {
      throw new Error(
        `The ${label} path is the same file as the ${other} (${path}); choose another path.`
      );
    }
    taken.set(key, label);
  }
}

/** Key `generate --theme-path` registers the requested theme under. */
const REQUESTED_THEME_KEY = 'jto-cli-theme';

/**
 * What `proposeCorrections` needs to build the baseline the edited file was
 * generated as: the same theme and timestamp `generate` used. A theme file
 * replaces the source's `props.theme` there, as it does in `generate`; the
 * returned `baseline` carries that, while the source itself is left alone, so
 * patches still apply to the JSON as saved.
 */
export function correctionsBaseline(
  source: unknown,
  options: { baseDir: string; theme?: unknown; generatedAt?: string }
): {
  baseline: unknown;
  options: Pick<
    ProposeCorrectionsOptions,
    'baseDir' | 'customThemes' | 'generatedAt'
  >;
} {
  const { theme, generatedAt, baseDir } = options;
  let baseline = source;
  // The theme file is read as JSON; the generator validates it.
  let customThemes: ProposeCorrectionsOptions['customThemes'];
  if (theme && typeof theme === 'object') {
    const name = (theme as { name?: unknown }).name;
    customThemes = {
      ...(typeof name === 'string' && name ? { [name]: theme } : {}),
      [REQUESTED_THEME_KEY]: theme,
    } as ProposeCorrectionsOptions['customThemes'];
    if (source && typeof source === 'object' && !Array.isArray(source)) {
      const props = (source as { props?: Record<string, unknown> }).props;
      baseline = {
        ...source,
        props: { ...props, theme: REQUESTED_THEME_KEY },
      };
    }
  }
  return {
    baseline,
    options: {
      baseDir,
      ...(customThemes ? { customThemes } : {}),
      ...(generatedAt !== undefined ? { generatedAt } : {}),
    },
  };
}

/**
 * Refuse a package the importer would refuse (macro-enabled, too large, an
 * implausible compression ratio, not a package at all) before anything
 * renders it.
 */
export async function assertImportablePackage(
  label: string,
  bytes: Uint8Array
): Promise<void> {
  const { importDocx, DocxImportError } = await import(
    '@json-to-office/core-docx'
  );
  try {
    await importDocx(bytes);
  } catch (error) {
    // Only the importer's refusals; anything else it trips on is not a
    // reason to keep the package from rendering.
    if (error instanceof DocxImportError) {
      throw new DocxImportError(error.code, `${label}: ${error.message}`);
    }
  }
}

/** Run a command body, with a spinner in pretty mode and JSON errors in JSON mode. */
async function run<T>(
  format: OutputFormat,
  title: string,
  body: (update: (message: string) => void) => Promise<T>,
  report: (result: T) => { json: unknown; lines: UiLine[]; ok?: boolean }
): Promise<never> {
  let ok = true;
  try {
    const result =
      format === 'json'
        ? await body(() => undefined)
        : await runTask(title, async (reporter) => body(reporter.update));
    const output = report(result);
    ok = output.ok !== false;
    if (format === 'json') writeJson(output.json);
    else await renderLines(output.lines);
  } catch (error: any) {
    if (format === 'json') writeJson({ error: true, message: error.message });
    else await formatError(error);
    return exitAfterFlush(EXIT_CODES.FAIL);
  }
  return exitAfterFlush(ok ? EXIT_CODES.OK : EXIT_CODES.FAIL);
}

interface ImportOptions {
  output?: string;
  themeOut?: string;
  report?: string;
  themeName?: string;
  visual?: boolean;
  format?: OutputFormat;
}

export function createImportCommand(): Command {
  return new Command('import')
    .description(
      'Import a .docx as authoring JSON, with a derived theme and a coverage report'
    )
    .argument('<docx>', 'Word document to import')
    .option(
      '-o, --output <path>',
      'Output JSON document (default: <name>.docx.json)'
    )
    .option(
      '--theme-out <path>',
      'Output theme (default: <name>.docx.theme.json)'
    )
    .option('--report <path>', 'Also write the coverage report as JSON')
    .option('--theme-name <name>', 'Name of the derived theme', 'imported')
    .option(
      '--no-visual',
      'Skip the visual score (needs LibreOffice and pdftoppm)'
    )
    .option(
      '-f, --format <format>',
      "Output format: 'pretty' or 'json'",
      'pretty'
    )
    .action(async (input: string, options: ImportOptions) => {
      const format = options.format === 'json' ? 'json' : 'pretty';
      await run(
        format,
        'Importing document...',
        async (update) => {
          const inputPath = resolve(process.cwd(), input);
          const stem = join(
            dirname(inputPath),
            basename(inputPath, extname(inputPath))
          );
          const outputPath = resolve(
            process.cwd(),
            options.output ?? `${stem}.docx.json`
          );
          const themePath = resolve(
            process.cwd(),
            options.themeOut ?? `${stem}.docx.theme.json`
          );
          const reportPath = options.report
            ? resolve(process.cwd(), options.report)
            : undefined;
          assertDistinctPaths(
            [{ label: 'Word document', path: inputPath }],
            [
              { label: 'output document', path: outputPath },
              { label: 'theme', path: themePath },
              { label: 'report', path: reportPath },
            ]
          );
          const { importDocxWithCoverage, formatImportCoverage } = await import(
            '@json-to-office/jto-ops'
          );
          if (options.visual !== false) update('Importing and measuring...');
          const imported = await importDocxWithCoverage(
            readBytes('Word document', inputPath),
            {
              themeName: options.themeName,
              visual: options.visual !== false,
            }
          );
          writeFileSync(outputPath, JSON.stringify(imported.document, null, 2));
          writeFileSync(themePath, JSON.stringify(imported.theme, null, 2));
          if (reportPath) {
            writeFileSync(reportPath, JSON.stringify(imported.report, null, 2));
          }
          return {
            outputPath,
            themePath,
            reportPath,
            report: imported.report,
            text: formatImportCoverage(imported.report),
          };
        },
        (result) => ({
          json: {
            output: result.outputPath,
            theme: result.themePath,
            ...(result.reportPath ? { reportFile: result.reportPath } : {}),
            report: result.report,
          },
          lines: [
            {
              text: `Document  ${shortPath(result.outputPath)}`,
              tone: 'success',
            },
            {
              text: `Theme     ${shortPath(result.themePath)}`,
              tone: 'success',
            },
            ...result.text.split('\n').map((text) => ({ text })),
            {
              text: `Generate it again with: jto docx generate ${shortPath(result.outputPath)} --theme-path ${shortPath(result.themePath)}`,
              tone: 'muted' as const,
            },
          ],
        })
      );
    })
    .addHelpText(
      'after',
      `
${chalk.gray('Examples:')}
  $ jto docx import contract.docx
  $ jto docx import contract.docx -o contract.json --report coverage.json
  $ jto docx import contract.docx --no-visual --format json
`
    );
}

interface CorrectionsOptions {
  output?: string;
  apply?: string;
  themePath?: string;
  generatedAt?: string;
  format?: OutputFormat;
}

export function createCorrectionsCommand(): Command {
  return new Command('corrections')
    .description(
      'Turn edits made in Word into proposed patches against the JSON the file was generated from'
    )
    .argument('<source>', 'The JSON document the .docx was generated from')
    .argument('<edited>', 'The .docx as edited in Word')
    .option('-o, --output <path>', 'Write the proposals as JSON to this path')
    .option(
      '--apply <path>',
      'Also write the source with every proposed patch applied, for review as a diff'
    )
    .option('--theme-path <path>', 'Theme file the document was generated with')
    .option(
      '--generated-at <iso>',
      'Generation timestamp the document was generated with (ISO 8601)'
    )
    .option(
      '-f, --format <format>',
      "Output format: 'pretty' or 'json'",
      'pretty'
    )
    .action(
      async (
        sourceInput: string,
        editedInput: string,
        options: CorrectionsOptions
      ) => {
        const format = options.format === 'json' ? 'json' : 'pretty';
        await run(
          format,
          'Comparing with the generated baseline...',
          async () => {
            const sourcePath = resolve(process.cwd(), sourceInput);
            const editedPath = resolve(process.cwd(), editedInput);
            const themeFile = options.themePath
              ? resolve(process.cwd(), options.themePath)
              : undefined;
            const outputPath = options.output
              ? resolve(process.cwd(), options.output)
              : undefined;
            const applyPath = options.apply
              ? resolve(process.cwd(), options.apply)
              : undefined;
            assertDistinctPaths(
              [
                { label: 'source document', path: sourcePath },
                { label: 'edited document', path: editedPath },
                { label: 'theme', path: themeFile },
              ],
              [
                { label: '--output', path: outputPath },
                { label: '--apply', path: applyPath },
              ]
            );
            const generatedAt = parseGeneratedAt(options.generatedAt);
            const source = readJson('Source document', sourcePath);
            const edited = readBytes('Edited document', editedPath);
            const core = await import('@json-to-office/core-docx');
            const theme = themeFile ? readJson('Theme', themeFile) : undefined;
            const baseline = correctionsBaseline(source, {
              baseDir: dirname(sourcePath),
              theme,
              generatedAt,
            });
            const result = await core.proposeCorrections(
              baseline.baseline,
              edited,
              baseline.options
            );
            if (outputPath) {
              writeFileSync(outputPath, JSON.stringify(result, null, 2));
            }
            if (applyPath) {
              writeFileSync(
                applyPath,
                JSON.stringify(
                  core.applyCorrections(source, result.patches),
                  null,
                  2
                )
              );
            }
            return result;
          },
          (result) => ({
            json: result,
            lines: [
              {
                text:
                  result.patches.length === 0 && result.unapplied.length === 0
                    ? 'No edits found.'
                    : `${result.patches.length} proposed patch(es), ${result.unapplied.length} edit(s) that cannot be applied${result.tracked ? ' (tracked changes)' : ''}.`,
                tone: 'success' as const,
              },
              ...result.patches.flatMap((patch): UiLine[] => [
                {
                  text: `${patch.op.padEnd(7)} ${patch.path}${patch.author ? `  (${patch.author})` : ''}${patch.confidence === 'review' ? '  [check markup]' : ''}`,
                  tone: 'info',
                },
                ...(patch.before !== undefined
                  ? [{ text: `  - ${patch.before}`, tone: 'muted' as const }]
                  : []),
                ...(patch.after !== undefined
                  ? [{ text: `  + ${patch.after}` }]
                  : []),
              ]),
              ...result.unapplied.flatMap((edit): UiLine[] => [
                {
                  text: `${edit.kind} text with no prop to change${edit.near ? ` near ${edit.near}` : ''}`,
                  tone: 'warning',
                },
                ...(edit.before
                  ? [{ text: `  - ${edit.before}`, tone: 'muted' as const }]
                  : []),
                ...(edit.after ? [{ text: `  + ${edit.after}` }] : []),
                { text: `  ${edit.reason}`, tone: 'muted' },
              ]),
            ],
          })
        );
      }
    )
    .addHelpText(
      'after',
      `
${chalk.gray('Examples:')}
  $ jto docx corrections report.json report-reviewed.docx
  $ jto docx corrections report.json reviewed.docx -o patches.json
  $ jto docx corrections report.json reviewed.docx --apply report.next.json   ${chalk.dim('# then diff the two')}
  $ jto docx corrections report.json reviewed.docx --theme-path report.theme.json --generated-at 2026-01-01T00:00:00Z
`
    );
}

/**
 * The `--min-score` gate: a number from 0 to 1, or none when not given. A
 * blank value is refused rather than read as 0, which would pass any score.
 */
export function parseMinScore(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const minimum = value.trim() === '' ? NaN : Number(value);
  if (!(minimum >= 0 && minimum <= 1)) {
    throw new Error(`Invalid --min-score: "${value}" (expected 0 to 1)`);
  }
  return minimum;
}

interface CompareOptions {
  dpi?: string;
  diffDir?: string;
  minScore?: string;
  format?: OutputFormat;
}

export function createCompareCommand(): Command {
  return new Command('compare')
    .description(
      'Compare two .docx files page by page and score how alike they look'
    )
    .argument('<a>', 'First .docx')
    .argument('<b>', 'Second .docx')
    .option('--dpi <n>', 'Resolution of the rendered pages', '96')
    .option(
      '--diff-dir <path>',
      'Write a PNG of each differing page into this directory'
    )
    .option(
      '--min-score <n>',
      'Exit with an error when the score is below this (0 to 1)'
    )
    .option(
      '-f, --format <format>',
      "Output format: 'pretty' or 'json'",
      'pretty'
    )
    .action(async (a: string, b: string, options: CompareOptions) => {
      const format = options.format === 'json' ? 'json' : 'pretty';
      let minimum: number | undefined;
      await run(
        format,
        'Rendering both documents...',
        async () => {
          const dpi = Number(options.dpi ?? 96);
          if (!Number.isFinite(dpi) || dpi < 24 || dpi > 600) {
            throw new Error(
              `Invalid --dpi: "${options.dpi}" (expected 24 to 600)`
            );
          }
          minimum = parseMinScore(options.minScore);
          const first = readBytes('First document', resolve(process.cwd(), a));
          const second = readBytes(
            'Second document',
            resolve(process.cwd(), b)
          );
          // The same package policy as the importer, for both files, before
          // either is written out for LibreOffice.
          await assertImportablePackage('First document', first);
          await assertImportablePackage('Second document', second);
          const { compareDocx } = await import('@json-to-office/jto-ops');
          const result = await compareDocx(first, second, {
            dpi,
            diffImages: Boolean(options.diffDir),
          });
          const written: string[] = [];
          if (options.diffDir) {
            const { mkdirSync } = await import('fs');
            const dir = resolve(process.cwd(), options.diffDir);
            mkdirSync(dir, { recursive: true });
            for (const page of result.pages) {
              if (!page.diffPng) continue;
              const file = join(dir, `page-${page.page}.png`);
              writeFileSync(file, page.diffPng);
              written.push(file);
            }
          }
          return {
            score: result.score,
            perfect: result.perfect,
            pageCounts: result.pageCounts,
            dpi: result.dpi,
            pages: result.pages.map((page) => ({
              page: page.page,
              score: page.score,
              differingPixels: page.differingPixels,
              inkPixels: page.inkPixels,
            })),
            diffImages: written,
          };
        },
        (result) => ({
          ok: minimum === undefined || result.score >= minimum,
          json: result,
          lines: [
            {
              text: result.perfect
                ? `Identical on all ${result.pages.length} page(s).`
                : `Score ${(result.score * 100).toFixed(1)}% over ${result.pages.length} page(s) (${result.pageCounts.a} and ${result.pageCounts.b}).`,
              tone: result.perfect
                ? ('success' as const)
                : ('warning' as const),
            },
            ...result.pages
              .filter((page) => page.score < 1)
              .map((page) => ({
                text: `  Page ${page.page}: ${(page.score * 100).toFixed(1)}%`,
              })),
            ...result.diffImages.map((file) => ({
              text: `  ${shortPath(file)}`,
              tone: 'muted' as const,
            })),
          ],
        })
      );
    })
    .addHelpText(
      'after',
      `
${chalk.gray('Examples:')}
  $ jto docx compare before.docx after.docx
  $ jto docx compare before.docx after.docx --diff-dir ./diff --min-score 0.99
`
    );
}
