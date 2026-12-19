/**
 * IR inline nodes → the inline mini-language: the reverse of `ir/inline.ts`.
 *
 * Word splits text into many runs, so writing one span per run would give
 * JSON nobody can read. Three rules keep it readable:
 *
 * 1. adjacent runs with the same formatting are one stretch of text;
 * 2. only the difference from what the paragraph already gives is written;
 * 3. a difference that is only bold or italic is written as `**`/`*`, and a
 *    source character style comes back as `{.name}`.
 */

import type {
  DocxIrDrawingGroupRun,
  DocxIrChartRun,
  DocxIrImageRun,
  DocxIrInline,
  DocxIrRunFormatting,
  DocxIrShapeRun,
} from '../ir/types';
import { isOn, runDifference, runSignature, type RunKey } from './styles';

/** A drawn object met inside text, which the text itself cannot hold. */
export type InlineObject =
  | DocxIrImageRun
  | DocxIrShapeRun
  | DocxIrChartRun
  | DocxIrDrawingGroupRun;

export interface InlineWriterContext {
  /**
   * What a run with no markup will have once the paragraph is generated: the
   * paragraph style's run formatting with the paragraph's own `font` on top.
   */
  base: DocxIrRunFormatting;
  /** What a run effectively has: style, character style, then its own. */
  effective: (
    formatting: DocxIrRunFormatting | undefined,
    styleId: string | undefined
  ) => DocxIrRunFormatting;
  /**
   * The theme name of a character style worth keeping by name, with what it
   * sets. Nothing for a style the generator supplies itself (a link's, a
   * note reference's).
   */
  characterStyle: (
    styleId: string
  ) => { name: string; formatting: DocxIrRunFormatting } | undefined;
  /** Whether `[text](target)` is available where this text goes. */
  links: boolean;
  /** Whether `\(…\)` is available where this text goes. */
  math: boolean;
  /** Register a note and return the marker id to write. */
  note?: (kind: 'footnote' | 'endnote', id: number) => string | undefined;
  onObject?: (object: InlineObject) => void;
  onBreak?: (kind: 'page' | 'column', atStart: boolean) => void;
  onBookmark?: (name: string) => void;
  onComment?: (id: number) => void;
  /**
   * Write a REF field as a cross-reference. Returns what stands for it in
   * the text; nothing where a cross-reference cannot be written.
   */
  crossReference?: (
    reference: CrossReferenceField,
    cachedText: string
  ) => string | undefined;
  /** Something that could not be written exactly. */
  onLoss: (
    construct: 'run-formatting' | 'field' | 'tracked-change' | 'equation',
    detail: string
  ) => void;
}

const ESCAPE = /[*_[\]{}\\]/g;

/** Text as the mini-language's own literal: every metacharacter escaped. */
export function escapeInline(text: string): string {
  return text.replace(ESCAPE, '\\$&');
}

/** Keys the mini-language writes as decorators, not as attributes. */
const DECORATOR_KEYS: ReadonlySet<RunKey> = new Set(['bold', 'italic']);

/**
 * A value as the attribute block reads it back, or nothing when it cannot be
 * written. The block is unescaped before it is tokenised, so metacharacters
 * are escaped as in text; a quoted value cannot hold its own quote, so a
 * value with both kinds of quote has no spelling.
 */
