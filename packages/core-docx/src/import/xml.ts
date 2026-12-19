/**
 * A small XML reader for the parts of an imported package.
 *
 * Written here rather than taken from a library because an imported `.docx` is
 * untrusted input and the safe subset is tiny: no DTD is ever read, so there
 * are no entities to define, expand or fetch. A `<!DOCTYPE` is refused
 * outright, and only the five predefined entities and numeric references are
 * decoded.
 *
 * Element and attribute names come back under canonical prefixes (`w:p`,
 * `r:id`, `a:blip`) whatever prefix the producer bound, so the parser can
 * match names as strings. Both the transitional and the strict OOXML
 * namespaces map to the same prefix. A name in an unknown namespace never
 * passes for a known one: under a known prefix or none it is `{uri}local`.
 */

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
}

export type XmlNode = XmlElement | string;

export class XmlParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'XmlParseError';
  }
}

export interface XmlLimits {
  /** Deepest element nesting accepted. */
  maxDepth: number;
  /** Most elements accepted in one part. */
  maxElements: number;
}

export const DEFAULT_XML_LIMITS: XmlLimits = {
  maxDepth: 256,
  maxElements: 2_000_000,
};

const TRANSITIONAL = 'http://schemas.openxmlformats.org';
const STRICT = 'http://purl.oclc.org/ooxml';

/** Namespace URI → the prefix names are reported under. `''` is unprefixed. */
const CANONICAL_PREFIX: Record<string, string> = {
  [`${TRANSITIONAL}/wordprocessingml/2006/main`]: 'w',
  [`${STRICT}/wordprocessingml/main`]: 'w',
  [`${TRANSITIONAL}/officeDocument/2006/relationships`]: 'r',
  [`${STRICT}/officeDocument/relationships`]: 'r',
  [`${TRANSITIONAL}/drawingml/2006/wordprocessingDrawing`]: 'wp',
  [`${STRICT}/drawingml/wordprocessingDrawing`]: 'wp',
  [`${TRANSITIONAL}/drawingml/2006/main`]: 'a',
  [`${STRICT}/drawingml/main`]: 'a',
  [`${TRANSITIONAL}/drawingml/2006/picture`]: 'pic',
  [`${STRICT}/drawingml/picture`]: 'pic',
  [`${TRANSITIONAL}/drawingml/2006/chart`]: 'c',
  [`${STRICT}/drawingml/chart`]: 'c',
  [`${TRANSITIONAL}/drawingml/2006/diagram`]: 'dgm',
  [`${TRANSITIONAL}/officeDocument/2006/math`]: 'm',
  [`${STRICT}/officeDocument/math`]: 'm',
  [`${TRANSITIONAL}/markup-compatibility/2006`]: 'mc',
  [`${TRANSITIONAL}/package/2006/relationships`]: '',
  [`${TRANSITIONAL}/package/2006/content-types`]: '',
  [`${TRANSITIONAL}/package/2006/metadata/core-properties`]: 'cp',
  'http://purl.org/dc/elements/1.1/': 'dc',
  'http://purl.org/dc/terms/': 'dcterms',
  'urn:schemas-microsoft-com:vml': 'v',
  'urn:schemas-microsoft-com:office:office': 'o',
  'urn:schemas-microsoft-com:office:word': 'w10',
  'http://schemas.microsoft.com/office/word/2010/wordml': 'w14',
  'http://schemas.microsoft.com/office/word/2012/wordml': 'w15',
  'http://schemas.microsoft.com/office/word/2010/wordprocessingShape': 'wps',
  'http://schemas.microsoft.com/office/word/2010/wordprocessingGroup': 'wpg',
  'http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas': 'wpc',
  'http://schemas.microsoft.com/office/drawing/2016/SVG/main': 'asvg',
};

/** Every prefix a known namespace is reported under, `''` included. */
const CANONICAL_PREFIXES = new Set(Object.values(CANONICAL_PREFIX));

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decode(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&([^;&\s]*);?/g, (whole, body: string) => {
    if (!whole.endsWith(';')) {
      throw new XmlParseError('Unterminated entity reference');
    }
    if (body in ENTITIES) return ENTITIES[body];
    const numeric = /^#(?:x([0-9A-Fa-f]+)|([0-9]+))$/.exec(body);
    if (numeric) {
      const code = numeric[1]
        ? Number.parseInt(numeric[1], 16)
        : Number.parseInt(numeric[2], 10);
      if (code > 0 && code <= 0x10ffff) return String.fromCodePoint(code);
    }
    // Nothing else can be defined without a DTD, which is never read.
    throw new XmlParseError(`Undefined entity &${body};`);
  });
}

