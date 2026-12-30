<template>
  <button
    type="button"
    class="picker-row"
    :class="{ 'picker-row--on': isSelected }"
    @click="emit('pick', entity.entityId)"
  >
    <ThingFace
      :kind="entry ? 'entry' : 'entity'"
      block="picker-row"
      :icon="entry?.icon"
      :fallback="entry ? ENTRY_KIND_ICON[entry.kind] : icon"
      :tone="entry ? `kind-${entry.kind}` : undefined"
      :state="stateText"
      :is-state-off="entity.state === 'unavailable'"
    >
      <template #name>
        <span class="picker-row__name">{{ label }}</span>
      </template>
      <template v-if="sub || isIdShown" #sub>
        {{ sub }}<template v-if="sub && isIdShown"> · </template>
        <span v-if="isIdShown" class="mono">{{ entity.entityId }}</span>
      </template>
    </ThingFace>
    <span v-if="isSelected" class="mdi mdi-check picker-row__check" />
  </button>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import ThingFace from "@/components/common/ThingFace.vue";
import { useCurrentStateText } from "@/composables/texts/useCurrentStateText";
import { DOMAIN_ICON, FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import { ENTRY_KIND_ICON } from "@/constants/entries";
import { useEntriesStore } from "@/stores/entriesStore";
import { deviceToName } from "@/utils/entities/entityWhere";
import { entrySubtitle } from "@/utils/entries/entrySubtitle";
import type { EntityOption } from "@/types/editor";

/**
 * One entity in the picker: icon, name, where it is, and its state right now. A script, scene,
 * helper or automation looks as in the normal list: colored by kind with its own icon, "Skript ·
 * Bereich" below (0.17.1, Code-Prüfung).
 */
const props = defineProps<{
  entity: EntityOption;
  label: string;
  /** Area line under the name; absent inside an area view. */
  place?: string;
  /** The row stands in the card of its device, whose head names it. */
  isInDeviceCard?: boolean;
  isSelected: boolean;
  isTechnicalDetailsVisible: boolean;
  /** Another active entity has the same full name: the ID tells them apart (0.17.3). */
  isDoubleName: boolean;
}>();

const emit = defineEmits<{
  pick: [entityId: string];
}>();

const { t } = useI18n();
const entriesStore = useEntriesStore();
const entry = computed(
  () => entriesStore.entries.find((item) => item.entityId === props.entity.entityId) ?? null,
);
/** "Gerät · Bereich" where the name does not say the device; without an area only the device. */
const sub = computed(() => {
  if (entry.value) return entrySubtitle({ entry: entry.value, where: props.place, t });
  const deviceName = props.isInDeviceCard ? null : props.entity.deviceName;
  const device = deviceToName({ label: props.label, deviceName });
  if (!device) return props.place;

  return [device, props.entity.areaName ? props.place : null].filter(Boolean).join(" · ");
});
const icon = computed(() => DOMAIN_ICON[props.entity.domain] ?? FALLBACK_DOMAIN_ICON);
/** The ID in the second line: with "Technische Details", and always for a name another one has too. */
const isIdShown = computed(() => props.isTechnicalDetailsVisible || props.isDoubleName);
const currentStateText = useCurrentStateText();
const stateText = computed(() => currentStateText(props.entity));
</script>

<style scoped>
.picker-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  margin-top: 2px;
  padding: 7px 10px;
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
