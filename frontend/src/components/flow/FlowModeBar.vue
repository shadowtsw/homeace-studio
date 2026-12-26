<template>
  <!-- A blueprint keeps the mode in its file: changed in an own one, else only shown -->
  <div class="flow-view__bar">
    <span class="flow-view__bar-label">{{ t(`flow.mode.${kind}`) }}</span>
    <SegmentedControl
      :model-value="ownMode ?? mode"
      :options="modeOptions"
      :label="t(`flow.mode.${kind}`)"
      @update:model-value="(value) => emit('change', { type: 'set', path: MODE_PATH, value })"
    />
    <small v-if="isRecipe && !isEditable" class="flow-view__bar-note" data-mode-note>
      <span class="mdi mdi-lock-outline" />{{
        ownMode ? t(`flow.mode.ownValue.${kind}`) : t("flow.mode.byBlueprint")
      }}
    </small>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import SegmentedControl from "@/components/common/SegmentedControl.vue";
import { FLOW_MODES, type ConfigPath, type FlowChange, type FlowKind } from "@/types/editor";
import type { SegmentedOption } from "@/types/segmented";

const MODE_PATH: ConfigPath = ["mode"];

/** The row "Wird sie erneut ausgelöst …" above the flow: HA's `mode`. */
const props = defineProps<{
  mode: string;
  kind: FlowKind;
  isEditable: boolean;
  /** A blueprint's flow: read-only with "legt die Blueprint fest", or its own value. */
  isRecipe?: boolean;
  ownMode?: string | null;
}>();

const emit = defineEmits<{
  change: [change: FlowChange];
}>();

const { t } = useI18n();

const modeOptions = computed<SegmentedOption<string>[]>(() =>
  FLOW_MODES.map((mode) => ({
    value: mode,
    label: t(`flow.mode.${mode}`),
    isDisabled: !props.isEditable,
  })),
);
</script>

<style scoped>
.flow-view__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 22px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.flow-view__bar-label {
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.flow-view__bar-note {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}
</style>
