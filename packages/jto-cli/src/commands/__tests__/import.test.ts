import { describe, expect, it } from 'vitest';
import { Command } from 'commander';
import {
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerCoreCommands } from '../../cli-register';
import {
  assertDistinctPaths,
  assertImportablePackage,
  caseInsensitiveDir,
  correctionsBaseline,
  type CaseProbeFs,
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

describe('whether a directory ignores case', () => {
  /** The real file system, recording every path the check touches. */
  function recordingFs(touched: string[]): CaseProbeFs {
    return {
      list: (d) => (touched.push(d), readdirSync(d)),
      identity: (p) => (touched.push(p), lstatSync(p)),
      createExclusive: (p) => {
        touched.push(p);
        writeFileSync(p, '', { flag: 'wx' });
      },
      remove: (p) => (touched.push(p), unlinkSync(p)),
    };
  }

  it('decides by an entry inside the directory, creating nothing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jto-case-entry-'));
    writeFileSync(join(dir, 'Entry.txt'), 'x');
    const touched: string[] = [];
    const answer = caseInsensitiveDir(dir, recordingFs(touched));
    expect(answer).toBe(existsSync(join(dir, 'eNTRY.TXT')));
    expect(touched).toEqual([
      dir,
      join(dir, 'Entry.txt'),
      join(dir, 'eNTRY.TXT'),
    ]);
    expect(readdirSync(dir)).toEqual(['Entry.txt']);
  });

  it('probes an empty directory with a file it then removes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jto-case-empty-'));
    const touched: string[] = [];
    const answer = caseInsensitiveDir(dir, recordingFs(touched));
    const probe = touched[1];
    expect(probe.startsWith(join(dir, '.jto-case-probe-'))).toBe(true);
    expect(touched.at(-1)).toBe(probe);
    expect(readdirSync(dir)).toEqual([]);
    writeFileSync(join(dir, 'Probe'), 'x');
    expect(answer).toBe(existsSync(join(dir, 'pROBE')));
  });

  it('counts an unwritable directory with no usable entry as case-sensitive', () => {
    const fs: CaseProbeFs = {
      list: () => ['123'],
      identity: () => ({ dev: 1, ino: 1 }),
      createExclusive: () => {
        throw new Error('EACCES');
      },
      remove: () => {},
    };
    expect(caseInsensitiveDir('/mnt/data', fs)).toBe(false);
  });

  it('probes a directory that denies listing but allows creating files', () => {
    // Case-insensitive volume, unlistable directory: the probe decides.
    const created: string[] = [];
    const removed: string[] = [];
    const fs: CaseProbeFs = {
      list: () => {
        throw new Error('EACCES');
      },
      identity: (p) => {
        const hit = created.find((c) => c.toLowerCase() === p.toLowerCase());
        if (!hit) throw new Error('ENOENT');
        return { dev: 3, ino: 9 };
      },
      createExclusive: (p) => void created.push(p),
      remove: (p) => void removed.push(p),
    };
    expect(caseInsensitiveDir('/drop', fs)).toBe(true);
    expect(created).toHaveLength(1);
    expect(created[0].startsWith(join('/drop', '.jto-case-probe-'))).toBe(true);
    expect(removed).toEqual(created);
  });

  it('follows the rules inside a mount point, not its parent', () => {
    // A case-insensitive volume mounted at /mnt/vol under a case-sensitive
    // root: only lookups inside /mnt/vol may decide.
    // Paths as the check builds them, with this platform's separator.
    const inode: Record<string, number> = {
      [join('/mnt/vol')]: 1,
      [join('/mnt/vol', 'Report.json')]: 2,
      [join('/mnt/vol', 'rEPORT.JSON')]: 2,
    };
    const asked: string[] = [];
    const fs: CaseProbeFs = {
      list: () => ['Report.json'],
      identity: (p) => {
        asked.push(p);
        if (!(p in inode)) throw new Error('ENOENT');
        return { dev: 7, ino: inode[p] };
      },
      createExclusive: () => {
        throw new Error('unexpected probe');
      },
      remove: () => {},
    };
    expect(caseInsensitiveDir('/mnt/vol', fs)).toBe(true);
    expect(asked.every((p) => p.startsWith(join('/mnt/vol', '/')))).toBe(true);
  });

  it('counts a directory holding two names differing only in case as case-sensitive', () => {
    const fs: CaseProbeFs = {
      list: () => ['a.json', 'A.JSON'],
      identity: () => ({ dev: 1, ino: 1 }),
      createExclusive: () => {
        throw new Error('unexpected probe');
      },
      remove: () => {},
    };
    expect(caseInsensitiveDir('/x', fs)).toBe(false);
  });

  it('agrees with the file system on the temp directory', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jto-case-real-'));
    const answer = caseInsensitiveDir(dir);
    mkdirSync(join(dir, 'sub'));
    expect(answer).toBe(existsSync(join(dir, 'SUB')));
  });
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
