<template>
  <div class="open-tabs-frame">
    <OpenTabsRow v-if="isRowShown" />
    <div
      :id="OPEN_TAB_PANEL_ID"
      class="open-tabs-frame__panel"
      :role="isRowShown ? 'tabpanel' : undefined"
      :aria-labelledby="isRowShown ? openTabId(detailTabs.active.key) : undefined"
    >
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { OPEN_TAB_PANEL_ID, openTabId } from "@/constants/detailTabs";
import { useDetailTabsStore } from "@/stores/detailTabsStore";

import OpenTabsRow from "./OpenTabsRow.vue";

/**
 * The detail column: the open tabs, and below them what the active one shows. Pages of their own (a
 * card of the check-up, a blueprint, a new group) and phones have no row.
 */
const detailTabs = useDetailTabsStore();
const isRowShown = computed(() => detailTabs.isLive && detailTabs.isTabPlace);
</script>

<style scoped>
.open-tabs-frame {
  display: flex;
  flex-direction: column;
}

/* The details scroll inside themselves and take the height they get (full on phones: no row) */
.open-tabs-frame__panel {
  flex: 1 1 0;
  height: 100%;
  min-height: 0;
}
</style>
