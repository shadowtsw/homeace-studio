<template>
  <form
    v-if="isEditing"
    ref="form"
    class="battery-type__edit"
    @submit.prevent="save"
    @keydown.esc.stop="close"
  >
    <TextSuggestField
      ref="field"
      v-model="draft"
      class="battery-type__field"
      :suggestions="BATTERY_TYPE_SUGGESTIONS"
      :maxlength="40"
      :placeholder="t('battery.typePlaceholder')"
      :label="t('battery.typeLabel')"
    />
    <button class="btn btn--sm" type="submit" :disabled="isBusy" :aria-busy="isBusy">
      {{ t("battery.save") }}
    </button>
    <button class="btn btn--sm" type="button" @click="close">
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
import { onClickOutside } from "@vueuse/core";
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import TextSuggestField from "@/components/common/TextSuggestField.vue";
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
const form = useTemplateRef("form");
const field = useTemplateRef("field");
const isEditing = computed(() => battery.editingType === props.device.deviceId);

function close(): void {
  if (isEditing.value) battery.editingType = null;
}

// A click beside the field cancels, like "Abbrechen" (owner 29.11.: it stayed open); not while saving
onClickOutside(form, () => {
  if (!isBusy.value) close();
});
// Leaving the battery view closes it too, so it is not open again on the way back
onBeforeUnmount(close);

async function start(): Promise<void> {
  draft.value = props.device.batteryType?.text ?? "";
  battery.editingType = props.device.deviceId;
  await nextTick();
  field.value?.input?.select();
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
  border-radius: var(--radius-sm);
  background: var(--sunken);
  color: var(--fg);
  font: inherit;
  font-size: var(--font-size-12);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.battery-type:hover {
  border-color: var(--line-strong);
}

.battery-type small {
  color: var(--faint);
  font-size: var(--font-size-11);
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

.battery-type__field {
  width: 140px;
}

.battery-type__field :deep(.field-input) {
  height: 30px;
}
</style>
