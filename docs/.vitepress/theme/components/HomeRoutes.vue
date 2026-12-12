<script setup lang="ts">
import { withBase } from 'vitepress';

type Route = { who: string; path: { text: string; link: string }[] };

const routes: Route[] = [
  {
    who: 'Show me what this is.',
    path: [
      { text: 'What is json-to-office?', link: '/guide/what-is-json-to-office' },
      { text: 'Getting started', link: '/guide/getting-started' },
      { text: 'Core concepts', link: '/guide/core-concepts' },
    ],
  },
  {
    who: "I'm generating reports.",
    path: [
      { text: 'Writing Word documents', link: '/guide/writing-docx' },
      { text: 'Themes & styling', link: '/guide/themes' },
      { text: 'JSON blocks', link: '/reference/blocks' },
    ],
  },
  {
    who: "I'm generating decks.",
    path: [
      { text: 'Writing presentations', link: '/guide/writing-pptx' },
      { text: 'Slides & grid', link: '/reference/pptx/slides-and-grid' },
      { text: 'Charts', link: '/reference/pptx/charts' },
    ],
  },
  {
    who: 'A model writes my documents.',
    path: [
      { text: 'Using with LLMs', link: '/guide/llms' },
      { text: 'The MCP server', link: '/guide/mcp-server' },
      { text: 'Validation', link: '/guide/validation' },
      { text: 'Design quality', link: '/guide/design-quality' },
    ],
  },
  {
    who: "I'm putting it in a pipeline.",
    path: [
      { text: 'CLI workflows', link: '/guide/cli' },
      { text: 'Library API', link: '/reference/api' },
      { text: 'Render server & deployment', link: '/guide/render-server' },
    ],
  },
];
</script>

<template>
  <section class="jh-section" aria-labelledby="jh-routes-title">
    <header class="jh-head">
      <p class="jh-eyebrow">reading paths</p>
      <h2 id="jh-routes-title" class="jh-h2">Where to go next</h2>
    </header>

    <ul class="jh-routes">
      <li v-for="route in routes" :key="route.who" class="jh-route">
        <p class="jh-route-who">“{{ route.who }}”</p>
        <ol class="jh-route-path">
          <li v-for="step in route.path" :key="step.link">
            <a class="jh-link" :href="withBase(step.link)">{{ step.text }}</a>
          </li>
        </ol>
      </li>
    </ul>
  </section>
</template>
