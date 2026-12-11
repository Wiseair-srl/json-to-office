/**
 * The `highcharts` component: a chart drawn by an export server.
 *
 * Nothing here renders a document. A chart has no OOXML form of its own — it
 * becomes a PNG and then an `image` — so what lives here is the request the
 * export server needs, the theme palette that goes into it, and the image props
 * the result desugars to.
 */

import { ThemeConfig } from '../styles';
import { chartPaletteValues, resolveColor } from '../styles/utils/colorUtils';
import { getAvailableWidthTwips } from '../utils/widthUtils';
import { isNodeEnvironment } from '../utils/environment';

// Import only the types we actually use from shared package
import type { HighchartsProps } from '@json-to-office/shared-docx';
import type { GenerationWarning } from '@json-to-office/shared';
import {
  chartFamilyResolver,
  remoteExportNotice,
  REMOTE_EXPORT_WARNING,
  chartPointsPerPixel,
  POINTS_PER_PIXEL_96DPI,
  withChartFontFaceCss,
  withChartTypography,
  type ChartTypography,
  resolveServiceUrl,
  exportChartImage,
  sendChartRequest,
  CHART_IMAGE_REJECTED_WARNING,
  chartImageRejectedMessage,
  type ChartRenderCache,
  type HighchartsServiceConfig,
  type RasterizeFontFace,
  withChartPresets,
} from '@json-to-office/shared';

// Re-export HighchartsProps for backward compatibility
export type { HighchartsProps } from '@json-to-office/shared-docx';

/**
 * Chart generation result
 */
export interface ChartGenerationResult {
  base64DataUri: string;
  width: number;
  height: number;
  /**
   * Present only when `services.highcharts.acceptImage` refused every image
   * the export server returned: `base64DataUri` is the last of them.
   */
  rejected?: { attempts: number };
}

/**
 * Which node of the document a chart is, as the render manifest names it:
 * `standardPath` is the node's path in the returned `standardDefinition`.
 */
export interface ChartNodeIdentity {
  standardPath?: string;
  id?: string;
}

/**
 * Per-document memo of chart renders. A report that repeats a figure — the
 * same series in a summary and again in its section — pays for it once.
 */
export type ChartCache = ChartRenderCache<ChartGenerationResult>;

const DEFAULT_EXPORT_SERVER_URL = 'http://localhost:7801';

/**
 * The export server this chart will actually be posted to.
 *
 * Exported because the concurrency gate is keyed by it: `desugarExternals`
 * has to know which server a chart is bound for before it lets the request
 * through, and resolving that in two places is how the two would drift.
 */
export function effectiveChartServerUrl(
  props: HighchartsProps,
  servicesConfig: HighchartsServiceConfig | undefined
): string {
  return resolveServiceUrl(
    props.serverUrl,
    servicesConfig?.serverUrl,
    DEFAULT_EXPORT_SERVER_URL
  );
}

/**
 * Generate chart using Highcharts Export Server
 */
/**
 * Refuse a public export server unless the caller opted in, and say so when
 * it did: where the request goes is part of the document's confidentiality.
 */
export function assertExportServerAllowed(
  serverUrl: string,
  servicesConfig: HighchartsServiceConfig | undefined,
  warnings: GenerationWarning[] | undefined
): void {
  const notice = remoteExportNotice(serverUrl, servicesConfig?.allowRemote);
  if (!notice || !warnings) return;
  // The notice is about the destination, not about this chart, so a
  // fifty-chart document should carry it once — fifty identical copies bury
  // whatever else the generation had to say.
  const alreadySaid = warnings.some(
    (warning) =>
      warning.context?.code === REMOTE_EXPORT_WARNING &&
      warning.context?.serverUrl === serverUrl
  );
  if (alreadySaid) return;
  warnings.push({
    component: 'highcharts',
    severity: 'warning',
    message: notice,
    context: { code: REMOTE_EXPORT_WARNING, serverUrl },
  });
}

