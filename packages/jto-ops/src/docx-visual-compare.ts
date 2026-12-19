/**
 * Visual comparison of `.docx` files: the yardstick for the importer, and a
 * visual regression test for anything else that writes a document.
 *
 * Two files in, a per-page pixel difference and a score out. Both sides of a
 * pair go through one LibreOffice process, with one profile and therefore one
 * set of fonts, then one pdftoppm, so a difference in the result is a
 * difference in the documents and never in how they were drawn.
 *
 * The score is measured against the ink, not the page: a page of text is
 * mostly white, so "share of pixels that differ" would call two unrelated
 * pages 97% alike. Here a page scores `1 - differing / inked`, where `inked`
 * counts the pixels that are not white on either side. Two identical pages
 * score 1; two pages with nothing in common score 0.
 */

import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';

/** One rendered page: 8-bit RGB, row by row. */
export interface PageImage {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface PageComparison {
  /** 1 identical, 0 nothing in common. */
  score: number;
  differingPixels: number;
  /** Pixels that are not white on at least one side. */
  inkPixels: number;
  identical: boolean;
}

export interface ComparePageOptions {
  /**
   * Largest per-channel difference still read as "the same pixel". The two
   * sides are drawn by the same renderer, so this only has to absorb noise,
   * not anti-aliasing between engines.
   */
  tolerance?: number;
}

const DEFAULT_TOLERANCE = 8;
/** A channel this bright or brighter is paper. */
const WHITE = 250;

/** Compare two rendered pages, pixel by pixel. */
export function comparePageImages(
  a: PageImage,
  b: PageImage,
  options: ComparePageOptions = {}
): PageComparison {
  if (a.width !== b.width || a.height !== b.height) {
    const inkPixels = Math.max(a.width * a.height, b.width * b.height);
    return {
      score: 0,
      differingPixels: inkPixels,
      inkPixels,
      identical: false,
    };
  }
  const tolerance = options.tolerance ?? DEFAULT_TOLERANCE;
  let differing = 0;
  let ink = 0;
  for (let at = 0; at < a.data.length; at += 3) {
    const inked =
      a.data[at] < WHITE ||
      a.data[at + 1] < WHITE ||
      a.data[at + 2] < WHITE ||
      b.data[at] < WHITE ||
      b.data[at + 1] < WHITE ||
      b.data[at + 2] < WHITE;
    const differs =
      Math.abs(a.data[at] - b.data[at]) > tolerance ||
      Math.abs(a.data[at + 1] - b.data[at + 1]) > tolerance ||
      Math.abs(a.data[at + 2] - b.data[at + 2]) > tolerance;
    if (differs) differing += 1;
    if (inked || differs) ink += 1;
  }
  return {
    score: ink === 0 ? 1 : 1 - differing / ink,
    differingPixels: differing,
    inkPixels: ink,
    identical: differing === 0,
  };
}

/** Read a binary pixmap (`P6`), which is what pdftoppm writes by default. */
export function parsePpm(buffer: Uint8Array): PageImage {
  let at = 0;
  const token = (): string => {
    for (;;) {
      while (at < buffer.length && /\s/.test(String.fromCharCode(buffer[at]))) {
        at += 1;
      }
      if (buffer[at] !== 0x23) break;
      while (at < buffer.length && buffer[at] !== 0x0a) at += 1;
    }
    const start = at;
    while (at < buffer.length && !/\s/.test(String.fromCharCode(buffer[at]))) {
      at += 1;
    }
    return Buffer.from(buffer.subarray(start, at)).toString('ascii');
  };
  if (token() !== 'P6') throw new Error('Not a binary pixmap (P6).');
  const width = Number(token());
  const height = Number(token());
  const max = Number(token());
  if (!(width > 0) || !(height > 0) || max !== 255) {
    throw new Error('Unsupported pixmap header.');
  }
  // Exactly one whitespace byte separates the header from the pixels.
  at += 1;
  const data = buffer.subarray(at, at + width * height * 3);
  if (data.length !== width * height * 3) {
    throw new Error('Pixmap is shorter than its header says.');
  }
  return { width, height, data };
}

/* ------------------------------------------------------------------ *
 * Diff image
 * ------------------------------------------------------------------ */

let crcTable: Uint32Array | undefined;
function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1)
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function encodePng(image: PageImage): Buffer {
  const stride = image.width * 3 + 1;
  const raw = Buffer.alloc(stride * image.height);
  for (let y = 0; y < image.height; y += 1) {
    raw.set(
      image.data.subarray(y * image.width * 3, (y + 1) * image.width * 3),
      y * stride + 1
    );
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(image.width, 0);
  header.writeUInt32BE(image.height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
}

/**
 * A picture of where two pages differ: the first page faded to grey, with
 * every differing pixel in red.
 */
export function diffImage(
  a: PageImage,
  b: PageImage,
  options: ComparePageOptions = {}
): Buffer | undefined {
  if (a.width !== b.width || a.height !== b.height) return undefined;
  const tolerance = options.tolerance ?? DEFAULT_TOLERANCE;
  const data = new Uint8Array(a.data.length);
  for (let at = 0; at < a.data.length; at += 3) {
    const differs =
      Math.abs(a.data[at] - b.data[at]) > tolerance ||
      Math.abs(a.data[at + 1] - b.data[at + 1]) > tolerance ||
      Math.abs(a.data[at + 2] - b.data[at + 2]) > tolerance;
    if (differs) {
      data[at] = 220;
      data[at + 1] = 30;
      data[at + 2] = 30;
    } else {
      const grey =
        170 +
        Math.round((a.data[at] + a.data[at + 1] + a.data[at + 2]) / 3 / 3);
      data[at] = data[at + 1] = data[at + 2] = Math.min(255, grey);
    }
  }
  return encodePng({ width: a.width, height: a.height, data });
}

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */

const SOFFICE_TIMEOUT_MS = 180_000;
const SOFFICE_TIMEOUT_PER_FILE_MS = 10_000;
const PDFTOPPM_TIMEOUT_MS = 120_000;

function run(binary: string, args: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      binary,
      args,
      { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
      (error) => (error ? reject(error) : resolve())
    );
  });
}

