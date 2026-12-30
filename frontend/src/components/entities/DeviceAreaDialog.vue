<template>
  <DialogFrame
    :is-busy="isBusy"
    :title="t('entity.deviceArea.title')"
    is-fixed-height
    @close="emit('cancel')"
    @submit="submit"
  >
    <div class="device-area">
      <p class="device-area__intro">
        {{
          t(
            "entity.deviceArea.intro",
            { device: properties.deviceName ?? "", area: currentName, count: followers.length },
            followers.length,
          )
        }}
      </p>
      <label class="field-label" :for="selectId">{{ t("entity.deviceArea.new") }}</label>
      <SelectField
        :id="selectId"
        v-model="areaId"
        :options="options"
        :placeholder="t('entity.pleaseChoose')"
        :disabled="isBusy"
      />
      <span class="field-label device-area__gap">{{ t("entity.deviceArea.affects") }}</span>
      <ul class="device-area__list">
        <li v-for="entity in siblings" :key="entity.entityId">
          <span class="mdi" :class="DOMAIN_ICON[entity.domain] ?? FALLBACK_DOMAIN_ICON" />
          <span class="device-area__name">{{ entity.shortName }}</span>
          <small>{{ rowNote(entity) }}</small>
        </li>
      </ul>
    </div>

    <template #buttons>
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :disabled="isBusy || !isChanged"
        :aria-busy="isBusy"
      >
        {{ t("entity.deviceArea.confirm") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import SelectField from "@/components/common/SelectField.vue";
import { DOMAIN_ICON, FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import type { EntityOption } from "@/types/editor";
import type { EntityProperties } from "@/types/entity";
import type { Area } from "@/types/entry";

/**
 * "Bereich des Geräts ändern": the only way HomeAce changes a device's area, and only on purpose
 * (owner 03.12.). Names every entity of the device and what happens to it.
 */
const props = defineProps<{
  properties: EntityProperties;
  /** Every entity HA knows, for the device's others. */
  entities: readonly EntityOption[];
  areas: readonly Area[];
  isBusy: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [areaId: string | null];
}>();

const { t } = useI18n();
const selectId = useId();
/** "" stands for no area; UNCHOSEN matches no option, so the field says "Bitte wählen". */
const NONE = "";
const UNCHOSEN = "__unchosen__";
const areaId = ref<string>(UNCHOSEN);

const areaName = (id: string | null): string =>
  props.areas.find((area) => area.areaId === id)?.name ?? t("detail.noArea");
const currentName = computed(() => areaName(props.properties.deviceAreaId));
const options = computed(() => [
  { value: NONE, label: t("detail.noArea") },
  ...props.areas.map((area) => ({ value: area.areaId, label: area.name })),
]);
const chosen = computed(() => (areaId.value === NONE ? null : areaId.value));
const isChanged = computed(
  () => areaId.value !== UNCHOSEN && chosen.value !== props.properties.deviceAreaId,
);

const siblings = computed(() =>
  props.entities.filter((entity) => entity.deviceId === props.properties.deviceId),
);
/** Entities whose area is not the device's have one of their own and keep it. */
const hasOwnArea = (entity: EntityOption): boolean =>
  entity.areaId !== null && entity.areaId !== props.properties.deviceAreaId;
const followers = computed(() => siblings.value.filter((entity) => !hasOwnArea(entity)));

function rowNote(entity: EntityOption): string {
  if (hasOwnArea(entity)) return t("entity.deviceArea.keeps", { area: entity.areaName ?? "" });
  if (!isChanged.value) return currentName.value;
  return `${currentName.value} → ${areaName(chosen.value)}`;
}

function submit(): void {
  if (props.isBusy || !isChanged.value) return;
  emit("confirm", chosen.value);
}
</script>

<style scoped>
.device-area {
  display: grid;
  align-content: start;
  gap: 8px;
}

.device-area__intro {
  margin: 0 0 6px;
  color: var(--muted);
  line-height: 1.45;
}

.device-area__gap {
  margin-top: 10px;
}

.device-area__list {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 6px;
  border-radius: var(--radius-md);
  background: var(--sunken);
  list-style: none;
}

.device-area__list li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 6px;
  font-size: var(--font-size-13);
}

.device-area__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.device-area__list small {
  color: var(--faint);
}
</style>
