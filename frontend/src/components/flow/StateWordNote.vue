<template>
  <p
    class="state-word-note"
    :class="{ 'state-word-note--warning': note?.isWarning }"
    data-state-note
  >
    <template v-if="note">
      {{ note.text }}
      <button
        v-if="note.replace"
        type="button"
        class="text-link"
        data-state-replace
        @click="emit('replace', note.replace)"
      >
        {{ note.replace.text }}
      </button>
    </template>
  </p>
</template>

<script setup lang="ts">
import type { StateWordNote } from "@/composables/flow/useStateWordNote";

/** The line under the field of a state window: a word is no state (0.17.0, Fund 43). */
defineProps<{ note: StateWordNote | null }>();

const emit = defineEmits<{ replace: [states: { from: string; to: string }] }>();
</script>

<style scoped>
/* Two lines from the start: the suggestions below stay where they are when it appears. */
.state-word-note {
  min-height: calc(2 * 1.4em);
  max-height: calc(4 * 1.4em);
  margin: 0;
  overflow: auto;
  color: var(--muted);
  font-size: var(--font-size-12);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.state-word-note--warning {
  color: var(--warn);
}

.state-word-note .text-link {
  text-align: left;
}
</style>
