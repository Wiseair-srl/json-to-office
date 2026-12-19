/**
 * The IR-based DOCX generation path.
 *
 * Normalisation, theme resolution, font resolution, desugaring of the
 * service-backed components, structure and layout — and then, instead of
 * building renderer objects directly, it compiles to DocxIR, checks the
 * selected backend can express what the document needs, and hands the IR to an
 * adapter.
 *
 * The shape is deliberate: everything asynchronous or fallible happens before
 * compilation, so compiling is a pure function of the document plus the
 * resources already in hand. Two compilations of the same document give the
 * same IR, which is what makes the IR comparable, cacheable and snapshottable.
 */

import { assertRendererSupports } from '@json-to-office/shared/rendering';
import type { GenerationWarning, ServicesConfig } from '@json-to-office/shared';
import type { EmbeddedFontFace, FontRuntimeOpts } from '@json-to-office/shared';
import { resolveDocumentFonts } from './fontResolution';
import {
  toChartFontFaces,
  toRasterizeFontFaces,
} from '@json-to-office/shared/fonts/node';
import { embedsFonts, selectEmbeddedFonts } from './fontEmbedding';
import { collectVisualProps } from './prerasterizeVisuals';
import { containsComponent } from './componentTransform';
import { desugarExternals } from './desugarExternals';
import { loadImageResources } from './imageResources';
import {
  compileDocument,
  type BlockOrigins,
  type ImageOrigins,
  type UnsupportedComponent,
} from '../ir/compiler';
import { tagNodeOrigins } from './nodeOrigin';
import type { DocxIR } from '../ir/types';
import { resolveDocxRenderer } from '../renderers/registry';
import type { DocxRendererId } from '../renderers/types';
import type { ThemeConfig } from '../styles';
import type { ReportComponentDefinition } from '../types';
import { resolveGenerationDate } from '../utils/packageDocument';
import type { GenerationThemeContext } from './generationContext';
import { runWithBaseDir, runWithWarnings } from '../utils/generationContext';
import { applyLayout } from './layout';
import { processResolvedDocument, resolveDocumentTree } from './structure';
import { prepareDocxQualityDocument } from '../quality/facts';
import type { DocxQualityFact, DocxQualityModel } from '../quality/facts';
import type { PreparedDocument } from '@json-to-office/quality';

export interface IrDocxGenerationOptions {
  customThemes?: Record<string, ThemeConfig>;
  services?: ServicesConfig;
  fonts?: FontRuntimeOpts;
  warnings?: GenerationWarning[];
  baseDir?: string;
  deterministic?: boolean;
  generatedAt?: string | Date;
  /** Backend to render with. Defaults to `docxjs`. */
  renderer?: DocxRendererId;
  /**
   * Rasterize a PNG fallback for each inline SVG. Defaults to true.
   *
   * Only readers older than Word 2016 draw that raster; everything current
   * draws the vector. Producing it is the dominant cost of a document whose
   * artwork is many small SVGs, so it can be turned off.
   */
  svgRasterFallback?: boolean;
  /**
   * A prologue already run by the caller.
   *
   * The plugin path has to resolve the theme before it expands custom
   * components — a component's `render` is handed the resolved theme — and
   * normalises the tree that expansion produced. Passing that result in means
   * the prologue runs once rather than twice, which matters because the
   * export-mode pre-pass inside it rewrites the document.
   */
  context?: GenerationThemeContext;
  /** Reuse the canonical prologue shared with quality analysis. */
  prepared?: PreparedDocument<DocxQualityModel, DocxQualityFact>;
}

export interface IrDocxGenerationResult {
  buffer: Buffer;
  warnings: GenerationWarning[];
  /** The IR the bytes were rendered from. */
  ir: DocxIR;
  /** The standard-definition node each image in `ir` was lowered from. */
  imageOrigins: ImageOrigins;
}

/**
 * Thrown when the compiler meets something it does not lower yet.
 *
 * Silently dropping it would be worse than failing: the document would look
 * complete and not be. This disappears as the compiler covers the surface.
 */
export class UncompiledComponentError extends Error {
  public readonly code = 'UNCOMPILED_COMPONENT';
  public readonly components: readonly UnsupportedComponent[];

