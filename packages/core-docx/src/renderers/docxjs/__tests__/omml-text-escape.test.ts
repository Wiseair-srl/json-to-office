import { describe, expect, it } from 'vitest';
import { latexToMath } from 'docx/math';

// The importer writes normal equation text (m:nor) as an escaped \\text{}
// group (import/omml.ts). The docx.js math parser must read it back as the
// literal text.
describe('escaped equation text', () => {
  it("reads the importer's escapes back to the literal text", () => {
    const latex = '\\text{\\{x\\} 50\\% a\\textbackslash{}b \\#\\&\\_\\$}';
    expect(JSON.stringify(latexToMath(latex))).toContain(
      JSON.stringify('{x} 50% a\\b #&_$')
    );
  });
});
