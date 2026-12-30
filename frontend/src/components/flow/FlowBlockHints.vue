<template>
  <p v-if="block.isUnknown" class="flow-block__hint">{{ t("flow.unknownHint") }}</p>
  <EventCheckLine :block-id="block.id" />
  <p
    v-for="hint in optionHints"
    :key="hint"
    class="flow-block__hint flow-block__gap"
    data-option-gap
  >
    {{ hint }}
  </p>
  <!-- Only where the rest of the flow can be changed; a read-only flow says so once above -->
  <template v-if="isEditable">
    <p v-for="hint in readOnlyHints" :key="hint" class="flow-block__hint" data-read-only-hint>
      {{ hint }}
    </p>
    <div v-if="isThresholdLocked" class="flow-block__lock" data-lock="threshold">
      <p class="flow-block__hint">{{ thresholdHint }}</p>
      <EntryHaLink v-if="haPage" :path="haPage" :is-view-only="false" />
    </div>
  </template>
  <!-- Making an own blueprint: this device stays fixed with the entity HA acts on (0.17) -->
  <p v-if="block.pinnedDevice && marks?.isAuthoring" class="flow-block__hint" data-pinned-device>
    {{ t("blueprints.own.pinnedDevice", { name: block.pinnedDevice }) }}
  </p>
  <!-- Making an own blueprint: the device stays, only the entity counts and is swappable (0.17) -->
  <p
    v-if="block.deviceBesideEntity && marks?.isAuthoring"
    class="flow-block__hint"
    data-device-beside-entity
  >
    {{ t("blueprints.own.deviceBesideEntity", { name: block.deviceBesideEntity }) }}
  </p>
  <pre
    v-if="(block.isUnknown || block.readOnly) && isTechnicalDetailsVisible"
    class="flow-block__raw"
    >{{ rawText }}</pre>
</template>

<script setup lang="ts">
import { computed, inject } from "vue";
import { useI18n } from "vue-i18n";

import { RECIPE_MARKS } from "@/composables/blueprints/recipeMarks";
import { FLOW_HA_PAGE } from "@/composables/flow/flowEditing";
import { useKeptTexts } from "@/composables/flow/useKeptTexts";
import type { DisplayBlock } from "@/types/editor";
import { deviceHintKey } from "@/utils/flow/deviceHint";

import EntryHaLink from "../entries/detail/EntryHaLink.vue";
import EventCheckLine from "./EventCheckLine.vue";

const JSON_INDENT = 2;

/** The lines under a block's sentence: why it is only shown, and its config in the technical view. */
const props = defineProps<{
  block: DisplayBlock;
  isEditable: boolean;
  isTechnicalDetailsVisible: boolean;
}>();

const { t } = useI18n();
const { fieldLockText, wholePartHints } = useKeptTexts();

/** Provided by a blueprint page (0.17). */
const marks = inject(RECIPE_MARKS, null);

/** Provided by the flow tab of an automation or script. */
const haPage = inject(FLOW_HA_PAGE, null);

/** A threshold, set or missing, that no ingredient of a blueprint gives (0.17.0, G7). */
const isThresholdLocked = computed(
  () =>
    props.block.readOnly === undefined &&
    props.block.chips.some((chip) => chip.lock === "threshold" && chip.input === undefined),
);

const thresholdHint = computed(() =>
  fieldLockText({ lock: "threshold", isOwnBlueprint: Boolean(marks?.isAuthoring) }),
);

const rawText = computed(() => JSON.stringify(props.block.raw, null, JSON_INDENT));

/** Values the target of their action has no option for: HA stops there when it runs. */
const optionHints = computed((): string[] => {
  const gaps = props.block.chips.flatMap(({ optionGap }) => (optionGap ? [optionGap] : []));
  return [...new Set(gaps.map((gap) => t("flow.optionMissing", gap)))];
});

/** Why a block, or a whole part of it, is only shown: where it is changed, or why it cannot be. */
const readOnlyHints = computed((): string[] => {
  const { block } = props;
  if (block.readOnly === "device") return [t(deviceHintKey(block))];
  if (block.readOnly === "templateAction") return [t("flow.templateActionHint")];
  return wholePartHints({ block, isOwnBlueprint: Boolean(marks?.isAuthoring) });
});
</script>

<style scoped>
/* The reason with the way to HA's editor right behind it; on a phone the link goes below */
.flow-block__lock {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
}

.flow-block__lock :deep(.entry-ha-link) {
  margin-left: 0;
}

.flow-block__gap {
  color: var(--warn);
}

.flow-block__raw {
  margin: 0;
  padding: 8px 10px;
  overflow-x: auto;
  border-radius: 8px;
  background: var(--sunken);
  font: var(--font-size-12)/1.45 var(--font-mono);
}
</style>
