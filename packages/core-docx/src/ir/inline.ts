/**
 * The inline text mini-language, parsed into IR nodes.
 *
 * Authoring writes `**bold**`, `\n`, `\t` and friends inside a single string.
 * By the time DocxIR exists none of that is markup any more: it is text runs,
 * line breaks and tab runs, each carrying resolved formatting.
 *
 * This is deliberately a separate module from `compiler.ts`. The mini-language
 * is the one piece of DOCX authoring with its own grammar, and it is where the
 * subtle rules live — a decorator pair may straddle a newline, a tab has to
 * become a real tab run because a tab character inside `<w:t>` is dropped, and
 * a no-proof word has to be its own run so the flag can sit on it alone.
 *
 * Scope: decorators, line breaks, tabs, no-proof words, `[text](target)` links,
 * `{PLACEHOLDER}` tokens and `\(…\)` formulas. Cross-references and note
 * markers are recognised only so the compiler can refuse them explicitly
 * rather than render them as the literal characters an author wrote as markup
 * — see `containsUnsupportedSyntax`.
 */

import { normalizeUnicodeText } from '../utils/unicode';
import {
  InlineSpanError,
  inlineMathSpans,
  parseSpanAttributes,
  scanSpans,
  spansOutsideLinkTargets,
  type InlineSpan,
} from '@json-to-office/shared-docx';
import type { DocxIrInline, DocxIrRunFormatting, DocxIrTextRun } from './types';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * A matcher for the known-words allowlist, or null when there is nothing to
 * match.
 *
 * Each word matches as a whole token — no letter or digit directly either side
 * — so `Wiseair` does not match inside `Wiseairy`, while internal punctuation
 * like `json-to-office` matches literally.
 */
