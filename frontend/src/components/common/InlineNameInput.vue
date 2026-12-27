<template>
  <input
    ref="input"
    v-model="draft"
    class="inline-name"
    :class="{ 'inline-name--over': isOver }"
    :aria-label="label"
    :aria-invalid="isOver || undefined"
    :placeholder="placeholder"
    :maxlength="limit === undefined ? NAME_MAX_LENGTH : undefined"
    :disabled="isBusy"
    :aria-busy="isBusy || undefined"
    autocomplete="off"
    @keydown.enter.prevent="finish(true)"
    @keydown.esc.prevent.stop="finish(false)"
    @keydown.stop
    @blur="finish(true)"
    @click.stop
    @dblclick.stop
    @pointerdown.stop
    @dragstart.prevent
  />
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";

/** A name typed in place (folders, entries, areas) is cut here, as the browser does. */
const NAME_MAX_LENGTH = 100;

/**
 * Renames in place: Enter or leaving the field saves, Esc cancels. An unchanged or empty name
 * counts as cancel.
 *
 * A description (0.17.0, Fund 17) sets `isClearable` and `limit`: empty saves "" (it is removed),
 * nothing is cut while typing, and over the limit the field stays open; the caller says why with
 * the length it gets through `length`.
 *
 * A caller that keeps the field while it saves sets `isBusy`: the text stays as typed and cannot be
 * changed. When the save failed the field is still there and `isBusy` ends: the text can be saved
 * again or changed, Esc discards it (0.17.3, Session 146 point 2). `draft` is such a typed text
 * when the field is shown again.
 */
const props = defineProps<{
  value: string;
  label: string;
  placeholder?: string;
  /** Empty saves "", so the caller can remove what was there. */
  isClearable?: boolean;
  /** At most this many characters; more keeps the field open instead of cutting the text. */
  limit?: number;
  /** The text to start from when it is not `value`: typed before, not saved yet. */
  draft?: string;
  /** The typed text is being saved: shown, not editable. */
  isBusy?: boolean;
}>();

const emit = defineEmits<{
  save: [name: string];
  cancel: [];
  /** The length of the text as it would be saved, on every change while a `limit` is given. */
  length: [count: number];
}>();

const draft = ref(props.draft ?? props.value);
const input = useTemplateRef("input");
let isDone = false;

/** A description is one line of plain text: line breaks from pasting become spaces. */
const cleaned = computed(() =>
  props.limit === undefined ? draft.value.trim() : draft.value.replace(/\s+/g, " ").trim(),
);
const isOver = computed(() => props.limit !== undefined && cleaned.value.length > props.limit);

watch(
  cleaned,
  (text) => {
    if (props.limit !== undefined) emit("length", text.length);
  },
  { immediate: true },
);

onMounted(() => {
  input.value?.focus();
  input.value?.select();
});

// Still here after saving: it failed. The text takes a save again; the field only takes the focus
// back when nothing else has it by now (the user may have gone on elsewhere)
watch(
  () => props.isBusy,
  async (isBusy, wasBusy) => {
    if (isBusy || !wasBusy) return;
    isDone = false;
    await nextTick();
    if (document.activeElement === document.body) input.value?.focus();
  },
);

function finish(isSave: boolean): void {
  if (isDone) return;
  // Too long: nothing is taken and the field stays, Esc still leaves it
  if (isSave && isOver.value) return;
  isDone = true;

  const name = cleaned.value;
  // Not touched: a name HA has with a blank at its edge is not renamed by opening the field
  const isTouched = draft.value !== props.value;
  const isTaken = isSave && isTouched && name !== props.value && (name !== "" || props.isClearable);
  if (isTaken) emit("save", name);
  else emit("cancel");
}
</script>

<style scoped>
.inline-name {
  width: 100%;
  min-width: 0;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  outline: 0;
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.inline-name--over {
  border-color: var(--warn);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--warn) 25%, transparent);
}
</style>
