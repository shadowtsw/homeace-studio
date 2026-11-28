<template>
  <form
    v-if="battery.editingType === device.deviceId"
    class="battery-type__edit"
    @submit.prevent="save"
  >
    <input
      ref="input"
      v-model="draft"
      class="field-input"
      :list="listId"
      maxlength="40"
      :placeholder="t('battery.typePlaceholder')"
      :aria-label="t('battery.typeLabel')"
      @keydown.esc.stop="battery.editingType = null"
    />
    <datalist :id="listId">
      <option
        v-for="suggestion in BATTERY_TYPE_SUGGESTIONS"
        :key="suggestion"
        :value="suggestion"
      />
    </datalist>
    <button class="btn btn--sm" type="submit" :disabled="isBusy" :aria-busy="isBusy">
      {{ t("battery.save") }}
    </button>
    <button class="btn btn--sm" type="button" @click="battery.editingType = null">
      {{ t("battery.cancel") }}
    </button>
  </form>
  <button
    v-else-if="device.batteryType"
    class="battery-type"
    type="button"
    :title="t('battery.typeChange')"
    @click="start"
  >
    <span class="mdi mdi-battery-outline" />{{ device.batteryType.text }}
    <small>{{ t(`battery.typeSource.${device.batteryType.source}`) }}</small>
  </button>
  <button v-else class="battery-type battery-type--add" type="button" @click="start">
    <span class="mdi mdi-plus" />{{ t("battery.typeAdd") }}
  </button>
</template>

<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import type { BatteryDevice } from "@/services/batteryService";
import { useBatteryStore } from "@/stores/batteryStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { BATTERY_TYPE_SUGGESTIONS } from "@/utils/battery/batteryView";

/** The battery type of a device: from the user or Battery Notes, typed here (plain text). */
const props = defineProps<{ device: BatteryDevice }>();

const { t } = useI18n();
const battery = useBatteryStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const draft = ref("");
const isBusy = ref(false);
const input = useTemplateRef<HTMLInputElement>("input");
const listId = `battery-types-${props.device.deviceId}`;

async function start(): Promise<void> {
  draft.value = props.device.batteryType?.text ?? "";
  battery.editingType = props.device.deviceId;
  await nextTick();
  input.value?.select();
}

async function save(): Promise<void> {
  isBusy.value = true;
  try {
    await battery.saveType({ deviceId: props.device.deviceId, type: draft.value.trim() });
    battery.editingType = null;
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  } finally {
    isBusy.value = false;
  }
}
</script>

<style scoped>
.battery-type {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: var(--sunken);
  color: var(--fg);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.battery-type:hover {
  border-color: var(--line-strong);
}

.battery-type small {
  color: var(--faint);
  font-size: 11px;
  font-weight: 500;
}

.battery-type .mdi {
  color: var(--muted);
}

.battery-type--add {
  border: 1px dashed var(--line-strong);
  background: none;
  color: var(--muted);
}

.battery-type__edit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.battery-type__edit .field-input {
  width: 140px;
  height: 30px;
}
</style>
