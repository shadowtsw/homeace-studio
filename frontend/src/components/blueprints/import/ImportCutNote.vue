<template>
  <p v-if="cut" class="blueprint-import__note blueprint-import__note--info" data-import-cut>
    <span class="mdi mdi-code-tags" />
    <!-- Both texts are plain text, never HTML -->
    <span>
      <b>{{ t("blueprints.import.cut.title") }}</b>
      {{ t("blueprints.import.cut.text", { count: cut.count }, cut.count) }}
      {{ t("blueprints.import.cut.example", { before: cut.before, after: cut.after }) }}
    </span>
  </p>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { CutTexts } from "@/core/blueprints/import/blueprintFormat";

/**
 * One calm line in the import preview when names or descriptions lost a part between `<` and `>`
 * (review 16.12., finding 13): how many, and the first as it was and as it is taken. Looks like
 * "Gibt es schon" (same classes, styled by the page that holds it).
 */
defineProps<{ cut?: CutTexts }>();

const { t } = useI18n();
</script>
