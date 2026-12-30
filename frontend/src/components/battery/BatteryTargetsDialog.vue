<template>
  <DialogFrame
    :is-busy="isBusy"
    :title="t('battery.notify.changeTargetsTitle')"
    @close="emit('close')"
    @submit="save"
  >
    <p :id="introId" class="targets-dialog__intro">{{ t("battery.notify.changeTargetsIntro") }}</p>
    <div class="targets-dialog__list">
      <NotifyTargetList v-model="chosen" :choices="choices" :labelled-by="introId" />
      <p v-if="!chosen.length" class="targets-dialog__hint">
        {{ t("battery.notify.targetsHint") }}
      </p>
    </div>

    <template #buttons>
      <button class="btn" type="button" :disabled="isBusy" @click="emit('close')">
        {{ t("common.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :disabled="isBusy || !chosen.length"
        :aria-busy="isBusy"
      >
        {{ t("common.save") }}
      </button>
    </template>
  </DialogFrame>
</template>

<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import type { NotifyChoice, NotifyTarget } from "@/services/batteryService";
import { useBatteryStore } from "@/stores/batteryStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { targetKey } from "@/utils/battery/batteryNotify";

import NotifyTargetList from "./NotifyTargetList.vue";

/**
 * "Ziele ändern": who gets the battery messages. Only the target list in the automation changes;
 * everything else stays as it is in HA.
 */
const emit = defineEmits<{ close: [] }>();

const { t } = useI18n();
const battery = useBatteryStore();
const toasts = useToastStore();
const messages = useMessagesStore();

const introId = useId();
const choices = computed<NotifyChoice[]>(() => battery.notify?.choices ?? []);
const chosen = ref<string[]>((battery.notify?.automation?.options.targets ?? []).map(targetKey));
const isBusy = ref(false);

async function save(): Promise<void> {
  if (isBusy.value || !chosen.value.length) return;

  const keys = new Set(chosen.value);
  const targets: NotifyTarget[] = choices.value
    .filter((choice) => keys.has(targetKey(choice.target)))
    .map((choice) => choice.target);

  isBusy.value = true;
  try {
    await battery.saveNotifyTargets(targets);
    toasts.show({ text: t("battery.notify.targetsSaved") });
    emit("close");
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
.targets-dialog__intro {
  margin: 0 0 10px;
  color: var(--muted);
  font-size: var(--font-size-13);
}

/* Fixed height, the list scrolls: the window keeps its size while ticking (owner rule) */
.targets-dialog__list {
  height: 280px;
  overflow: auto;
}

.targets-dialog__hint {
  margin: 6px 0 0;
  color: var(--err);
  font-size: var(--font-size-12);
}
</style>
