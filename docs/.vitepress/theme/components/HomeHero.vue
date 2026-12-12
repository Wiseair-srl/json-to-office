<script setup lang="ts">
import { withBase } from 'vitepress';

import CopyCommand from './CopyCommand.vue';
import LiveDemo from './LiveDemo.vue';
</script>

<template>
  <header class="jh-hero">
    <div class="jh-hero-text">
      <div class="jh-hero-lead">
        <p class="jh-wordmark">
          <svg class="jh-wordmark-mark" viewBox="0 0 32 32" aria-hidden="true">
            <rect class="jh-wordmark-docx" x="5" y="3" width="15" height="20" rx="2" />
            <rect class="jh-wordmark-pptx" x="10" y="15" width="19" height="13" rx="2" />
          </svg>
          <span>json-to-office</span>
          <span class="jh-wordmark-sub">/ documents as data, not code</span>
        </p>
        <h1 class="jh-hero-title">Word and PowerPoint files from plain JSON</h1>
        <p class="jh-hero-tagline">
          Describe a <code>.docx</code> or a <code>.pptx</code> as a JSON tree of components. Store
          it, diff it, validate it, let a model write it, then render it into a real Office file.
        </p>
      </div>
      <div class="jh-hero-cta">
        <CopyCommand command="pnpm add @json-to-office/json-to-docx @json-to-office/json-to-pptx" />
        <p class="jh-hero-links">
          <a class="jh-link jh-link--strong" :href="withBase('/guide/getting-started')"
            >Get started →</a
          >
          <a class="jh-link" :href="withBase('/guide/what-is-json-to-office')"
            >What is json-to-office? →</a
          >
        </p>
      </div>
    </div>
    <LiveDemo />
  </header>
</template>
