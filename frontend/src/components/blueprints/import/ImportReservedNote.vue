<template>
  <p class="blueprint-import__note blueprint-import__note--info" :data-import-reserved="folder">
    <span class="mdi mdi-folder-lock-outline" />
    <span>
      <b>{{ t(`blueprints.import.reserved.${folder}.title`) }}</b>
      {{ t(`blueprints.import.reserved.${folder}.text`, { author }) }}
    </span>
  </p>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { ReservedFolder } from "@/services/blueprintsService";

/**
 * The author names Home Assistant's folder or the one of own blueprints: it goes to "imported".
 * Styled by the import page that holds it (same classes as its other notes).
 */
defineProps<{ folder: ReservedFolder; author: string }>();

const { t } = useI18n();
</script>
