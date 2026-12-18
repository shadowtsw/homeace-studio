<template>
  <div class="trigger-id-choices">
    <ChoiceList
      :options="shown"
      :selected="selected"
      is-multiple
      :is-searchable="shown.length > SEARCH_FROM"
      @pick="(value) => emit('pick', value)"
    />
    <!-- IDs from YAML or formulas, which no trigger of this flow has -->
    <div class="trigger-id-choices__other">
      <input
        v-model="typed"
        class="field-input"
        autocomplete="off"
        :placeholder="t('flow.triggerId.other')"
        :aria-label="t('flow.triggerId.other')"
        data-trigger-id-other
        @keydown.enter.prevent="emit('enter')"
      />
      <button type="button" class="btn" :disabled="typed.trim() === ''" @click="emit('add')">
        {{ t("flow.edit.addValue") }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { ChoiceOption } from "@/types/editor";

import ChoiceList from "./ChoiceList.vue";

/** The list gets a search field from this length on, as the other lists of the chip editor. */
const SEARCH_FROM = 8;

/**
 * "Ausgelöst durch" (0.17.0, G2): the flow's triggers by their sentences, several at once, each
 * with its ID or the one it gets. Below, another ID to type; IDs no trigger has stay in the list,
 * marked, so they can be taken away.
 */
const props = defineProps<{
  options: ChoiceOption[];
  selected: string[];
}>();

const emit = defineEmits<{
  pick: [value: string];
  add: [];
  /** Enter in the field: adds what is there, or applies when nothing is. */
  enter: [];
}>();

/** Another ID being typed; what still stands here counts on "Übernehmen" (Session 108, finding 1). */
const typed = defineModel<string>("typed", { required: true });

const { t } = useI18n();

const shown = computed((): ChoiceOption[] => {
  const known = new Set(props.options.map((option) => option.value));
  const others = props.selected
    .filter((id) => !known.has(id))
    .map((id) => ({ value: id, label: id, sub: t("flow.triggerId.orphan"), isSubPlain: true }));

  return [...props.options, ...others];
});
</script>

<style scoped>
.trigger-id-choices {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}

.trigger-id-choices > .choice-list {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

/* As wide as the window, so the ticks stay in sight, and few lines stay together at the top */
.trigger-id-choices :deep(.choice-list__items) {
  flex: 1 1 auto;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  min-height: 0;
  max-height: none;
}

/* Two triggers of one device differ at the end of their sentences: they wrap, nothing is cut */
.trigger-id-choices :deep(.choice-list__main span) {
  overflow-wrap: anywhere;
  white-space: normal;
}

.trigger-id-choices__other {
  display: flex;
  flex: none;
  gap: 6px;
}
</style>