export function buildNoProofWordsRegex(noProofWords?: string[]): RegExp | null {
  const words = (noProofWords ?? []).filter((word) => word?.trim().length > 0);
  if (words.length === 0) return null;
  // Longest first, so the alternation prefers the most specific match.
  const escaped = words
    .slice()
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  return new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${escaped.join('|')})(?![\\p{L}\\p{N}])`,
    'giu'
  );
}

/**
 * Decorator pairs, longest first so `***` wins over `**` and `*`.
 *
 * `[\s\S]` rather than `.` because a decorated span may cross a newline; the
 * line break inside it still has to break the line.
 */
const DECORATOR =
  /(\*\*\*|___)([\s\S]*?)\1|(\*\*|__)([\s\S]*?)\3|(\*|_)([\s\S]*?)\5/g;

/**
 * `\*`, `\_`, `\[`, ... — one metacharacter, kept as itself.
 *
 * Without this a code sample is unwritable: `grant_type=client_credentials` has
 * two underscores, so the parser reads the span between them as emphasis and
 * the reader gets *granttype=clientcredentials* in italics.
 *
 * Each escape is swapped for a private-use sentinel before anything is parsed,
 * so no later pass can mistake it for markup, and swapped back in `pushSegment`
 * — the one place authored text becomes runs. `parseLiteral` never encodes, so
 * a backslash stays a backslash on the paths that promise character-for-
 * character output.
 */
const ESCAPABLE = '*_[]{}\\';
const ESCAPE = /\\([*_[\]{}\\])/g;

/**
 * One private-use character marks a substitution and the character after it
 * says what was substituted: a digit for the metacharacter at that index in
 * `ESCAPABLE`, or `SENTINEL_SELF` for a sentinel the author wrote themselves.
 *
 * That second case is what makes the pass reversible. Mapping each escape to a
 * bare private-use character instead meant decoding could not tell a sentinel
 * this module wrote from one that was already in the text, so a document
 * carrying those codepoints — an icon font puts its glyphs in the private use
 * area — came back with metacharacters where its icons had been.
 */
const SENTINEL = '\uE000';
const SENTINEL_SELF = 'x';
const SENTINEL_DIGIT_BASE = 0x30;

function encodeEscapes(text: string): string {
  const authored = text.includes(SENTINEL);
  if (!authored && !text.includes('\\')) return text;
  // Guard the author's own sentinels first, so every sentinel left in the
  // string afterwards is one this function wrote.
  const guarded = authored
    ? text.split(SENTINEL).join(SENTINEL + SENTINEL_SELF)
    : text;
  return guarded.replace(
    ESCAPE,
    (_whole, char: string) =>
      SENTINEL +
      String.fromCharCode(SENTINEL_DIGIT_BASE + ESCAPABLE.indexOf(char))
  );
}

function decodeEscapes(text: string): string {
  if (!text.includes(SENTINEL)) return text;
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== SENTINEL) {
      out += text[i];
      continue;
    }
    const marker = text[i + 1];
    if (marker === SENTINEL_SELF) {
      out += SENTINEL;
      i += 1;
      continue;
    }
    const index =
      marker === undefined ? -1 : marker.charCodeAt(0) - SENTINEL_DIGIT_BASE;
    if (index >= 0 && index < ESCAPABLE.length) {
      out += ESCAPABLE[index];
      i += 1;
      continue;
    }
    // Not a pair this module wrote — a caller decoding text that never went
    // through `encodeEscapes`. Pass the character through untouched.
    out += text[i];
  }
  return out;
}

/**
 * Markdown link syntax: `[text](target)`, or `[text](target "title")`.
 *
 * The titled form is tried first, so a `)` inside the quotes belongs to the
 * title rather than closing the link. Group 2 is the whole destination either
 * way, title included; `TITLED_TARGET` takes it apart.
 */
const LINK = /\[([^\]]+)\]\(((?:[^)\s]+\s+(?:"[^"]*"|'[^']*')\s*)|[^)]+)\)/g;

/**
 * A link destination followed by a title, as Markdown writes one:
 * `target "title"` or `target 'title'`. The title is the link's ScreenTip.
 *
 * The target is one unbroken word, so a destination that holds a space — which
 * has always gone to the relationship as written — is not cut at it.
 */
const TITLED_TARGET = /^(\S+)\s+(?:"([^"]*)"|'([^']*)')\s*$/;

/**
 * The shape of a placeholder name: an identifier, optionally followed by a
 * `:argument` (`{PAGE}`, `{SEQ:figure}`).
 *
 * Braces holding anything else are text. `{0, 1}` is a set, not a token, and
 * reading it as one would send the whole paragraph down the placeholder path,
 * where note markers and links are not recognised.
 */
const PLACEHOLDER_NAME = String.raw`[A-Za-z_][\w]*(?::[\w-]+)?`;

/**
 * Decorators and `{PLACEHOLDER}` in one pass.
 *
 * They cannot be parsed separately: a placeholder may sit inside a decorated
 * span, and a decorated span may sit between two placeholders.
 */
const DECORATOR_OR_PLACEHOLDER = new RegExp(
  String.raw`(\*\*\*|___)([\s\S]*?)\1|(\*\*|__)([\s\S]*?)\3|(\*|_)([\s\S]*?)\5|\{(${PLACEHOLDER_NAME})\}`,
  'g'
);

/** `{NAME}`, the placeholder syntax. */
const PLACEHOLDER = new RegExp(String.raw`\{(${PLACEHOLDER_NAME})\}`);

/** Syntax this parser does not lower, each with the feature that would cover it. */
const UNSUPPORTED_SYNTAX: ReadonlyArray<{
  pattern: RegExp;
  what: string;
}> = [];

/** `[@id]` or `[@id:format]`, the cross-reference syntax. */
const CROSS_REFERENCE =
  /\[@([^\]\s:]+)(?::(relative|no_context|full_context|none))?\]/;

/**
 * One pass over both bracket syntaxes.
 *
 * Parsing them separately would mean re-scanning the segments between one kind
 * of token for the other kind, while the plain text between them still has to
 * reach the decorator parser.
 */
const INLINE_TOKEN = new RegExp(
  `${LINK.source}|${CROSS_REFERENCE.source}`,
  'g'
);

/** `[^id]`, the note marker syntax. */
const NOTE_MARKER = /\[\^([^\]\s]+)\]/g;

/** True when the text carries a `{PLACEHOLDER}` token. */
export function containsPlaceholder(text: string): boolean {
  return PLACEHOLDER.test(text);
}

/** True when the text carries a `[@id]` cross-reference. */
export function containsCrossReference(text: string): boolean {
  return new RegExp(CROSS_REFERENCE.source).test(text);
}

/** True when the text carries a `[text](target)` link. */
export function containsLink(text: string): boolean {
  return new RegExp(LINK.source).test(text);
}

/**
 * Name the first piece of syntax in `text` this parser cannot lower.
 *
 * The compiler calls this before parsing so an unsupported construct is
 * reported rather than silently rendered as the literal characters an author
 * wrote as markup.
 */
export function containsUnsupportedSyntax(text: string): string | undefined {
  for (const { pattern, what } of UNSUPPORTED_SYNTAX) {
    if (pattern.test(text)) return what;
  }
  return undefined;
}

/** A character style a `{.name}` span resolved to. */
export interface CharacterStyleResolution {
  /** The Word style id the run points at. */
  styleId: string;
  /** What the style sets, stated on the run so it beats the paragraph's font. */
  formatting: DocxIrRunFormatting;
}

export interface ParseInlineOptions {
  /** Formatting every run starts from. */
  base: DocxIrRunFormatting;
  /**
   * Resolve the style a `[text]{.name}` span names. Returning nothing makes
   * the span an error: a style that does not exist is a mistake, not text.
   */
  resolveCharacterStyle?: (
    name: string
  ) => CharacterStyleResolution | undefined;
  /** Resolve a span colour that is not hex, such as a theme token, to hex. */
  resolveSpanColor?: (value: string) => string | undefined;
  /** @internal The spans cut out of the text being parsed, by token index. */
  spanTable?: readonly InlineSpan[];
  /** @internal `inside`: parsing a span's own text, where a span is an error. */
  spanScan?: 'off' | 'inside';
  /**
   * @internal Whether a span's own text may hold `\(…\)` formulas: the text's
   * `math`, kept apart because the prose around a formula is parsed with
   * `math` off and the spans in it are parsed from there.
   */
  spanMath?: boolean;
  /**
   * @internal The run formatting keys the enclosing span states, through its
   * attributes or its character style: a field inside the span shows them too.
   */
  spanKeys?: ReadonlySet<string>;
  /**
   * Lower `[text](target)` into hyperlink nodes.
   *
   * Off by default: a component that does not accept links renders the
   * brackets as the literal characters the author typed, which is what the
   * pipeline has always done.
   */
  hyperlinks?: boolean;
  /**
   * Colour applied to a run only because a decorator made it bold.
   *
   * A separate colour for emphasised text is an authoring feature, so it is
   * resolved here rather than left for a renderer to infer from `bold`.
   */
  boldColor?: { hex: string };
  /**
   * Lower `\(…\)` into equation nodes.
   *
   * Off by default, like links: only the components that promise inline math
   * — a paragraph, a list item, a table cell — turn it on, and everywhere else
   * the delimiters stay the characters the author typed.
   */
  math?: boolean;
  /** Words to mark `noProof`, each split into a run of its own. */
  noProofWords?: string[];
  /**
   * Resolve a `{NAME}` token. Returning nothing leaves it as literal text.
   *
   * A placeholder's meaning is document state — the generation date, the page
   * being drawn — so the compiler supplies it rather than this module knowing
   * any of it.
   */
  resolvePlaceholder?: (name: string) => PlaceholderResolution | undefined;
  /**
   * Resolve a `[^id]` marker to a note. Returning nothing leaves it literal.
   *
   * Resolution happens at the leaf, after decorators: a marker inside
   * `**bold[^n]**` keeps the surrounding emphasis, which splitting earlier
   * would break by cutting the `**` pair across segments.
   */
  resolveNote?: (
    id: string
  ) => { id: number; noteKind: 'footnote' | 'endnote' } | undefined;
  /**
   * Resolve a `[@id]` token to a field, or to nothing to leave it literal.
   *
   * The target may appear later in the document, so only a pre-pass over the
   * whole outline can answer this — which is why the compiler supplies it.
   */
  resolveCrossReference?: (
    id: string,
    format: CrossReferenceFormat,
    token: string
  ) => DocxIrInline | undefined;
}

/** The `\r`-style switches a `[@id:format]` token may ask for. */
export type CrossReferenceFormat =
  | 'relative'
  | 'no_context'
  | 'full_context'
  | 'none';

/**
 * Parse authored text into inline IR nodes.
 *
 * The shape of the output mirrors what the format needs rather than what the
 * grammar looked like: a decorated span becomes runs with `bold`/`italic` set,
 * a `\n` becomes a `lineBreak` node, a `\t` becomes a `tab` node.
 */
export function parseInline(
  text: string,
  options: ParseInlineOptions
): DocxIrInline[] {
  if (options.spanScan !== 'off') {
    const found = findSpans(text, options);
    // A span in a link's destination or title is characters, not a span: the
    // link parser puts it back as written, so it holds nothing.
    const nested =
      options.spanScan === 'inside' ? spansOutsideLinkTargets(text, found) : [];
    if (nested.length > 0) {
      throw new InlineSpanError(
        'A span cannot hold another span; write adjacent spans instead',
        nested[0].raw
      );
    }
    // Inside a span, what is left sits in link metadata: cut out all the same,
    // so the math pass cannot read a formula there, and put back as written by
    // the link parser. Without links nothing would put it back, so it stays.
    if (
      found.length > 0 &&
      (options.spanScan !== 'inside' || options.hyperlinks)
    ) {
      return parseInline(withSpanTokens(text, found), {
        ...options,
        spanScan: 'off',
        spanTable: found,
        spanMath: options.math,
      });
    }
  }
  if (options.math) {
    const spans = inlineMathSpans(text);
    if (spans.length > 0) return parseAroundMath(text, spans, options);
  }
  const normalized = encodeEscapes(normalizeUnicodeText(text));
  if (!normalized) {
    return [
      { kind: 'text', text: '', formatting: emptyToUndefined(options.base) },
    ];
  }
  // A placeholder-bearing text takes its own parser, which is also where
  // decorators are handled for it — links and note markers never reach it,
  // exactly as in the pre-IR writer.
  if (containsPlaceholder(normalized)) {
    return parsePlaceholders(normalized, options);
  }
  if (options.hyperlinks) return parseLinks(normalized, options);
  return parseDecorated(normalized, options);
}

/**
 * Marks where a span was cut out of the text: this character, the span's index
 * in the table, then `;`. An authored occurrence is guarded with `x`, the same
 * way `encodeEscapes` guards its own sentinel, so decoding never mistakes one.
 */
const SPAN_TOKEN = '\uE001';

function findSpans(text: string, options: ParseInlineOptions): InlineSpan[] {
  if (!text.includes(']{')) return [];
  return scanSpans(text, options.math ? inlineMathSpans(text) : []);
}

/** True when the text carries a `[text]{attributes}` span. */
export function containsSpan(text: string): boolean {
  return scanSpans(text).length > 0;
}

/**
 * `text` with each span swapped for a token.
 *
 * Swapped rather than split on, so everything around a span still parses as
 * one string: a `**` pair may open before a span and close after it.
 */
function withSpanTokens(text: string, spans: readonly InlineSpan[]): string {
  const guard = (piece: string): string =>
    piece.split(SPAN_TOKEN).join(`${SPAN_TOKEN}x`);
  let out = '';
  let at = 0;
  for (const [index, span] of spans.entries()) {
    out += `${guard(text.slice(at, span.start))}${SPAN_TOKEN}${index};`;
    at = span.end;
  }
  return out + guard(text.slice(at));
}

/**
 * Emit a leaf of text that may hold span tokens: the text between them as it
 * always was, and each span parsed on its own with its formatting folded in.
 */
function pushLeaf(
  out: DocxIrInline[],
  text: string,
  formatting: DocxIrRunFormatting | undefined,
  options: ParseInlineOptions
): void {
  const table = options.spanTable;
  if (!table || !text.includes(SPAN_TOKEN)) {
    pushWords(out, text, formatting, options);
    return;
  }
  let literal = '';
  const flush = (): void => {
    if (literal) pushWords(out, literal, formatting, options);
    literal = '';
  };
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] !== SPAN_TOKEN) {
      literal += text[at];
      continue;
    }
    if (text[at + 1] === 'x') {
      literal += SPAN_TOKEN;
      at += 1;
      continue;
    }
    const end = text.indexOf(';', at);
    const span =
      end === -1 ? undefined : table[Number(text.slice(at + 1, end))];
    if (!span) {
      literal += text[at];
      continue;
    }
    flush();
    out.push(...parseSpan(span, formatting, options));
    at = end;
  }
  flush();
}

/**
 * One span as nodes.
 *
 * Weakest to strongest: the formatting around the span, the character style,
 * the direct attributes, then any decorator inside. The style's formatting is
 * stated on the run as well as named, because direct formatting beats a
 * character style in Word and the paragraph's font is already direct.
 */
function parseSpan(
  span: InlineSpan,
  surrounding: DocxIrRunFormatting | undefined,
  options: ParseInlineOptions
): DocxIrInline[] {
  const attributes = parseSpanAttributes(span.attributes, span.raw, {
    resolveColor: options.resolveSpanColor,
  });
  let style: CharacterStyleResolution | undefined;
  if (attributes.styleName !== undefined) {
    style = options.resolveCharacterStyle?.(attributes.styleName);
    if (!style) {
      throw new InlineSpanError(
        `Unknown character style "${attributes.styleName}"`,
        span.raw
      );
    }
  }
  const statesColor =
    attributes.formatting.color !== undefined ||
    style?.formatting.color !== undefined;
  const nodes = parseInline(span.inner, {
    ...options,
    base: {
      ...surrounding,
      ...style?.formatting,
      ...attributes.formatting,
      ...clearedStyleFlags(attributes.formatting, style),
    },
    // A colour the author stated on the span is not the paragraph's to recolour.
    boldColor: statesColor ? undefined : options.boldColor,
    math: options.spanMath ?? options.math,
    spanTable: undefined,
    spanScan: 'inside',
    spanMath: undefined,
    spanKeys: new Set([
      ...Object.keys(style?.formatting ?? {}),
      ...Object.keys(attributes.formatting),
    ]),
  });
  return style ? withStyleId(nodes, style.styleId) : nodes;
}

/** The on/off flags a span can clear with `none` (or `strike=double`). */
const CLEARABLE_FLAGS = [
  'strike',
  'doubleStrike',
  'superScript',
  'subScript',
  'smallCaps',
  'allCaps',
] as const;

/**
 * An explicit `false` for each flag the span clears and its character style
 * sets. Leaving the flag unset would not clear it: the run still names the
 * style, and Word applies the style's flag to it.
 */
function clearedStyleFlags(
  formatting: object,
  style: CharacterStyleResolution | undefined
): DocxIrRunFormatting {
  const out: DocxIrRunFormatting = {};
  if (!style) return out;
  for (const flag of CLEARABLE_FLAGS) {
    if (
      flag in formatting &&
      (formatting as Record<string, unknown>)[flag] === undefined &&
      style.formatting[flag]
    ) {
      out[flag] = false;
    }
  }
  return out;
}

/**
 * `text` with each span token put back as the span the author wrote.
 *
 * For the parts of a link that are not text to draw — its destination and its
 * title — where a span is just characters.
 */
function restoreSpanTokens(
  text: string,
  table: readonly InlineSpan[] | undefined
): string {
  if (!table || !text.includes(SPAN_TOKEN)) return text;
  let out = '';
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] !== SPAN_TOKEN) {
      out += text[at];
      continue;
    }
    if (text[at + 1] === 'x') {
      out += SPAN_TOKEN;
      at += 1;
      continue;
    }
    const end = text.indexOf(';', at);
    const span =
      end === -1 ? undefined : table[Number(text.slice(at + 1, end))];
    if (!span) {
      out += text[at];
      continue;
    }
    // Encoded like the text around it, so its escapes decode the same way.
    out += encodeEscapes(span.raw);
    at = end;
  }
  return out;
}

function withStyleId(nodes: DocxIrInline[], styleId: string): DocxIrInline[] {
  return nodes.map((node) => {
    if (node.kind === 'text') return { ...node, styleId };
    if (node.kind === 'hyperlink') {
      return { ...node, children: withStyleId(node.children, styleId) };
    }
    return node;
  });
}

/** `text` with every `\(…\)` formula cut out: the prose around them. */
export function withoutInlineMath(text: string): string {
  const spans = inlineMathSpans(text);
  if (spans.length === 0) return text;
  let out = '';
  let at = 0;
  for (const span of spans) {
    out += text.slice(at, span.index);
    at = span.index + span.length;
  }
  return out + text.slice(at);
}

/**
 * Text holding `\(…\)` formulas: each formula an equation node, and the text
 * between them parsed as any other text is.
 *
 * Formulas are cut out before anything else reads the text, because LaTeX is
 * full of what this grammar treats as markup — `x_1`, `a*b`, `{n}`, `\\` —
 * and none of it may reach the decorator, placeholder or escape passes. The
 * cost is that a decorator pair cannot straddle a formula: `**\(x\) is**`
 * splits the `**` across two segments, which then stay literal. The LaTeX
 * itself is kept exactly as written, unnormalised, for the converter to read.
 */
function parseAroundMath(
  text: string,
  spans: ReturnType<typeof inlineMathSpans>,
  options: ParseInlineOptions
): DocxIrInline[] {
  const between: ParseInlineOptions = { ...options, math: false };
  const out: DocxIrInline[] = [];
  let at = 0;
  for (const span of spans) {
    if (span.index > at) {
      out.push(...parseInline(text.slice(at, span.index), between));
    }
    // An empty `\(\)` is nothing to draw; the formula check reports it.
    if (span.latex.trim()) out.push({ kind: 'math', latex: span.latex });
    at = span.index + span.length;
  }
  if (at < text.length) out.push(...parseInline(text.slice(at), between));
  return out;
}

/**
 * A placeholder resolved to something concrete.
 *
 * `field` is a live field Word recomputes (a page number); `text` is resolved
 * once, at generation time (a date). An unknown name resolves to nothing and
 * the token stays as the characters the author typed.
 */
export type PlaceholderResolution =
  | { kind: 'field'; instruction: string; cachedText?: string }
  | { kind: 'text'; text: string };

/**
 * Split on decorators and placeholders together.
 *
 * A decorated span is re-parsed rather than emitted directly, because it may
 * contain a placeholder of its own; the emphasis it applies is folded into the
 * base style for that pass.
 */
function parsePlaceholders(
  normalized: string,
  parseOptions: ParseInlineOptions
): DocxIrInline[] {
  // Two things the placeholder path has never done, reproduced rather than
  // tidied: it does not consult a separate colour for emphasised text, so a
  // bold span alongside a placeholder keeps the paragraph's colour; and it does
  // not recognise `[^id]` markers, so one written alongside a placeholder stays
  // as the characters the author typed. The note binding reports that.
  const options: ParseInlineOptions = {
    ...parseOptions,
    boldColor: undefined,
    resolveNote: undefined,
  };
  const out: DocxIrInline[] = [];
  const token = new RegExp(DECORATOR_OR_PLACEHOLDER.source, 'g');
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const literal = (text: string, base = options.base): void => {
    if (!text) return;
    out.push(...parseLiteralLines(text, { ...options, base }));
  };

  while ((match = token.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      literal(normalized.slice(lastIndex, match.index));
    }
    lastIndex = match.index + match[0].length;

    if (match[7]) {
      const resolved = options.resolvePlaceholder?.(match[7]);
      if (!resolved) {
        // Unknown name: the token stays as written.
        literal(match[0]);
      } else if (resolved.kind === 'text') {
        literal(resolved.text);
      } else {
        // A field run carries only the character formatting a reader sees on
        // the number itself. Proofing language, scale and letter spacing are
        // properties of prose, and the pipeline has never put them on a field.
        // Inside a span, the visible formatting the span states is added:
        // `[{PAGE}]{highlight=yellow}` highlights the page number.
        const formatting = emptyToUndefined({
          fontFamily: options.base.fontFamily,
          sizeHalfPoints: options.base.sizeHalfPoints,
          color: options.base.color,
          bold: options.base.bold,
          italic: options.base.italic,
          underline: options.base.underline,
          ...spanFieldFormatting(options),
        });
        out.push({
          kind: 'field',
          instruction: resolved.instruction,
          ...(resolved.cachedText !== undefined && {
            cachedText: resolved.cachedText,
          }),
          ...(formatting ? { formatting } : {}),
        });
      }
      continue;
    }

    const style = decoratedStyle(match, options.base);
    out.push(
      ...parsePlaceholders(decoratedText(match), {
        ...options,
        base: { ...options.base, ...style },
        // No-proof words do not survive into a decorated span here: the
        // recursion has always been entered without them.
        noProofWords: undefined,
      })
    );
  }

  if (lastIndex < normalized.length) literal(normalized.slice(lastIndex));
  if (out.length === 0 && normalized) literal(normalized);
  return out;
}

/** The visible run formatting a span can put on a field inside it. */
const SPAN_FIELD_KEYS = [
  'strike',
  'doubleStrike',
  'superScript',
  'subScript',
  'smallCaps',
  'allCaps',
  'highlight',
  'shading',
] as const satisfies ReadonlyArray<keyof DocxIrRunFormatting>;

/** Of `SPAN_FIELD_KEYS`, those the enclosing span states, as resolved. */
function spanFieldFormatting(options: ParseInlineOptions): DocxIrRunFormatting {
  const out: DocxIrRunFormatting = {};
  const keys = options.spanKeys;
  if (!keys) return out;
  for (const key of SPAN_FIELD_KEYS) {
    if (keys.has(key) && options.base[key] !== undefined) {
      (out as Record<string, unknown>)[key] = options.base[key];
    }
  }
  return out;
}

/** Text split on newlines, tabs and no-proof words, with no other syntax. */
function parseLiteralLines(
  text: string,
  options: ParseInlineOptions
): DocxIrInline[] {
  const out: DocxIrInline[] = [];
  pushSegment(out, text, options);
  return out;
}

/**
 * Text with no mini-language at all.
 *
 * A heading with no decorators and no cross-reference is rendered character for
 * character: brackets stay brackets, and a newline stays inside the text rather
 * than breaking the line. Only no-proof words are still split out, because the
 * flag has to sit on exactly those runs.
 */
export function parseLiteral(
  text: string,
  options: ParseInlineOptions
): DocxIrInline[] {
  const out: DocxIrInline[] = [];
  pushWords(
    out,
    normalizeUnicodeText(text),
    emptyToUndefined(options.base),
    options
  );
  return out;
}

/**
 * Split on `[text](target)`, parsing each side for decorators.
 *
 * A link's own text is parsed the same way any other span is, so
 * `[**bold link**](url)` keeps its emphasis: the link wraps runs rather than
 * being one.
 */
function parseLinks(
  normalized: string,
  options: ParseInlineOptions
): DocxIrInline[] {
  const out: DocxIrInline[] = [];
  const token = new RegExp(INLINE_TOKEN.source, 'g');
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = token.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      out.push(
        ...parseDecorated(normalized.slice(lastIndex, match.index), options)
      );
    }
    lastIndex = match.index + match[0].length;

    // Group 1 is the link's text; absent means the cross-reference branch of
    // the alternation matched.
    if (match[1] === undefined) {
      const resolved = options.resolveCrossReference?.(
        decodeEscapes(match[3]),
        (match[4] as CrossReferenceFormat | undefined) ?? 'relative',
        match[0]
      );
      if (resolved) out.push(resolved);
      else out.push(...parseDecorated(match[0], options));
      continue;
    }

    const [, linkText] = match;
    // The destination is captured from the encoded string, so it still holds a
    // sentinel wherever the author escaped a metacharacter inside the URL.
    // Nothing downstream decodes a target — it goes to the relationship as-is —
    // so it has to be decoded here.
    const destination = restoreSpanTokens(match[2], options.spanTable);
    const titled = TITLED_TARGET.exec(destination);
    const target = decodeEscapes(titled ? titled[1] : destination);
    const tooltip = titled
      ? decodeEscapes(titled[2] ?? titled[3] ?? '').trim()
      : '';
    out.push({
      kind: 'hyperlink',
      // A `#anchor` target names a bookmark in this document and needs no
      // relationship; anything else leaves the document.
      target: target.startsWith('#')
        ? { kind: 'bookmark', anchor: target.slice(1) }
        : { kind: 'external', url: target },
      ...(tooltip ? { tooltip } : {}),
      children: parseDecorated(linkText, options),
    });
  }

  if (lastIndex < normalized.length) {
    out.push(...parseDecorated(normalized.slice(lastIndex), options));
  }

  if (out.length === 0) return parseDecorated(normalized, options);
  return out;
}