function attributeValue(value: string): string | undefined {
  const escaped = escapeInline(value);
  if (value !== '' && !/[\s"']/.test(value)) return escaped;
  if (!value.includes('"')) return `"${escaped}"`;
  if (!value.includes("'")) return `'${escaped}'`;
  return undefined;
}

/**
 * The attribute block for a difference in formatting, without its braces.
 * `keys` are the keys on which `formatting` differs from what surrounds it.
 */
export function spanAttributes(
  formatting: DocxIrRunFormatting,
  keys: readonly RunKey[],
  onLoss: (detail: string) => void
): string[] {
  const out: string[] = [];
  const has = (key: RunKey): boolean => keys.includes(key);

  if (has('color')) {
    // A run with no colour of its own prints black (Word's auto) whatever
    // its paragraph's colour is.
    out.push(`color=${formatting.color?.hex.toUpperCase() ?? '000000'}`);
  }
  if (has('highlight')) {
    out.push(
      `highlight=${isOn('highlight', formatting) ? formatting.highlight : 'none'}`
    );
  }
  if (has('shading')) {
    if (formatting.shading) {
      out.push(`shade=${formatting.shading.fill.hex.toUpperCase()}`);
      if (formatting.shading.pattern) onLoss('a shading pattern');
    } else onLoss('a run without the shading its paragraph has');
  }
  if (has('sizeHalfPoints') && formatting.sizeHalfPoints) {
    out.push(`size=${formatting.sizeHalfPoints / 2}`);
  }
  if (has('fontFamily') && formatting.fontFamily) {
    const value = attributeValue(formatting.fontFamily);
    if (value !== undefined) out.push(`font=${value}`);
    else onLoss(`the font ${formatting.fontFamily}`);
  }
  if (has('underline')) {
    const type = isOn('underline', formatting)
      ? formatting.underline!.type
      : 'none';
    out.push(
      `underline=${type === 'single' ? 'true' : type === 'none' ? 'false' : type}`
    );
    if (formatting.underline?.color) onLoss('an underline colour');
  }
  if (has('strike') || has('doubleStrike')) {
    out.push(
      `strike=${isOn('doubleStrike', formatting) ? 'double' : isOn('strike', formatting) ? 'true' : 'false'}`
    );
  }
  if (has('superScript') || has('subScript')) {
    out.push(
      `script=${isOn('superScript', formatting) ? 'super' : isOn('subScript', formatting) ? 'sub' : 'none'}`
    );
  }
  if (has('smallCaps') || has('allCaps')) {
    out.push(
      `caps=${isOn('allCaps', formatting) ? 'all' : isOn('smallCaps', formatting) ? 'small' : 'none'}`
    );
  }
  if (has('characterSpacingTwentieths')) {
    out.push(`spacing=${(formatting.characterSpacingTwentieths ?? 0) / 20}`);
  }
  if (has('scalePercent')) out.push(`scale=${formatting.scalePercent ?? 100}`);
  if (has('language') && formatting.language) {
    out.push(`lang=${formatting.language}`);
  }
  if (has('noProof')) {
    out.push(`noproof=${isOn('noProof', formatting) ? 'true' : 'false'}`);
  }
  return out;
}

/** One stretch of text with a single formatting, ready to be written. */
interface Piece {
  text: string;
  formatting: DocxIrRunFormatting;
  styleId?: string;
}

interface TokenScope {
  readonly fieldsAsText: boolean;
  sawContent: boolean;
}

type Token =
  | { kind: 'piece'; piece: Piece }
  | { kind: 'raw'; text: string }
  | { kind: 'link'; target: string; children: Token[] };

function wrap(text: string, bold: boolean, italic: boolean): string {
  if (!text) return '';
  const mark = bold && italic ? '***' : bold ? '**' : italic ? '*' : '';
  if (!mark) return text;
  // A decorator hugging whitespace still parses, but reads badly and breaks
  // when two meet: keep the space outside the marks.
  const lead = /^\s*/.exec(text)![0];
  const trail = /\s*$/.exec(text.slice(lead.length))![0];
  const core = text.slice(lead.length, text.length - trail.length);
  return core ? `${lead}${mark}${core}${mark}${trail}` : text;
}

class InlineWriter {
  private placeholders = 0;
  private linksOrNotes = 0;

  constructor(private readonly ctx: InlineWriterContext) {}

  write(nodes: readonly DocxIrInline[]): string {
    const tokens = this.tokens(nodes, {
      fieldsAsText: this.fieldsAsText(nodes),
      sawContent: false,
    });
    // A text with a placeholder takes the parser's placeholder path, where
    // links and notes are not read; that is decided by the tokens, so it is
    // settled before anything is written.
    return this.render(merge(tokens));
  }

  /** Whether the text mixes a placeholder with a link or a note. */
  private fieldsAsText(nodes: readonly DocxIrInline[]): boolean {
    let fields = false;
    let others = false;
    const visit = (list: readonly DocxIrInline[]): void => {
      for (const node of list) {
        if (node.kind === 'field' && placeholderFor(node.instruction))
          fields = true;
        else if (node.kind === 'field' && crossReferenceFor(node.instruction))
          others = true;
        else if (node.kind === 'hyperlink') {
          others = true;
          visit(node.children);
        } else if (node.kind === 'noteReference') others = true;
        else if (node.kind === 'revision' && node.type === 'insert')
          visit(node.children);
      }
    };
    visit(nodes);
    return fields && others;
  }

  /**
   * `scope` is shared with the children of a link or an insertion: whether
   * fields are written as text is decided once for the whole paragraph, and
   * text met inside a child counts before a break that follows it.
   */
  private tokens(nodes: readonly DocxIrInline[], scope: TokenScope): Token[] {
    const { ctx } = this;
    const out: Token[] = [];
    const { fieldsAsText } = scope;
    let revisionNoted = false;

    const piece = (
      text: string,
      formatting: DocxIrRunFormatting | undefined,
      styleId?: string
    ): void => {
      if (!text) return;
      out.push({
        kind: 'piece',
        piece: {
          text,
          formatting: ctx.effective(formatting, styleId),
          ...(styleId ? { styleId } : {}),
        },
      });
      scope.sawContent = true;
    };

    for (const node of nodes) {
      switch (node.kind) {
        case 'text':
          piece(node.text, node.formatting, node.styleId);
          break;
        case 'tab':
          out.push({ kind: 'raw', text: '\t' });
          scope.sawContent = true;
          break;
        case 'lineBreak':
          out.push({ kind: 'raw', text: '\n' });
          scope.sawContent = true;
          break;
        case 'pageBreak':
          ctx.onBreak?.('page', !scope.sawContent);
          break;
        case 'columnBreak':
          ctx.onBreak?.('column', !scope.sawContent);
          break;
        case 'hyperlink': {
          const children = this.tokens(node.children, scope);
          if (!ctx.links) {
            out.push(...children);
            break;
          }
          this.linksOrNotes += 1;
          const target =
            node.target.kind === 'external'
              ? node.target.url
              : `#${node.target.anchor}`;
          out.push({
            kind: 'link',
            // `)` ends a target, and a target has no escape for it.
            target: escapeInline(
              target.replace(/\)/g, '%29').replace(/\s/g, '%20')
            ),
            children,
          });
          scope.sawContent = true;
          break;
        }
        case 'field': {
          const placeholder = placeholderFor(node.instruction);
          const reference = ctx.links
            ? crossReferenceFor(node.instruction)
            : undefined;
          const written = reference
            ? ctx.crossReference?.(reference, node.cachedText ?? '')
            : undefined;
          if (written !== undefined) {
            this.linksOrNotes += 1;
            out.push({ kind: 'raw', text: written });
          } else if (placeholder && !fieldsAsText) {
            this.placeholders += 1;
            out.push({ kind: 'raw', text: `{${placeholder}}` });
          } else {
            if (!placeholder || fieldsAsText) {
              ctx.onLoss(
                'field',
                node.instruction.split(' ')[0] ?? node.instruction
              );
            }
            piece(node.cachedText ?? '', node.formatting);
          }
          scope.sawContent = true;
          break;
        }
        case 'noteReference': {
          const id = ctx.note?.(node.noteKind, node.id);
          if (id) {
            this.linksOrNotes += 1;
            out.push({ kind: 'raw', text: `[^${id}]` });
            // A marker is content: a break after it is not a leading one.
            scope.sawContent = true;
          }
          break;
        }
        case 'math':
          if (ctx.math) out.push({ kind: 'raw', text: `\\(${node.latex}\\)` });
          else {
            ctx.onLoss('equation', 'an equation where inline math is not read');
            piece(node.latex, undefined);
          }
          scope.sawContent = true;
          break;
        case 'revision':
          if (!revisionNoted) {
            ctx.onLoss(
              'tracked-change',
              `by ${node.author || 'an unnamed author'}`
            );
            revisionNoted = true;
          }
          if (node.type === 'insert') {
            out.push(...this.tokens(node.children, scope));
          }
          break;
        case 'bookmarkStart':
          ctx.onBookmark?.(node.name);
          break;
        case 'commentRangeStart':
        case 'commentReference':
          ctx.onComment?.(node.id);
          break;
        case 'image':
        case 'shape':
        case 'chart':
        case 'drawingGroup':
          if (ctx.onObject) {
            ctx.onObject(node);
            // A taken object comes before a break that follows it.
            scope.sawContent = true;
          }
          break;
        case 'bookmarkEnd':
        case 'commentRangeEnd':
          break;
        default:
          break;
      }
    }
    return out;
  }

  private render(tokens: Token[]): string {
    const { ctx } = this;
    let out = '';
    for (const token of tokens) {
      if (token.kind === 'raw') {
        out += token.text;
        continue;
      }
      if (token.kind === 'link') {
        const inner = this.render(token.children);
        out += inner ? `[${inner}](${token.target})` : '';
        continue;
      }
      const { piece } = token;
      const style = piece.styleId
        ? ctx.characterStyle(piece.styleId)
        : undefined;
      // With a named style, the run is compared with what the style gives it.
      const surrounding = style
        ? { ...ctx.base, ...style.formatting }
        : ctx.base;
      const keys = runDifference(piece.formatting, surrounding);
      const bold = isOn('bold', piece.formatting);
      const italic = isOn('italic', piece.formatting);
      const baseBold = isOn('bold', surrounding);
      const baseItalic = isOn('italic', surrounding);
      if ((baseBold && !bold) || (baseItalic && !italic)) {
        ctx.onLoss(
          'run-formatting',
          'text that is not bold or italic inside a bold or italic paragraph'
        );
      }
      const attributes = spanAttributes(
        piece.formatting,
        keys.filter((key) => !DECORATOR_KEYS.has(key)),
        (detail) => ctx.onLoss('run-formatting', detail)
      );
      // A decorator states both flags, so `*x*` inside bold text would unbold
      // it: write a decorator only for what the surrounding text lacks, and
      // keep what it has.
      const needsDecorator = (bold && !baseBold) || (italic && !baseItalic);
      const text = needsDecorator
        ? wrap(escapeInline(piece.text), bold, italic)
        : escapeInline(piece.text);
      const block = [...(style ? [`.${style.name}`] : []), ...attributes];
      out += block.length > 0 ? `[${text}]{${block.join(' ')}}` : text;
    }
    return out;
  }
}

/** Adjacent pieces with the same formatting become one. */
function merge(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (const token of tokens) {
    if (token.kind === 'link') {
      out.push({ ...token, children: merge(token.children) });
      continue;
    }
    const previous = out[out.length - 1];
    if (
      token.kind === 'piece' &&
      previous?.kind === 'piece' &&
      previous.piece.styleId === token.piece.styleId &&
      runSignature(previous.piece.formatting) ===
        runSignature(token.piece.formatting)
    ) {
      previous.piece.text += token.piece.text;
      continue;
    }
    out.push(
      token.kind === 'piece'
        ? { kind: 'piece', piece: { ...token.piece } }
        : token
    );
  }
  return out;
}

/** A REF field read as the `[@id:format]` it is the output of. */
export interface CrossReferenceField {
  id: string;
  format: 'relative' | 'no_context' | 'full_context' | 'none';
}

const REFERENCE_FORMAT: Readonly<
  Record<string, CrossReferenceField['format']>
> = { '\\r': 'relative', '\\n': 'no_context', '\\w': 'full_context' };

/**
 * The cross-reference a field instruction is the output of, if any.
 *
 * Only the switches the generator writes are read: `\h`, and one of `\r`,
 * `\n`, `\w`. A REF with any other switch says something `[@id]` cannot.
 */
export function crossReferenceFor(
  instruction: string
): CrossReferenceField | undefined {
  const [name, id, ...switches] = instruction.trim().split(/\s+/);
  if (name?.toUpperCase() !== 'REF' || !id || !/^[^\]\s:\\]+$/.test(id)) {
    return undefined;
  }
  // A switch may be repeated: LibreOffice writes `\r \r \h` on save.
  const stated = new Set<CrossReferenceField['format']>();
  for (const flag of switches) {
    if (flag === '\\h') continue;
    if (!Object.hasOwn(REFERENCE_FORMAT, flag)) return undefined;
    const known = REFERENCE_FORMAT[flag];
    stated.add(known);
  }
  if (stated.size > 1) return undefined;
  return { id, format: [...stated][0] ?? 'none' };
}

