// Host-side operations shared by the CLI, the playground server and the MCP
// server: format adapters, the LibreOffice rasterizer and font staging.
// Deliberately free of terminal/UI dependencies — see `diagnostics.ts`.

// Format adapters
export {
  type FormatName,
  type FormatAdapter,
  type GeneratorOptions,
  type GeneratorResult,
  DocxFormatAdapter,
  PptxFormatAdapter,
  createAdapter,
} from './format-adapter.js';

// PPTX rasterizer (backs docx `visual` components)
export {
  createLibreOfficePptxRasterizer,
  createLibreOfficePptxBatchRasterizer,
  getRasterizerCacheStats,
  clearRasterizerCache,
  type RasterizerCacheStats,
} from './pptx-rasterizer.js';

// PDF text geometry — rendered ground truth for the quality estimators
export {
  parsePdfTextBbox,
  extractPdfTextGeometry,
  pdftotextAvailable,
  type PdfTextWord,
  type PdfTextLine,
  type PdfTextPage,
} from './pdf-text-geometry.js';
export {
  extractPdfPageInk,
  inkedRows,
  INK_DPI,
  INK_THRESHOLD,
  pageInkFromPgm,
  parsePgm,
  type ExtractPdfPageInkOptions,
  type PdfPageInk,
  type Pgm,
} from './pdf-page-ink.js';

// Rendered-certainty pass (#344) — findings from the preview PDF, mapped
// back to authored pointers.
export {
  parsePdfFonts,
  extractPdfFonts,
  pdffontsAvailable,
  familyRendered,
  type PdfFontInfo,
} from './pdf-fonts.js';
export {
  analyzeRenderedDocument,
  VISIBLE_SPILL_PT,
  type RenderedAnalysis,
  type RenderedAnalysisInput,
  type RenderedAnalysisSummary,
  type RenderedMapping,
  type RenderedTextEntry,
  type RequestedFont,
} from './rendered-analysis.js';
export {
  renderedInventoryFromFacts,
  requestedFontsFromFacts,
} from './rendered-inventory.js';
export {
  RENDERED_QUALITY_RULES,
  type RenderedRuleId,
} from './rendered-rules.js';
export {
  assignInventory,
  authoredTextForMatch,
  normalizeForMatch,
  readingOrder,
  type InventoryEntry,
  type InventoryMatch,
  type MappingStatus,
  type TextOccurrence,
} from './rendered-text-match.js';

// Block boundary matrix (#343) — the inventory of every JSON block definition
// the playground templates embed, with the conditions each is supported on,
// and the boundary documents the static and rendered suites judge.
export {
  enumerateBlockDefinitions,
  generateBlockMatrix,
  generateMatrixCases,
  blockCaseDocument,
  reportCaseDocument,
  deckBlockCaseDocument,
  deckReportCaseDocument,
  boundaryInvocation,
  boundarySlotValue,
  overBudgetInvocation,
  widestNumber,
  FALLBACK_FONTS,
  PPTX_FALLBACK_FONTS,
  PPTX_CANVAS_SIZE,
  MATRIX_IMAGE,
  type BlockMatrixCase,
  type BlockMatrixDefinition,
  type BlockMatrixOptions,
  type CaseConditions,
  type DeckCaseConditions,
  type MatrixCase,
  type MatrixCanvas,
  type MatrixEdge,
  type MatrixFont,
  type MatrixSelection,
} from './block-matrix.js';
export {
  buildMatrixInventory,
  describeInventory,
  inventoryGaps,
  matrixUniverse,
  templateFormat,
  type MatrixBlueprintSource,
  type MatrixConditions,
  type MatrixExclusion,
  type MatrixFormat,
  type MatrixInventory,
  type MatrixInventoryEntry,
  type MatrixInventoryOptions,
  type MatrixInventoryTemplate,
  type MatrixProfileSource,
  type MatrixTemplateSource,
} from './matrix-inventory.js';

// LibreOffice font staging — used by the rasterizer above and by the
// playground's PDF-preview converter in `@json-to-office/jto`.
export {
  getFontStager,
  NoopFontStager,
  FontconfigStager,
  WindowsFontStager,
  MacOSCoreTextStager,
  type FontStager,
  type FontStageHandle,
  type FontStageOptions,
} from './font-staging/index.js';

// Diagnostics sink — hosts install one, this package never writes a stream.
export {
  emitDiagnostic,
  runWithDiagnosticSink,
  stderrDiagnosticSink,
  type DiagnosticSink,
  type DiagnosticTone,
} from './diagnostics.js';

export {
  VisualCompareUnavailableError,
  compareDocx,
  compareDocxPairs,
  resaveDocx,
  comparePageImages,
  diffImage,
  parsePpm,
  renderDocxPages,
  visualCompareAvailable,
  type CompareDocxOptions,
  type ComparePageOptions,
  type DocxComparison,
  type DocxPageComparison,
  type PageComparison,
  type PageImage,
  type RenderDocxOptions,
} from './docx-visual-compare.js';

export {
  formatImportCoverage,
  importDocxWithCoverage,
  type ImportCoverageOptions,
  type ImportCoverageReport,
  type ImportVisualScore,
  type ImportedDocxWithCoverage,
} from './docx-import-coverage.js';
