<script setup lang="ts">
import { withBase } from 'vitepress';

type Row = { claim: string; detail: string; evidence: { text: string; link: string } };

const rows: Row[] = [
  {
    claim: 'Validated before it renders',
    detail:
      'A misspelled prop, a wrong type or an illegal child is reported against the path in your JSON, before any bytes are written, instead of failing deep inside an Office-writing library.',
    evidence: { text: 'Validation', link: '/guide/validation' },
  },
  {
    claim: 'A theme restyles, the content stays',
    detail:
      'Colours are semantic tokens and text takes named styles. Change the theme name and the whole document is restyled without touching what it says.',
    evidence: { text: 'Themes & styling', link: '/guide/themes' },
  },
  {
    claim: 'Design is checked, not only structure',
    detail:
      'A schema-valid document can still overflow a text box or crowd a slide. The design quality layer reports those findings against the JSON path, and a policy can make them block CI.',
    evidence: { text: 'Design quality', link: '/guide/design-quality' },
  },
  {
    claim: 'A contract a model can follow',
    detail:
      'Every component exports a JSON Schema, and validation errors carry a path and a message that read as repair instructions. The model writes data; pinned rendering code writes the file.',
    evidence: { text: 'Using with LLMs', link: '/guide/llms' },
  },
  {
    claim: 'No Office on the server',
    detail:
      'The generation packages never depend on binaries. Only Highcharts charts and the DOCX visual component call a render service, and you inject it.',
    evidence: { text: 'Render server & deployment', link: '/guide/render-server' },
  },
];
</script>

<template>
  <section class="jh-section" aria-labelledby="jh-ledger-title">
    <header class="jh-head">
      <p class="jh-eyebrow">guarantees</p>
      <h2 id="jh-ledger-title" class="jh-h2">What holds, and where it is written down</h2>
    </header>

    <ol class="jh-ledger">
      <li v-for="(row, i) in rows" :key="row.claim" class="jh-ledger-row">
        <span class="jh-ledger-n" aria-hidden="true">{{ String(i + 1).padStart(2, '0') }}</span>
        <div class="jh-ledger-claim">
          <h3 class="jh-h3">{{ row.claim }}</h3>
        </div>
        <p class="jh-ledger-detail">{{ row.detail }}</p>
        <a class="jh-ledger-evidence" :href="withBase(row.evidence.link)">
          <span class="jh-ledger-evidence-label">evidence →</span>
          <span>{{ row.evidence.text }}</span>
        </a>
      </li>
    </ol>
  </section>
</template>
