import { describe, expect, it } from 'vitest';
import { DOCX_IR_BORDER_STYLES, DOCX_IR_SCHEMA_VERSION } from '../types';
import type {
  DocxIR,
  DocxIrInline,
  DocxIrParagraph,
  DocxIrTable,
  DocxIrTheme,
} from '../types';
import { assertValidDocxIr, validateDocxIr } from '../validation';

function baseIr(overrides: Partial<DocxIR> = {}): DocxIR {
  return {
    schemaVersion: DOCX_IR_SCHEMA_VERSION,
    metadata: {},
    settings: { updateFields: true, trackRevisions: false },
    styles: {
      defaults: { run: {}, paragraph: {} },
      paragraph: [{ id: 'Normal', name: 'Normal' }],
      character: [],
    },
    numbering: [],
    resources: [],
    sections: [],
    comments: [],
    footnotes: [],
    endnotes: [],
    ...overrides,
  };
}

function paragraph(
  children: DocxIrInline[],
  overrides: Partial<DocxIrParagraph> = {}
): DocxIrParagraph {
  return {
    kind: 'paragraph',
    id: 's0.b0',
    path: 'sections[0].children[0]',
    children,
    ...overrides,
  };
}

function withBody(children: DocxIR['sections'][number]['children']): DocxIR {
  return baseIr({
    sections: [
      {
        id: 's0',
        path: 'sections[0]',
        children,
        properties: {
          page: {
            widthTwips: 11906,
            heightTwips: 16838,
            orientation: 'portrait',
            margins: {
              topTwips: 1440,
              bottomTwips: 1440,
              leftTwips: 1440,
              rightTwips: 1440,
            },
          },
        },
      },
    ],
  });
}

const text = (value: string, overrides = {}): DocxIrInline => ({
  kind: 'text',
  text: value,
  ...overrides,
});

