<template>
  <button
    v-if="!automation"
    class="battery-notify__btn"
    type="button"
    :disabled="!battery.notify"
    :title="t('battery.notify.buttonTitle')"
    @click="isOpen = true"
  >
    <span class="mdi mdi-bell-plus-outline" />{{ t("battery.notify.button") }}
  </button>

  <!-- The notification and "Ziele ändern" stay together when the bar wraps -->
  <span v-else class="battery-notify__pair">
    <!-- Two buttons in one frame: the switch turns the automation on/off, the text opens it -->
    <span class="battery-notify__group" :class="{ 'is-on': isOn }">
      <SwitchToggle
        :model-value="isOn"
        :label="isOn ? t('battery.notify.turnOff') : t('battery.notify.turnOn')"
        :disabled="isToggling"
        @update:model-value="toggle"
      />
      <button
        class="battery-notify__link"
        type="button"
        :title="t('battery.notify.openTitle', { name: automationName })"
        @click="emit('open', automation.entityId)"
      >
        <span class="mdi" :class="isOn ? 'mdi-bell-ring-outline' : 'mdi-bell-off-outline'" />
        {{ isOn ? t("battery.notify.on") : t("battery.notify.off") }}
      </button>
    </span>
    <button
      class="battery-notify__btn"
      type="button"
      :title="t('battery.notify.changeTargetsTitle')"
      @click="isTargetsOpen = true"
    >
      <span class="mdi mdi-account-multiple-outline" />{{ t("battery.notify.changeTargets") }}
    </button>
  </span>

  <BatteryTargetsDialog v-if="isTargetsOpen" @close="isTargetsOpen = false" />

  <BatteryNotifyDialog
    v-if="isOpen"
    :all-category-paths="allCategoryPaths"
    @close="isOpen = false"
    @created="onCreated"
  />
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import SwitchToggle from "@/components/common/SwitchToggle.vue";
import { ENTRY_ACTION } from "@/constants/entries";
import { useBatteryStore } from "@/stores/batteryStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { isOn as isEntryOn } from "@/utils/entries/entryActions";

import BatteryNotifyDialog from "./BatteryNotifyDialog.vue";
import BatteryTargetsDialog from "./BatteryTargetsDialog.vue";

/**
 * "Benachrichtigen" in the battery bar; once the automation exists, a switch and a link to it.
 * When it was deleted in HA, the button comes back and a message says so once.
 */
defineProps<{ allCategoryPaths: string[] }>();

const emit = defineEmits<{
  /** Opens the automation in the detail column. */
  open: [entityId: string];
}>();

const { t } = useI18n();
const battery = useBatteryStore();
const entries = useEntriesStore();
const toasts = useToastStore();
const messages = useMessagesStore();

const isOpen = ref(false);
const isTargetsOpen = ref(false);
const isToggling = ref(false);

const automation = computed(() => battery.notify?.automation ?? null);
const entry = computed(() =>
  automation.value
    ? entries.entries.find((item) => item.entityId === automation.value?.entityId)
    : undefined,
);
// The list's live state when it is there, else what the backend said
const isOn = computed(() =>
  entry.value ? isEntryOn(entry.value) : (automation.value?.isOn ?? false),
);
const automationName = computed(() => entry.value?.name ?? automation.value?.name ?? "");

async function refresh(): Promise<void> {
  await battery.loadNotify();
}

// Said once, wherever the status was loaded
watch(
  () => battery.isDeletedNoticePending,
  (isPending) => {
    if (!isPending) return;
    battery.isDeletedNoticePending = false;
    toasts.show({ text: t("battery.notify.deleted") });
  },
  { immediate: true },
);

async function toggle(on: boolean): Promise<void> {
  const target = automation.value;
  if (!target || isToggling.value) return;

  isToggling.value = true;
  try {
    await entries.runAction({
      entityId: target.entityId,
      action: on ? ENTRY_ACTION.turnOn : ENTRY_ACTION.turnOff,
    });
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  } finally {
    isToggling.value = false;
  }
}

/** The dialog already waited until the list shows the new automation. */
function onCreated(): void {
  isOpen.value = false;
}

// Gone from the entries (deleted in HA): ask the backend, which then offers "Benachrichtigen" again
watch(
  () => entries.entries,
  (list) => {
    const known = automation.value;
    if (known && list.length && !list.some((item) => item.entityId === known.entityId)) {
      void refresh();
    }
  },
);

onMounted(() => void refresh());
</script>

<style scoped>
.battery-notify__pair {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  max-width: 100%;
}

.battery-notify__btn,
.battery-notify__group {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: var(--surface);
  color: var(--fg);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
}

.battery-notify__btn {
  padding: 0 10px;
  cursor: pointer;
}

.battery-notify__btn:disabled {
  opacity: 0.55;
  cursor: default;
}

.battery-notify__group {
  padding: 0 4px 0 10px;
}

.battery-notify__group.is-on {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.battery-notify__link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--muted);
  font: inherit;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.battery-notify__group.is-on .battery-notify__link {
  color: var(--accent);
}

.battery-notify__link:hover {
  background: color-mix(in srgb, var(--fg) 8%, transparent);
  text-decoration: underline;
}
</style>