async function generateChart(
  config: HighchartsProps,
  servicesConfig?: HighchartsServiceConfig,
  warnings?: GenerationWarning[],
  cache?: ChartCache
): Promise<ChartGenerationResult> {
  // Only run in Node.js environments
  if (!isNodeEnvironment()) {
    throw new Error(
      'Highcharts export server requires a Node.js environment. ' +
        'Chart generation is not available in browser environments.'
    );
  }

  const serverUrl = effectiveChartServerUrl(config, servicesConfig);
  assertExportServerAllowed(serverUrl, servicesConfig, warnings);

  const requestBody = chartRequestBody(config);

  return sendChartRequest({
    cache,
    serverUrl,
    concurrency: servicesConfig?.concurrency,
    requestBody,
    send: () => postChart(serverUrl, requestBody, config, servicesConfig),
    // An image the host refused is this chart's alone: an identical chart
    // posts its own request rather than inherit it.
    shareable: (result) => result.rejected === undefined,
  });
}

async function postChart(
  serverUrl: string,
  requestBody: HighchartsExportRequest,
  config: HighchartsProps,
  servicesConfig: HighchartsServiceConfig | undefined
): Promise<ChartGenerationResult> {
  const exported = await exportChartImage(
    serverUrl,
    requestBody,
    servicesConfig
  );

  return {
    base64DataUri: `data:image/png;base64,${exported.base64}`,
    width: config.options.chart.width,
    height: config.options.chart.height,
    ...(exported.rejected ? { rejected: exported.rejected } : {}),
  };
}

/**
 * Say that a chart went in with an image the host refused, naming the chart
 * the way the render manifest does so the host can find it there.
 */
function reportRejectedImage(
  rejected: { attempts: number },
  serverUrl: string,
  identity: ChartNodeIdentity | undefined,
  warnings: GenerationWarning[] | undefined
): void {
  if (!warnings) return;
  const where = identity?.standardPath ?? identity?.id;
  warnings.push({
    component: 'highcharts',
    severity: 'warning',
    message: chartImageRejectedMessage(rejected.attempts, where),
    context: {
      code: CHART_IMAGE_REJECTED_WARNING,
      ...(identity?.standardPath !== undefined
        ? { standardPath: identity.standardPath, kind: 'highcharts' }
        : {}),
      ...(identity?.id !== undefined ? { id: identity.id } : {}),
      attempts: rejected.attempts,
      serverUrl,
    },
  });
}

/**
 * Turn one theme color value into a `#RRGGBB` string, or undefined when it
 * cannot be resolved. The theme schema lets a color be another token's name
 * (`"accent4": "primary"`), so a bare `#` prefix would post "#primary" to the
 * export server; `resolveColor` walks the reference chain and throws on
 * anything unresolvable, which we treat as an unset slot.
 */
function toChartColor(value: string, theme: ThemeConfig): string | undefined {
  // Literal hex passes through untouched — resolveColor would upper-case it,
  // and it rejects the bare (no '#') form the schema still accepts.
  if (/^#?[0-9A-Fa-f]{6}$/.test(value)) {
    return value.startsWith('#') ? value : `#${value}`;
  }
  try {
    return `#${resolveColor(value, theme)}`;
  } catch {
    return undefined;
  }
}

/**
 * The theme's `componentDefaults.highcharts.options` — its
 * `Highcharts.setOptions` — written beneath the author's options, before the
 * palette and the type, which fill only what is still empty after them.
 * `document.props.componentDefaults.highcharts` is already merged over the
 * theme's here, as for every other component. A theme without the key leaves
 * the props as they are.
 */
function withThemePresets(
  config: HighchartsProps,
  theme: ThemeConfig
): HighchartsProps {
  const presets = theme?.componentDefaults?.highcharts;
  if (!presets) return config;
  const options = withChartPresets(config.options, presets);
  return options === config.options ? config : { ...config, options };
}

/**
 * When the Highcharts config sets no top-level `colors`, series render in the
 * Highcharts default palette (blue-first) and ignore the document theme. Inject
 * the theme's chart palette — the same token list PPTX charts resolve — as
 * series colors so charts follow the theme by default. accent4-6 are optional
 * in the theme schema; slots the theme leaves unset are skipped, in both
 * formats, so the palette never carries gaps or repeats and Highcharts wraps
 * the shorter list (see DEFAULT_CHART_THEME_COLORS). A theme declaring
 * `palette.chart` supplies that list instead, in its own order. Explicit
 * `colors` always wins.
 */
