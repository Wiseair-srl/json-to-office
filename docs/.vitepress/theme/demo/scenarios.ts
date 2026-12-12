/**
 * The hero demo's script: for each format, a starting document and a list of
 * edits. Every `text` is a complete, valid json-to-office document; the demo
 * types the difference between one and the next, and the preview re-renders
 * whenever the editor holds parseable JSON.
 */

export type Format = 'docx' | 'pptx';

export type Step = { label: string; text: string };

export type Scenario = {
  format: Format;
  input: string;
  output: string;
  app: string;
  playground: string;
  initial: string;
  steps: Step[];
};

const list = (items: string[], indent: string): string =>
  items.length ? `[\n${items.join(',\n')}\n${indent}]` : '[]';

/* ── DOCX ─────────────────────────────────────────────────────────────── */

const docx = (theme: string, children: string[]): string => `{
  "name": "docx",
  "props": { "theme": "${theme}" },
  "children": ${list(children, '  ')}
}`;

const heading = `    {
      "name": "heading",
      "props": { "text": "Q1 report", "level": 1 }
    }`;

const paragraph = `    {
      "name": "paragraph",
      "props": { "text": "Revenue grew **32%** on the quarter." }
    }`;

const statistic = (number: string, description: string): string => `        {
          "name": "statistic",
          "props": {
            "number": "${number}",
            "unit": "%",
            "description": "${description}"
          }
        }`;

const kpis = (retention: string): string => `    {
      "name": "columns",
      "props": { "columns": 2 },
      "children": [
${statistic('32', 'Revenue growth')},
${statistic(retention, 'Client retention')}
      ]
    }`;

/* ── PPTX ─────────────────────────────────────────────────────────────── */

const pptx = (theme: string, children: string[]): string => `{
  "name": "pptx",
  "props": {
    "theme": "${theme}",
    "slideWidth": 13.333, "slideHeight": 7.5
  },
  "children": [
    {
      "name": "slide",
      "children": ${list(children, '      ')}
    }
  ]
}`;

const title = `        {
          "name": "text",
          "props": {
            "text": "Q1 results",
            "style": "title",
            "grid": { "column": 0, "row": 0, "columnSpan": 12 }
          }
        }`;

const chart = (type: string, last: string, span: number): string => `        {
          "name": "chart",
          "props": {
            "type": "${type}",
            "data": [
              {
                "name": "Revenue",
                "labels": ["Q1", "Q2", "Q3", "Q4"],
                "values": [1.2, 2.4, 3.1, ${last}]
              }
            ],
            "grid": {
              "column": 0, "row": 1,
              "columnSpan": ${span}, "rowSpan": 5
            }
          }
        }`;

const takeaway = `        {
          "name": "text",
          "props": {
            "text": "Growth compounds every quarter.",
            "style": "heading2",
            "grid": {
              "column": 8, "row": 2,
              "columnSpan": 4, "rowSpan": 2
            }
          }
        }`;

export const scenarios: Record<Format, Scenario> = {
  docx: {
    format: 'docx',
    input: 'report.json',
    output: 'report.docx',
    app: 'Word',
    playground: 'https://docx.json-to-office.com',
    initial: docx('consulting', []),
    steps: [
      { label: 'Add a heading', text: docx('consulting', [heading]) },
      {
        label: 'Add a paragraph',
        text: docx('consulting', [heading, paragraph]),
      },
      {
        label: 'Add a KPI row',
        text: docx('consulting', [heading, paragraph, kpis('94')]),
      },
      {
        label: 'Change a number',
        text: docx('consulting', [heading, paragraph, kpis('97')]),
      },
      {
        label: 'Swap the theme',
        text: docx('vermilion', [heading, paragraph, kpis('97')]),
      },
    ],
  },
  pptx: {
    format: 'pptx',
    input: 'deck.json',
    output: 'deck.pptx',
    app: 'PowerPoint',
    playground: 'https://pptx.json-to-office.com',
    initial: pptx('consulting', []),
    steps: [
      { label: 'Add a title', text: pptx('consulting', [title]) },
      {
        label: 'Add a native chart',
        text: pptx('consulting', [title, chart('bar', '4.2', 12)]),
      },
      {
        label: 'Change the data',
        text: pptx('consulting', [title, chart('bar', '5.6', 12)]),
      },
      {
        label: 'Resize it on the grid',
        text: pptx('consulting', [title, chart('bar', '5.6', 8)]),
      },
      {
        label: 'Add a takeaway',
        text: pptx('consulting', [title, chart('bar', '5.6', 8), takeaway]),
      },
      {
        label: 'Swap the theme',
        text: pptx('dark', [title, chart('bar', '5.6', 8), takeaway]),
      },
    ],
  },
};
