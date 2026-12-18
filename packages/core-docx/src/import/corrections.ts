/**
 * Bringing corrections made in Word back to the JSON a document was
 * generated from.
 *
 * Comparing the source JSON with the JSON imported from the edited file does
 * not work: imported JSON is resolved and flattened, so it differs from the
 * source everywhere and the real edits drown. Two imports are compared
 * instead:
 *
 * ```text
 * source JSON --generate--> docx A (baseline) --import--> A'
 *                           docx B (edited)   --import--> B'
 *
 * diff(A', B') -> the reviewer's edits -> patches against the source JSON
 * ```
 *
 * Whatever the importer loses or normalises, it loses on both sides, so it
 * cancels out: the importer has to be deterministic, not faithful. The
 * baseline is regenerated here, since generation is deterministic too.
 *
 * Each block of A' is traced to the source node it came from through the
 * compiler's block origins, so nothing has to be written into the `.docx`.
 * The result is a list of proposals for a person to accept or reject, never a
 * rewritten document.
 */

import {
  compileDocumentToIr,
  type IrDocxGenerationOptions,
} from '../core/generateFromIr';
import { generateBufferFromJson } from '../core/generator';
import type { BlockTextOrigin } from '../ir/compiler';
import type {
  DocxIR,
  DocxIrBlock,
  DocxIrInline,
  DocxIrParagraph,
} from '../ir/types';
import type { ImportedNode } from './decompile';
import { decompileDocx, type ImportedDocx } from './index';
import { parseDocx, plainText, type ParseDocxOptions } from './parser';

export interface TextChange {
  type: 'equal' | 'insert' | 'delete';
  text: string;
}

/** One proposed change to the source document. */
export interface CorrectionPatch {
  /** `replace` a string, `add` a node or list item, or `remove` one. */
  op: 'replace' | 'add' | 'remove';
  /**
   * JSON pointer into the source document, as it was before any patch: each
   * patch stands alone, so any subset can be accepted. `applyCorrections`
   * applies a set of them together.
   */
  path: string;
  /** The standard component the change is in. */
  component: string;
  /** The text before, for `replace` and `remove`. */
  before?: string;
  /** The text after, for `replace`. */
  after?: string;
  /** The node or item to insert, for `add`. */
  value?: unknown;
  /** Word by word, what the reviewer changed. */
  changes?: TextChange[];
  /**
   * `exact`: the edit was placed in the source text as authored. `review`:
   * the source text was written differently from how it reads back, so
   * `after` replaces it whole and its markup should be checked.
   */
  confidence: 'exact' | 'review';
  /** Who made the change, when it came from a tracked revision. */
  author?: string;
  /** When, as ISO 8601, when it came from a tracked revision. */
  date?: string;
}

/** An edit that was found but cannot be turned into a patch. */
export interface UnappliedEdit {
  kind: 'changed' | 'inserted' | 'deleted';
  before?: string;
  after?: string;
  /** Why no patch could be proposed. */
  reason: string;
  /** Pointer of the nearest source node, to find the place. */
  near?: string;
}

export interface CorrectionsResult {
  patches: CorrectionPatch[];
  unapplied: UnappliedEdit[];
  /** Whether the edited file carried tracked changes. */
  tracked: boolean;
}

export interface ProposeCorrectionsOptions
  extends Pick<
      IrDocxGenerationOptions,
      'customThemes' | 'baseDir' | 'fonts' | 'services' | 'renderer'
    >,
    ParseDocxOptions {}

/* ------------------------------------------------------------------ *
 * Sequence and word diffs
 * ------------------------------------------------------------------ */

/**
 * The longest common subsequence of two key lists, as index pairs.
 * Myers' O(ND) algorithm: near-linear when the lists are mostly alike, which
 * a corrected document and its baseline are.
 */
