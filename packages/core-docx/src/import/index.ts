/**
 * Importing a `.docx`: authoring JSON, a derived theme, and a report of what
 * could not be carried over.
 *
 * The result is plain authoring JSON. Every node is a standard component, so
 * it validates, lints, previews and generates like a document written by
 * hand. Fidelity is measured per document, not promised: the report lists
 * each construct that was approximated, replaced by a picture or dropped.
 */

import type { ThemeConfigJson } from '@json-to-office/shared-docx';
import { compileDocumentToIr } from '../core/generateFromIr';
import { Decompiler, type BlockOrigin, type ImportedNode } from './decompile';
import {
  ImportFindings,
  type ImportFinding,
  type ImportOutcome,
} from './findings';
import { parseDocx, type ParseDocxOptions, type ParsedDocx } from './parser';
import { promoteRepeatedSpans } from './promote';
import { StyleResolver } from './styles';
import { adoptHeadingBorders, deriveTheme } from './theme';

export interface ImportDocxOptions extends ParseDocxOptions {
  /** Name of the derived theme, and of the document's `theme` prop. */
  themeName?: string;
  /**
   * How many times a combination of span attributes has to recur before it
   * becomes a named character style in the derived theme. `0` never promotes.
   */
  promoteSpansAfter?: number;
}

export interface ImportReport {
  /** One entry per construct that was not carried over exactly. */
  findings: ImportFinding[];
  /** How many findings ended each way. */
  summary: Record<ImportOutcome, number>;
  /** The same findings grouped by construct, most frequent first. */
  constructs: Array<{
    construct: ImportFinding['construct'];
    label: string;
    outcome: ImportOutcome;
    count: number;
  }>;
}

export interface ImportedDocx {
  /** The document, as authoring JSON. */
  document: ImportedNode;
  /**
   * The theme the document names. Pass it to generation as
   * `customThemes: { [theme.name]: theme }`, or save it and use `themePath`.
   */
  theme: ThemeConfigJson;
  report: ImportReport;
  /** Which block of the source each text-bearing node came from. */
  origins: BlockOrigin[];
}

export function summarizeFindings(findings: ImportFinding[]): ImportReport {
  const summary: Record<ImportOutcome, number> = {
    approximate: 0,
    rasterize: 0,
    drop: 0,
  };
  const groups = new Map<string, ImportReport['constructs'][number]>();
  for (const finding of findings) {
    summary[finding.outcome] += 1;
    const key = `${finding.construct}:${finding.outcome}`;
    const group = groups.get(key) ?? {
      construct: finding.construct,
      label: finding.label,
      outcome: finding.outcome,
      count: 0,
    };
    group.count += 1;
    groups.set(key, group);
  }
  return {
    findings,
    summary,
    constructs: [...groups.values()].sort(
      (a, b) => b.count - a.count || a.construct.localeCompare(b.construct)
    ),
  };
}

/**
 * The styles the derived theme generates, read from the generator itself.
 *
 * Asked rather than predicted: the decompiler writes a prop wherever the
 * source and these disagree, so they have to be exactly what a generation
 * with this theme will produce.
 */
async function generatedStyles(theme: ThemeConfigJson): Promise<StyleResolver> {
  const keys = Object.keys(theme.styles ?? {}).filter(
    (key) => !/^(normal|TOC[1-6]|tableCell|tableHeader)$/.test(key)
  );
  const probe = {
    name: 'docx',
    props: { theme: theme.name },
    children: [
      {
        name: 'section',
        props: {},
        children: [
          ...[1, 2, 3, 4, 5, 6].map((level) => ({
            name: 'heading',
            props: { text: 'x', level },
          })),
          ...keys.map((key) => ({
            name: 'paragraph',
            props: { text: 'x', themeStyle: key },
          })),
        ],
      },
    ],
  };
  const compiled = await compileDocumentToIr(
    probe as never,
    {
      customThemes: { [theme.name]: theme },
    } as never
  );
  return new StyleResolver(compiled.ir.styles, 'Normal');
}

/** Decompile an already parsed document. */
export async function decompileDocx(
  parsed: ParsedDocx,
  options: ImportDocxOptions = {}
): Promise<ImportedDocx> {
  const { ir } = parsed;
  const findings = new ImportFindings();
  findings.list.push(...parsed.findings);

  const source = new StyleResolver(
    ir.styles,
    parsed.defaultParagraphStyleId ??
      (ir.styles.paragraph.some((style) => style.id === 'Normal')
        ? 'Normal'
        : undefined)
  );
  const derived = deriveTheme(ir, source, options.themeName ?? 'imported');
  adoptHeadingBorders(ir, source, derived);
  const generated = await generatedStyles(derived.theme);
  const decompiler = new Decompiler(ir, source, generated, derived, findings);
  const document = decompiler.document();
  // The faces the file embeds travel with the JSON, and generation embeds
  // them again: its text measures in them, not in whatever a reader has.
  if (parsed.embeddedFonts) {
    document.props = {
      ...document.props,
      embedFonts: true,
      fontRegistry: parsed.embeddedFonts.registry,
    };
  }
  const theme = promoteRepeatedSpans(
    document,
    derived.theme,
    options.promoteSpansAfter ?? 3
  );
  return {
    document,
    theme,
    report: summarizeFindings(findings.list),
    origins: decompiler.origins,
  };
}

/**
 * Import a `.docx` as authoring JSON.
 *
 * Throws `DocxImportError` for a file that is refused outright (not a
 * package, too large, macro-enabled, malformed).
 */
export async function importDocx(
  bytes: Uint8Array,
  options: ImportDocxOptions = {}
): Promise<ImportedDocx> {
  return decompileDocx(parseDocx(bytes, options), options);
}

export { parseDocx } from './parser';
export type { ParseDocxOptions, ParsedDocx } from './parser';
export {
  DEFAULT_IMPORT_LIMITS,
  DocxImportError,
  type DocxImportErrorCode,
  type DocxImportLimits,
} from './package';
export {
  decideImport,
  type ImportConstruct,
  type ImportFinding,
  type ImportOutcome,
} from './findings';
export type { BlockOrigin, ImportedNode } from './decompile';
