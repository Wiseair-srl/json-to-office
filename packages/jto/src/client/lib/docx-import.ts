/**
 * Importing a Word file from the New Document dialog.
 *
 * The server turns the `.docx` into authoring JSON plus a theme derived from
 * its styles. The playground files the theme as a theme of its own, named
 * after the document, so the import renders as the Word file did and stays
 * editable like any other theme.
 */

import { API_ENDPOINTS } from '../config/api';

/**
 * Largest file the dialog sends, matching the server's default
 * MAX_IMPORT_FILE_SIZE; the server enforces its own cap too.
 */
export const MAX_DOCX_IMPORT_BYTES = 25 * 1024 * 1024;

export type ImportOutcome = 'approximate' | 'rasterize' | 'drop';

/** What the importer could not carry over exactly. */
export interface DocxImportReport {
  findings: unknown[];
  summary: Record<ImportOutcome, number>;
  constructs: Array<{
    construct: string;
    label: string;
    outcome: ImportOutcome;
    count: number;
  }>;
}

export interface DocxImportResult {
  document: unknown;
  theme: { name: string } & Record<string, unknown>;
  report: DocxImportReport;
}

/** A document name the form accepts, from an uploaded file's name. */
export function documentNameFromFile(fileName: string): string {
  const name = fileName
    .replace(/\.docx$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\-_. ]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/-{2,}/g, '-')
    .replace(/^[-. ]+|[-. ]+$/g, '')
    .slice(0, 100)
    .replace(/[-. ]+$/g, '');
  return name || 'imported-document';
}

/** A theme name the server accepts, from a document name. */
export function themeNameFromDocumentName(documentName: string): string {
  const name = documentName
    .replace(/\.docx\.json$/i, '')
    .replace(/\.json$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
    .replace(/-+$/g, '');
  return name || 'imported';
}

/** `base` if nobody uses it, otherwise the first free `base-2`, `base-3`, … */
export function dedupeThemeName(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

/** Send a `.docx` to the server and get back the document, theme and report. */
export async function importDocxFile(
  file: File,
  themeName: string
): Promise<DocxImportResult> {
  const body = new FormData();
  body.append('file', file);
  body.append('themeName', themeName);
  const response = await fetch(API_ENDPOINTS.import, { method: 'POST', body });

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    json = undefined;
  }
  if (!response.ok) {
    const error = (json as { error?: unknown } | undefined)?.error;
    throw new Error(
      typeof error === 'string' ? error : `Import failed (${response.status})`
    );
  }
  return (json as { data: DocxImportResult }).data;
}
