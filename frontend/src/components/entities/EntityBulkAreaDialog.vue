<template>
  <DialogFrame
    :is-busy="isBusy"
    :title="t('entity.bulkArea.title', { count: entities.length }, entities.length)"
    is-fixed-height
    @close="emit('cancel')"
    @submit="submit"
  >
    <div class="bulk-area">
      <label class="field-label" :for="selectId">{{ t("detail.area") }}</label>
      <SelectField
        :id="selectId"
        v-model="areaId"
        :options="options"
        :placeholder="t('entity.pleaseChoose')"
        :disabled="isBusy"
      />
      <small class="bulk-area__hint">{{ t("entity.bulkArea.hint") }}</small>

      <!-- Named like their device: HA keeps their area at the device; only on purpose -->
      <div v-if="bound.length > 0" class="bulk-area__ask">
        <p>
          <b>{{ t("entity.bulkArea.boundTitle", { count: bound.length }, bound.length) }}</b>
          {{ t("entity.bulkArea.boundText") }}
        </p>
        <label class="bulk-area__check">
          <input v-model="useDeviceArea" type="checkbox" :disabled="isBusy" />
          {{ t("entity.bulkArea.useDevice", { count: devices.length }, devices.length) }}
        </label>
        <ul class="bulk-area__devices">
          <li v-for="device in devices" :key="device.deviceId">
            <span class="mdi mdi-devices" />
            <span class="bulk-area__name">{{ device.name }}</span>
            <small>{{
              t("entity.bulkArea.deviceCount", { count: device.count }, device.count)
            }}</small>
          </li>
        </ul>
        <small>{{
          useDeviceArea
            ? t("entity.bulkArea.withDevice")
            : t("entity.bulkArea.withoutDevice", { count: bound.length }, bound.length)
        }}</small>
      </div>
    </div>

    <template #buttons>
      <button class="btn" type="button" :disabled="isBusy" @click="emit('cancel')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :disabled="isBusy || areaId === UNCHOSEN"
        :aria-busy="isBusy"
      >
        {{ t("areas.set.confirm") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import SelectField from "@/components/common/SelectField.vue";
import type { EntityOption } from "@/types/editor";
import type { Area } from "@/types/entry";
import { isNamedLikeDevice } from "@/utils/entities/entityForm";

/**
 * "Bereich" for ticked plain entities: an own area for all of them, or none (then the device's
 * counts again). Those named like their device can only follow the device; the box asks whether
 * to move their devices instead (owner 03.12.: a device's area only after asking).
 */
const props = defineProps<{
  entities: readonly EntityOption[];
  /** Every entity HA knows, to count a device's entities. */
  allEntities: readonly EntityOption[];
  areas: readonly Area[];
  isBusy: boolean;
}>();

const emit = defineEmits<{
  cancel: [];
  confirm: [options: { areaId: string | null; useDeviceArea: boolean }];
}>();

const { t } = useI18n();
const selectId = useId();
/** "" stands for no own area; UNCHOSEN matches no option, so the field says "Bitte wählen". */
const NONE = "";
const UNCHOSEN = "__unchosen__";
const areaId = ref<string>(UNCHOSEN);
const useDeviceArea = ref(false);

const options = computed(() => [
  { value: NONE, label: t("entity.bulkArea.none") },
  ...props.areas.map((area) => ({ value: area.areaId, label: area.name })),
]);

const bound = computed(() => props.entities.filter((entity) => isNamedLikeDevice(entity)));
const devices = computed(() => {
  const byId = new Map<string, { deviceId: string; name: string; count: number }>();
  for (const entity of bound.value) {
    if (!entity.deviceId || byId.has(entity.deviceId)) continue;
    const count = props.allEntities.filter((item) => item.deviceId === entity.deviceId).length;
    byId.set(entity.deviceId, {
      deviceId: entity.deviceId,
      name: entity.deviceName ?? entity.name,
      count,
    });
  }
  return [...byId.values()];
});

function submit(): void {
  if (props.isBusy || areaId.value === UNCHOSEN) return;
  emit("confirm", {
    areaId: areaId.value === NONE ? null : areaId.value,
    useDeviceArea: bound.value.length > 0 && useDeviceArea.value,
  });
}
</script>

<style scoped>
.bulk-area {
  display: grid;
  align-content: start;
  gap: 8px;
}

.bulk-area__hint,
.bulk-area__ask small {
  color: var(--faint);
  font-size: var(--font-size-12-5);
  line-height: 1.4;
}

.bulk-area__ask {
  display: grid;
  gap: 8px;
  margin-top: 8px;
  padding: 12px 14px;
  border-radius: var(--radius-md);
  background: var(--warn-soft);
}

.bulk-area__ask p {
  margin: 0;
  line-height: 1.45;
}

.bulk-area__check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  cursor: pointer;
}

.bulk-area__devices {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 6px;
  border-radius: 8px;
  background: var(--surface);
  list-style: none;
}

.bulk-area__devices li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 6px;
  font-size: var(--font-size-13);
}

.bulk-area__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
