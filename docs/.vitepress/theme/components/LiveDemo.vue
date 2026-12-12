<script setup lang="ts">
/**
 * The hero demo: an editor that types a json-to-office document, and a sketch
 * of the output that follows it. Nothing is pre-recorded. The editor's text is
 * the only state; the output is whatever that text parses to, so it changes on
 * the keystroke that makes the JSON valid again.
 */
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';

import { DocxPage, PptxSlide } from '../demo/preview';
import { scenarios, type Format } from '../demo/scenarios';
import FormatMark from './FormatMark.vue';

const FORMATS: Format[] = ['docx', 'pptx'];
const LINE = 21;

const format = ref<Format>('docx');
const scenario = computed(() => scenarios[format.value]);

const text = ref(scenarios.docx.initial);
const caret = ref(text.value.length);
const step = ref(-1);
const playing = ref(false);
/** With reduced motion, nothing types: the demo moves one whole edit at a time. */
const reducedMotion = ref(false);
/**
 * The document as of the last finished edit, for assistive technology. The
 * editor itself is hidden from it, so that keystrokes are not read out.
 */
const settled = ref(scenarios.docx.initial);
/** Which edit `settled` is the result of; -1 for the empty document. */
const settledStep = ref(-1);
/** Set when playback paused mid-edit: `settled` is then what the preview shows. */
const partial = ref(false);
/** The last text that parsed, which is the document the preview is showing. */
let valid = text.value;
const doc = shallowRef<unknown>(JSON.parse(text.value));

watch(text, (value) => {
  try {
    doc.value = JSON.parse(value);
    valid = value;
  } catch {
    // Mid-edit: the output keeps showing the last document that parsed.
  }
});

const described = computed(() => {
  if (partial.value) return `partway through “${scenario.value.steps[step.value]!.label}”`;
  return settledStep.value >= 0
    ? `after “${scenario.value.steps[settledStep.value]!.label}”`
    : 'empty';
});

/* ── Typing ───────────────────────────────────────────────────────────── */

let run = 0;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Where two documents differ: a shared prefix, a shared suffix, a middle. */
function diff(from: string, to: string): { start: number; removed: number; inserted: string } {
  let start = 0;
  const limit = Math.min(from.length, to.length);
  while (start < limit && from[start] === to[start]) start++;
  let tail = 0;
  while (tail < limit - start && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail++;
  return {
    start,
    removed: from.length - tail - start,
    inserted: to.slice(start, to.length - tail),
  };
}

/** Type the difference between the editor's text and `target`. */
async function edit(target: string, id: number): Promise<boolean> {
  const { start, removed, inserted } = diff(text.value, target);
  if (!removed && !inserted) return true;

  caret.value = start + removed;
  await wait(520);
  if (id !== run) return false;

  for (let i = 0; i < removed; i++) {
    text.value = text.value.slice(0, caret.value - 1) + text.value.slice(caret.value);
    caret.value--;
    await wait(removed > 24 ? 8 : 42);
    if (id !== run) return false;
  }

  // A newline lands together with its indentation, as it does in an editor.
  const strokes = inserted.match(/\n[ ]*|[^\n]/g) ?? [];
  const pace = strokes.length > 160 ? 11 : strokes.length > 40 ? 17 : 58;
  for (const stroke of strokes) {
    text.value = text.value.slice(0, caret.value) + stroke + text.value.slice(caret.value);
    caret.value += stroke.length;
    await wait(stroke.length > 1 ? pace * 2.2 : pace * (0.6 + Math.random() * 0.9));
    if (id !== run) return false;
  }
  return true;
}

async function play(next: Format, from: number, reset: boolean): Promise<void> {
  // Whoever starts a run owns the demo: the autostart must not restart it.
  sentinel?.disconnect();
  const id = ++run;
  const script = scenarios[next];
  format.value = next;
  playing.value = true;
  if (reset) {
    text.value = from > 0 ? script.steps[from - 1]!.text : script.initial;
    caret.value = text.value.length;
    step.value = from - 1;
    settled.value = text.value;
    settledStep.value = from - 1;
    partial.value = false;
    await wait(700);
    if (id !== run) return;
  }
  for (let i = from; i < script.steps.length; i++) {
    step.value = i;
    if (!(await edit(script.steps[i]!.text, id))) return;
    settled.value = text.value;
    settledStep.value = i;
    partial.value = false;
    await wait(1500);
    if (id !== run) return;
  }
  await wait(3200);
  if (id !== run) return;
  void play(next === 'docx' ? 'pptx' : 'docx', 0, true);
}

function stop(): void {
  sentinel?.disconnect();
  run++;
  // Paused mid-edit, the preview may be ahead of the last finished edit:
  // describe what it shows, and say that the edit is not finished.
  if (playing.value && valid !== settled.value) {
    settled.value = valid;
    // Caught on its last keystroke, the edit is as good as finished.
    partial.value = valid !== scenario.value.steps[step.value]?.text;
    if (!partial.value) settledStep.value = step.value;
  }
  playing.value = false;
}

/** Reduced motion's Play: the next edit, whole, then on to the other format. */
function advance(): void {
  const next = step.value + 1;
  if (next < scenario.value.steps.length) return show(format.value, next);
  show(format.value === 'docx' ? 'pptx' : 'docx', 0);
}

function toggle(): void {
  if (reducedMotion.value) return advance();
  if (playing.value) return stop();
  const done = step.value >= scenario.value.steps.length - 1 && text.value === scenario.value.steps.at(-1)!.text;
  // Resuming types on from wherever the text was left.
  void play(format.value, done ? 0 : Math.max(step.value, 0), done);
}

function show(next: Format, index: number): void {
  stop();
  const script = scenarios[next];
  const before = index > 0 ? script.steps[index - 1]!.text : script.initial;
  const after = script.steps[index]!.text;
  const change = diff(before, after);
  format.value = next;
  text.value = after;
  caret.value = change.start + change.inserted.length;
  step.value = index;
  settled.value = after;
  settledStep.value = index;
  partial.value = false;
}

function select(next: Format): void {
  if (reducedMotion.value) return show(next, scenarios[next].steps.length - 1);
  void play(next, 0, true);
}

/* ── Editor view ──────────────────────────────────────────────────────── */

type Segment = { t: string; c?: string; caret?: true };

const TOKEN =
  /("(?:[^"\\\n]|\\.)*"?)(?=(\s*:)?)|(-?\d+(?:\.\d*)?)|(true|false|null)|([{}[\],:])|([^\S\n]+)|(\n)|([^\s"{}[\],:]+)/g;

