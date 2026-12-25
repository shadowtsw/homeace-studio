<template>
  <div class="code-editor" :style="{ height: `${height}px` }" data-code-editor>
    <div v-show="state === 'ready'" ref="host" class="code-editor__host" />
    <!-- Until the editor's chunk is there: the text, same size, so nothing jumps -->
    <pre
      v-if="state === 'loading'"
      class="code-editor__waiting"
      :aria-label="label"
      aria-busy="true"
      >{{ modelValue }}</pre>
    <!-- The chunk could not be loaded (offline, an update in between): a plain field still works -->
    <textarea
      v-if="state === 'failed'"
      ref="plain"
      class="field-input code-editor__plain"
      :class="{ 'is-invalid': isInvalid }"
      :value="modelValue"
      :aria-label="label"
      :aria-describedby="describedBy"
      :aria-invalid="isInvalid || undefined"
      :readonly="isReadOnly || undefined"
      spellcheck="false"
      autocomplete="off"
      @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { CodeLanguage } from "./codeEditor/codeLanguage";
import type { CodeEditorHandle } from "./codeEditor/createCodeEditor";

/**
 * Technical text (YAML, templates) with line numbers, colors, bracket pairs and search (Ctrl+F).
 * CodeMirror comes in a chunk of its own, loaded the first time such a field is shown. It shows and
 * edits text only; checking is the caller's (the backend's) job. Fixed height, scrolls inside.
 */
const props = withDefaults(
  defineProps<{
    modelValue: string;
    language: CodeLanguage;
    /** The field's name for screen readers. */
    label: string;
    /** The id of the note below. */
    describedBy?: string;
    isInvalid?: boolean;
    rows?: number;
    /** Takes the focus once it is ready (a popup that opens for this text, like the formula window). */
    isAutofocus?: boolean;
    /** Long lines wrap instead of scrolling sideways (formulas). */
    isWrapping?: boolean;
    /** Only to read and copy: selecting works, typing does not (the text of a blueprint to share). */
    isReadOnly?: boolean;
    /** Lines (from 1) framed in the accent color; the first is scrolled into view. */
    markedLines?: readonly number[];
  }>(),
  {
    describedBy: undefined,
    isInvalid: false,
    rows: 8,
    isAutofocus: false,
    isWrapping: false,
    isReadOnly: false,
    markedLines: () => [],
  },
);

const emit = defineEmits<{ "update:modelValue": [text: string] }>();

const { t } = useI18n();
const host = ref<HTMLElement | null>(null);
const state = ref<"loading" | "ready" | "failed">("loading");
let editor: CodeEditorHandle | null = null;
let isGone = false;

/** Same numbers as the editor's theme: lines of 19.5 px, 8 px above and below, the border. */
const height = computed(() => props.rows * 19.5 + 16 + 2);

/** CodeMirror's English words → the app's texts. */
const PHRASE_KEYS: Record<string, string> = {
  Find: "find",
  Replace: "replace",
  next: "next",
  previous: "previous",
  all: "all",
  "match case": "matchCase",
  regexp: "regexp",
  "by word": "byWord",
  replace: "replaceOne",
  "replace all": "replaceAll",
  close: "close",
  "current match": "currentMatch",
  "on line": "onLine",
  "replaced $ matches": "replacedMatches",
  "replaced match on line $": "replacedOnLine",
  "Go to line": "goToLine",
  go: "go",
  "Control character": "controlCharacter",
  "Selection deleted": "selectionDeleted",
};

function phrases(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(PHRASE_KEYS).map(([phrase, key]) => [phrase, t(`codeEditor.${key}`)]),
  );
}

onMounted(async () => {
  try {
    const { createCodeEditor } = await import("./codeEditor/createCodeEditor");
    if (isGone || !host.value) return;
    editor = createCodeEditor({
      parent: host.value,
      text: props.modelValue,
      language: props.language,
      label: props.label,
      describedBy: props.describedBy,
      rows: props.rows,
      phrases: phrases(),
      isWrapping: props.isWrapping,
      isReadOnly: props.isReadOnly,
      markedLines: props.markedLines,
      onChange: (text) => emit("update:modelValue", text),
    });
    editor.setInvalid(props.isInvalid);
    state.value = "ready";
    // Only once it shows (v-show): a hidden field takes no focus
    if (props.isAutofocus) await nextTick(() => editor?.focus());
  } catch {
    if (!isGone) state.value = "failed";
  }
});

watch(
  () => props.modelValue,
  (text) => editor?.setText(text),
);
watch(
  () => props.markedLines,
  (lines) => editor?.setMarkedLines(lines),
);
watch(
  () => props.isInvalid,
  (isInvalid) => editor?.setInvalid(isInvalid),
);

onBeforeUnmount(() => {
  isGone = true;
  editor?.destroy();
  editor = null;
});

/**
 * `insertAtCursor` for buttons beside the editor ("In Formel einfügen", #7). Without the editor (its
 * chunk failed or is still loading) the text goes to the end, so the button never does nothing.
 */
const plain = ref<HTMLTextAreaElement | null>(null);

defineExpose({
  focus: () => editor?.focus(),
  /** The whole text selected and focused, so Ctrl+C copies it (clipboard closed); also the plain field. */
  selectAll: () => {
    if (editor) editor.selectAll();
    else if (plain.value) {
      plain.value.focus();
      plain.value.select();
    }
  },
  insertAtCursor: (text: string) => {
    if (editor) editor.insertAtCursor(text);
    else emit("update:modelValue", `${props.modelValue}${text}`);
  },
});
</script>

<style scoped>
.code-editor {
  position: relative;
}

.code-editor__host {
  height: 100%;
}

.code-editor__waiting,
.code-editor__plain {
  box-sizing: border-box;
  height: 100%;
  margin: 0;
  padding: 8px 10px;
  overflow: auto;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: var(--font-size-12-5);
  line-height: 19.5px;
  white-space: pre;
}

.code-editor__plain {
  color: var(--fg);
  resize: none;
}

.code-editor__plain.is-invalid {
  border-color: var(--err);
}
</style>
