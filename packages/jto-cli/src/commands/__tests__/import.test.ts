import { describe, expect, it } from 'vitest';
import { Command } from 'commander';
import { registerCoreCommands } from '../../cli-register';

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
