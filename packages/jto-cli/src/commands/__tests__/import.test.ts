import { describe, expect, it } from 'vitest';
import { Command } from 'commander';
import {
  existsSync,
  linkSync,
  mkdtempSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerCoreCommands } from '../../cli-register';
import {
  assertDistinctPaths,
  assertImportablePackage,
  correctionsBaseline,
  parseMinScore,
} from '../import';

describe('reading a .docx back', () => {
  const program = registerCoreCommands(new Command());
  const docx = program.commands.find((c) => c.name() === 'docx')!;
  const pptx = program.commands.find((c) => c.name() === 'pptx')!;
  const command = (name: string) =>
    docx.commands.find((c) => c.name() === name)!;

  it('mounts import, corrections and compare under docx only', () => {
    const names = docx.commands.map((c) => c.name());
    expect(names).toEqual(
      expect.arrayContaining(['import', 'corrections', 'compare'])
    );
    for (const name of ['import', 'corrections', 'compare']) {
      expect(pptx.commands.map((c) => c.name())).not.toContain(name);
    }
  });

  it('measures the visual score unless asked not to', () => {
    expect(command('import').opts().visual).toBe(true);
    expect(command('import').options.map((o) => o.long)).toEqual(
      expect.arrayContaining([
        '--output',
        '--theme-out',
        '--report',
        '--no-visual',
      ])
    );
  });

  it('takes the source JSON and the edited file for corrections', () => {
    expect(
      command('corrections').registeredArguments.map((a) => a.name())
    ).toEqual(['source', 'edited']);
  });
});

describe('import and corrections destinations', () => {
  const dir = mkdtempSync(join(tmpdir(), 'jto-import-paths-'));
  const input = join(dir, 'in.docx');
  writeFileSync(input, 'x');

  it('accepts distinct paths', () => {
    expect(() =>
      assertDistinctPaths(
        [{ label: 'Word document', path: input }],
        [
          { label: 'output document', path: join(dir, 'a.json') },
          { label: 'theme', path: join(dir, 'b.json') },
          { label: 'report', path: undefined },
        ]
      )
    ).not.toThrow();
  });

  it('refuses two destinations that are the same file', () => {
    expect(() =>
      assertDistinctPaths(
        [{ label: 'Word document', path: input }],
        [
          { label: 'output document', path: join(dir, 'result.json') },
          { label: 'report', path: join(dir, '.', 'result.json') },
        ]
      )
    ).toThrow(/report path is the same file as the output document/);
  });

  it('refuses a destination that overwrites an input, through a link too', () => {
    const link = join(dir, 'link.docx');
    symlinkSync(input, link);
    expect(() =>
      assertDistinctPaths(
        [{ label: 'source document', path: input }],
        [{ label: '--apply', path: link }]
      )
    ).toThrow(/--apply path is the same file as the source document/);
  });

  it('refuses a destination that is a hard link to an input', () => {
    const hard = join(dir, 'proposals.json');
    const source = join(dir, 'source.json');
    writeFileSync(source, '{}');
    linkSync(source, hard);
    expect(() =>
      assertDistinctPaths(
        [{ label: 'source document', path: source }],
        [{ label: 'output', path: hard }]
      )
    ).toThrow(/output path is the same file as the source document/);
  });

  it('refuses two existing destinations hard-linked to each other', () => {
    const first = join(dir, 'first.json');
    const second = join(dir, 'second.json');
    writeFileSync(first, '{}');
    linkSync(first, second);
    expect(() =>
      assertDistinctPaths(
        [{ label: 'Word document', path: input }],
        [
          { label: 'output document', path: first },
          { label: 'theme', path: second },
        ]
      )
    ).toThrow(/theme path is the same file as the output document/);
  });

  // Whether the temp directory ignores case decides which way the check goes.
  const caseInsensitive = existsSync(join(dir, 'IN.DOCX'));

  it.runIf(caseInsensitive)(
    'refuses new destinations differing only in case where case is ignored',
    () => {
      expect(() =>
        assertDistinctPaths(
          [{ label: 'Word document', path: input }],
          [
            { label: 'output document', path: join(dir, 'result.json') },
            { label: 'theme', path: join(dir, 'RESULT.json') },
          ]
        )
      ).toThrow(/theme path is the same file as the output document/);
    }
  );

  it.runIf(!caseInsensitive)(
    'accepts new destinations differing only in case where case matters',
    () => {
      expect(() =>
        assertDistinctPaths(
          [{ label: 'Word document', path: input }],
          [
            { label: 'output document', path: join(dir, 'result.json') },
            { label: 'theme', path: join(dir, 'RESULT.json') },
          ]
        )
      ).not.toThrow();
    }
  );
});

