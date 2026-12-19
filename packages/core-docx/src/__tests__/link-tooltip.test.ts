/**
 * A link's ScreenTip, through both renderers.
 *
 * `[text](target "title")` carries the title to `w:tooltip` on the
 * `w:hyperlink`, for a link out of the document and for one to a bookmark in
 * it, and a link without a title writes none.
 */

import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { generateBufferViaIr } from '../core/generateFromIr';
import type { ReportComponentDefinition } from '../types';

const DOCUMENT = {
  name: 'docx',
  props: { theme: 'minimal' },
  children: [
    {
      name: 'section',
      children: [
        {
          name: 'heading',
          id: 'sources',
          props: { text: 'Sources', level: 1 },
        },
        {
          name: 'paragraph',
          props: {
            text: 'See [the docs](https://example.com/docs "Opens the docs & more"), [Sources](#sources \'Where the figures come from\') and [plain](https://example.com/plain).',
          },
        },
      ],
    },
  ],
} as unknown as ReportComponentDefinition;

async function hyperlinks(renderer: 'docxjs' | 'office-open') {
  const { buffer } = await generateBufferViaIr(structuredClone(DOCUMENT), {
    renderer,
  });
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file('word/document.xml')!.async('string');
  return xml.match(/<w:hyperlink\b[^>]*>/g) ?? [];
}

describe.each(['docxjs', 'office-open'] as const)(
  'link tooltips under %s',
  (renderer) => {
    it('writes the title of each link as its tooltip', async () => {
      const [external, internal, plain] = await hyperlinks(renderer);

      expect(external).toContain('w:tooltip="Opens the docs &amp; more"');
      expect(external).toContain('r:id=');
      expect(internal).toContain('w:tooltip="Where the figures come from"');
      expect(internal).toContain('w:anchor=');
      expect(plain).not.toContain('w:tooltip');
    });
  }
);
