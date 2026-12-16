<template>
  <p v-if="note" class="blueprint-import__note blueprint-import__note--info" data-import-source>
    <span class="mdi mdi-link-variant" />
    <!-- The link is plain text, never HTML -->
    <span v-if="note.kind === 'stored'">{{
      t("blueprints.import.source.stored", { url: note.url })
    }}</span>
    <span v-else>{{ t("blueprints.import.source.none") }}</span>
  </p>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { sourceNoteOf } from "@/utils/blueprints/sourceNote";

/**
 * One calm line in the import preview when the source link is kept in a shorter form (user,
 * password, query or fragment dropped) or not at all. Looks like "Gibt es schon" (same classes,
 * styled by the page that holds it).
 */
const props = defineProps<{ raw: string | null }>();

const { t } = useI18n();
const note = computed(() => sourceNoteOf(props.raw));
</script>