describe('validateDocxIr', () => {
  it('accepts a well-formed document', () => {
    const ir = withBody([paragraph([text('Hello')])]);
    expect(validateDocxIr(ir)).toEqual([]);
    expect(() => assertValidDocxIr(ir)).not.toThrow();
  });

  it('rejects a wrong schema version', () => {
    const ir = { ...baseIr(), schemaVersion: 2 } as unknown as DocxIR;
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({ path: 'schemaVersion' })
    );
  });

  it('rejects a non-positive page size', () => {
    const ir = withBody([]);
    ir.sections[0].properties.page.widthTwips = 0;
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].properties.page.widthTwips',
      })
    );
  });

  it('rejects a non-integer margin', () => {
    const ir = withBody([]);
    ir.sections[0].properties.page.margins.topTwips = 12.5;
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].properties.page.margins.topTwips',
      })
    );
  });

  it('rejects an unresolved colour token', () => {
    const ir = withBody([
      paragraph([text('x', { formatting: { color: { hex: 'primary' } } })]),
    ]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].children[0].formatting.color',
      })
    );
  });

  it('rejects a lowercase hex colour', () => {
    const ir = withBody([
      paragraph([text('x', { formatting: { color: { hex: 'aabbcc' } } })]),
    ]);
    expect(validateDocxIr(ir)).toHaveLength(1);
  });

  it('rejects a non-integer or non-positive font size', () => {
    const ir = withBody([
      paragraph([text('x', { formatting: { sizeHalfPoints: 0 } })]),
    ]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].children[0].formatting.sizeHalfPoints',
      })
    );
  });

  it('rejects a non-integer twip value', () => {
    const ir = withBody([
      paragraph([text('x')], { formatting: { spacing: { afterTwips: 1.5 } } }),
    ]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].formatting.spacing.afterTwips',
      })
    );
  });

  it('rejects a paragraph style that is not registered', () => {
    const ir = withBody([paragraph([text('x')], { styleId: 'Ghost' })]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({ path: 'sections[0].children[0].styleId' })
    );
  });

  it('rejects numbering that references no definition', () => {
    const ir = withBody([
      paragraph([text('x')], {
        numbering: { reference: 'missing', level: 0 },
      }),
    ]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].numbering.reference',
      })
    );
  });

  it('accepts an explicit detach from numbering', () => {
    const ir = withBody([
      paragraph([text('x')], {
        numbering: { reference: '', level: 0, none: true },
      }),
    ]);
    expect(validateDocxIr(ir)).toEqual([]);
  });

  it('rejects an image referencing an unknown resource', () => {
    const ir = withBody([
      paragraph([
        {
          kind: 'image',
          resourceId: 'missing',
          widthEmu: 100,
          heightEmu: 100,
        },
      ]),
    ]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].children[0].resourceId',
      })
    );
  });

  it('rejects a non-integer image extent', () => {
    const ir = withBody([
      paragraph([
        { kind: 'image', resourceId: 'res1', widthEmu: 10.5, heightEmu: 100 },
      ]),
    ]);
    ir.resources = [
      {
        id: 'res1',
        kind: 'image',
        mediaType: 'image/png',
        bytes: new Uint8Array([1]),
        byteLength: 1,
        sha256: 'a'.repeat(64),
      },
    ];
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].children[0].widthEmu',
      })
    );
  });

  it('rejects a resource whose byteLength disagrees with its bytes', () => {
    const ir = baseIr({
      resources: [
        {
          id: 'res1',
          kind: 'image',
          mediaType: 'image/png',
          bytes: new Uint8Array([1, 2, 3]),
          byteLength: 99,
          sha256: 'a'.repeat(64),
        },
      ],
    });
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({ path: 'resources[0]' })
    );
  });

  it('rejects a duplicate resource id', () => {
    const resource = {
      id: 'res1' as const,
      kind: 'image' as const,
      mediaType: 'image/png',
      bytes: new Uint8Array([1]),
      byteLength: 1,
      sha256: 'a'.repeat(64),
    };
    const ir = baseIr({ resources: [resource, { ...resource }] });
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({ path: 'resources[1]' })
    );
  });

  it('rejects an unclosed bookmark', () => {
    const ir = withBody([
      paragraph([{ kind: 'bookmarkStart', id: 1, name: 'intro' }]),
    ]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({ path: 'bookmarks' })
    );
  });

  it('rejects a bookmark end with no start', () => {
    const ir = withBody([paragraph([{ kind: 'bookmarkEnd', id: 7 }])]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].children[0].id',
      })
    );
  });

  it('accepts a bookmark that spans two paragraphs', () => {
    const ir = withBody([
      paragraph([{ kind: 'bookmarkStart', id: 1, name: 'intro' }, text('a')]),
      paragraph([text('b'), { kind: 'bookmarkEnd', id: 1 }], {
        id: 's0.b1',
        path: 'sections[0].children[1]',
      }),
    ]);
    expect(validateDocxIr(ir)).toEqual([]);
  });

  it('rejects a comment reference with no matching comment', () => {
    const ir = withBody([paragraph([{ kind: 'commentReference', id: 3 }])]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].children[0].id',
      })
    );
  });

  it('rejects a note reference with no matching note', () => {
    const ir = withBody([
      paragraph([{ kind: 'noteReference', noteKind: 'footnote', id: 2 }]),
    ]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].children[0].id',
      })
    );
  });

  it('accepts a note reference that resolves', () => {
    const ir = withBody([
      paragraph([{ kind: 'noteReference', noteKind: 'footnote', id: 2 }]),
    ]);
    ir.footnotes = [
      {
        id: 2,
        children: [
          {
            kind: 'paragraph',
            id: 'fn2.b0',
            path: 'footnotes[0].children[0]',
            children: [text('note body')],
          },
        ],
      },
    ];
    expect(validateDocxIr(ir)).toEqual([]);
  });

  it('rejects a revision with no author or a bad date', () => {
    const ir = withBody([
      paragraph([
        {
          kind: 'revision',
          type: 'insert',
          id: 1,
          author: '',
          date: 'not-a-date',
          children: [text('new')],
        },
      ]),
    ]);
    const paths = validateDocxIr(ir).map((v) => v.path);
    expect(paths).toContain('sections[0].children[0].children[0].author');
    expect(paths).toContain('sections[0].children[0].children[0].date');
  });

  it('validates inside a hyperlink and a revision', () => {
    const ir = withBody([
      paragraph([
        {
          kind: 'hyperlink',
          target: { kind: 'external', url: 'https://example.com' },
          children: [text('x', { formatting: { color: { hex: 'nope' } } })],
        },
      ]),
    ]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].children[0].children[0].formatting.color',
      })
    );
  });

  it('rejects an empty hyperlink url', () => {
    const ir = withBody([
      paragraph([
        {
          kind: 'hyperlink',
          target: { kind: 'external', url: '  ' },
          children: [text('x')],
        },
      ]),
    ]);
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].children[0].target.url',
      })
    );
  });

  it('validates blocks nested in table cells', () => {
    const table: DocxIrTable = {
      kind: 'table',
      id: 's0.b0',
      path: 'sections[0].children[0]',
      rows: [
        {
          cells: [
            {
              children: [
                paragraph([text('x')], {
                  styleId: 'Ghost',
                  id: 's0.b0.r0.c0.b0',
                  path: 'sections[0].children[0].rows[0].cells[0].children[0]',
                }),
              ],
            },
          ],
        },
      ],
      columnGrid: { unit: 'twips' as const, values: [2000] },
      width: { kind: 'auto' },
      layout: 'fixed',
    };
    expect(validateDocxIr(withBody([table]))).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].rows[0].cells[0].children[0].styleId',
      })
    );
  });

  it('rejects a non-integer twips column width', () => {
    const table: DocxIrTable = {
      kind: 'table',
      id: 's0.b0',
      path: 'sections[0].children[0]',
      rows: [],
      columnGrid: { unit: 'twips' as const, values: [2000.5] },
      width: { kind: 'auto' },
      layout: 'fixed',
    };
    expect(validateDocxIr(withBody([table]))).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].columnGrid',
      })
    );
  });

  it('rejects a border style outside ST_Border', () => {
    // `solid` is the authoring word, not OOXML's. A backend writes the IR's
    // word into `w:val` as it stands, and LibreOffice draws no border at all.
    const solid = { style: 'solid' as never, sizeEighthPoints: 8 };
    const table: DocxIrTable = {
      kind: 'table',
      id: 's0.b1',
      path: 'sections[0].children[1]',
      borders: { insideHorizontal: solid },
      rows: [{ cells: [{ children: [], borders: { top: solid } }] }],
      columnGrid: { unit: 'twips' as const, values: [2000] },
      width: { kind: 'auto' },
      layout: 'fixed',
    };
    const ir = withBody([
      paragraph([text('x')], { formatting: { borders: { bottom: solid } } }),
      table,
    ]);

    expect(validateDocxIr(ir)).toEqual(
      [
        'sections[0].children[0].formatting.borders.bottom.style',
        'sections[0].children[1].borders.insideHorizontal.style',
        'sections[0].children[1].rows[0].cells[0].borders.top.style',
      ].map((path) => ({
        path,
        message: 'expected an ST_Border style, got "solid"',
      }))
    );
  });

  it('checks the borders of styles and pages too', () => {
    const dashes = { style: 'dashes' as never };
    const ir = withBody([]);
    ir.styles.defaults.paragraph = { borders: { top: dashes } };
    ir.styles.paragraph[0].paragraph = { borders: { between: dashes } };
    ir.styles.builtIn = {
      footnoteText: { paragraph: { borders: { left: dashes } } },
    };
    ir.sections[0].properties.borders = { borders: { right: dashes } };

    expect(validateDocxIr(ir).map((v) => v.path)).toEqual([
      'styles.defaults.paragraph.borders.top.style',
      'styles.paragraph[0].paragraph.borders.between.style',
      'styles.builtIn.footnoteText.paragraph.borders.left.style',
      'sections[0].properties.borders.borders.right.style',
    ]);
  });

  it('accepts every ST_Border line style', () => {
    const ir = withBody(
      DOCX_IR_BORDER_STYLES.map((style, i) =>
        paragraph([text('x')], {
          id: `s0.b${i}`,
          path: `sections[0].children[${i}]`,
          formatting: {
            borders: {
              top: { style, sizeEighthPoints: 4, color: { hex: '000000' } },
            },
          },
        })
      )
    );
    expect(validateDocxIr(ir)).toEqual([]);
  });

  it('rejects an unresolved border colour', () => {
    const ir = withBody([
      paragraph([text('x')], {
        formatting: {
          borders: { top: { style: 'single', color: { hex: 'accent' } } },
        },
      }),
    ]);
    expect(validateDocxIr(ir)).toEqual([
      expect.objectContaining({
        path: 'sections[0].children[0].formatting.borders.top.color',
      }),
    ]);
  });

  it('rejects an out-of-range TOC heading range', () => {
    expect(
      validateDocxIr(
        withBody([
          {
            kind: 'toc',
            id: 's0.b0',
            path: 'sections[0].children[0]',
            headingRange: { from: 3, to: 1 },
          },
        ])
      )
    ).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].children[0].headingRange',
      })
    );
  });

  it('validates header and footer parts too', () => {
    const ir = withBody([]);
    ir.sections[0].headers = {
      default: {
        id: 'header:s0:default',
        children: [
          paragraph([text('x', { formatting: { color: { hex: 'zzz' } } })], {
            id: 'header:s0:default.b0',
            path: 'sections[0].headers.default.children[0]',
          }),
        ],
      },
    };
    expect(validateDocxIr(ir)).toContainEqual(
      expect.objectContaining({
        path: 'sections[0].headers.default.children[0].children[0].formatting.color',
      })
    );
  });

  it('reports every violation at once and names the count when throwing', () => {
    const ir = withBody([
      paragraph([text('x', { formatting: { color: { hex: 'nope' } } })], {
        styleId: 'Ghost',
      }),
    ]);
    expect(validateDocxIr(ir)).toHaveLength(2);
    expect(() => assertValidDocxIr(ir)).toThrow(/failed 2 invariant\(s\)/);
  });
});