function withThemeColors(
  config: HighchartsProps,
  theme: ThemeConfig
): HighchartsProps {
  const options = config.options as Record<string, unknown> | undefined;
  if (!options || options.colors || !theme?.colors) return config;
  const palette = chartPaletteValues(theme).flatMap((value) => {
    const color = toChartColor(value, theme);
    return color ? [color] : [];
  });
  if (palette.length === 0) return config;
  return {
    ...config,
    options: { ...config.options, colors: palette },
  };
}

/** Twips to points. */
const POINTS_PER_TWIP = 1 / 20;
/** Points per image pixel: `image` places a pixel count at 96 dpi. */
const POINTS_PER_PIXEL = POINTS_PER_PIXEL_96DPI;

/**
 * The width, in points, the chart's image takes on the page — the same rule
 * the `image` it desugars to applies: a number is pixels at 96 dpi, a
 * percentage is of the content width, and a height alone scales the width
 * with it. Undefined when nothing places it, which the caller reads as 96 dpi.
 *
 * A percentage is of the page's text width even when the chart stands in a
 * narrower text box or column, where its image is then placed. Charts render
 * while externals are desugared, before layout and before the compiler knows
 * what holds each component — the export call is asynchronous and compilation
 * is not — so the box is not known here without a second copy of the
 * compiler's container rules. The image is still set to fit the box, and its
 * type comes out proportionally smaller there.
 */
function placedWidthPt(
  config: HighchartsProps,
  theme: ThemeConfig
): number | undefined {
  const { width, height } = config;
  const chart = config.options.chart;
  if (typeof width === 'number') return width * POINTS_PER_PIXEL;
  if (typeof width === 'string') {
    const contentWidthPt = getAvailableWidthTwips(theme) * POINTS_PER_TWIP;
    return (parseFloat(width) / 100) * contentWidthPt;
  }
  if (typeof height === 'number' && chart.height > 0) {
    return (height / chart.height) * chart.width * POINTS_PER_PIXEL;
  }
  return undefined;
}

function toHex(token: string, theme: ThemeConfig): string {
  return `#${resolveColor(token, theme)}`;
}

/**
 * The document's type, read off the resolved theme. `chartLabel` and `source`
 * are the roles a theme declares for exactly this (see the shared design
 * system); without them the labels sit one point under the body and the
 * source one under that, which is where a report sets them anyway. The title
 * takes the heading face at the `heading3` size, the level a figure title
 * reads as on the page.
 */
function themeChartTypography(theme: ThemeConfig): ChartTypography {
  const styles = (theme.styles ?? {}) as Record<
    string,
    | {
        size?: number;
        bold?: boolean;
        fontWeight?: number;
      }
    | undefined
  >;
  const family = chartFamilyResolver(theme);
  const bodyPt = styles.normal?.size ?? theme.fonts.body.size ?? 11;
  const label = styles.chartLabel;
  const heading = styles.heading3;
  const labelPt = label?.size ?? Math.max(bodyPt - 1, 6);
  return {
    bodyFamily: family(theme.fonts.body.family),
    headingFamily: family(theme.fonts.heading.family),
    textColor: toHex('textPrimary', theme),
    mutedColor: toHex('textSecondary', theme),
    labelPt,
    labelWeight: label?.fontWeight ?? (label?.bold ? 700 : undefined),
    titlePt: heading?.size ?? bodyPt + 2,
    titleWeight:
      heading?.fontWeight ?? (heading?.bold === false ? undefined : 700),
    sourcePt: styles.source?.size ?? Math.max(labelPt - 1, 6),
  };
}

/**
 * Set the chart in the document's type: family, sizes and ink written beneath
 * whatever the author styled, scaled to the width the image is placed at.
 */
function withThemeTypography(
  config: HighchartsProps,
  theme: ThemeConfig
): HighchartsProps {
  if (!theme?.fonts?.body?.family || !theme.fonts.heading?.family) {
    return config;
  }
  return {
    ...config,
    options: withChartTypography(
      config.options,
      themeChartTypography(theme),
      chartPointsPerPixel(
        config.options.chart.width,
        placedWidthPt(config, theme)
      )
    ) as HighchartsProps['options'],
  };
}

