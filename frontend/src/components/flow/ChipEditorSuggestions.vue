<template>
  <div v-if="isShown" class="chip-editor-suggestions">
    <div class="chip-editor__subtitle">
      {{ t(isOptionsOnly ? "flow.edit.options" : "flow.edit.suggestions") }}
    </div>
    <!-- An event's value (Fund 29): a press now shows up here, said first as in the menu -->
    <p v-if="learnNote" class="chip-editor-suggestions__note" data-event-learn>
      <span class="mdi mdi-gesture-tap" aria-hidden="true" />{{ learnNote }}
    </p>
    <div class="chip-editor__suggestions">
      <button
        v-if="hasAny"
        type="button"
        class="chip-editor__suggestion values-editor__any"
        :class="{ 'chip-editor__suggestion--on': isAny }"
        :aria-pressed="isAny"
        :title="t('flow.edit.anyStateHint')"
        @click="emit('toggleAny')"
      >
        {{ t("flow.anyState") }}
      </button>
      <button
        v-for="suggestion in shown"
        :key="suggestion.value"
        type="button"
        class="chip-editor__suggestion"
        :class="{ 'chip-editor__suggestion--on': selected.includes(suggestion.value) }"
        :title="suggestion.label === suggestion.value ? undefined : suggestion.value"
        @click="emit('pick', suggestion.value)"
      >
        {{ suggestion.label }}
        <small v-if="suggestion.sub" class="chip-editor__suggestion-sub">{{
          suggestion.sub
        }}</small>
      </button>
    </div>
    <p v-if="sourceNote" class="chip-editor-suggestions__note">
      <span class="mdi mdi-history" aria-hidden="true" />{{ sourceNote }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, toRef } from "vue";
import { useI18n } from "vue-i18n";

import { useKnownOptions } from "@/composables/flow/useKnownOptions";
import { useEventValueSuggestions } from "@/composables/flow/useEventValueSuggestions";
import type { ChoiceOption, ConfigPath, ValueEditor } from "@/types/editor";

/**
 * "Vorschläge" of the value window: HA's "any state" where it has one, the values worth offering,
 * and for an attribute of an event entity the values it sent, live while open (0.17.0, Fund 29).
 */
const props = defineProps<{
  editor: ValueEditor;
  /** Where the value sits; tells which kind of event a check is for. */
  path: ConfigPath;
  suggestions: ChoiceOption[];
  selected: string[];
  isAny: boolean;
}>();

const emit = defineEmits<{ pick: [value: string]; toggleAny: [] }>();

const { t } = useI18n();

const events = useEventValueSuggestions({
  editor: toRef(props, "editor"),
  path: toRef(props, "path"),
});
const { learnNote, sourceNote } = events;

/** The values are all the targets take: "Optionen", not suggestions. */
const isOptionsOnly = useKnownOptions(toRef(props, "editor"));

const hasAny = computed(() => props.editor.type === "values" && props.editor.hasAny === true);
/** The usual suggestions first, then the event's values they do not have. */
const shown = computed(() => {
  const known = new Set(props.suggestions.map((option) => option.value));
  const more = events.options.value.filter((option) => !known.has(option.value));

  return [...props.suggestions, ...more];
});
const isShown = computed(() => shown.value.length > 0 || hasAny.value || learnNote.value !== null);
</script>

<style scoped>
/* A column: the notes stay, the chips between them scroll in the window's fixed size. */
.chip-editor-suggestions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}

.chip-editor__subtitle {
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.chip-editor-suggestions__note {
  display: flex;
  gap: 6px;
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12);
  line-height: 1.4;
}

.chip-editor__suggestions {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 5px;
  min-height: 0;
  overflow: auto;
}

.chip-editor__suggestion {
  padding: 4px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  color: var(--muted);
  font-size: var(--font-size-12-5);
  cursor: pointer;
}

.chip-editor__suggestion:hover {
  border-color: var(--line-strong);
  color: var(--fg);
}

.chip-editor__suggestion--on {
  border-color: var(--fg);
  background: var(--fg);
  color: var(--bg);
}

/* Chosen stays chosen under the pointer: the plain :hover above would turn the text to the
   background colour of the filled pill; the ring is the hover feedback. */
.chip-editor__suggestion--on:hover {
  border-color: var(--fg);
  background: var(--fg);
  color: var(--bg);
  box-shadow: 0 0 0 2px var(--line-strong);
}

/* "Gerade gekommen": a value that came live while the window was open */
.chip-editor__suggestion-sub {
  margin-left: 6px;
  opacity: 0.75;
  font-size: var(--font-size-11-5);
}
</style>