function sofficeCandidates(): string[] {
  const candidates: string[] = [];
  const configured = process.env.LIBREOFFICE_PATH?.trim();
  if (configured) candidates.push(configured);
  if (process.platform === 'darwin') {
    candidates.push('/Applications/LibreOffice.app/Contents/MacOS/soffice');
  } else if (process.platform === 'win32') {
    candidates.push('C:\\Program Files\\LibreOffice\\program\\soffice.exe');
    candidates.push(
      'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
    );
  }
  candidates.push('soffice', 'libreoffice');
  return [...new Set(candidates)];
}

function pdftoppmCandidates(): string[] {
  const configured = process.env.PDFTOPPM_PATH?.trim();
  return [...new Set([...(configured ? [configured] : []), 'pdftoppm'])];
}

async function firstWorking(
  candidates: string[],
  probe: string
): Promise<string | undefined> {
  for (const candidate of candidates) {
    try {
      await run(candidate, [probe], 60_000);
      return candidate;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      // Any failure but "not there" still means the binary exists.
      if (code !== 'ENOENT' && code !== 'EACCES') return candidate;
    }
  }
  return undefined;
}

/** The converters could not be found. */
export class VisualCompareUnavailableError extends Error {
  constructor(missing: string[]) {
    super(
      `Visual comparison needs ${missing.join(' and ')}, which ${missing.length > 1 ? 'were' : 'was'} not found. ` +
        'Install LibreOffice and poppler-utils, or set LIBREOFFICE_PATH and PDFTOPPM_PATH.'
    );
    this.name = 'VisualCompareUnavailableError';
  }
}

