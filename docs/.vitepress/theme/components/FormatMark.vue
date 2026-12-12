<script setup lang="ts">
/**
 * The page's only graphic motif: a sheet. Portrait is a Word page, landscape a
 * PowerPoint slide. `format` decides its colour, and nothing else on the page
 * is coloured; `shape` lets a neutral mark keep a format's outline.
 */
const props = defineProps<{
  format: 'docx' | 'pptx' | 'none';
  shape?: 'docx' | 'pptx';
}>();
</script>

<template>
  <svg class="jh-mark" :class="`jh-mark--${format}`" viewBox="0 0 16 12" aria-hidden="true">
    <rect
      v-if="(props.shape ?? props.format) === 'pptx'"
      x="1"
      y="1.75"
      width="14"
      height="8.5"
      rx="1"
    />
    <rect v-else x="4" y="0.75" width="8" height="10.5" rx="1" />
  </svg>
</template>