export function matchSequences(
  a: readonly string[],
  b: readonly string[]
): Array<[number, number]> {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  if (max === 0) return [];
  const offset = max;
  const v = new Int32Array(2 * max + 2);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= max && found < 0; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])
          ? v[offset + k + 1]
          : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
  }
  const pairs: Array<[number, number]> = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d -= 1) {
    const previous = trace[d];
    const k = x - y;
    const down =
      k === -d ||
      (k !== d && previous[offset + k - 1] < previous[offset + k + 1]);
    const previousK = down ? k + 1 : k - 1;
    const previousX = previous[offset + previousK];
    const previousY = previousX - previousK;
    while (x > previousX && y > previousY) {
      x -= 1;
      y -= 1;
      pairs.push([x, y]);
    }
    x = previousX;
    y = previousY;
  }
  while (x > 0 && y > 0) {
    x -= 1;
    y -= 1;
    pairs.push([x, y]);
  }
  return pairs.reverse();
}

const tokenize = (text: string): string[] =>
  text.split(/(\s+)/).filter((token) => token.length > 0);

/** A word-level diff of two strings. */
export function diffWords(before: string, after: string): TextChange[] {
  const a = tokenize(before);
  const b = tokenize(after);
  const pairs = matchSequences(a, b);
  // Runs of changed and unchanged tokens, a deletion before its insertion.
  const runs: Array<{ equal?: string; deleted?: string; inserted?: string }> =
    [];
  let x = 0;
  let y = 0;
  for (const [i, j] of [...pairs, [a.length, b.length] as [number, number]]) {
    const deleted = a.slice(x, i).join('');
    const inserted = b.slice(y, j).join('');
    if (deleted || inserted) runs.push({ deleted, inserted });
    if (i < a.length) runs.push({ equal: a[i] });
    x = i + 1;
    y = j + 1;
  }
  // A space that survived between two changed words is not worth showing as
  // unchanged: the reader sees one rewritten phrase, not two rewritten words.
  const merged: typeof runs = [];
  for (let at = 0; at < runs.length; at += 1) {
    const run = runs[at];
    const previous = merged[merged.length - 1];
    const next = runs[at + 1];
    if (
      run.equal !== undefined &&
      /^\s+$/.test(run.equal) &&
      previous &&
      previous.equal === undefined &&
      next &&
      next.equal === undefined
    ) {
      previous.deleted = `${previous.deleted ?? ''}${run.equal}${next.deleted ?? ''}`;
      previous.inserted = `${previous.inserted ?? ''}${run.equal}${next.inserted ?? ''}`;
      at += 1;
      continue;
    }
    if (run.equal !== undefined && previous?.equal !== undefined) {
      previous.equal += run.equal;
    } else merged.push({ ...run });
  }
  const changes: TextChange[] = [];
  for (const run of merged) {
    if (run.equal !== undefined)
      changes.push({ type: 'equal', text: run.equal });
    if (run.deleted) changes.push({ type: 'delete', text: run.deleted });
    if (run.inserted) changes.push({ type: 'insert', text: run.inserted });
  }
  return changes;
}

/** How alike two texts are, 0 to 1, by the words they share. */
function similarity(a: string, b: string): number {
  const left = tokenize(a).filter((token) => token.trim());
  const right = tokenize(b).filter((token) => token.trim());
  if (left.length === 0 && right.length === 0) return 1;
  if (left.length === 0 || right.length === 0) return 0;
  const shared = matchSequences(left, right).length;
  return (2 * shared) / (left.length + right.length);
}

/**
 * Carry an edit made to `read` (how the text reads back from the file) onto
 * `authored` (how the author wrote it). Returns nothing when a changed
 * stretch cannot be found exactly once in the authored text.
 */
