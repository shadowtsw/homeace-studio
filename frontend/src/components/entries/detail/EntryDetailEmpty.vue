<template>
  <div class="entry-detail-empty">
    <span class="mdi" :class="detailTabs.isLive ? 'mdi-tab' : 'mdi-gesture-tap'" />
    <p>{{ t(detailTabs.isLive ? "openTabs.pick" : "detail.empty") }}</p>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { useDetailTabsStore } from "@/stores/detailTabsStore";

/** Nothing is open: an empty tab, or without tabs the empty details. */
const { t } = useI18n();
const detailTabs = useDetailTabsStore();
</script>

<style scoped>
.entry-detail-empty {
  display: grid;
  place-content: center;
  height: 100%;
  padding: 40px;
  color: var(--muted);
  text-align: center;
}

.entry-detail-empty .mdi {
  color: var(--faint);
  font-size: var(--font-size-34);
}
</style>
