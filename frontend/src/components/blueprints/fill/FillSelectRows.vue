<template>
  <button
    v-for="row in rows"
    :key="row.key"
    type="button"
    class="pick-row fill-list__row"
    :class="{ 'fill-list__row--on': row.isChosen }"
    :aria-pressed="row.isChosen"
    :data-fill-option="row.key"
    @click="emit('update', pickedOption({ ingredient, value, option: row.option }))"
  >
    <span class="pick-icon fill-list__icon">
      <span class="mdi" :class="row.isChosen ? 'mdi-check' : emptyIcon" />
    </span>
    <span class="pick-main fill-list__main">
      <span class="pick-clip fill-list__name">{{ row.label }}</span>
      <span v-if="row.sub" class="pick-sub fill-list__sub">{{ row.sub }}</span>
    </span>
  </button>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { isMultiple } from "@/core/blueprints/import/selectors";
import { own } from "@/core/blueprints/import/tree";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import { selectOptions } from "@/utils/blueprints/fillValues";
import {
  chosenOptions,
  hasOption,
  optionText,
  otherChosen,
  pickedOption,
} from "@/utils/blueprints/selectValues";

/**
 * The options of a choice in the list column, what is taken ticked. One option replaces the other;
 * where several go in (`multiple: true`) a click adds or takes out one, like the rows of a field of
 * several entities.
 */
const props = defineProps<{ ingredient: Ingredient; value: unknown }>();

const emit = defineEmits<{ update: [value: unknown] }>();

const { t } = useI18n();

const isSeveral = computed(() => isMultiple(props.ingredient.selector));
const emptyIcon = computed(() =>
  isSeveral.value ? "mdi-checkbox-blank-outline" : "mdi-radiobox-blank",
);
const chosen = computed(() => chosenOptions(props));
const byDefault = computed(() =>
  chosenOptions({ ingredient: props.ingredient, value: props.ingredient.default }),
);

/** Taken out again, such a row stays: its value could not be put back otherwise. */
const others = ref<unknown[]>([]);
watch(
  () => (isSeveral.value ? otherChosen(props) : []),
  (now) => {
    for (const item of now) if (!hasOption(others.value, item)) others.value.push(item);
  },
  { immediate: true },
);

const rows = computed(() => {
  const offered = selectOptions(props.ingredient).map(({ value, label }) => ({
    option: value as unknown,
    label,
    sub: hasOption(byDefault.value, value) ? t("blueprints.fill.list.default") : "",
  }));
  const isOwnFine = own(props.ingredient.selector.options, "custom_value") === true;
  const added = others.value.map((option) => ({
    option,
    label: optionText(option),
    sub: isOwnFine ? "" : t("blueprints.fill.problems.notAnOption"),
  }));

  return [...offered, ...added].map((row) => ({
    ...row,
    key: optionText(row.option),
    isChosen: hasOption(chosen.value, row.option),
  }));
});
</script>
