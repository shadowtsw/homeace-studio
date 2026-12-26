<template>
  <p
    v-if="exists || isNamedLikeOwn"
    class="blueprint-import__note blueprint-import__note--info"
    data-import-exists
  >
    <span class="mdi mdi-sync" />
    <span>
      <b>{{ t("blueprints.import.existsTitle") }}</b>
      <template v-if="exists">{{ t("blueprints.import.existsText") }}</template>
      <span v-if="isNamedLikeOwn" data-import-own-same-name>
        {{ t("blueprints.import.ownSameName") }}
      </span>
    </span>
  </p>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { hasOwnNamed } from "@/utils/blueprints/blueprintList";

/**
 * "Gibt es schon" in the import preview: the same blueprint is installed, or one of the own ones
 * has its name (it goes to "Importiert" next to it, the own one is never replaced). Styled by the
 * import page that holds it (same classes as its other notes).
 */
const props = defineProps<{ exists: boolean; recipe: Recipe }>();

const { t } = useI18n();
const blueprints = useBlueprintsStore();
const isNamedLikeOwn = computed(() => hasOwnNamed(blueprints.rows, props.recipe));
</script>
