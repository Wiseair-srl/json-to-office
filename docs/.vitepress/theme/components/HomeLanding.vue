<script setup lang="ts">
import HomeEntryPoints from './HomeEntryPoints.vue';
import HomeFormats from './HomeFormats.vue';
import HomeHero from './HomeHero.vue';
import HomeLedger from './HomeLedger.vue';
import HomeRoutes from './HomeRoutes.vue';
</script>

<template>
  <div class="jh">
    <HomeHero />
    <HomeFormats />
    <HomeEntryPoints />
    <HomeLedger />
    <HomeRoutes />

    <p class="jh-provenance">
      json-to-office renders through
      <a class="jh-link" href="https://github.com/dolanmiu/docx"><code>docx</code></a> and
      <a class="jh-link" href="https://github.com/gitbrent/PptxGenJS"><code>pptxgenjs</code></a
      >, and is published as the
      <a class="jh-link" href="https://www.npmjs.com/org/json-to-office"
        ><code>@json-to-office/*</code></a
      >
      packages. The demo at the top of this page draws a sketch in your browser; the playgrounds
      run the real renderers.
    </p>
  </div>
</template>
