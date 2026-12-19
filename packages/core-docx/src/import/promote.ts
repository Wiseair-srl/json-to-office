/**
 * Promote span attributes that recur to a named character style.
 *
 * `[x]{color=C00000 caps=small}` written thirty times is a style nobody named
 * yet. Once a combination recurs often enough it moves into the derived
 * theme, and every span that used it says `{.name}` instead.
 */

import {
  parseSpanAttributes,
  scanSpans,
  type ThemeConfigJson,
} from '@json-to-office/shared-docx';
import type { ImportedNode } from './decompile';
import { characterStyleDefinition } from './theme';

/**
 * Props whose strings are generated literally, never read for spans: a
 * comment's or a note's body, and tracked-change segments.
 */
const LITERAL_KEYS: ReadonlySet<string> = new Set([
  'comment',
  'footnotes',
  'endnotes',
  'revision',
]);

/** Every string of the document that takes the inline syntax. */
function forEachText(
  root: ImportedNode,
  visit: (text: string) => string
): void {
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    // Beside a `revision`, the segments are what is generated: the node's own
    // text is not read at all.
    const tracked = 'revision' in record;
    for (const key of Object.keys(record)) {
      const entry = record[key];
      if (LITERAL_KEYS.has(key)) continue;
      if (
        typeof entry === 'string' &&
        !tracked &&
        (key === 'text' || key === 'content') &&
        entry.includes(']{')
      ) {
        record[key] = visit(entry);
      } else if (Array.isArray(entry) && key === 'items' && !tracked) {
        record[key] = entry.map((item) =>
          typeof item === 'string' && item.includes(']{') ? visit(item) : item
        );
        walk(record[key]);
      } else walk(entry);
    }
  };
  walk(root);
}

/** A block worth a name: direct attributes only, and more than one of them. */
function promotable(attributes: string): boolean {
  const tokens = attributes.trim().split(/\s+/);
  return tokens.length >= 2 && tokens.every((token) => !token.startsWith('.'));
}

export function promoteRepeatedSpans(
  document: ImportedNode,
  theme: ThemeConfigJson,
  threshold: number
): ThemeConfigJson {
  if (threshold <= 0) return theme;
  const counts = new Map<string, number>();
  forEachText(document, (text) => {
    for (const span of scanSpans(text)) {
      const key = span.attributes.trim();
      if (promotable(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return text;
  });

  const existing = (theme.characterStyles ?? {}) as Record<string, unknown>;
  const names = new Map<string, string>();
  const added: Record<string, unknown> = {};
  let next = 1;
  for (const [attributes, count] of counts) {
    if (count < threshold) continue;
    let name = `inline${next}`;
    while (name in existing || name in added) name = `inline${(next += 1)}`;
    next += 1;
    const { formatting } = parseSpanAttributes(
      attributes,
      `[…]{${attributes}}`
    );
    const definition = characterStyleDefinition(formatting);
    // The definition leaves out the neutral values, but in a span they are
    // resets of what the paragraph has: keep them on the style.
    if (formatting.characterSpacingTwentieths === 0) definition.spacing = 0;
    if (formatting.scalePercent === 100) definition.scale = 100;
    added[name] = definition;
    names.set(attributes, name);
  }
  if (names.size === 0) return theme;

  forEachText(document, (text) => {
    let out = '';
    let at = 0;
    for (const span of scanSpans(text)) {
      const name = names.get(span.attributes.trim());
      out += text.slice(at, span.start);
      out += name ? `[${span.inner}]{.${name}}` : span.raw;
      at = span.end;
    }
    return out + text.slice(at);
  });
  return {
    ...theme,
    characterStyles: { ...existing, ...added },
  } as ThemeConfigJson;
}