describe('validateDocxIr: theme', () => {
  const theme = (overrides: Partial<DocxIrTheme> = {}): DocxIR =>
    baseIr({
      theme: {
        name: 'consulting',
        colors: { dark1: { hex: '1A1F26' }, accent1: { hex: '1A1F26' } },
        headingFont: 'Arial',
        bodyFont: 'Calibri',
        ...overrides,
      },
    });
  const paths = (ir: DocxIR) => validateDocxIr(ir).map((v) => v.path);

  it('accepts a resolved theme', () => {
    expect(validateDocxIr(theme())).toEqual([]);
  });

  it('rejects a colour that is not bare uppercase hex', () => {
    expect(paths(theme({ colors: { accent1: { hex: '1a1f26' } } }))).toEqual([
      'theme.colors.accent1',
    ]);
  });

  it('rejects a slot that is not a scheme slot', () => {
    const colors = { accent7: { hex: '1A1F26' } } as DocxIrTheme['colors'];
    expect(paths(theme({ colors }))).toEqual(['theme.colors.accent7']);
  });

  it('rejects an empty name', () => {
    expect(paths(theme({ name: '' }))).toEqual(['theme.name']);
  });

  it('rejects a name XML cannot carry', () => {
    expect(paths(theme({ name: 'a\u0000b' }))).toEqual(['theme.name']);
  });

  it('rejects a blank font', () => {
    expect(paths(theme({ headingFont: ' ' }))).toEqual(['theme.headingFont']);
  });
});

