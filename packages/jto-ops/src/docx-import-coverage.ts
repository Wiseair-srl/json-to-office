/**
 * The coverage report for an imported `.docx`: what was approximated,
 * rasterized or dropped, and how close the import looks to the original.
 *
 * Fidelity is a per-document score, not a guarantee. The findings say where
 * the import knows it lost something; the visual score says how much that,
 * and anything the importer did not notice, shows on the page. It is
 * measured by generating the imported JSON again and comparing the result
 * with the original, page by page.
 */

import {
  generateBufferFromJson,
  importDocx,
  type ImportDocxOptions,
  type ImportReport,
  type ImportedDocx,
} from '@json-to-office/core-docx';
import {
  compareDocx,
  visualCompareAvailable,
  type CompareDocxOptions,
} from './docx-visual-compare.js';

export interface ImportVisualScore {
  /** Mean of the page scores: 1 identical, 0 nothing in common. */
  score: number;
  /** Every page identical, and the same number of pages. */
  perfect: boolean;
  pageCounts: { original: number; imported: number };
  pages: Array<{ page: number; score: number }>;
  dpi: number;
}

export interface ImportCoverageReport extends ImportReport {
  /**
   * How the regenerated import compares with the original, or why it was not
   * measured.
   */
  visual: ImportVisualScore | { unavailable: string };
}

export interface ImportedDocxWithCoverage extends ImportedDocx {
  report: ImportCoverageReport;
  /** The document generated from the imported JSON, as compared. */
  regenerated?: Buffer;
}

export interface ImportCoverageOptions extends ImportDocxOptions {
  /** `false` skips the visual score. */
  visual?: boolean | Pick<CompareDocxOptions, 'dpi' | 'tolerance'>;
}

/** Import a `.docx` and measure the result against the original. */
export async function importDocxWithCoverage(
  bytes: Uint8Array,
  options: ImportCoverageOptions = {}
): Promise<ImportedDocxWithCoverage> {
  const { visual = true, ...importOptions } = options;
  const imported = await importDocx(bytes, importOptions);
  const unavailable = (reason: string): ImportedDocxWithCoverage => ({
    ...imported,
    report: { ...imported.report, visual: { unavailable: reason } },
  });
  if (visual === false)
    return unavailable('The visual score was not asked for.');
  if (!(await visualCompareAvailable())) {
    return unavailable(
      'LibreOffice and pdftoppm are needed to measure it; install them or set LIBREOFFICE_PATH and PDFTOPPM_PATH.'
    );
  }

  let regenerated: Buffer;
  try {
    regenerated = await generateBufferFromJson(
      structuredClone(imported.document) as never,
      { customThemes: { [imported.theme.name]: imported.theme } } as never
    );
  } catch (error) {
    return unavailable(
      `The imported document could not be generated again: ${(error as Error).message}`
    );
  }
  let comparison: Awaited<ReturnType<typeof compareDocx>>;
  try {
    comparison = await compareDocx(
      bytes,
      regenerated,
      typeof visual === 'object' ? visual : {}
    );
  } catch (error) {
    // The import itself succeeded; only the measurement did not.
    return {
      ...unavailable(
        `The visual comparison failed: ${(error as Error).message}`
      ),
      regenerated,
    };
  }
  return {
    ...imported,
    regenerated,
    report: {
      ...imported.report,
      visual: {
        score: comparison.score,
        perfect: comparison.perfect,
        pageCounts: {
          original: comparison.pageCounts.a,
          imported: comparison.pageCounts.b,
        },
        pages: comparison.pages.map((page) => ({
          page: page.page,
          score: page.score,
        })),
        dpi: comparison.dpi,
      },
    },
  };
}

/** The report as text a person reads: the score, then each loss by kind. */
export function formatImportCoverage(report: ImportCoverageReport): string {
  const lines: string[] = [];
  const { visual } = report;
  if ('unavailable' in visual) {
    lines.push(`Visual score: not measured. ${visual.unavailable}`);
  } else {
    const percent = (visual.score * 100).toFixed(1);
    lines.push(
      `Visual score: ${percent}% over ${visual.pages.length} page(s)` +
        (visual.perfect ? ', identical to the original.' : '.')
    );
    if (visual.pageCounts.original !== visual.pageCounts.imported) {
      lines.push(
        `  Page count differs: ${visual.pageCounts.original} in the original, ${visual.pageCounts.imported} in the import.`
      );
    }
    for (const page of visual.pages) {
      if (page.score < 1) {
        lines.push(`  Page ${page.page}: ${(page.score * 100).toFixed(1)}%`);
      }
    }
  }
  const { approximate, rasterize, drop } = report.summary;
  lines.push(
    `Approximated: ${approximate}. Replaced by a picture: ${rasterize}. Dropped: ${drop}.`
  );
  const verbs = {
    approximate: 'approximated',
    rasterize: 'replaced by a picture',
    drop: 'dropped',
  } as const;
  for (const group of report.constructs) {
    lines.push(`  ${group.count} × ${group.label} (${verbs[group.outcome]})`);
    const places = report.findings
      .filter(
        (finding) =>
          finding.construct === group.construct &&
          finding.outcome === group.outcome
      )
      .slice(0, 5);
    for (const finding of places) {
      lines.push(
        `      at ${finding.where}${finding.detail ? `: ${finding.detail}` : ''}`
      );
    }
    if (group.count > places.length) {
      lines.push(`      and ${group.count - places.length} more`);
    }
  }
  return lines.join('\n');
}