describe('docx compare package policy', () => {
  it("refuses a file the importer refuses, with the importer's error", async () => {
    const { DocxImportError } = await import('@json-to-office/core-docx');
    const refused = assertImportablePackage(
      'First document',
      Buffer.from('not a zip')
    );
    await expect(refused).rejects.toBeInstanceOf(DocxImportError);
    await expect(refused).rejects.toThrow(/^First document: /);
  });
});

describe('docx compare --min-score', () => {
  it('takes 0 to 1, an explicit 0 included, and nothing when not given', () => {
    expect(parseMinScore(undefined)).toBeUndefined();
    expect(parseMinScore('0')).toBe(0);
    expect(parseMinScore('0.99')).toBe(0.99);
  });

  it('refuses a blank value instead of reading it as 0', () => {
    expect(() => parseMinScore('')).toThrow(/Invalid --min-score/);
    expect(() => parseMinScore('  ')).toThrow(/Invalid --min-score/);
    expect(() => parseMinScore('1.5')).toThrow(/Invalid --min-score/);
    expect(() => parseMinScore('abc')).toThrow(/Invalid --min-score/);
  });
});

describe('corrections baseline', () => {
  const source = {
    name: 'docx',
    props: { theme: 'minimal' },
    children: [
      {
        name: 'section',
        props: {},
        children: [
          { name: 'heading', props: { text: 'Notice' } },
          { name: 'paragraph', props: { text: 'Issued on {DATE}.' } },
        ],
      },
    ],
  };

  it('keeps the source as saved and points the baseline at the theme file', () => {
    const theme = { name: 'mine' };
    const { baseline, options } = correctionsBaseline(source, {
      baseDir: '/x',
      theme,
      generatedAt: '2020-01-02T00:00:00.000Z',
    });
    expect(source.props.theme).toBe('minimal');
    expect((baseline as typeof source).props.theme).toBe('jto-cli-theme');
    expect(options).toEqual({
      baseDir: '/x',
      customThemes: { mine: theme, 'jto-cli-theme': theme },
      generatedAt: '2020-01-02T00:00:00.000Z',
    });
  });

  it('finds no correction in a file generated with a theme file and a timestamp', async () => {
    const core = await import('@json-to-office/core-docx');
    const theme = {
      ...structuredClone((core.themes as Record<string, any>).consulting),
      name: 'mine',
    };
    const generatedAt = '2020-01-02T00:00:00.000Z';
    // As `generate --theme-path --generated-at` builds it.
    const generated = await core.generateBufferFromJson(
      {
        ...structuredClone(source),
        props: { theme: 'jto-cli-theme' },
      } as never,
      { customThemes: { 'jto-cli-theme': theme }, generatedAt } as never
    );
    const { baseline, options } = correctionsBaseline(structuredClone(source), {
      baseDir: process.cwd(),
      theme,
      generatedAt,
    });
    const result = await core.proposeCorrections(
      baseline,
      generated,
      options as never
    );
    expect(result.patches).toEqual([]);
    expect(result.unapplied).toEqual([]);
  }, 60_000);
});
