// Version information
export function getCoreVersion(): string {
  return 'Core v1.0.0';
}

// Core functional API — buffer and file oriented. No export returns or accepts
// a renderer-native object; the backend is chosen with the `renderer` option.
export {
  generateBufferFromJson,
  generateBufferWithWarnings,
  generateBufferFromConfig,
  generateBufferFromFile,
  generateAndSaveFromJson,
  generateAndSaveFromFile,
  validateJsonSchema,
  isReportComponentDefinition,
  DocumentGenerator as CoreDocumentGenerator,
  type DocxGenerationResult,
} from './core/generator';

// Renderer selection. The IR itself stays internal to this package for now.
export type { DocxRendererId } from './renderers/types';
export { DEFAULT_DOCX_RENDERER_ID } from './renderers/types';
export {
  docxRendererIds,
  docxRendererStatuses,
  isDocxRendererId,
} from './renderers/registry';
export { UncompiledComponentError } from './core/generateFromIr';

// Importing a .docx as authoring JSON, and bringing Word corrections back.
// The IR the importer reads into stays internal, like the compiler's.
export {
  DEFAULT_IMPORT_LIMITS,
  DocxImportError,
  decideImport,
  importDocx,
  summarizeFindings,
} from './import';
export type {
  BlockOrigin,
  DocxImportErrorCode,
  DocxImportLimits,
  ImportConstruct,
  ImportDocxOptions,
  ImportFinding,
  ImportOutcome,
  ImportReport,
  ImportedDocx,
  ImportedNode,
} from './import';
export {
  applyCorrections,
  ComparisonTooLargeError,
  diffWords,
  proposeCorrections,
} from './import/corrections';
export type {
  CorrectionPatch,
  CorrectionsResult,
  ProposeCorrectionsOptions,
  TextChange,
  UnappliedEdit,
} from './import/corrections';

// Formulas: whether the selected renderer can write each one, path-addressed.
export { checkDocxFormulas } from './core/formulaCheck';

// Visual flattening (desugar `visual` → `image` for portable, service-free docs)
export {
  flattenVisuals,
  type FlattenVisualsOptions,
} from './core/flattenVisuals';

export {
  getVisualPrepassStats,
  resetVisualPrepassStats,
  type VisualPrepassStats,
} from './core/prerasterizeVisuals';

// Chart export-server counters (bounded concurrency, dedupe, retries)
export {
  getChartRequestStats,
  resetChartRequestStats,
  type ChartRequestStats,
} from '@json-to-office/shared';

// Legacy class-based API is now removed - use functional API above

// Runtime exports (only type guards and functions)
export {
  // Type guards
  isReportComponent,
  isSectionComponent,
  isHeadingComponent,
  isParagraphComponent,
  isColumnsComponent,
  isImageComponent,
  isStatisticComponent,
  isTableComponent,
  isListComponent,
  isHighchartsComponent,
  isVisualComponent,
} from './types/index';

// Export core-specific types only
export type {
  ReportComponentDefinition,
  ReportComponentDefinitionFor,
  // Core-specific types
  ImageContent,
  StatisticContent,
  TableData,
  SectionProperties,
  ColumnSettings,
  PageSizeOptions,
  PageMarginOptions,
  PageNumberOptions,
  PageBorderOptions,
  RenderContext,
} from './types/index';

// Utilities
export * from './utils/formatters';
export { isNodeEnvironment, hasNodeBuiltins } from './utils/environment';

// Design-quality analysis (#216)
export { analyzeDocxQuality } from './quality/preflight';
export type {
  DocxQualityAnalysisOptions,
  DocxQualityOptions,
} from './quality/preflight';
export {
  prepareDocxQualityDocument,
  type DocxHeadingFact,
  type DocxQualityFact,
  type DocxQualityModel,
  type DocxTableWidthFact,
  type PrepareDocxQualityOptions,
} from './quality/facts';
export {
  collectDocxTextInventory,
  type DocxTextFact,
  type DocxTextRole,
} from './quality/text-inventory';
export {
  DOCX_DEFAULT_QUALITY_PROFILE,
  DOCX_QUALITY_PROFILES,
  DOCX_QUALITY_RULES,
  docxQualityEngine,
  declaredDocxQualityProfile,
  resolveDocxQualityProfile,
} from './quality/rules';
export {
  generateWarningsDocument,
  formatWarningsText,
} from './utils/warningsDocument';

// Styles and themes
export {
  themes,
  minimalTheme,
  devportalTheme,
  vermilionTheme,
  consultingTheme,
} from './styles/index';

// Document archetypes as data, and the scaffold that instantiates one.
export {
  DOCX_BLUEPRINTS,
  docxBlueprint,
  instantiateDocxBlueprint,
} from './blueprints';
export type {
  BlueprintFillEntry,
  InstantiateBlueprintOptions,
  InstantiatedBlueprint,
} from './blueprints';

// Document-local JSON block composition.
export { expandBlocks, toAuthoredPointer, blockSlotBudgets } from './blocks';
export type { BlockSourceMap, ExpandedBlocks, BlockSlotBudget } from './blocks';
export type { ThemeName } from './styles/index';

// JSON Theme System
export {
  loadThemeFromJson,
  loadThemeFromFile,
  exportThemeToJson,
  validateThemeJsonString,
  ThemeValidationError,
  ThemeParseError,
  ThemeFileError,
  createMinimalTheme,
} from './themes/json/index';

// Examples and utilities
export {
  examples,
  getExample,
  getExampleNames,
  loadJsonExample,
} from './templates/documents/index';
export { runExample } from './utils/exampleRunner';

// Export component implementations
import './components/index';

// Re-export types from components (excluding those that come from shared)
export type {
  // ChartGenerationResult is specific to the component implementation
  ChartGenerationResult,
  ChartNodeIdentity,
} from './components/highcharts';

// A chart's effective options — what the render posts to the export server
export {
  resolveHighchartsOptions,
  resolveHighchartsRequest,
  type ResolveHighchartsOptionsInput,
  type HighchartsExportRequest,
} from './components/highchartsOptions';

// Note: TextSpaceAfterProps and HighchartsProps types are now in shared package
// and should be imported from there to maintain single source of truth

// Plugin System API
export {
  // Core plugin functions
  createComponent,
  createVersion,
  createDocumentGenerator,

  // Validation utilities
  validateComponentProps,
  validateDocument,
  cleanComponentProps,
  ComponentValidationError,
  UnknownPreservedComponentError,
  RENDER_MANIFEST_UNAVAILABLE,

  // Schema utilities
  generatePluginDocumentSchema,
  exportPluginSchema,
  generateComponentSchemas,
  mergeSchemas,

  // Types
  type CustomComponent,
  type ComponentVersion,
  type ComponentVersionMap,
  type RenderFunction,
  type RenderContext as ComponentRenderContext,
  type DocumentGenerator,
  type DocumentGeneratorOptions,
  type GenerateOptions,
  type GenerateFileOptions,
  type BufferGenerationResult,
  type FileGenerationResult,
  type RenderManifest,
  type RenderManifestEntry,
  type RenderManifestPart,
  type StandardDefinitionResult,
  type QualityPreparationResult,
  type ValidationResult,
  type ValidationError,

  // Type utilities for custom components
  type ExtractCustomComponentType,
  type CustomComponentUnion,
  type ExtendedComponentDefinition,
  type ExtendedReportComponent,
  type InferCustomComponents,
} from './plugin/index';

// Plugin types
export type {
  PluginComponent,
  PluginRenderFunction,
  PluginValidationError,
  PluginValidationResult,
} from './types/plugin';