function parseDecorated(
  normalized: string,
  options: ParseInlineOptions
): DocxIrInline[] {
  const out: DocxIrInline[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const decorator = new RegExp(DECORATOR.source, 'g');

  while ((match = decorator.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      pushSegment(out, normalized.slice(lastIndex, match.index), options);
    }
    pushSegment(
      out,
      decoratedText(match),
      options,
      decoratedStyle(match, options.base)
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < normalized.length) {
    pushSegment(out, normalized.slice(lastIndex), options);
  }

  if (out.length === 0) pushSegment(out, normalized, options);
  return out;
}

function decoratedText(match: RegExpExecArray): string {
  if (match[1]) return match[2];
  if (match[3]) return match[4];
  if (match[5]) return match[6];
  return match[0];
}

/**
 * The formatting a decorator imposes.
 *
 * Both flags are stated, not just the one the decorator names: `**bold**` means
 * bold *and not italic*, so the run says so rather than inheriting whatever the
 * surrounding style had.
 */
function decoratedStyle(
  match: RegExpExecArray,
  base: DocxIrRunFormatting
): { bold: boolean; italic: boolean } {
  const bold = base.bold ?? false;
  const italic = base.italic ?? false;
  if (match[1]) return { bold: true, italic: true };
  if (match[3]) return { bold: true, italic };
  if (match[5]) return { bold, italic: true };
  return { bold, italic };
}

/**
 * Emit the nodes for one span of text sharing formatting.
 *
 * Splits on `\n` into lines and on `\t` within a line, then splits each
 * remaining piece around any no-proof word.
 */
function pushSegment(
  out: DocxIrInline[],
  text: string,
  options: ParseInlineOptions,
  override: { bold?: boolean; italic?: boolean } = {}
): void {
  const bold = override.bold ?? options.base.bold;
  const italic = override.italic ?? options.base.italic;
  const formatting = runFormatting(options, { bold, italic });

  // Escapes come back to their own characters here, after every pass that
  // could have read them as markup and before no-proof words are matched
  // against what the reader actually sees.
  const lines = decodeEscapes(text).split('\n');
  for (const [lineIndex, line] of lines.entries()) {
    // A blank line is only worth a node when a break precedes it: a blank line
    // in the middle of a paragraph is a visible gap, whereas an empty segment
    // — between two decorators, say — is nothing at all.
    if (!line && lineIndex === 0) continue;
    if (lineIndex > 0) out.push({ kind: 'lineBreak' });
    if (!line) {
      out.push({ kind: 'text', text: '', formatting });
      continue;
    }

    const tabSegments = line.split('\t');
    for (const [tabIndex, segment] of tabSegments.entries()) {
      if (tabIndex > 0) out.push({ kind: 'tab', formatting });
      // An empty piece around a tab carries nothing; a line that is *only*
      // empty still needs its run so the break has somewhere to sit.
      if (!segment && tabSegments.length > 1) continue;
      pushLeaf(out, segment, formatting, options);
    }
  }
}

/**
 * Split around no-proof words so the flag sits on exactly those runs.
 *
 * A run already marked `noProof` has nothing to single out, so it stays whole.
 */
function pushWords(
  out: DocxIrInline[],
  text: string,
  formatting: DocxIrRunFormatting | undefined,
  options: ParseInlineOptions
): void {
  if (options.resolveNote) {
    splitNoteMarkers(out, text, formatting, options);
    return;
  }
  pushNoProofWords(out, text, formatting, options);
}

/**
 * Replace resolvable `[^id]` markers with note reference nodes.
 *
 * A marker whose id the resolver does not know stays literal; the resolver owns
 * that decision, and the warning that goes with it, so this never has to guess
 * whether `[^a-z]` was meant as syntax.
 */
function splitNoteMarkers(
  out: DocxIrInline[],
  text: string,
  formatting: DocxIrRunFormatting | undefined,
  options: ParseInlineOptions
): void {
  const regex = new RegExp(NOTE_MARKER.source, 'g');
  let lastIndex = 0;
  let pending = '';
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const note = options.resolveNote!(match[1]);
    if (note === undefined) {
      // Unresolved: the marker stays in the text stream verbatim.
      pending += text.slice(lastIndex, regex.lastIndex);
      lastIndex = regex.lastIndex;
      continue;
    }

    const before = pending + text.slice(lastIndex, match.index);
    pending = '';
    if (before) pushNoProofWords(out, before, formatting, options);
    out.push({
      kind: 'noteReference',
      noteKind: note.noteKind,
      id: note.id,
    });
    lastIndex = regex.lastIndex;
  }

  const rest = pending + text.slice(lastIndex);
  if (rest) pushNoProofWords(out, rest, formatting, options);
}

/**
 * Plain text as runs, with the no-proof words split out: for text that never
 * reaches the parser but that Word still proofs.
 */
export function noProofRuns(
  text: string,
  formatting: DocxIrRunFormatting | undefined,
  noProofWords: string[]
): DocxIrTextRun[] {
  const out: DocxIrInline[] = [];
  pushNoProofWords(out, text, formatting, { base: {}, noProofWords });
  return (out as DocxIrTextRun[]).map((run) =>
    run.formatting ? run : { kind: 'text', text: run.text }
  );
}

function pushNoProofWords(
  out: DocxIrInline[],
  text: string,
  formatting: DocxIrRunFormatting | undefined,
  options: ParseInlineOptions
): void {
  const wholeRunNoProof = options.base.noProof === true;
  const regex = wholeRunNoProof
    ? null
    : buildNoProofWordsRegex(options.noProofWords);

  if (!regex) {
    out.push({ kind: 'text', text, formatting });
    return;
  }

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out.push({
        kind: 'text',
        text: text.slice(lastIndex, match.index),
        formatting,
      });
    }
    out.push({
      kind: 'text',
      text: match[0],
      formatting: { ...formatting, noProof: true },
    });
    lastIndex = match.index + match[0].length;
    if (regex.lastIndex === match.index) regex.lastIndex += 1;
  }
  if (lastIndex < text.length) {
    out.push({ kind: 'text', text: text.slice(lastIndex), formatting });
  }
}

/**
 * Formatting for one run.
 *
 * `boldColor` applies only where a decorator actually made the run bold, which
 * is why the colour is chosen here and not on the base style.
 */
function runFormatting(
  options: ParseInlineOptions,
  state: { bold?: boolean; italic?: boolean }
): DocxIrRunFormatting | undefined {
  const formatting: DocxIrRunFormatting = { ...options.base };
  if (state.bold !== undefined) formatting.bold = state.bold;
  if (state.italic !== undefined) formatting.italic = state.italic;
  if (state.bold && options.boldColor && options.base.color) {
    formatting.color = options.boldColor;
  }
  return emptyToUndefined(formatting);
}

function emptyToUndefined(
  formatting: DocxIrRunFormatting
): DocxIrRunFormatting | undefined {
  const entries = Object.entries(formatting).filter(
    ([, value]) => value !== undefined
  );
  return entries.length === 0
    ? undefined
    : (Object.fromEntries(entries) as DocxIrRunFormatting);
}
