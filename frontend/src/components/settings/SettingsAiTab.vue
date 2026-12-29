<template>
  <!-- The demo app has no AI access: no second port, nothing to connect to -->
  <p v-if="surroundings.isDemoAddon" class="settings-note">
    <span class="mdi mdi-information-outline" />
    {{ t("settings.aiDemo") }}
  </p>
  <template v-else>
    <p class="settings-note">
      <span class="mdi mdi-home-outline" />
      {{ surroundings.container ? t("settings.aiNoteContainer") : t("settings.aiNote") }}
    </p>
    <McpSettingsPanel />
  </template>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import McpSettingsPanel from "@/components/ai/McpSettingsPanel.vue";
import { useSurroundingsStore } from "@/stores/surroundingsStore";

/** The AI access belongs to the whole add-on, so it has no person or screen symbol. */
const { t } = useI18n();
const surroundings = useSurroundingsStore();
</script>