/** The `{NAME}` placeholder a field instruction is the output of, if any. */
export function placeholderFor(instruction: string): string | undefined {
  const [name, argument, ...switches] = instruction.trim().split(/\s+/);
  switch (name?.toUpperCase()) {
    case 'PAGE':
      return 'PAGE';
    case 'NUMPAGES':
      return 'TOTAL_PAGES';
    case 'SEQ':
      // `{SEQ:name}` counts in Arabic numerals and nothing more: a reset
      // (`\r 5`), a repeat (`\c`), a hidden or other-format result says
      // what the placeholder cannot, so its cached text is kept instead.
      return argument &&
        /^[\w-]+$/.test(argument) &&
        representableSeqSwitches(switches)
        ? `SEQ:${argument}`
        : undefined;
    default:
      return undefined;
  }
}

/**
 * Whether a SEQ's switches only restate what `{SEQ:name}` does: `\n` (the
 * next number, the default) and `\* ARABIC` / `\* MERGEFORMAT`.
 */
function representableSeqSwitches(switches: readonly string[]): boolean {
  for (let at = 0; at < switches.length; at += 1) {
    if (switches[at] === '\\n') continue;
    if (switches[at] !== '\\*') return false;
    at += 1;
    const format = switches[at]?.toUpperCase();
    if (format !== 'ARABIC' && format !== 'MERGEFORMAT') return false;
  }
  return true;
}

/** Write inline nodes as one string of the inline mini-language. */
export function writeInline(
  nodes: readonly DocxIrInline[],
  ctx: InlineWriterContext
): string {
  return new InlineWriter(ctx).write(nodes);
}

/**
 * The formatting every text run of a paragraph shares, key by key: what can
 * be said once on the paragraph instead of on each run.
 */
export function commonRunFormatting(
  runs: readonly DocxIrRunFormatting[]
): DocxIrRunFormatting {
  if (runs.length === 0) return {};
  const [first, ...rest] = runs;
  const common: DocxIrRunFormatting = {};
  for (const key of Object.keys(first) as RunKey[]) {
    const same = rest.every(
      (run) =>
        runDifference(
          { [key]: run[key] } as DocxIrRunFormatting,
          { [key]: first[key] } as DocxIrRunFormatting
        ).length === 0
    );
    if (same) (common as Record<string, unknown>)[key] = first[key];
  }
  return common;
}
