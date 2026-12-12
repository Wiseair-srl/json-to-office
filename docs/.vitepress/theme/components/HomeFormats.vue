<script setup lang="ts">
import { withBase } from 'vitepress';

import FormatMark from './FormatMark.vue';
</script>

<template>
  <section class="jh-section" aria-labelledby="jh-formats-title">
    <header class="jh-head">
      <p class="jh-eyebrow">name · props · children</p>
      <h2 id="jh-formats-title" class="jh-h2">One tree, two formats</h2>
      <p class="jh-lede">
        A document is a root, its settings and a list of components. The same shape describes a
        report and a deck; only the root and the layout rules change.
      </p>
    </header>

    <div class="jh-formats">
      <article class="jh-format jh-format--docx">
        <div class="jh-format-head">
          <p class="jh-tag jh-tag--docx"><FormatMark format="docx" />docx · Word</p>
          <h3 class="jh-h3">Documents</h3>
          <code class="jh-format-id">{ "name": "docx" }</code>
        </div>
        <dl class="jh-facts">
          <div>
            <dt>Laid out by</dt>
            <dd>Flow. Headings, paragraphs, tables, lists and columns run through sections.</dd>
          </div>
          <div>
            <dt>Styled by</dt>
            <dd>A theme: semantic colour tokens and real Word styles.</dd>
          </div>
          <div>
            <dt>Carries</dt>
            <dd>Headers and footers, a table of contents, KPI cards, charts.</dd>
          </div>
        </dl>
      </article>

      <article class="jh-format jh-format--pptx">
        <div class="jh-format-head">
          <p class="jh-tag jh-tag--pptx"><FormatMark format="pptx" />pptx · PowerPoint</p>
          <h3 class="jh-h3">Presentations</h3>
          <code class="jh-format-id">{ "name": "pptx" }</code>
        </div>
        <dl class="jh-facts">
          <div>
            <dt>Laid out by</dt>
            <dd>A grid. Each component names its cells, 12 columns by 6 rows by default.</dd>
          </div>
          <div>
            <dt>Styled by</dt>
            <dd>A theme: a colour scheme and seven named text presets.</dd>
          </div>
          <div>
            <dt>Carries</dt>
            <dd>Text, images, shapes, tables and native, editable charts.</dd>
          </div>
        </dl>
      </article>

      <p class="jh-formats-close">
        <FormatMark format="none" />
        Every component has the same shape, so one validator and one mental model cover both.
      </p>
    </div>

    <p class="jh-foot">
      <a class="jh-link" :href="withBase('/guide/core-concepts')">Core concepts →</a>
      <a class="jh-link" :href="withBase('/guide/writing-docx')">Writing Word documents →</a>
      <a class="jh-link" :href="withBase('/guide/writing-pptx')">Writing presentations →</a>
    </p>
  </section>
</template>
