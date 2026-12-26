<template>
  <div>
    <!-- Open without a login on HOMEACE_NO_LOGIN_UNSAFE (owner 26.12.2026): stays, no button -->
    <p v-if="preferences.isNoLoginUnsafe" class="top-strip top-strip--warn" data-no-login-note>
      <span class="mdi mdi-shield-alert-outline" />
      {{ t("app.noLoginUnsafe") }}
    </p>
    <div v-if="entriesStore.hasLoadError" class="top-strip studio-view__error" role="alert">
      <span class="mdi mdi-lan-disconnect" />
      {{ t("errors.loadFailed") }}
      <button class="btn" type="button" @click="entriesStore.load()">
        {{ t("errors.retry") }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { useEntriesStore } from "@/stores/entriesStore";
import { usePreferencesStore } from "@/stores/preferencesStore";

/**
 * The strips under the top bar, across the whole page: HomeAce runs without a login (warning colour,
 * like "Abgemeldet" in the top bar), and HA could not be read (with "Erneut versuchen").
 */
const { t } = useI18n();
const entriesStore = useEntriesStore();
const preferences = usePreferencesStore();
</script>

<style scoped>
.top-strip {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 10px 16px;
  background: var(--err-soft);
  color: var(--err);
  font-weight: 600;
}

.top-strip--warn {
  background: var(--warn-soft);
  color: var(--warn);
}
</style>