  constructor(components: readonly UnsupportedComponent[]) {
    const names = [...new Set(components.map((c) => c.name))]
      .map((n) => `"${n}"`)
      .join(', ');
    super(
      `The DocxIR compiler does not lower ${names} yet, so the IR path would ` +
        `drop ${components.length} item(s):\n` +
        components
          .map(
            (c) =>
              `  - ${c.name} at ${c.path}${c.detail ? ` (${c.detail})` : ''}`
          )
          .join('\n')
    );
    this.name = 'UncompiledComponentError';
    this.components = [...components];
  }
}

export interface CompiledDocx {
  ir: DocxIR;
  theme: ThemeConfig;
  warnings: GenerationWarning[];
  required: ReturnType<typeof compileDocument>['required'];
  unsupported: UnsupportedComponent[];
  /** The standard-definition node each image in `ir` was lowered from. */
  imageOrigins: ImageOrigins;
  /** The component and string each text paragraph of `ir` came from. */
  blockOrigins: BlockOrigins;
  /**
   * The font faces `embed` mode writes into the package; empty in every other
   * mode. Kept beside the IR rather than in it: they are a resource of this
   * render, chosen for the renderer that will write it, not something the
   * document says, and the IR stays the same in every mode.
   */
  embeddedFonts: EmbeddedFontFace[];
}

/**
 * Compile a report definition to DocxIR without rendering it.
 *
 * Scoped rather than plain: a relative image path resolves against the
 * document's own directory, and leaf utilities report warnings into the
 * caller's collector, both through async-local state that has to be entered
 * before the walk begins.
 */
export async function compileDocumentToIr(
  document: ReportComponentDefinition,
  options: IrDocxGenerationOptions = {},
  collector?: GenerationWarning[]
): Promise<CompiledDocx> {
  const warnings = collector ?? options.warnings ?? [];
  return runWithWarnings(warnings, () =>
    runWithBaseDir(options.baseDir, () =>
      compileDocumentScoped(document, options, warnings)
    )
  );
}

async function compileDocumentScoped(
  document: ReportComponentDefinition,
  options: IrDocxGenerationOptions,
  warnings: GenerationWarning[]
): Promise<CompiledDocx> {
  // Authoring shorthand — string children, bare props, nested containers — is
  // expanded before anything reads the tree, exactly as every other caller
  // does. Skipping it would make the IR path see a different document from the
  // one the rest of the pipeline sees.
  const prepared =
    options.prepared ??
    prepareDocxQualityDocument(document, {
      customThemes: options.customThemes,
      fonts: options.fonts,
      warnings,
      context: options.context,
      renderer: options.renderer,
    });
  const { context } = prepared.model;

  // Fonts resolve for the LibreOffice preview stager's side-channel:
  // `resolveDocumentFonts` fires `fonts.onResolved` when a listener is
  // registered. Only `embed` mode writes the bytes into the package.
  //
  // A `visual` is rasterized by an out-of-process LibreOffice that needs the
  // real font files, so a visual-bearing document forces materialisation even
  // with no listener. Gated on that check so a fontless-by-design build still
  // pays no network cost.
  //
  // A `highcharts` is drawn by an export server's browser, which likewise
  // needs the bytes of any registered face to set the chart in the document's
  // type, so a chart-bearing document materialises for the same reason.
  //
  // `embed` materialises because the bytes are what it ships. Decided against
  // the renderer this render will use — the same id `renderScoped` resolves —
  // so a backend that cannot embed falls back to custom before anything is
  // fetched for it.
  const hasVisual = collectVisualProps(context.document).length > 0;
  const hasHighcharts = containsComponent(context.document, 'highcharts');
  // A document that asks for its fonts embedded (`props.embedFonts`) gets the
  // `embed` mode when the caller names none; a mode the caller names wins.
  const fonts =
    options.fonts?.mode === undefined &&
    (context.document.props as { embedFonts?: boolean } | undefined)
      ?.embedFonts === true
      ? { ...options.fonts, mode: 'embed' as const }
      : options.fonts;
  const embedding = embedsFonts(fonts, options.renderer, warnings);
  const resolvedFonts = await resolveDocumentFonts(
    context.document,
    context.theme,
    fonts,
    warnings,
    hasVisual || hasHighcharts || embedding
  );
  const embeddedFonts = embedding
    ? selectEmbeddedFonts(resolvedFonts, warnings)
    : [];
  // Gated on the ENCODED faces, not on how many fonts resolved: a safe-only
  // font resolves to an entry with no sources, which encodes to nothing, and a
  // document with only safe fonts must send no `fonts` key at all so its
  // rasterize request — and so its cache key — is unchanged.
  const visualFonts = hasVisual
    ? toRasterizeFontFaces(resolvedFonts, warnings)
    : [];
  const chartFonts = hasHighcharts ? toChartFontFaces(resolvedFonts) : [];

  // Charts and visuals become images before anything else reads the tree: they
  // are the only components that need a service, and past this point nothing
  // does. They read the theme the document is rendered with — the context's,
  // with `props.componentDefaults` merged over it — so a chart preset the
  // document states reaches its charts as a table default reaches its tables.
  //
  // What goes in is a copy of the document whose every node knows its path in
  // it, so each image the compiler lowers can say where it came from (see
  // `nodeOrigin.ts`). The tags are invisible to everything that serializes,
  // so the bytes do not change.
  const desugared = await desugarExternals(tagNodeOrigins(context.document), {
    theme: prepared.model.document.theme,
    ...(options.services ? { services: options.services } : {}),
    ...(options.baseDir !== undefined ? { baseDir: options.baseDir } : {}),
    ...(visualFonts.length > 0 ? { visualFonts } : {}),
    ...(chartFonts.length > 0 ? { chartFonts } : {}),
    warnings,
  });

  // One date for the whole build: the metadata Word shows, the `{DATE}` a
  // paragraph resolves and the timestamps the package is pinned to all have to
  // agree, or a document says it was made at two different moments.
  const resolved =
    desugared === context.document
      ? prepared.model.document
      : resolveDocumentTree(desugared, context.theme);
  const structure = await processResolvedDocument(
    desugared,
    resolved,
    context.themeName,
    resolveGenerationDate(options)
  );
  const layout = applyLayout(
    structure.sections,
    context.theme,
    context.themeName
  );
  // Image bytes are fetched up front so compilation itself stays synchronous
  // and pure: same document, same map, same IR.
  const images = await loadImageResources(
    layout.sections.flatMap((section) => [
      ...section.components,
      ...(Array.isArray(section.header) ? section.header : []),
      ...(Array.isArray(section.footer) ? section.footer : []),
    ])
  );
  const compiled = compileDocument(structure, layout, warnings, images, {
    // A caller that collects nothing still needs to hear about a dropped
    // value, so warnings go to the console when there is no collector.
    echoWarnings: options.warnings === undefined,
  });

  return {
    ir: compiled.ir,
    theme: context.theme,
    warnings: compiled.warnings,
    required: compiled.required,
    unsupported: compiled.unsupported,
    imageOrigins: compiled.imageOrigins,
    blockOrigins: compiled.blockOrigins,
    embeddedFonts,
  };
}

