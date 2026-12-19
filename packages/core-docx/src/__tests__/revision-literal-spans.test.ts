/**
 * An unchanged revision segment that carries a placeholder is parsed for the
 * placeholder only: bracketed text such as `[x]{.warning}` stays literal and
 * must not be read as a character-style span.
 */
import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { generateBufferFromJson } from '../core/generator';

describe('revision segments keep spans literal', () => {
  it('resolves a placeholder beside literal [x]{.warning}', async () => {
    const buf = await generateBufferFromJson({
      name: 'docx',
      props: { theme: 'minimal' },
      children: [
        {
          name: 'paragraph',
          props: {
            text: 'See [x]{.warning} on page {PAGE}.',
            revision: {
              author: 'jto-agent',
              date: '2026-06-09T10:00:00Z',
              segments: [
                { type: 'equal', text: 'See [x]{.warning} on page {PAGE}' },
                { type: 'insert', text: '.' },
              ],
            },
          },
        },
      ],
    } as any);
    const zip = await JSZip.loadAsync(buf);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('[x]{.warning}');
    // `{PAGE}` became a PAGE field, not literal text.
    expect(xml).toMatch(/<w:instrText[^>]*>\s*PAGE\s*<\/w:instrText>/);
    expect(xml).not.toContain('{PAGE}');
  });
});