function rebase(
  authored: string,
  read: string,
  edited: string
): string | undefined {
  if (authored === read) return edited;
  const changes = diffWords(read, edited);
  let out = authored;
  // Hunks from the end, so earlier offsets stay valid.
  const hunks: Array<{
    before: string;
    after: string;
    pre: string;
    post: string;
  }> = [];
  for (let at = 0; at < changes.length; at += 1) {
    if (changes[at].type === 'equal') continue;
    let before = '';
    let after = '';
    const start = at;
    while (at < changes.length && changes[at].type !== 'equal') {
      if (changes[at].type === 'delete') before += changes[at].text;
      else after += changes[at].text;
      at += 1;
    }
    hunks.push({
      before,
      after,
      pre: start > 0 ? changes[start - 1].text : '',
      post: at < changes.length ? changes[at].text : '',
    });
  }
  for (const hunk of hunks.reverse()) {
    let placed = false;
    // Widest context first; a shorter one is tried only if that is absent.
    for (const [pre, post] of [
      [hunk.pre, hunk.post],
      [hunk.pre.slice(-12), hunk.post.slice(0, 12)],
      [hunk.pre.slice(-4), hunk.post.slice(0, 4)],
      ['', ''],
    ]) {
      const needle = pre + hunk.before + post;
      if (!needle) continue;
      const first = out.indexOf(needle);
      if (first === -1) continue;
      if (out.indexOf(needle, first + 1) !== -1) break;
      out =
        out.slice(0, first + pre.length) +
        hunk.after +
        out.slice(first + pre.length + hunk.before.length);
      placed = true;
      break;
    }
    if (!placed) return undefined;
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Blocks
 * ------------------------------------------------------------------ */

function getPointer(root: unknown, pointer: string): unknown {
  let current: any = root;
  for (const segment of pointer.split('/').slice(1)) {
    if (current === null || typeof current !== 'object') return undefined;
    current = current[segment.replace(/~1/g, '/').replace(/~0/g, '~')];
  }
  return current;
}

/** Every text paragraph of an IR, in document order, by id. */
function paragraphsOf(ir: DocxIR): DocxIrParagraph[] {
  const out: DocxIrParagraph[] = [];
  const inline = (nodes: readonly DocxIrInline[]): void => {
    for (const node of nodes) {
      if (node.kind === 'shape') visit(node.children);
      else if (node.kind === 'hyperlink' || node.kind === 'revision') {
        inline(node.children);
      }
    }
  };
  const visit = (blocks: readonly DocxIrBlock[]): void => {
    for (const block of blocks) {
      if (block.kind === 'paragraph') {
        out.push(block);
        inline(block.children);
      } else if (block.kind === 'table') {
        for (const row of block.rows) {
          for (const cell of row.cells) visit(cell.children);
        }
      }
    }
  };
  for (const section of ir.sections) {
    for (const set of [section.headers, section.footers]) {
      for (const part of [set?.default, set?.first, set?.even]) {
        if (part) visit(part.children);
      }
    }
    visit(section.children);
  }
  return out;
}

const normalize = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** A paragraph's text with every tracked change undone. */
function rejectedText(nodes: readonly DocxIrInline[]): string {
  let out = '';
  for (const node of nodes) {
    if (node.kind === 'revision') {
      if (node.type === 'delete') out += rejectedText(node.children);
    } else if (node.kind === 'hyperlink') out += rejectedText(node.children);
    else out += plainText([node]);
  }
  return out;
}

function revisionOf(
  nodes: readonly DocxIrInline[]
): { author?: string; date?: string } | undefined {
  for (const node of nodes) {
    if (node.kind === 'revision') {
      return {
        ...(node.author ? { author: node.author } : {}),
        ...(node.date ? { date: node.date } : {}),
      };
    }
    if (node.kind === 'hyperlink') {
      const inner = revisionOf(node.children);
      if (inner) return inner;
    }
  }
  return undefined;
}

interface Block {
  /** The text as the importer writes it: inline markup included. */
  text: string;
  /** What the block is matched by: its plain text, changes undone. */
  key: string;
  /** Pointer of the node in the imported document. */
  pointer: string;
  textPointer: string;
  node?: ImportedNode;
  /** The source string this block was generated from, if it has one. */
  source?: { nodePath: string; textPath: string; component: string };
  revision?: { author?: string; date?: string };
}

function blocksOf(
  imported: ImportedDocx,
  ir: DocxIR,
  options: { tracked: boolean }
): Block[] {
  const byId = new Map(paragraphsOf(ir).map((p) => [p.id, p]));
  const blocks: Block[] = [];
  for (const origin of imported.origins) {
    const value = getPointer(imported.document, origin.textPointer);
    if (typeof value !== 'string') continue;
    const paragraphs = origin.irIds
      .map((id) => byId.get(id))
      .filter((p): p is DocxIrParagraph => p !== undefined);
    const key = options.tracked
      ? paragraphs.map((p) => rejectedText(p.children)).join('\n')
      : paragraphs.map((p) => plainText(p.children)).join('\n');
    const revision = paragraphs
      .map((p) => revisionOf(p.children) ?? p.markRevision)
      .find((entry) => entry !== undefined);
    blocks.push({
      text: value,
      key: normalize(key),
      pointer: origin.pointer,
      textPointer: origin.textPointer,
      node: getPointer(imported.document, origin.pointer) as ImportedNode,
      ...(revision
        ? {
            revision: {
              ...(revision.author ? { author: revision.author } : {}),
              ...(revision.date ? { date: revision.date } : {}),
            },
          }
        : {}),
    });
  }
  return blocks;
}

/**
 * Attach to each baseline block the source string it was generated from.
 *
 * The compiler knows the origin of each paragraph it lowered, by the id it
 * gave it; the baseline read back from the file has ids of its own. The two
 * lists are the same document, so they are matched on their text.
 */
function attachSources(
  blocks: Block[],
  baseline: ImportedDocx,
  parsed: DocxIR,
  compiled: DocxIR,
  origins: Map<string, BlockTextOrigin>,
  source: unknown
): void {
  const compiledParagraphs = paragraphsOf(compiled).filter((p) =>
    origins.has(p.id)
  );
  const parsedParagraphs = paragraphsOf(parsed);
  const pairs = matchSequences(
    compiledParagraphs.map((p) => normalize(plainText(p.children))),
    parsedParagraphs.map((p) => normalize(plainText(p.children)))
  );
  const sourceById = new Map<string, BlockTextOrigin>();
  for (const [i, j] of pairs) {
    sourceById.set(
      parsedParagraphs[j].id,
      origins.get(compiledParagraphs[i].id)!
    );
  }
  baseline.origins.forEach((origin) => {
    const block = blocks.find(
      (entry) => entry.textPointer === origin.textPointer
    );
    if (!block) return;
    const found = origin.irIds
      .map((id) => sourceById.get(id))
      .find((entry) => entry !== undefined);
    if (!found) return;
    const nodePath = `/${found.standardPath.split('.').join('/')}`;
    const node = getPointer(source, nodePath) as ImportedNode | undefined;
    // A node that is not there, or is something else, means the text came
    // out of a custom component: the path names the expanded tree.
    if (!node || node.name !== found.kind) return;
    if (
      typeof getPointer(source, `${nodePath}/${found.textPath}`) !== 'string'
    ) {
      return;
    }
    block.source = {
      nodePath,
      textPath: found.textPath,
      component: found.kind,
    };
  });
}

interface Aligned {
  a?: Block;
  b?: Block;
}

/** Line the two block lists up: equal text first, then the nearest text. */
function align(a: Block[], b: Block[]): Aligned[] {
  const anchors = matchSequences(
    a.map((block) => block.key),
    b.map((block) => block.key)
  );
  const out: Aligned[] = [];
  let x = 0;
  let y = 0;
  const gap = (endA: number, endB: number): void => {
    const left = a.slice(x, endA);
    const right = b.slice(y, endB);
    // The same number of blocks on both sides is a run of blocks edited in
    // place: they pair by position, however little text survived the edit.
    if (left.length === right.length) {
      left.forEach((block, at) => out.push({ a: block, b: right[at] }));
      return;
    }
    // Otherwise pair in order, each with the most similar candidate that
    // does not cross an earlier pair.
    let from = 0;
    for (const block of left) {
      let best = -1;
      let bestScore = 0.3;
      for (let at = from; at < right.length; at += 1) {
        const score = similarity(block.key, right[at].key);
        if (score > bestScore) {
          best = at;
          bestScore = score;
        }
      }
      if (best === -1) {
        out.push({ a: block });
        continue;
      }
      for (let at = from; at < best; at += 1) out.push({ b: right[at] });
      out.push({ a: block, b: right[best] });
      from = best + 1;
    }
    for (let at = from; at < right.length; at += 1) out.push({ b: right[at] });
  };
  for (const [i, j] of anchors) {
    gap(i, j);
    out.push({ a: a[i], b: b[j] });
    x = i + 1;
    y = j + 1;
  }
  gap(a.length, b.length);
  return out;
}

const GENERATED =
  'This text is generated (a table of contents entry, a caption, a number, a field or the output of a custom component), so no prop of the source holds it.';

/* ------------------------------------------------------------------ *
 * Entry points
 * ------------------------------------------------------------------ */

/**
 * Remove from a parsed document what saving it again changes by itself.
 *
 * A word processor tags runs with a proofing language and a no-proofing
 * flag of its own, writes a link's address in its canonical form
 * (`https://example.com` gains a slash) and renames a sequence's identifier
 * by its own casing, and drops the name a table of contents is filed under.
 * None of that is an edit, and all of it would read as
 * one in every paragraph it touches.
 */
function settleVolatile(value: unknown): void {
  if (Array.isArray(value)) {
    value.forEach(settleVolatile);
    return;
  }
  if (!value || typeof value !== 'object') return;
  const node = value as Record<string, any>;
  // On runs, and on the styles and defaults runs take them from.
  delete node.language;
  delete node.noProof;
  // The name a table of contents is filed under does not survive a save, and
  // it is what tells its title from a paragraph that happens to precede it.
  if (node.kind === 'toc') delete node.alias;
  if (node.kind === 'field' && typeof node.instruction === 'string') {
    node.instruction = node.instruction.replace(
      /^(\s*SEQ\s+)(\S+)/i,
      (_: string, lead: string, name: string) => lead + name.toLowerCase()
    );
  } else if (node.kind === 'hyperlink' && node.target?.kind === 'external') {
    try {
      node.target.url = new URL(node.target.url).href;
    } catch {
      // Not an absolute address: nothing rewrites it.
    }
  }
  Object.values(node).forEach(settleVolatile);
}

/**
 * Compare an edited `.docx` with the document it was generated from and
 * propose the edits as patches against that document.
 *
 * `source` is the authoring JSON the file was generated from; the options are
 * the ones it was generated with, so the baseline comes out the same.
 */
export async function proposeCorrections(
  source: unknown,
  editedDocx: Uint8Array,
  options: ProposeCorrectionsOptions = {}
): Promise<CorrectionsResult> {
  const { limits, ...generation } = options;
  const compiled = await compileDocumentToIr(
    structuredClone(source) as never,
    generation
  );
  const baselineBytes = await generateBufferFromJson(
    structuredClone(source) as never,
    generation as never
  );
  const parsedA = parseDocx(baselineBytes, { limits });
  const parsedB = parseDocx(editedDocx, { limits });
  // Whatever a word processor rewrites on save without anyone editing is
  // taken out of both sides, so it cannot be mistaken for a correction.
  settleVolatile(parsedA.ir);
  settleVolatile(parsedB.ir);
  const importedA = await decompileDocx(parsedA, { promoteSpansAfter: 0 });
  const importedB = await decompileDocx(parsedB, { promoteSpansAfter: 0 });

  const tracked = paragraphsOf(parsedB.ir).some(
    (p) => p.markRevision !== undefined || revisionOf(p.children) !== undefined
  );
  const blocksA = blocksOf(importedA, parsedA.ir, { tracked: false });
  const blocksB = blocksOf(importedB, parsedB.ir, { tracked });
  attachSources(
    blocksA,
    importedA,
    parsedA.ir,
    compiled.ir,
    compiled.blockOrigins,
    source
  );

  const patches: CorrectionPatch[] = [];
  const unapplied: UnappliedEdit[] = [];
  const aligned = align(blocksA, blocksB);

  /** The nearest baseline block with a source, before or after a position. */
  const anchor = (index: number, step: -1 | 1): Block | undefined => {
    for (let at = index + step; at >= 0 && at < aligned.length; at += step) {
      if (aligned[at].a?.source) return aligned[at].a;
    }
    return undefined;
  };

  aligned.forEach(({ a, b }, index) => {
    const who = b?.revision ?? {};
    if (a && b) {
      if (a.text === b.text) return;
      const changes = diffWords(a.text, b.text);
      if (!a.source) {
        unapplied.push({
          kind: 'changed',
          before: a.text,
          after: b.text,
          reason: GENERATED,
          ...(anchor(index, -1)
            ? { near: anchor(index, -1)!.source!.nodePath }
            : {}),
        });
        return;
      }
      const path = `${a.source.nodePath}/${a.source.textPath}`;
      const authored = getPointer(source, path) as string;
      const rebased = rebase(authored, a.text, b.text);
      patches.push({
        op: 'replace',
        path,
        component: a.source.component,
        before: authored,
        after: rebased ?? b.text,
        changes,
        confidence: rebased === undefined ? 'review' : 'exact',
        ...who,
      });
      return;
    }

    if (a) {
      // Gone from the edited file.
      if (!a.text.trim()) return;
      if (!a.source) {
        unapplied.push({ kind: 'deleted', before: a.text, reason: GENERATED });
        return;
      }
      const { nodePath, textPath, component } = a.source;
      const authored = getPointer(source, `${nodePath}/${textPath}`) as string;
      const item = /^props\/items\/(\d+)/.exec(textPath);
      if (component === 'paragraph' || component === 'heading') {
        patches.push({
          op: 'remove',
          path: nodePath,
          component,
          before: authored,
          confidence: 'exact',
        });
      } else if (component === 'list' && item) {
        patches.push({
          op: 'remove',
          path: `${nodePath}/props/items/${item[1]}`,
          component,
          before: authored,
          confidence: 'exact',
        });
      } else {
        // A table cell cannot be removed on its own; it can be emptied.
        patches.push({
          op: 'replace',
          path: `${nodePath}/${textPath}`,
          component,
          before: authored,
          after: '',
          changes: [{ type: 'delete', text: authored }],
          confidence: 'exact',
        });
      }
      return;
    }

    if (!b || !b.text.trim()) return;
    // New in the edited file: place it after the nearest known neighbour.
    const previous = anchor(index, -1);
    const next = anchor(index, 1);
    const neighbour = previous ?? next;
    const inList = /\/props\/items\/\d+/.test(b.textPointer);
    const flowNode = b.node?.name === 'paragraph' || b.node?.name === 'heading';
    const place = (
      block: Block,
      after: boolean
    ): { path: string; component: string } | undefined => {
      const { nodePath, textPath, component } = block.source!;
      const item = /^props\/items\/(\d+)/.exec(textPath);
      if (inList && component === 'list' && item) {
        return {
          path: `${nodePath}/props/items/${Number(item[1]) + (after ? 1 : 0)}`,
          component,
        };
      }
      const slot = /^(.*\/children)\/(\d+)$/.exec(nodePath);
      if (!inList && flowNode && slot) {
        return {
          path: `${slot[1]}/${Number(slot[2]) + (after ? 1 : 0)}`,
          component: b.node!.name,
        };
      }
      return undefined;
    };
    const target =
      (previous && place(previous, true)) ?? (next && place(next, false));
    if (!target) {
      unapplied.push({
        kind: 'inserted',
        after: b.text,
        reason:
          'New text with no place in the source: it was added inside a table, a text box or generated content.',
        ...(neighbour ? { near: neighbour.source!.nodePath } : {}),
      });
      return;
    }
    patches.push({
      op: 'add',
      path: target.path,
      component: target.component,
      after: b.text,
      value: inList
        ? b.text
        : {
            name: b.node!.name,
            props: {
              text: b.text,
              ...(b.node!.name === 'heading' && b.node!.props.level
                ? { level: b.node!.props.level }
                : {}),
            },
          },
      confidence: 'exact',
      ...who,
    });
  });

  // Generated text that is not a block of its own: the cached entries of a
  // table of contents. An edit there changes nothing an author wrote.
  const entries = (ir: DocxIR): string[] =>
    ir.sections.flatMap((section) =>
      section.children.flatMap((block) =>
        block.kind === 'toc'
          ? (block.cachedEntries ?? []).map((entry) => normalize(entry.text))
          : []
      )
    );
  const entriesA = entries(parsedA.ir);
  const entriesB = entries(parsedB.ir);
  const keptA = new Set<number>();
  const keptB = new Set<number>();
  for (const [i, j] of matchSequences(entriesA, entriesB)) {
    keptA.add(i);
    keptB.add(j);
  }
  const goneA = entriesA.filter((_, index) => !keptA.has(index));
  const newB = entriesB.filter((_, index) => !keptB.has(index));
  for (let at = 0; at < Math.max(goneA.length, newB.length); at += 1) {
    const before = goneA[at];
    const after = newB[at];
    unapplied.push({
      kind: before && after ? 'changed' : after ? 'inserted' : 'deleted',
      ...(before ? { before } : {}),
      ...(after ? { after } : {}),
      reason: GENERATED,
    });
  }

  return { patches, unapplied, tracked };
}

/**
 * Apply accepted patches to a copy of the source document.
 *
 * Every patch names a place in the document as it was, so they are applied
 * from the end backwards: an insertion or a removal never moves a place a
 * later patch still has to find.
 */
export function applyCorrections<T>(
  source: T,
  patches: readonly CorrectionPatch[]
): T {
  const out = structuredClone(source);
  const split = (pointer: string): { parent: any; key: string } => {
    const at = pointer.lastIndexOf('/');
    return {
      parent: getPointer(out, pointer.slice(0, at)),
      key: pointer.slice(at + 1),
    };
  };
  for (const patch of patches) {
    if (patch.op !== 'replace') continue;
    const { parent, key } = split(patch.path);
    if (parent && typeof parent === 'object') parent[key] = patch.after;
  }
  const structural = patches
    .map((patch, order) => ({ patch, order }))
    .filter(({ patch }) => patch.op !== 'replace')
    .sort((x, y) => {
      const a = split(x.patch.path);
      const b = split(y.patch.path);
      const parentA = x.patch.path.slice(0, x.patch.path.lastIndexOf('/'));
      const parentB = y.patch.path.slice(0, y.patch.path.lastIndexOf('/'));
      // Deeper containers first, then later positions first; of two patches
      // on one position the removal goes first, and additions keep their
      // order by going in last to first.
      if (parentA !== parentB) {
        return parentB.length - parentA.length || (parentA < parentB ? 1 : -1);
      }
      const delta = Number(b.key) - Number(a.key);
      if (delta !== 0) return delta;
      if (x.patch.op !== y.patch.op) return x.patch.op === 'remove' ? -1 : 1;
      return y.order - x.order;
    });
  for (const { patch } of structural) {
    const { parent, key } = split(patch.path);
    if (!Array.isArray(parent)) continue;
    const index = Number(key);
    if (patch.op === 'remove') parent.splice(index, 1);
    else parent.splice(index, 0, structuredClone(patch.value));
  }
  return out;
}
