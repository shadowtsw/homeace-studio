<template>
  <p class="settings-watch">
    <span class="mdi mdi-play-circle-outline" />
    <i18n-t keypath="settings.watchInstead" tag="span">
      <template #link>
        <a :href="TUTORIAL_URL" target="_blank" rel="noopener noreferrer" data-tutorial-link>{{
          t("settings.watchInsteadLink")
        }}</a>
      </template>
    </i18n-t>
  </p>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { TUTORIAL_URL } from "@/constants/settings";

/**
 * One line on top of "Gut zu wissen", outside its topics (0.17.1): the tutorial site shows every
 * step as a short clip. It is no topic, so the site's own "Good to know" page does not list it.
 */
const { t } = useI18n();
</script>

<style scoped>
.settings-watch {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  color: var(--muted);
  font-size: var(--font-size-13);
}

.settings-watch .mdi {
  flex: none;
  font-size: var(--font-size-18);
}

.settings-watch a {
  color: var(--accent);
}
</style>
