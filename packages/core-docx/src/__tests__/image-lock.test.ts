/**
 * A locked image, through both renderers.
 *
 * `locked` on an `image` writes `noSelect` on the picture's
 * `a:graphicFrameLocks`, the lock Word reads: the picture is not selected
 * when clicked, so it cannot be dragged, resized or reformatted. It applies
 * wherever an image is drawn: the body, a table cell, a header.
 */

import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  compileDocumentToIr,
  generateBufferViaIr,
} from '../core/generateFromIr';
import type { ReportComponentDefinition } from '../types';
import type { DocxIrInline } from '../ir/types';
import { PNG_4X2 } from './fixtures/corpus-blocks';

const image = (props: Record<string, unknown> = {}) => ({
  name: 'image',
  props: { base64: PNG_4X2, width: 40, ...props },
});

function document(children: unknown[], header?: unknown[]) {
  return {
    name: 'docx',
    props: { theme: 'minimal' },
    children: [
      {
        name: 'section',
        props: header ? { header } : {},
        children,
      },
    ],
  } as unknown as ReportComponentDefinition;
}

const TABLE = {
  name: 'table',
  props: {
    columns: [{ cells: [{ content: image({ locked: true }) }] }],
  },
};

async function locks(
  renderer: 'docxjs' | 'office-open',
  doc: ReportComponentDefinition,
  part = 'word/document.xml'
): Promise<string[]> {
  const { buffer } = await generateBufferViaIr(doc, { renderer });
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file(part)!.async('string');
  return xml.match(/<a:graphicFrameLocks\b[^>]*>/g) ?? [];
}

describe('locked in the IR', () => {
  it('marks the image run, and only when asked', async () => {
    const { ir } = await compileDocumentToIr(
      document([image({ locked: true }), image(), image({ locked: false })])
    );
    const runs = ir.sections[0].children.flatMap((block) =>
      block.kind === 'paragraph'
        ? block.children.filter(
            (child): child is Extract<DocxIrInline, { kind: 'image' }> =>
              child.kind === 'image'
          )
        : []
    );
    expect(runs.map((run) => run.locked)).toEqual([true, undefined, undefined]);
  });
});

describe.each(['docxjs', 'office-open'] as const)(
  'a locked image under %s',
  (renderer) => {
    it('cannot be selected, and an unlocked one can', async () => {
      const [locked, free] = await locks(
        renderer,
        document([image({ locked: true }), image()])
      );

      expect(locked).toContain('noSelect="1"');
      // Locking keeps the aspect-ratio lock every picture has.
      expect(locked).toContain('noChangeAspect="1"');
      expect(free).toContain('noChangeAspect="1"');
      expect(free).not.toContain('noSelect');
    });

    it('is locked in a table cell', async () => {
      const [cell] = await locks(renderer, document([TABLE]));
      expect(cell).toContain('noSelect="1"');
    });

    it('is locked in a header', async () => {
      const { buffer } = await generateBufferViaIr(
        document(
          [{ name: 'paragraph', props: { text: 'Body' } }],
          [image({ locked: true })]
        ),
        { renderer }
      );
      const zip = await JSZip.loadAsync(buffer);
      const header = Object.keys(zip.files).find((name) =>
        /^word\/header\d+\.xml$/.test(name)
      )!;
      const xml = await zip.file(header)!.async('string');
      expect(xml).toMatch(/<a:graphicFrameLocks\b[^>]*noSelect="1"/);
    });
  }
);