const view = computed(() => {
  const lines: Segment[][] = [[]];
  let caretLine = 0;
  const source = text.value;
  const at = caret.value;

  const put = (t: string, c?: string) => {
    if (t) lines[lines.length - 1]!.push({ t, c });
  };
  const putCaret = () => {
    lines[lines.length - 1]!.push({ t: '', caret: true });
    caretLine = lines.length - 1;
  };

  TOKEN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN.exec(source))) {
    const token = match[0];
    const begin = match.index;
    if (at === begin) putCaret();
    if (match[7] !== undefined) {
      lines.push([]);
      continue;
    }
    const c =
      match[1] !== undefined
        ? match[2] !== undefined
          ? 'key'
          : 'str'
        : match[3] !== undefined || match[4] !== undefined
          ? 'num'
          : match[5] !== undefined
            ? 'pun'
            : undefined;
    if (at > begin && at < begin + token.length) {
      put(token.slice(0, at - begin), c);
      putCaret();
      put(token.slice(at - begin), c);
    } else {
      put(token, c);
    }
  }
  if (at >= source.length) putCaret();
  return { lines, caretLine };
});

/* The editor is a fixed window on the text; it follows the caret. */
const editor = ref<HTMLElement>();
const visible = ref(20);
const first = ref(0);

function follow(): void {
  const { lines, caretLine } = view.value;
  const last = Math.max(0, lines.length - visible.value);
  let top = first.value;
  if (caretLine < top + 2) top = caretLine - 2;
  if (caretLine > top + visible.value - 4) top = caretLine - visible.value + 4;
  first.value = Math.max(0, Math.min(top, last));
}

watch(view, follow);

/* The step in progress, as a tour popover pinned to the line being edited. */
const tip = computed(() => {
  const row = view.value.caretLine - first.value;
  const y = 12 + row * LINE;
  const below = row < 5;
  return { below, top: below ? y + LINE + 10 : y - 10 };
});

/* ── Lifecycle ────────────────────────────────────────────────────────── */

let observer: ResizeObserver | undefined;
let sentinel: IntersectionObserver | undefined;

