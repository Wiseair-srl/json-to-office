/**
 * Bracketed spans: `[text]{attributes}`, the inline syntax for local run
 * formatting, after Pandoc's.
 *
 * Two jobs, both pure: find the spans in a string, and read an attribute block
 * into run formatting. What a span's text becomes is the compiler's business.
 *
 * A brace block makes a span only when it starts with `.` or holds a `=`. That
 * is what keeps it apart from a placeholder, which is a bare identifier
 * (`{PAGE}`, `{SEQ:figure}`), and from braces that are simply text (`{0, 1}`).
 */

/**
 * The run formatting a span can state. Structurally a subset of the IR's run
 * formatting, declared here so the schema package does not depend on the IR.
 */
export interface SpanRunFormatting {
  fontFamily?: string;
  /** Half-points. */
  sizeHalfPoints?: number;
  color?: { hex: string };
  underline?: { type: string };
  strike?: boolean;
  doubleStrike?: boolean;
  superScript?: boolean;
  subScript?: boolean;
  smallCaps?: boolean;
  allCaps?: boolean;
  highlight?: string;
  shading?: { fill: { hex: string } };
  /** Horizontal scale, percent. */
  scalePercent?: number;
  /** Twentieths of a point. */
  characterSpacingTwentieths?: number;
  language?: string;
  noProof?: boolean;
}

/** A span that cannot be read. Never rendered as the characters written. */
export class InlineSpanError extends Error {
  constructor(
    message: string,
    /** The span as authored, for the diagnostic. */
    readonly span: string
  ) {
    super(`${message} in "${span}"`);
    this.name = 'InlineSpanError';
  }
}

export interface InlineSpan {
  /** Offset of the opening `[`. */
  start: number;
  /** Offset just past the closing `}`. */
  end: number;
  /** The bracketed text, as authored. */
  inner: string;
  /** The attribute block, without its braces. */
  attributes: string;
  /** The whole span, as authored. */
  raw: string;
}

/** A stretch of text the scanner must not read, such as a `\(…\)` formula. */
export interface OpaqueRange {
  index: number;
  length: number;
}

const ESCAPABLE = '*_[]{}\\';

/**
 * Find every span in `text`, outermost first and never overlapping.
 *
 * A balanced-bracket scan rather than a regular expression, because a span may
 * wrap a link — `[[text](url)]{color=…}` — and no expression counts brackets.
 * An escaped metacharacter and an opaque range are both skipped whole.
 */
export function scanSpans(
  text: string,
  opaque: readonly OpaqueRange[] = []
): InlineSpan[] {
  if (!text.includes(']{')) return [];
  const spans: InlineSpan[] = [];

  /** The offset to resume at when `at` starts something to skip, else `at`. */
  const skip = (at: number): number => {
    for (const range of opaque) {
      if (at >= range.index && at < range.index + range.length) {
        return range.index + range.length;
      }
    }
    if (text[at] === '\\' && ESCAPABLE.includes(text[at + 1] ?? '\0')) {
      return at + 2;
    }
    return at;
  };

  // Every bracket's partner, found in one pass, so text with many unbalanced
  // `[` is not rescanned to its end once per bracket. A `[` the pass never
  // lands on (reachable only through an odd opaque range) falls back to a scan.
  const partner = new Map<number, number>();
  {
    const open: number[] = [];
    for (let at = 0; at < text.length; ) {
      const next = skip(at);
      if (next !== at) {
        at = next;
        continue;
      }
      if (text[at] === '[') {
        open.push(at);
        partner.set(at, -1);
      } else if (text[at] === ']' && open.length > 0) {
        partner.set(open.pop()!, at);
      }
      at += 1;
    }
  }

  const closingBracket = (open: number): number => {
    const known = partner.get(open);
    if (known !== undefined) return known;
    let depth = 0;
    for (let at = open; at < text.length; ) {
      const next = skip(at);
      if (next !== at) {
        at = next;
        continue;
      }
      if (text[at] === '[') depth += 1;
      else if (text[at] === ']') {
        depth -= 1;
        if (depth === 0) return at;
      }
      at += 1;
    }
    return -1;
  };

  const closingBrace = (open: number): number => {
    for (let at = open + 1; at < text.length; ) {
      const next = skip(at);
      if (next !== at) {
        at = next;
        continue;
      }
      if (text[at] === '}') return at;
      if (text[at] === '{') return -1;
      at += 1;
    }
    return -1;
  };

  for (let at = 0; at < text.length; ) {
    const next = skip(at);
    if (next !== at) {
      at = next;
      continue;
    }
    if (text[at] === '[') {
      const close = closingBracket(at);
      if (close !== -1 && text[close + 1] === '{') {
        const end = closingBrace(close + 1);
        if (end !== -1) {
          const attributes = text.slice(close + 2, end);
          if (isAttributeBlock(attributes)) {
            spans.push({
              start: at,
              end: end + 1,
              inner: text.slice(at + 1, close),
              attributes,
              raw: text.slice(at, end + 1),
            });
            at = end + 1;
            continue;
          }
        }
      }
    }
    at += 1;
  }
  return spans;
}

