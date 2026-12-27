<template>
  <!-- The window of an empty tab takes an entry from the list into this tab -->
  <div
    v-drop-zone="detailTabs.isLive ? drop.zone : null"
    class="entry-detail-empty"
    :class="{ 'entry-detail-empty--drop': drop.sign.value?.isOk }"
  >
    <!-- Only under the pointer; the card at the pointer says the same words -->
    <span
      v-if="drop.sign.value"
      class="entry-detail-empty__sign"
      :class="{ 'entry-detail-empty__sign--no': !drop.sign.value.isOk }"
    >
      <span class="mdi" :class="drop.sign.value.isOk ? 'mdi-plus-circle-outline' : 'mdi-cancel'" />
      {{ drop.sign.value.text }}
    </span>
    <span
      class="mdi entry-detail-empty__icon"
      :class="detailTabs.isLive ? 'mdi-tab' : 'mdi-gesture-tap'"
    />
    <p>{{ text }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useTabDrop } from "@/composables/detailTabs/useTabDrop";
import { vDropZone } from "@/composables/dragDrop/useDragSession";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { LIST_STATE } from "@/utils/live/haList";

/**
 * Nothing is open: an empty tab, or without tabs the empty details. Or a tab from before a reload
 * whose entry is not in HA's list yet.
 */
const { t } = useI18n();
const detailTabs = useDetailTabsStore();
const entriesStore = useEntriesStore();

const text = computed(() => {
  if (!detailTabs.isLive) return t("detail.empty");
  if (!detailTabs.isWaitingFor(detailTabs.active.entityId)) return t("openTabs.pick");
  const isStarting = entriesStore.listState === LIST_STATE.starting;
  return t(isStarting ? "openTabs.haStarts" : "connection.loading");
});
// An entry that is not in the list yet shows no details either: its tab is not empty
const drop = useTabDrop(() => (detailTabs.active.entityId === null ? detailTabs.active : null));
</script>

<style scoped>
.entry-detail-empty {
  display: grid;
  position: relative;
  place-content: center;
  height: calc(100% - 20px);
  margin: 10px;
  padding: 30px;
  border-radius: 12px;
  color: var(--muted);
  text-align: center;
}

.entry-detail-empty__icon {
  color: var(--faint);
  font-size: var(--font-size-34);
}

/* Drop target (docs/ui/layout.md) */
.entry-detail-empty[data-drop="ok"] {
  outline: 1px dashed color-mix(in srgb, var(--accent) var(--drop-fit-share), transparent);
}

.entry-detail-empty[data-drop="no"] > :is(.entry-detail-empty__icon, p) {
  opacity: 0.4;
}

.entry-detail-empty--drop[data-drop] {
  outline: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) var(--drop-here-tint), transparent);
  box-shadow: var(--drop-here-shadow);
}

.entry-detail-empty__sign {
  display: inline-flex;
  position: absolute;
  top: 12px;
  right: 12px;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: var(--font-size-12);
  font-weight: 600;
}

.entry-detail-empty__sign--no {
  background: var(--sunken);
  color: var(--muted);
  font-weight: 500;
}
</style>
