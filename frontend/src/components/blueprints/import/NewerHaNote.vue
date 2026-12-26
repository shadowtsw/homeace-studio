<template>
  <p v-if="haVersion && isNewer" class="newer-ha-note" data-newer-ha>
    <span class="mdi mdi-update" />
    <span>
      <b>{{ t("blueprints.newerHa.title") }}</b>
      {{ t(`blueprints.newerHa.${where}`, { minVersion, haVersion }) }}
    </span>
  </p>
</template>

<script setup lang="ts">
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";

import { needsNewerHa } from "@/core/blueprints/import/haVersion";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";

/**
 * A calm line when the blueprint names a newer Home Assistant than the one running (0.17.0,
 * Fund 27): HA saves such a blueprint without a word and refuses only when it is used. Nothing is
 * locked; an unreadable version or an unknown HA version shows nothing. Both versions are plain
 * text. In the look of the import preview's notes ("Gibt es schon").
 */
const props = defineProps<{
  /** `homeassistant: min_version` of the blueprint, "" when it names none. */
  minVersion: string;
  /** The import preview (it can still be saved) or filling in (creating waits for the update). */
  where: "import" | "fill";
}>();

const { t } = useI18n();
const editor = useEditorStore();
const settings = useSettingsStore();

// HA's version comes with the editor's catalog, which the recipe on these pages loads anyway
watch(
  () => settings.locale,
  (language) => void editor.loadCatalog(language),
  { immediate: true },
);

const haVersion = computed(() => editor.catalogs[settings.locale]?.haVersion ?? null);
const isNewer = computed(() =>
  needsNewerHa({ minVersion: props.minVersion, haVersion: haVersion.value }),
);
</script>

<style scoped>
.newer-ha-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--fg);
  font-size: var(--font-size-13);
  line-height: 1.45;
}

.newer-ha-note .mdi {
  color: var(--muted);
}
</style>