/**
 * Markdown link syntax, as the compiler reads it: group 2 is the destination,
 * title included.
 */
const LINK = /\[([^\]]+)\]\(((?:[^)\s]+\s+(?:"[^"]*"|'[^']*')\s*)|[^)]+)\)/g;

/** A `{NAME}` placeholder, whose presence turns link parsing off. */
const PLACEHOLDER = /\{[A-Za-z_][\w]*(?::[\w-]+)?\}/;

/** Stands in for a span or an escape: never a bracket, a quote or a space. */
const MASK = '\uE001';

/**
 * `spans` without those sitting in a link's destination or title.
 *
 * The compiler reads a span there as the characters written — it is part of a
 * URL or a ScreenTip, not text to draw — so its attributes are never applied
 * and nothing about it can be wrong. Links are found the way the compiler finds
 * them: with every span and escape masked, and not at all when the text holds
 * a placeholder, whose parser does not recognise links.
 *
 * `spans` are in text order and do not overlap, as `scanSpans` returns them:
 * the masked text is built in one pass and the spans are walked alongside the
 * links, so the cost stays linear in the text and the number of spans.
 */
export function spansOutsideLinkTargets(
  text: string,
  spans: readonly InlineSpan[]
): InlineSpan[] {
  if (spans.length === 0 || !text.includes('](')) return [...spans];
  const escaped = text.replace(/\\[*_[\]{}\\]/g, MASK + MASK);
  const pieces: string[] = [];
  let at = 0;
  for (const span of spans) {
    pieces.push(
      escaped.slice(at, span.start),
      MASK.repeat(span.end - span.start)
    );
    at = span.end;
  }
  pieces.push(escaped.slice(at));
  const masked = pieces.join('');
  if (PLACEHOLDER.test(masked)) return [...spans];
  const targets: Array<[number, number]> = [];
  for (const match of masked.matchAll(LINK)) {
    const start = match.index! + match[1].length + 3;
    targets.push([start, start + match[2].length]);
  }
  // Both lists run in text order without overlaps: a link ending before a span
  // ends cannot hold that span or any after it.
  const outside: InlineSpan[] = [];
  let next = 0;
  for (const span of spans) {
    while (next < targets.length && targets[next][1] < span.end) next += 1;
    const target = targets[next];
    if (!target || span.start < target[0]) outside.push(span);
  }
  return outside;
}

function isAttributeBlock(block: string): boolean {
  return block.trimStart().startsWith('.') || block.includes('=');
}

export interface SpanAttributes {
  /** `{.name}`: a character style, by the name the theme gives it. */
  styleName?: string;
  /**
   * Direct formatting. A key present with `undefined` clears what the
   * surrounding text had: `script=none` inside superscript text.
   */
  formatting: SpanRunFormatting;
}

/** ST_HighlightColor. */
const HIGHLIGHTS = [
  'yellow',
  'green',
  'cyan',
  'magenta',
  'blue',
  'red',
  'darkBlue',
  'darkCyan',
  'darkGreen',
  'darkMagenta',
  'darkRed',
  'darkYellow',
  'darkGray',
  'lightGray',
  'black',
  'white',
  'none',
] as const;

/** ST_Underline. */
const UNDERLINES = [
  'single',
  'words',
  'double',
  'thick',
  'dotted',
  'dottedHeavy',
  'dash',
  'dashedHeavy',
  'dashLong',
  'dashLongHeavy',
  'dotDash',
  'dashDotHeavy',
  'dotDotDash',
  'dashDotDotHeavy',
  'wave',
  'wavyHeavy',
  'wavyDouble',
  'none',
] as const;

/** The keys an attribute block may use, in the order the docs list them. */
export const SPAN_ATTRIBUTE_KEYS = [
  'color',
  'highlight',
  'shade',
  'size',
  'font',
  'underline',
  'strike',
  'script',
  'caps',
  'spacing',
  'scale',
  'lang',
  'noproof',
] as const;

export type SpanAttributeKey = (typeof SPAN_ATTRIBUTE_KEYS)[number];

const TOKEN =
  /\s*(?:\.([^\s.={}]+)|([A-Za-z][\w-]*)=(?:"([^"]*)"|'([^']*)'|([^\s"']*)))(?=\s|$)/y;

export interface SpanAttributeOptions {
  /** Resolve a colour that is not hex, such as a theme token, to hex. */
  resolveColor?: (value: string) => string | undefined;
}

/**
 * Read an attribute block into formatting.
 *
 * Every failure throws: an unknown key or an unreadable value is a mistake to
 * report, and rendering the block as text would hide it in the document.
 */
export function parseSpanAttributes(
  block: string,
  raw: string,
  options: SpanAttributeOptions = {}
): SpanAttributes {
  const source = block.replace(/\\([*_[\]{}\\])/g, '$1').trim();
  const result: SpanAttributes = { formatting: {} };
  const seen = new Set<string>();
  const fail = (message: string): never => {
    throw new InlineSpanError(message, raw);
  };
  if (!source) fail('Empty attribute block');

  const token = new RegExp(TOKEN.source, 'y');
  let at = 0;
  while (at < source.length) {
    token.lastIndex = at;
    const match = token.exec(source);
    if (!match) {
      fail(
        `Cannot read "${source.slice(at).trim()}": write .style or key=value`
      );
      break;
    }
    at = token.lastIndex;
    if (match[1] !== undefined) {
      if (result.styleName !== undefined) {
        fail('More than one character style');
      }
      result.styleName = match[1];
      continue;
    }
    const key = match[2];
    const value = match[3] ?? match[4] ?? match[5] ?? '';
    if (!(SPAN_ATTRIBUTE_KEYS as readonly string[]).includes(key)) {
      fail(
        `Unknown attribute "${key}" (known: ${SPAN_ATTRIBUTE_KEYS.join(', ')})`
      );
    }
    if (seen.has(key)) fail(`Attribute "${key}" given twice`);
    seen.add(key);
    applyAttribute(
      result.formatting,
      key as SpanAttributeKey,
      value,
      options,
      fail
    );
  }
  return result;
}

function applyAttribute(
  out: SpanRunFormatting,
  key: SpanAttributeKey,
  value: string,
  options: SpanAttributeOptions,
  fail: (message: string) => never
): void {
  const bad = (expected: string): never =>
    fail(`${key}="${value}" is not ${expected}`);
  const color = (): { hex: string } => {
    const hex = /^#?([0-9A-Fa-f]{6})$/.exec(value)?.[1];
    if (hex) return { hex };
    const resolved = options.resolveColor?.(value);
    if (resolved && /^[0-9A-Fa-f]{6}$/.test(resolved)) return { hex: resolved };
    return bad('a 6-digit hex colour or a theme colour');
  };
  const positive = (): number => {
    const number = Number(value);
    if (value === '' || !Number.isFinite(number) || number <= 0) {
      return bad('a positive number');
    }
    return number;
  };
  const flag = (): boolean => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return bad('true or false');
  };

  switch (key) {
    case 'color':
      out.color = color();
      return;
    case 'highlight':
      if (!(HIGHLIGHTS as readonly string[]).includes(value)) {
        bad(`one of ${HIGHLIGHTS.join(', ')}`);
      }
      out.highlight = value;
      return;
    case 'shade':
      out.shading = { fill: color() };
      return;
    case 'size':
      out.sizeHalfPoints = Math.round(positive() * 2);
      return;
    case 'font':
      if (!value.trim()) bad('a font family');
      out.fontFamily = value.trim();
      return;
    case 'underline':
      if (value === 'true') out.underline = { type: 'single' };
      else if (value === 'false') out.underline = { type: 'none' };
      else if ((UNDERLINES as readonly string[]).includes(value)) {
        out.underline = { type: value };
      } else bad(`true, false or one of ${UNDERLINES.join(', ')}`);
      return;
    case 'strike':
      if (value === 'double') {
        out.doubleStrike = true;
        out.strike = undefined;
      } else {
        out.strike = flag();
        out.doubleStrike = undefined;
      }
      return;
    case 'script':
      if (!['super', 'sub', 'none'].includes(value)) bad('super, sub or none');
      out.superScript = value === 'super' ? true : undefined;
      out.subScript = value === 'sub' ? true : undefined;
      return;
    case 'caps':
      if (!['small', 'all', 'none'].includes(value)) bad('small, all or none');
      out.smallCaps = value === 'small' ? true : undefined;
      out.allCaps = value === 'all' ? true : undefined;
      return;
    case 'spacing': {
      const points = Number(value);
      if (value === '' || !Number.isFinite(points)) bad('a number of points');
      out.characterSpacingTwentieths = Math.round(points * 20);
      return;
    }
    case 'scale':
      out.scalePercent = positive();
      return;
    case 'lang':
      if (!/^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/.test(value)) {
        bad('a language tag such as en-GB');
      }
      out.language = value;
      return;
    case 'noproof':
      out.noProof = flag();
      return;
  }
}

/** A span the author has to fix, and where it is. */
export interface InlineSpanIssue {
  /** RFC 6901 pointer to the string that holds the span. */
  path: string;
  message: string;
  /** The span as authored. */
  span: string;
}

/**
 * Every unreadable span in one string: a bad attribute block, or a span
 * holding another. Style names are not checked here: which ones exist is the
 * theme's to say, and the compiler asks it. A span in a link's destination or
 * title is characters, not a span, and is not checked.
 */
export function inlineSpanErrors(
  text: string,
  opaque: readonly OpaqueRange[] = []
): Array<{ message: string; span: string }> {
  const errors: Array<{ message: string; span: string }> = [];
  for (const span of spansOutsideLinkTargets(text, scanSpans(text, opaque))) {
    try {
      parseSpanAttributes(span.attributes, span.raw, {
        // A token the theme may or may not define: the compiler resolves it.
        resolveColor: (value) =>
          /^[a-zA-Z][a-zA-Z0-9]*$/.test(value) ? '000000' : undefined,
      });
      // The formulas inside the span stay opaque to the inner scan too.
      const innerStart = span.start + 1;
      const innerOpaque = opaque
        .filter(
          (range) =>
            range.index >= innerStart &&
            range.index < innerStart + span.inner.length
        )
        .map((range) => ({ ...range, index: range.index - innerStart }));
      const nested = scanSpans(span.inner, innerOpaque);
      if (spansOutsideLinkTargets(span.inner, nested).length > 0) {
        throw new InlineSpanError(
          'A span cannot hold another span; write adjacent spans instead',
          span.raw
        );
      }
    } catch (error) {
      if (!(error instanceof InlineSpanError)) throw error;
      errors.push({ message: error.message, span: span.raw });
    }
  }
  return errors;
}

const INLINE_MATH = /(?<!\\)\\\(([\s\S]*?)(?<!\\)\\\)/g;

/**
 * Every unreadable span in a document, over the text that takes the inline
 * syntax: a paragraph's, a heading's, a list item's, a caption's and a table
 * cell's string.
 */
export function collectInlineSpanIssues(document: unknown): InlineSpanIssue[] {
  const issues: InlineSpanIssue[] = [];

  const inText = (text: unknown, path: string, math: boolean): void => {
    if (typeof text !== 'string' || !text.includes(']{')) return;
    const opaque = math
      ? [...text.matchAll(INLINE_MATH)].map((match) => ({
          index: match.index!,
          length: match[0].length,
        }))
      : [];
    for (const error of inlineSpanErrors(text, opaque)) {
      issues.push({ path, ...error });
    }
  };

  const visit = (node: unknown, path: string, inTable: boolean): void => {
    if (Array.isArray(node)) {
      node.forEach((item, i) => visit(item, `${path}/${i}`, inTable));
      return;
    }
    if (!node || typeof node !== 'object') return;
    const object = node as Record<string, unknown>;
    const props = object.props as Record<string, unknown> | undefined;
    const named = typeof object.name === 'string';

    if (named && props && typeof props === 'object') {
      if (object.name === 'paragraph') {
        inText(props.text, `${path}/props/text`, true);
      }
      if (object.name === 'heading') {
        inText(props.text, `${path}/props/text`, false);
      }
      inText(props.caption, `${path}/props/caption`, false);
      if (object.name === 'list' && Array.isArray(props.items)) {
        props.items.forEach((item, i) => {
          const at = `${path}/props/items/${i}`;
          if (typeof item === 'string') inText(item, at, true);
          else if (item && typeof item === 'object') {
            inText((item as { text?: unknown }).text, `${at}/text`, true);
          }
        });
      }
    } else if (inTable && !named) {
      inText(object.content, `${path}/content`, true);
    }

    const table = named ? object.name === 'table' : inTable;
    for (const [key, value] of Object.entries(object)) {
      visit(value, `${path}/${key}`, table);
    }
  };

  visit(document, '', false);
  return issues;
}