let binaries: Promise<{ soffice?: string; pdftoppm?: string }> | undefined;
function resolveBinaries(): Promise<{ soffice?: string; pdftoppm?: string }> {
  binaries ??= (async () => ({
    soffice: await firstWorking(sofficeCandidates(), '--version'),
    pdftoppm: await firstWorking(pdftoppmCandidates(), '-v'),
  }))();
  return binaries;
}

/** Whether LibreOffice and pdftoppm are both installed. */
export async function visualCompareAvailable(): Promise<boolean> {
  const found = await resolveBinaries();
  return Boolean(found.soffice && found.pdftoppm);
}

export interface RenderDocxOptions {
  /** Resolution of the rendered pages. */
  dpi?: number;
}

const DEFAULT_DPI = 96;

/**
 * Render every document to page images, all in one LibreOffice process.
 *
 * One process and one profile for the whole batch is what makes the pages
 * comparable, and what makes a corpus affordable: starting LibreOffice costs
 * seconds, converting one more file costs a fraction of one.
 */
export async function renderDocxPages(
  documents: readonly Uint8Array[],
  options: RenderDocxOptions = {}
): Promise<PageImage[][]> {
  if (documents.length === 0) return [];
  const { soffice, pdftoppm } = await resolveBinaries();
  if (!soffice || !pdftoppm) {
    throw new VisualCompareUnavailableError([
      ...(soffice ? [] : ['LibreOffice (soffice)']),
      ...(pdftoppm ? [] : ['pdftoppm (poppler)']),
    ]);
  }
  const dpi = options.dpi ?? DEFAULT_DPI;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'jto-visual-compare-'));
  try {
    const inputs: string[] = [];
    for (const [index, bytes] of documents.entries()) {
      const input = path.join(dir, `d${index}.docx`);
      await fs.writeFile(input, bytes);
      inputs.push(input);
    }
    await run(
      soffice,
      [
        '--headless',
        '--norestore',
        '--nolockcheck',
        '--nodefault',
        `-env:UserInstallation=${pathToFileURL(path.join(dir, 'profile')).href}`,
        '--convert-to',
        'pdf:writer_pdf_Export',
        '--outdir',
        dir,
        ...inputs,
      ],
      SOFFICE_TIMEOUT_MS + SOFFICE_TIMEOUT_PER_FILE_MS * documents.length
    );

    const pages: PageImage[][] = [];
    for (const index of documents.keys()) {
      const pdf = path.join(dir, `d${index}.pdf`);
      try {
        await fs.access(pdf);
      } catch {
        throw new Error(
          `LibreOffice produced no PDF for document ${index + 1} of ${documents.length}.`
        );
      }
      const prefix = `p${index}`;
      await run(
        pdftoppm,
        ['-r', String(dpi), pdf, path.join(dir, prefix)],
        PDFTOPPM_TIMEOUT_MS
      );
      const files = (await fs.readdir(dir))
        .map((name) => new RegExp(`^${prefix}-(\\d+)\\.ppm$`).exec(name))
        .filter((match): match is RegExpExecArray => match !== null)
        .sort((x, y) => Number(x[1]) - Number(y[1]));
      const rendered: PageImage[] = [];
      for (const match of files) {
        const file = path.join(dir, match[0]);
        rendered.push(parsePpm(await fs.readFile(file)));
        await fs.rm(file);
      }
      pages.push(rendered);
    }
    return pages;
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/**
 * Open every document in LibreOffice and save it again as `.docx`, with no
 * edit in between: what a file looks like after a round through a word
 * processor. The importer has to read the result the way it reads the
 * original, or every untouched paragraph would look corrected.
 *
 * Returns `undefined` in place of a document LibreOffice did not write.
 */
export async function resaveDocx(
  documents: readonly Uint8Array[]
): Promise<Array<Uint8Array | undefined>> {
  if (documents.length === 0) return [];
  const { soffice } = await resolveBinaries();
  if (!soffice) {
    throw new VisualCompareUnavailableError(['LibreOffice (soffice)']);
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'jto-resave-'));
  try {
    const source = path.join(dir, 'in');
    const saved = path.join(dir, 'out');
    await fs.mkdir(source);
    await fs.mkdir(saved);
    const inputs: string[] = [];
    for (const [index, bytes] of documents.entries()) {
      const input = path.join(source, `d${index}.docx`);
      await fs.writeFile(input, bytes);
      inputs.push(input);
    }
    await run(
      soffice,
      [
        '--headless',
        '--norestore',
        '--nolockcheck',
        '--nodefault',
        `-env:UserInstallation=${pathToFileURL(path.join(dir, 'profile')).href}`,
        '--convert-to',
        'docx:MS Word 2007 XML',
        '--outdir',
        saved,
        ...inputs,
      ],
      SOFFICE_TIMEOUT_MS + SOFFICE_TIMEOUT_PER_FILE_MS * documents.length
    );
    return await Promise.all(
      documents.map((_, index) =>
        fs.readFile(path.join(saved, `d${index}.docx`)).then(
          (bytes) => new Uint8Array(bytes),
          () => undefined
        )
      )
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/* ------------------------------------------------------------------ *
 * Comparison
 * ------------------------------------------------------------------ */

export interface CompareDocxOptions
  extends RenderDocxOptions,
    ComparePageOptions {
  /** Also return a PNG of each differing page, with the differences in red. */
  diffImages?: boolean;
}

export interface DocxPageComparison extends PageComparison {
  /** 1-based. */
  page: number;
  width: number;
  height: number;
  /** Present with `diffImages`, for a page both sides have and that differs. */
  diffPng?: Buffer;
}

export interface DocxComparison {
  /** Mean of the page scores; a page only one side has scores 0. */
  score: number;
  /** Every page identical, and the same number of pages. */
  perfect: boolean;
  pageCounts: { a: number; b: number };
  pages: DocxPageComparison[];
  dpi: number;
}

function comparePageSets(
  a: PageImage[],
  b: PageImage[],
  options: CompareDocxOptions
): DocxComparison {
  const count = Math.max(a.length, b.length);
  const pages: DocxPageComparison[] = [];
  for (let index = 0; index < count; index += 1) {
    const left = a[index];
    const right = b[index];
    const one = left ?? right;
    if (!left || !right) {
      const inkPixels = one.width * one.height;
      pages.push({
        page: index + 1,
        width: one.width,
        height: one.height,
        score: 0,
        differingPixels: inkPixels,
        inkPixels,
        identical: false,
      });
      continue;
    }
    const result = comparePageImages(left, right, options);
    const diffPng =
      options.diffImages && !result.identical
        ? diffImage(left, right, options)
        : undefined;
    pages.push({
      page: index + 1,
      width: left.width,
      height: left.height,
      ...result,
      ...(diffPng ? { diffPng } : {}),
    });
  }
  const total = pages.reduce((sum, page) => sum + page.score, 0);
  return {
    score: pages.length === 0 ? 1 : total / pages.length,
    perfect: a.length === b.length && pages.every((page) => page.identical),
    pageCounts: { a: a.length, b: b.length },
    pages,
    dpi: options.dpi ?? DEFAULT_DPI,
  };
}

/**
 * Compare many pairs of documents in one rendering pass.
 *
 * Throws `VisualCompareUnavailableError` when LibreOffice or pdftoppm is
 * missing; check `visualCompareAvailable()` first to skip instead.
 */
export async function compareDocxPairs(
  pairs: ReadonlyArray<readonly [Uint8Array, Uint8Array]>,
  options: CompareDocxOptions = {}
): Promise<DocxComparison[]> {
  const rendered = await renderDocxPages(
    pairs.flatMap(([a, b]) => [a, b]),
    options
  );
  return pairs.map((_, index) =>
    comparePageSets(rendered[index * 2], rendered[index * 2 + 1], options)
  );
}

/** Compare two `.docx` files page by page. */
export async function compareDocx(
  a: Uint8Array,
  b: Uint8Array,
  options: CompareDocxOptions = {}
): Promise<DocxComparison> {
  const [result] = await compareDocxPairs([[a, b]], options);
  return result;
}
