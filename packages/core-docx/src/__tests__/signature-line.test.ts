/**
 * Signature lines, from the component to the package.
 *
 * `signature-line` compiles to a paragraph holding one signature line run,
 * which `docxjs` draws with docx's own `SignatureLine`: the VML shape,
 * `o:signatureline` with the signer's details, and the picture of the unsigned
 * line. `office-open` has no signature line, so the component is refused there
 * by name before any bytes exist. And a document with a line to sign is the
 * same bytes on every render.
 */

import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import {
  compileDocumentToIr,
  generateBufferViaIr,
} from '../core/generateFromIr';
import { generateBufferFromJson } from '../core/generator';
import type { ReportComponentDefinition } from '../types';

function document(children: unknown[], renderer?: string) {
  return {
    name: 'docx',
    ...(renderer ? { renderer } : {}),
    props: { theme: 'minimal' },
    children: [{ name: 'section', children }],
  } as unknown as ReportComponentDefinition;
}

const JANE = {
  name: 'signature-line',
  props: {
    signer: 'Jane Doe',
    signerTitle: 'Chief Executive Officer',
    signerEmail: 'jane@example.com',
  },
};

async function entries(children: unknown[]) {
  const { buffer } = await generateBufferViaIr(document(children), {
    renderer: 'docxjs',
  });
  const zip = await JSZip.loadAsync(buffer);
  return {
    names: Object.keys(zip.files),
    xml: await zip.file('word/document.xml')!.async('string'),
  };
}

describe('signature-line in the IR', () => {
  it('compiles to a paragraph holding one signature line run', async () => {
    const { ir, required } = await compileDocumentToIr(document([JANE]));
    const [block] = ir.sections[0].children;

    expect(block.kind).toBe('paragraph');
    if (block.kind !== 'paragraph') return;
    expect(block.children).toEqual([
      {
        kind: 'signatureLine',
        signer: 'Jane Doe',
        signerTitle: 'Chief Executive Officer',
        signerEmail: 'jane@example.com',
      },
    ]);
    expect(block.formatting?.alignment).toBe('left');
    expect(
      required
        .filter((requirement) => requirement.feature === 'signature-lines')
        .map((requirement) => requirement.path)
    ).toEqual(['sections[0].children[0]']);
  });

  it('takes its options, alignment and spacing from its props', async () => {
    const { ir } = await compileDocumentToIr(
      document([
        {
          name: 'signature-line',
          props: {
            signer: '  ',
            showSignDate: false,
            allowComments: true,
            alignment: 'right',
            spacing: { before: 24 },
          },
        },
      ])
    );
    const [block] = ir.sections[0].children;
    if (block.kind !== 'paragraph') throw new Error('not a paragraph');

    // A blank name is no name: the line is written with nobody under it.
    expect(block.children).toEqual([
      { kind: 'signatureLine', showSignDate: false, allowComments: true },
    ]);
    expect(block.formatting?.alignment).toBe('right');
    expect(block.formatting?.spacing).toEqual({ beforeTwips: 480 });
  });

  it('needs no props at all', async () => {
    const { ir } = await compileDocumentToIr(
      document([{ name: 'signature-line' }])
    );
    const [block] = ir.sections[0].children;
    expect(block.kind === 'paragraph' && block.children).toEqual([
      { kind: 'signatureLine' },
    ]);
  });
});

describe('signature lines under docxjs', () => {
  it("writes Word's signature line with the signer's details", async () => {
    const { xml, names } = await entries([JANE]);

    const line = xml.match(/<o:signatureline\b[^>]*>/)![0];
    expect(line).toContain('issignatureline="t"');
    expect(line).toContain('o:suggestedsigner="Jane Doe"');
    expect(line).toContain('o:suggestedsigner2="Chief Executive Officer"');
    expect(line).toContain('o:suggestedsigneremail="jane@example.com"');
    // Word's size for a new line, and the picture it shows until it is signed.
    expect(xml).toMatch(/<v:shape\b[^>]*style="width:192pt;height:96pt"/);
    expect(names.filter((name) => name.endsWith('.emf'))).toHaveLength(1);
  });

  it('writes the options only when they are stated', async () => {
    const stated = await entries([
      {
        name: 'signature-line',
        props: { showSignDate: false, allowComments: true },
      },
    ]);
    const line = stated.xml.match(/<o:signatureline\b[^>]*>/)![0];
    expect(line).toContain('showsigndate="f"');
    expect(line).toContain('allowcomments="t"');

    const plain = await entries([JANE]);
    expect(plain.xml).not.toContain('showsigndate');
    expect(plain.xml).not.toContain('allowcomments');
  });

  it('draws two lines side by side in columns, each with its own id', async () => {
    const { xml, names } = await entries([
      {
        name: 'columns',
        props: { columns: 2 },
        children: [
          JANE,
          { name: 'signature-line', props: { signer: 'Mario Rossi' } },
        ],
      },
    ]);

    const guids = [
      ...xml.matchAll(/<o:signatureline\b[^>]*\bid="\{([^}]+)\}"/g),
    ].map((match) => match[1]);
    expect(guids).toHaveLength(2);
    expect(new Set(guids).size).toBe(2);
    expect(
      [...xml.matchAll(/<v:shape id="([^"]+)"/g)].map((match) => match[1])
    ).toEqual(['SignatureLine1', 'SignatureLine2']);
    expect(names.filter((name) => name.endsWith('.emf'))).toHaveLength(2);
  });

  it('is the same bytes on every render', async () => {
    const render = async () =>
      (await generateBufferFromJson(
        structuredClone(document([JANE])) as never
      )) as Buffer;
    expect((await render()).equals(await render())).toBe(true);
  });
});

describe('signature lines under office-open', () => {
  it('is refused by name, not left out', async () => {
    await expect(
      generateBufferViaIr(document([JANE], 'office-open'), {
        renderer: 'office-open',
      })
    ).rejects.toThrow(/signature-lines/);
  });
});
