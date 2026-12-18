/**
 * Mirrored margins, through both renderers.
 *
 * `mirrorMargins` on the document root is Word's Page Setup > Multiple pages >
 * Mirror margins: a document setting (`w:mirrorMargins` in `settings.xml`),
 * under which a page's left margin and gutter are on the inside of the sheet.
 * The margins themselves are written as they are without it.
 */

import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  compileDocumentToIr,
  generateBufferViaIr,
} from '../core/generateFromIr';
import type { ReportComponentDefinition } from '../types';

function document(props: Record<string, unknown> = {}) {
  return {
    name: 'docx',
    props: { theme: 'minimal', ...props },
    children: [
      {
        name: 'section',
        props: { page: { margins: { left: 1800, right: 1080, gutter: 360 } } },
        children: [
          { name: 'paragraph', props: { text: 'Bound on the left.' } },
        ],
      },
    ],
  } as unknown as ReportComponentDefinition;
}

async function parts(
  renderer: 'docxjs' | 'office-open',
  props?: Record<string, unknown>
) {
  const { buffer } = await generateBufferViaIr(document(props), { renderer });
  const zip = await JSZip.loadAsync(buffer);
  return {
    settings: await zip.file('word/settings.xml')!.async('string'),
    body: await zip.file('word/document.xml')!.async('string'),
  };
}

describe('mirrorMargins in the IR', () => {
  it('is a document setting, present only when asked for', async () => {
    const on = await compileDocumentToIr(document({ mirrorMargins: true }));
    expect(on.ir.settings.mirrorMargins).toBe(true);

    const off = await compileDocumentToIr(document({ mirrorMargins: false }));
    expect(off.ir.settings).not.toHaveProperty('mirrorMargins');
    const unset = await compileDocumentToIr(document());
    expect(unset.ir.settings).not.toHaveProperty('mirrorMargins');
  });
});

describe.each(['docxjs', 'office-open'] as const)(
  'mirrorMargins under %s',
  (renderer) => {
    it('writes w:mirrorMargins and leaves the margins as stated', async () => {
      const { settings, body } = await parts(renderer, { mirrorMargins: true });

      // docx.js writes the bare element, office-open states its value.
      expect(settings).toMatch(/<w:mirrorMargins(?: w:val="1")?\/>/);
      const margins = body.match(/<w:pgMar\b[^>]*>/)![0];
      expect(margins).toContain('w:left="1800"');
      expect(margins).toContain('w:right="1080"');
      expect(margins).toContain('w:gutter="360"');
    });

    it('writes nothing without it', async () => {
      const { settings } = await parts(renderer);
      expect(settings).not.toContain('mirrorMargins');
    });
  }
);
