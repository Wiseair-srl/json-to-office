<script setup lang="ts">
import { withBase } from 'vitepress';

import FormatMark from './FormatMark.vue';

/** The first document of the Getting started guide, verbatim. */
type Token = { t: string; c?: 'key' | 's' };
const k = (t: string): Token => ({ t, c: 'key' });
const s = (t: string): Token => ({ t, c: 's' });

const code: Token[][] = [
  [{ t: '{' }],
  [{ t: '  ' }, k('"name"'), { t: ': ' }, s('"docx"'), { t: ',' }],
  [{ t: '  ' }, k('"props"'), { t: ': { ' }, k('"theme"'), { t: ': ' }, s('"minimal"'), { t: ' },' }],
  [{ t: '  ' }, k('"children"'), { t: ': [' }],
  [
    { t: '    { ' },
    k('"name"'),
    { t: ': ' },
    s('"heading"'),
    { t: ', ' },
    k('"props"'),
    { t: ': { ' },
    k('"text"'),
    { t: ': ' },
    s('"Q1 Report"'),
    { t: ', ' },
    k('"level"'),
    { t: ': 1 } },' },
  ],
  [{ t: '    {' }],
  [{ t: '      ' }, k('"name"'), { t: ': ' }, s('"paragraph"'), { t: ',' }],
  [
    { t: '      ' },
    k('"props"'),
    { t: ': { ' },
    k('"text"'),
    { t: ': ' },
    s('"Revenue grew **32%** quarter-over-quarter."'),
    { t: ' }' },
  ],
  [{ t: '    }' }],
  [{ t: '  ]' }],
  [{ t: '}' }],
];

const entries = [
  {
    key: 'library',
    lead: 'Call it from Node.',
    code: 'generateAndSaveFromJson(doc, "report.docx")',
  },
  {
    key: 'cli',
    lead: 'Run it on a file.',
    code: 'jto docx generate report.json -o report.docx',
  },
  {
    key: 'mcp',
    lead: 'Hand it to an agent.',
    text: 'It discovers the components, validates, previews pages and generates.',
  },
  {
    key: 'playground',
    lead: 'Edit it in the browser.',
    text: 'Autocomplete, validation and a live preview.',
  },
];
</script>

<template>
  <section class="jh-section" aria-labelledby="jh-entry-title">
    <header class="jh-head">
      <p class="jh-eyebrow">library · cli · mcp · playground</p>
      <h2 id="jh-entry-title" class="jh-h2">One document, four ways to render it</h2>
      <p class="jh-lede">
        The definition is inert data, so it does not care who renders it. The file your service
        stores is the file the CLI builds, the agent edits and the playground opens.
      </p>
    </header>

    <div class="jh-callers">
      <figure class="jh-code">
        <figcaption class="jh-code-caption">
          <span class="jh-tag jh-tag--docx"><FormatMark format="docx" />docx · Word</span>
          <span class="jh-code-path">report.json</span>
        </figcaption>
        <pre
          class="jh-code-pre"
        ><code><span v-for="(line, i) in code" :key="i" class="jh-code-line"><span v-for="(tok, j) in line" :key="j" :class="tok.c ? `jh-tok-${tok.c}` : undefined">{{ tok.t }}</span></span></code></pre>
      </figure>

      <ol class="jh-caller-list">
        <li v-for="(entry, i) in entries" :key="entry.key" class="jh-caller">
          <span class="jh-caller-n" aria-hidden="true">{{ i + 1 }}</span>
          <code class="jh-caller-key">{{ entry.key }}</code>
          <p>
            <strong>{{ entry.lead }}</strong>{{ entry.text ? ` ${entry.text}` : '' }}
            <code v-if="entry.code" class="jh-caller-code">{{ entry.code }}</code>
          </p>
        </li>
      </ol>
    </div>

    <p class="jh-foot">
      <a class="jh-link" :href="withBase('/reference/api')">Library API →</a>
      <a class="jh-link" :href="withBase('/guide/cli')">CLI workflows →</a>
      <a class="jh-link" :href="withBase('/guide/mcp-server')">The MCP server →</a>
      <a class="jh-link" :href="withBase('/guide/playground')">The playground →</a>
    </p>
  </section>
</template>