/**
 * Hand the export server the bytes of every staged face of the families the
 * chart is set in, as `@font-face` rules ahead of the author's own CSS, so a
 * registered font draws from the document's bytes rather than from a
 * lookalike. Nothing is added when no face matches: a document set in safe
 * fonts posts the same body it always did.
 */
function withChartFontFaces(
  config: HighchartsProps,
  theme: ThemeConfig,
  faces: readonly RasterizeFontFace[] | undefined
): HighchartsProps {
  if (!faces?.length || !theme?.fonts) return config;
  return withChartFontFaceCss(config, faces, [
    theme.fonts.body.family,
    theme.fonts.heading.family,
  ]);
}

/**
 * Every transformation the library applies to a chart before posting it: the
 * theme's presets beneath the author's options, the theme palette, the
 * document's type scaled to the placed width, and the `@font-face` rules of
 * the faces the export server is handed.
 */
function resolveChartConfig(
  props: HighchartsProps,
  theme: ThemeConfig,
  fonts: readonly RasterizeFontFace[] | undefined
): HighchartsProps {
  return withChartFontFaces(
    withThemeTypography(
      withThemeColors(withThemePresets(props, theme), theme),
      theme
    ),
    theme,
    fonts
  );
}

/** The export server's request for a chart whose config is resolved. */
function chartRequestBody(config: HighchartsProps): HighchartsExportRequest {
  return {
    infile: config.options,
    type: 'png',
    b64: true,
    scale: config.scale,
    // Forward resources verbatim only when present so the payload stays
    // byte-identical to before for callers that omit it.
    ...(config.resources ? { resources: config.resources } : {}),
  };
}

/** The body posted to the export server's `/export` for one chart. */
export type HighchartsExportRequest = {
  /** The chart's effective Highcharts options. */
  infile: HighchartsProps['options'];
  type: 'png';
  b64: true;
  scale: HighchartsProps['scale'];
  resources?: HighchartsProps['resources'];
};

/**
 * The request the render posts for a chart with these props, under the theme
 * the chart is rendered with — already resolved: design system materialized,
 * document defaults merged, the section's page applied. The render and
 * `resolveHighchartsRequest` both build their request here.
 */
export function resolveChartRequest(
  props: HighchartsProps,
  renderTheme: ThemeConfig,
  fontFaces?: readonly RasterizeFontFace[]
): HighchartsExportRequest {
  return chartRequestBody(resolveChartConfig(props, renderTheme, fontFaces));
}

/**
 * Map a chart's props to the `image` props it desugars to.
 *
 * Shared by the render-time component and the DocxIR desugaring pass so the two
 * cannot drift on the one decision that is not obvious: an explicit `width` or
 * `height` on the component replaces the chart's own canvas size outright,
 * rather than merging with it — stating one and inheriting the other would
 * distort the chart.
 *
 * `keepNext` and `keepLines` pass through as written: they are paragraph
 * controls, and the image's paragraph is the only one a chart has.
 */
export async function renderChartToImageProps(
  props: HighchartsProps,
  theme: ThemeConfig,
  servicesConfig?: HighchartsServiceConfig,
  chartFonts?: readonly RasterizeFontFace[],
  warnings?: GenerationWarning[],
  cache?: ChartCache,
  identity?: ChartNodeIdentity
): Promise<Record<string, unknown>> {
  const config = resolveChartConfig(props, theme, chartFonts);
  // The PNG is shared between identical charts; these props are not. Two
  // charts can post the same body and still be placed differently, and
  // `hasConfigDimensions` below reads the component, not the render.
  const chart = await generateChart(config, servicesConfig, warnings, cache);
  if (chart.rejected) {
    reportRejectedImage(
      chart.rejected,
      effectiveChartServerUrl(config, servicesConfig),
      identity,
      warnings
    );
  }

  const hasConfigDimensions =
    config.width !== undefined || config.height !== undefined;

  return {
    base64: chart.base64DataUri,
    width: hasConfigDimensions ? config.width : chart.width,
    height: hasConfigDimensions ? config.height : chart.height,
    alignment: 'center',
    ...(config.keepNext !== undefined ? { keepNext: config.keepNext } : {}),
    ...(config.keepLines !== undefined ? { keepLines: config.keepLines } : {}),
  };
}