/** Generate a `.docx` buffer through DocxIR and the selected renderer. */
export async function generateBufferViaIr(
  document: ReportComponentDefinition,
  options: IrDocxGenerationOptions = {}
): Promise<IrDocxGenerationResult> {
  const warnings = options.warnings ?? [];
  // The same scope covers rendering, not only compiling: an adapter reports
  // through the same leaf helpers, and a warning raised while packaging bytes
  // belongs to the caller that asked for them.
  //
  // `options` is passed through unchanged, so the compiler can still tell
  // whether the caller supplied a collector — a caller that did not still
  // needs to hear about a dropped value, on the console.
  return runWithWarnings(warnings, () =>
    runWithBaseDir(options.baseDir, () =>
      renderScoped(document, options, warnings)
    )
  );
}

async function renderScoped(
  document: ReportComponentDefinition,
  options: IrDocxGenerationOptions,
  warnings: GenerationWarning[]
): Promise<IrDocxGenerationResult> {
  const compiled = await compileDocumentToIr(document, options, warnings);

  if (compiled.unsupported.length > 0) {
    throw new UncompiledComponentError(compiled.unsupported);
  }

  const renderer = await resolveDocxRenderer(options.renderer);
  assertRendererSupports(compiled.required, renderer);

  const bytes = await renderer.render(compiled.ir, {
    ...(options.deterministic !== undefined
      ? { deterministic: options.deterministic }
      : {}),
    ...(options.generatedAt !== undefined
      ? { generatedAt: toDate(options.generatedAt) }
      : {}),
    ...(options.svgRasterFallback !== undefined
      ? { svgRasterFallback: options.svgRasterFallback }
      : {}),
    ...(compiled.embeddedFonts.length > 0
      ? { embeddedFonts: compiled.embeddedFonts }
      : {}),
    warnings: compiled.warnings,
  });

  return {
    buffer: Buffer.from(bytes),
    warnings: compiled.warnings,
    ir: compiled.ir,
    imageOrigins: compiled.imageOrigins,
  };
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}