/**
 * The bindings an element declares, linked to its parent's. A lookup walks at
 * most `maxDepth` links, and declaring a prefix never copies what is inherited.
 */
interface Scope {
  bindings: Map<string, string>;
  parent: Scope | undefined;
}

function lookup(scope: Scope | undefined, prefix: string): string | undefined {
  for (let at = scope; at; at = at.parent) {
    const uri = at.bindings.get(prefix);
    if (uri !== undefined) return uri;
  }
  return undefined;
}

/** Parse one XML part into its root element. */
export function parseXml(
  source: string,
  limits: XmlLimits = DEFAULT_XML_LIMITS
): XmlElement {
  // XML normalises literal CRLF and CR to LF before parsing; a character
  // reference such as `&#13;` is decoded later and keeps its character.
  const text = (
    source.charCodeAt(0) === 0xfeff ? source.slice(1) : source
  ).replace(/\r\n?/g, '\n');
  let at = 0;
  let elements = 0;
  let root: XmlElement | undefined;
  const stack: Array<{ element: XmlElement; rawName: string; scope: Scope }> =
    [];
  const rootScope: Scope = {
    bindings: new Map([['xml', 'http://www.w3.org/XML/1998/namespace']]),
    parent: undefined,
  };

  const fail = (message: string): never => {
    throw new XmlParseError(`${message} at offset ${at}`);
  };

  const resolve = (raw: string, scope: Scope, isAttribute: boolean): string => {
    const colon = raw.indexOf(':');
    const prefix = colon === -1 ? '' : raw.slice(0, colon);
    const local = colon === -1 ? raw : raw.slice(colon + 1);
    if (prefix === 'xml') return raw;
    // An unprefixed attribute is in no namespace, whatever the default is.
    if (isAttribute && prefix === '') return raw;
    const uri = lookup(scope, prefix);
    // Unbound, or `xmlns=""`: in no namespace, named as written.
    if (uri === undefined || uri === '') return raw;
    const canonical = CANONICAL_PREFIX[uri];
    if (canonical !== undefined) {
      return canonical === '' ? local : `${canonical}:${local}`;
    }
    // An unknown namespace keeps a prefix of its own, which no known name
    // uses. Bound to a prefix a known namespace is reported under (`w` to
    // `urn:custom`), or to the default, it would pass for that namespace's
    // element: it is named by its URI instead, which no XML name can spell.
    return prefix !== '' && !CANONICAL_PREFIXES.has(prefix)
      ? raw
      : `{${uri}}${local}`;
  };

  while (at < text.length) {
    const open = text.indexOf('<', at);
    const chunk = open === -1 ? text.slice(at) : text.slice(at, open);
    if (chunk) {
      const parent = stack[stack.length - 1];
      if (parent) parent.element.children.push(decode(chunk));
      else if (chunk.trim()) fail('Text outside the root element');
    }
    if (open === -1) break;
    at = open;

    if (text.startsWith('<!--', at)) {
      const end = text.indexOf('-->', at + 4);
      if (end === -1) fail('Unterminated comment');
      at = end + 3;
      continue;
    }
    if (text.startsWith('<![CDATA[', at)) {
      const end = text.indexOf(']]>', at + 9);
      if (end === -1) fail('Unterminated CDATA section');
      const parent = stack[stack.length - 1];
      if (!parent) fail('CDATA outside the root element');
      parent.element.children.push(text.slice(at + 9, end));
      at = end + 3;
      continue;
    }
    if (text.startsWith('<?', at)) {
      const end = text.indexOf('?>', at + 2);
      if (end === -1) fail('Unterminated processing instruction');
      at = end + 2;
      continue;
    }
    if (text.startsWith('<!', at)) {
      // `<!DOCTYPE`, `<!ENTITY`, … — the only door to entity expansion.
      fail('Document type declarations are not accepted');
    }

    if (text[at + 1] === '/') {
      const end = text.indexOf('>', at);
      if (end === -1) fail('Unterminated closing tag');
      const rawName = text.slice(at + 2, end).trim();
      const top = stack.pop();
      if (!top || top.rawName !== rawName) fail(`Unexpected </${rawName}>`);
      at = end + 1;
      continue;
    }

    // A start tag: name, attributes, `>` or `/>`.
    let cursor = at + 1;
    const nameStart = cursor;
    while (cursor < text.length && !/[\s/>]/.test(text[cursor])) cursor += 1;
    const rawName = text.slice(nameStart, cursor);
    if (!rawName) fail('Element without a name');

    const rawAttrs: Array<[string, string]> = [];
    let selfClosing = false;
    for (;;) {
      while (cursor < text.length && /\s/.test(text[cursor])) cursor += 1;
      if (cursor >= text.length) fail('Unterminated start tag');
      if (text[cursor] === '>') {
        cursor += 1;
        break;
      }
      if (text[cursor] === '/' && text[cursor + 1] === '>') {
        selfClosing = true;
        cursor += 2;
        break;
      }
      const keyStart = cursor;
      while (cursor < text.length && !/[\s=/>]/.test(text[cursor])) cursor += 1;
      const key = text.slice(keyStart, cursor);
      while (cursor < text.length && /\s/.test(text[cursor])) cursor += 1;
      if (!key || text[cursor] !== '=') {
        at = cursor;
        fail('Malformed attribute');
      }
      cursor += 1;
      while (cursor < text.length && /\s/.test(text[cursor])) cursor += 1;
      const quote = text[cursor];
      if (quote !== '"' && quote !== "'") {
        at = cursor;
        fail('Unquoted attribute value');
      }
      const valueEnd = text.indexOf(quote, cursor + 1);
      if (valueEnd === -1) fail('Unterminated attribute value');
      // Literal tabs and line breaks in an attribute value become spaces;
      // whitespace written as a character reference is kept as written.
      const literal = text.slice(cursor + 1, valueEnd).replace(/[\t\n]/g, ' ');
      rawAttrs.push([key, decode(literal)]);
      cursor = valueEnd + 1;
    }
    at = cursor;

    elements += 1;
    if (elements > limits.maxElements) fail('Too many elements');
    if (stack.length >= limits.maxDepth) fail('Elements nested too deeply');

    const parentScope = stack[stack.length - 1]?.scope ?? rootScope;
    let scope = parentScope;
    for (const [key, value] of rawAttrs) {
      if (key === 'xmlns' || key.startsWith('xmlns:')) {
        if (scope === parentScope) {
          scope = { bindings: new Map(), parent: parentScope };
        }
        scope.bindings.set(key === 'xmlns' ? '' : key.slice(6), value);
      }
    }
    const attrs: Record<string, string> = {};
    for (const [key, value] of rawAttrs) {
      if (key === 'xmlns' || key.startsWith('xmlns:')) continue;
      attrs[resolve(key, scope, true)] = value;
    }
    const element: XmlElement = {
      name: resolve(rawName, scope, false),
      attrs,
      children: [],
    };

    const parent = stack[stack.length - 1];
    if (parent) parent.element.children.push(element);
    else if (root) fail('More than one root element');
    else root = element;
    if (!selfClosing) stack.push({ element, rawName, scope });
  }

  if (stack.length > 0) fail(`Unclosed <${stack[stack.length - 1].rawName}>`);
  if (!root) throw new XmlParseError('No root element');
  return root;
}

