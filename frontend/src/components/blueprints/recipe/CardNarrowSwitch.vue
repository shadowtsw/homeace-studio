<template>
  <SegmentedControl
    v-model="view"
    class="card-narrow-switch"
    :options="options"
    :label="t('blueprints.card.viewLabel')"
    data-recipe-view
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import SegmentedControl from "@/components/common/SegmentedControl.vue";
import { CARD_VIEW, type CardView } from "@/composables/blueprints/useCardNarrowing";
import type { SegmentedOption } from "@/types/segmented";

/**
 * "Alle {n} | Geändert {m}" on the recipe card of a finished entry (0.17-Fund 42): two named
 * buttons in the look of the tabs above the list, the active one marked.
 */
const props = defineProps<{
  allCount: number;
  changedCount: number;
}>();

const view = defineModel<CardView>({ required: true });
const { t } = useI18n();

const options = computed<SegmentedOption<CardView>[]>(() => [
  { value: CARD_VIEW.all, label: t("blueprints.card.all"), count: props.allCount },
  {
    value: CARD_VIEW.changed,
    label: t("blueprints.card.changed"),
    count: props.changedCount,
    title: t("blueprints.card.changedHint"),
  },
]);
</script>