describe('validateDocxIr: display math', () => {
  const display: DocxIrInline = {
    kind: 'math',
    latex: 'E = mc^2',
    display: { alignment: 'center' },
  };

  it('accepts a display equation alone in its paragraph', () => {
    expect(validateDocxIr(withBody([paragraph([display])]))).toEqual([]);
  });

  it('lets bookmark boundaries share its paragraph', () => {
    const ir = withBody([
      paragraph([
        { kind: 'bookmarkStart', id: 1, name: 'eq1' },
        display,
        { kind: 'bookmarkEnd', id: 1 },
      ]),
    ]);
    expect(validateDocxIr(ir)).toEqual([]);
  });

  it('rejects text beside a display equation', () => {
    const ir = withBody([paragraph([{ kind: 'text', text: 'so ' }, display])]);
    expect(validateDocxIr(ir).map((issue) => issue.path)).toEqual([
      'sections[0].children[0].children[0]',
    ]);
  });

  it('rejects an alignment it cannot be set at', () => {
    const ir = withBody([
      paragraph([
        {
          kind: 'math',
          latex: 'x',
          display: { alignment: 'justify' as 'center' },
        },
      ]),
    ]);
    expect(validateDocxIr(ir).map((issue) => issue.path)).toEqual([
      'sections[0].children[0].children[0].display.alignment',
    ]);
  });
});