/* ------------------------------------------------------------------ *
 * Navigation
 * ------------------------------------------------------------------ */

export function isElement(node: XmlNode): node is XmlElement {
  return typeof node !== 'string';
}

/** The element children, optionally only those with a given name. */
export function elements(parent: XmlElement, name?: string): XmlElement[] {
  const out: XmlElement[] = [];
  for (const node of parent.children) {
    if (
      typeof node !== 'string' &&
      (name === undefined || node.name === name)
    ) {
      out.push(node);
    }
  }
  return out;
}

/** The first child with this name. */
export function child(
  parent: XmlElement | undefined,
  name: string
): XmlElement | undefined {
  if (!parent) return undefined;
  for (const node of parent.children) {
    if (typeof node !== 'string' && node.name === name) return node;
  }
  return undefined;
}

/** Follow a path of child names from `parent`. */
export function descend(
  parent: XmlElement | undefined,
  ...names: string[]
): XmlElement | undefined {
  let current = parent;
  for (const name of names) current = child(current, name);
  return current;
}

/** Every descendant with this name, in document order. */
export function descendants(parent: XmlElement, name: string): XmlElement[] {
  const out: XmlElement[] = [];
  const visit = (element: XmlElement): void => {
    for (const node of element.children) {
      if (typeof node === 'string') continue;
      if (node.name === name) out.push(node);
      visit(node);
    }
  };
  visit(parent);
  return out;
}

/** The concatenated text directly inside an element. */
export function textOf(element: XmlElement | undefined): string {
  if (!element) return '';
  let out = '';
  for (const node of element.children) {
    if (typeof node === 'string') out += node;
  }
  return out;
}
