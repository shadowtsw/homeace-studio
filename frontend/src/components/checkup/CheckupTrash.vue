<template>
  <!-- Title and hint sit in the card's head (CheckupCardView) -->
  <p v-if="!checkup.trash.length" class="checkup-trash__empty">{{ t("versions.trash.empty") }}</p>
  <template v-else>
    <div v-for="item in checkup.trash" :key="`${item.kind}:${item.key}`" class="checkup-trash__row">
      <span class="checkup-trash__icon" :class="`kind-${item.kind}`">
        <span class="mdi" :class="ENTRY_KIND_ICON[item.kind]" />
      </span>
      <span class="checkup-trash__main">
        <b>{{ item.name }}</b>
        <span>
          {{ deletedText(item.deletedAt) }}
          {{ t(`versions.trash.where.${item.where}`) }} ·
          {{ t("versions.trash.versions", { count: item.versionCount }, item.versionCount) }}
        </span>
      </span>
      <span class="checkup-trash__days" :class="{ 'is-soon': item.daysLeft <= SOON_DAYS }">
        {{ t("versions.trash.daysLeft", { count: item.daysLeft }, item.daysLeft) }}
      </span>
      <button
        class="btn"
        type="button"
        :disabled="busyKey === item.key"
        :aria-busy="busyKey === item.key"
        @click="restore(item)"
      >
        <span class="mdi mdi-restore" />{{ t("versions.trash.restore") }}
      </button>
    </div>
  </template>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import { useTrashRestoredText } from "@/composables/versions/useTrashRestoredText";
import { ENTRY_KIND_ICON } from "@/constants/entries";
import { restoreFromTrash, type TrashItem } from "@/services/versionsService";
import { useCheckupStore } from "@/stores/checkupStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { relativeTime } from "@/utils/runs/relativeTime";

/** Fewer days than this are shown in the warning colour. */
const SOON_DAYS = 7;
const MINUTE_MS = 60_000;

/**
 * "Kürzlich gelöscht" in the check-up: deleted automations, scripts and scenes, kept with their
 * versions for 30 days (HA has no trash). Bringing one back creates it in HA again.
 */
const emit = defineEmits<{ select: [entityId: string] }>();

const { t, locale } = useI18n();
const checkup = useCheckupStore();
const entries = useEntriesStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const restoredText = useTrashRestoredText();

const busyKey = ref<string | null>(null);

function deletedText(iso: string): string {
  const now = new Date();
  if (now.getTime() - Date.parse(iso) < MINUTE_MS) return t("versions.trash.deletedJustNow");
  return t("versions.trash.deleted", { when: relativeTime({ iso, now, locale: locale.value }) });
}

async function restore(item: TrashItem): Promise<void> {
  busyKey.value = item.key;
  try {
    const back = await restoreFromTrash({ kind: item.kind, key: item.key });
    // HA may give the entry a new entity ID; references elsewhere still use the old one. One that
    // would not run as it is says so at once, and the check-up names it (Fund 80)
    toasts.show(restoredText(back, item.entityId));
    await entries.load();
    await (back.still ? Promise.all([checkup.loadTrash(), checkup.load()]) : checkup.loadTrash());
    emit("select", back.entityId);
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  } finally {
    busyKey.value = null;
  }
}
</script>

<style scoped>
.checkup-trash__empty {
  margin: 0;
  padding: 14px 4px;
  color: var(--muted);
}

.checkup-trash__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 6px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

.checkup-trash__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 8px;
}

.checkup-trash__main {
  display: grid;
  flex: 1 1 180px;
  gap: 2px;
  min-width: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.checkup-trash__main b {
  color: var(--fg);
  font-size: var(--font-size-14);
}

.checkup-trash__days {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--sunken);
  color: var(--muted);
  font-size: var(--font-size-11-5);
  font-weight: 700;
}

.checkup-trash__days.is-soon {
  background: var(--warn-soft);
  color: var(--warn);
}
</style>