onMounted(() => {
  reducedMotion.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (editor.value) {
    observer = new ResizeObserver(([entry]) => {
      visible.value = Math.max(6, Math.floor((entry!.contentRect.height - 24) / LINE));
      follow();
    });
    observer.observe(editor.value);
  }

  if (reducedMotion.value) {
    show('docx', scenarios.docx.steps.length - 1);
    return;
  }
  // Start when the demo is on screen, so the first edit is not missed.
  sentinel = new IntersectionObserver(
    ([entry]) => {
      if (!entry!.isIntersecting) return;
      sentinel?.disconnect();
      void play('docx', 0, true);
    },
    { threshold: 0.25 }
  );
  if (editor.value) sentinel.observe(editor.value);
});

onBeforeUnmount(() => {
  run++;
  observer?.disconnect();
  sentinel?.disconnect();
});
</script>

<template>
  <section class="jh-demo" :class="`jh-demo--${format}`" aria-label="Live demo: edit the JSON, the document follows">
    <div class="jh-demo-bar">
      <div class="jh-demo-tabs" role="group" aria-label="Output format">
        <button
          v-for="f in FORMATS"
          :key="f"
          type="button"
          class="jh-demo-tab"
          :class="[`jh-demo-tab--${f}`, { 'jh-demo-tab--on': f === format }]"
          :aria-pressed="f === format"
          @click="select(f)"
        >
          <FormatMark :format="f === format ? f : 'none'" :shape="f" />{{ f }}
        </button>
      </div>
      <p class="jh-demo-side">
        <a class="jh-demo-real" :href="scenario.playground"
          ><span class="jh-demo-real-pre">a sketch · real render in the </span>playground →</a
        >
        <button
          type="button"
          class="jh-demo-ctl"
          :aria-label="reducedMotion ? 'Show the next edit' : playing ? 'Pause the demo' : 'Play the demo'"
          @click="toggle"
        >
          {{ reducedMotion ? 'next' : playing ? 'pause' : 'play' }}
        </button>
      </p>
    </div>

    <div class="jh-demo-stage">
      <figure class="jh-pane jh-pane--in">
        <figcaption class="jh-pane-cap">
          <span class="jh-tag">input</span>
          <span class="jh-pane-file">{{ scenario.input }}</span>
        </figcaption>
        <div class="jh-ed-wrap">
        <div ref="editor" class="jh-ed" aria-hidden="true">
          <div class="jh-ed-scroll" :style="{ transform: `translateY(${-first * LINE}px)` }">
            <div
              v-for="(line, i) in view.lines"
              :key="i"
              class="jh-ed-line"
              :class="{ 'jh-ed-line--on': i === view.caretLine }"
            ><span class="jh-ed-n">{{ i + 1 }}</span><template v-for="(seg, j) in line" :key="j"><span v-if="seg.caret" class="jh-ed-caret" :class="{ 'jh-ed-caret--idle': !playing }" /><span v-else :class="seg.c ? `jh-ed-${seg.c}` : undefined">{{ seg.t }}</span></template></div>
          </div>
        </div>
        <div
          v-if="step >= 0"
          class="jh-tip"
          :class="{ 'jh-tip--below': tip.below }"
          :style="{ top: `${tip.top}px` }"
        >
          <div :key="`${format}-${step}`" class="jh-tip-card">
            <p class="jh-tip-label" aria-live="off">{{ scenario.steps[step]!.label }}</p>
          </div>
          <ol class="jh-tip-dots">
            <li v-for="(s, i) in scenario.steps" :key="`${format}-${i}`">
              <button
                type="button"
                class="jh-tip-dot"
                :class="{ 'jh-tip-dot--on': i === step, 'jh-tip-dot--done': i < step }"
                :aria-label="s.label"
                :aria-current="i === step ? 'true' : undefined"
                :title="s.label"
                @click="show(format, i)"
              />
            </li>
          </ol>
        </div>
        </div>
        <div class="jh-sr">
          <p>
            {{ scenario.input }}, {{ described }}:
          </p>
          <pre>{{ settled }}</pre>
        </div>
      </figure>

      <figure class="jh-pane jh-pane--out">
        <figcaption class="jh-pane-cap">
          <span class="jh-tag" :class="`jh-tag--${format}`"><FormatMark :format="format" />output · {{ scenario.app }}</span>
          <span class="jh-pane-file">{{ scenario.output }}</span>
        </figcaption>
        <div class="jh-out">
          <DocxPage v-if="format === 'docx'" :doc="doc" />
          <PptxSlide v-else :doc="doc" />
        </div>
      </figure>
    </div>
  </section>
</template>
