<template>
  <button
    type="button"
    class="picker-row"
    :class="{ 'picker-row--on': isSelected }"
    @click="emit('pick', entity.entityId)"
  >
    <ThingFace
      kind="entity"
      block="picker-row"
      :fallback="icon"
      :state="stateText"
      :is-state-off="entity.state === 'unavailable'"
    >
      <template #name>
        <span class="picker-row__name">{{ label }}</span>
      </template>
      <template v-if="place || isTechnicalDetailsVisible" #sub>
        {{ place }}<template v-if="place && isTechnicalDetailsVisible"> · </template>
        <span v-if="isTechnicalDetailsVisible" class="mono">{{ entity.entityId }}</span>
      </template>
    </ThingFace>
    <span v-if="isSelected" class="mdi mdi-check picker-row__check" />
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";

import ThingFace from "@/components/common/ThingFace.vue";
import { useCurrentStateText } from "@/composables/texts/useCurrentStateText";
import { DOMAIN_ICON, FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import type { EntityOption } from "@/types/editor";

/** One entity in the picker: icon, name, where it is, and its state right now. */
const props = defineProps<{
  entity: EntityOption;
  label: string;
  /** Area line under the name; absent inside an area view. */
  place?: string;
  isSelected: boolean;
  isTechnicalDetailsVisible: boolean;
}>();

const emit = defineEmits<{
  pick: [entityId: string];
}>();

const icon = computed(() => DOMAIN_ICON[props.entity.domain] ?? FALLBACK_DOMAIN_ICON);
const currentStateText = useCurrentStateText();
const stateText = computed(() => currentStateText(props.entity));
</script>

<style scoped>
.picker-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-top: 1px solid transparent;
  border-radius: 8px;
  background: none;
  text-align: left;
  cursor: pointer;
}

.picker-row:hover,
.picker-row:focus-visible {
  background: var(--hover);
}

.picker-row--on,
.picker-row--on:hover,
.picker-row--on:focus-visible {
  background: var(--accent-soft);
}

.picker-row__name {
  overflow: hidden;
  text-overflow: ellipsis;
}

.picker-row__check {
  color: var(--accent);
}
</style>
