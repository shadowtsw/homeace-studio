<template>
  <!-- Where each came from, older left and new right; marked when they differ or one is unknown -->
  <div
    class="blueprint-import__origin"
    :class="{ 'blueprint-import__origin--differs': origin.note }"
    data-import-origin
  >
    <div>
      <span>{{ t("blueprints.import.origin.before") }}</span>
      <b>{{ origin.before }}</b>
    </div>
    <div>
      <span>{{ t("blueprints.import.origin.after") }}</span>
      <b>{{ origin.after }}</b>
    </div>
    <p v-if="origin.note" data-import-origin-note>
      <span class="mdi mdi-alert-outline" />{{ origin.note }}
    </p>
  </div>
  <ul v-if="broughtLooks.length > 0" class="blueprint-import__brought" data-import-new-looks>
    <li v-for="(line, index) in broughtLooks" :key="index">{{ line }}</li>
  </ul>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { newLooks } from "@/core/blueprints/import/haveALook";
import { useLookText } from "@/composables/blueprints/useLookText";
import { useBlueprintImportStore } from "@/stores/blueprintImportStore";
import { sourceHost } from "@/utils/blueprints/blueprintList";

/**
 * "Ersetzen" (A5-2): name and author only claim to be the same blueprint, so the dialog shows where
 * each came from (older left, new right) and what the new version brings ("Neu: …").
 */
const { t } = useI18n();
const importStore = useBlueprintImportStore();
const lookText = useLookText();

const origin = computed(() => {
  const before = sourceHost(importStore.preview?.existingSourceUrl ?? "");
  const after = sourceHost(importStore.sourceUrl ?? "");
  const isMissing = !before || !after;
  return {
    before: before || t("blueprints.import.origin.unknown"),
    after: after || t("blueprints.import.fromText"),
    note: isMissing
      ? t("blueprints.import.origin.missing")
      : before.toLowerCase() === after.toLowerCase()
        ? ""
        : t("blueprints.import.origin.differs"),
  };
});

const broughtLooks = computed(() => {
  const preview = importStore.preview;
  if (!preview?.isOk) return [];
  return newLooks(preview.looks, preview.existingLooks ?? []).map((look) =>
    t("blueprints.import.lookNew", { look: lookText(look) }),
  );
});
</script>

<style scoped>
/* The two origins side by side, older left (stacked on narrow screens, older on top) */
.blueprint-import__origin {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 6px 12px;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  font-size: var(--font-size-13);
}

.blueprint-import__origin > div {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.blueprint-import__origin span {
  color: var(--muted);
  font-size: var(--font-size-12);
}

.blueprint-import__origin b {
  overflow-wrap: anywhere;
}

.blueprint-import__origin p {
  display: flex;
  grid-column: 1 / -1;
  gap: 6px;
  margin: 2px 0 0;
}

.blueprint-import__origin--differs {
  border-color: var(--warn);
}

.blueprint-import__origin--differs .mdi {
  color: var(--warn);
}

.blueprint-import__brought {
  margin: 10px 0 0;
  padding-left: 18px;
  font-size: var(--font-size-13);
}

@media (max-width: 480px) {
  .blueprint-import__origin {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
