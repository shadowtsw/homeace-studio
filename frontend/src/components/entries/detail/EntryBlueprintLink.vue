<template>
  <div v-if="blueprintRow" class="entry-blueprint-link" data-blueprint-row>
    <button
      class="entry-blueprint-link__chip"
      type="button"
      :title="linkText"
      data-blueprint-link
      @click="openBlueprint"
    >
      <span class="mdi mdi-floor-plan" />
      <span class="entry-blueprint-link__name">{{ linkText }}</span>
      <span v-if="blueprintVersion" data-blueprint-link-version>
        · {{ t("blueprints.versions.number", { number: blueprintVersion.number }) }}</span
      >
      <span v-if="isBehind" class="entry-blueprint-link__newer">{{
        t("blueprints.versions.newerExists", { number: blueprintVersion?.latest })
      }}</span>
      <span class="mdi mdi-chevron-right" />
    </button>
    <button
      v-if="isBehind && !filling"
      class="btn btn--sm"
      type="button"
      data-blueprint-move-one
      @click="moveOn"
    >
      <span class="mdi mdi-arrow-up-bold" />{{
        t("blueprints.versions.moveTo", { number: blueprintVersion?.latest })
      }}
    </button>
  </div>
  <BlueprintFillingNote v-if="filling" :filling="filling" />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import BlueprintFillingNote from "@/components/blueprints/versions/BlueprintFillingNote.vue";
import { CATEGORY_FILTER } from "@/constants/entries";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { Entry } from "@/types/entry";

/**
 * "Aus Blueprint: … · Version n" in the head of an entry made from a blueprint (0.17 scene A1): a
 * chip in the blueprint colour that leads to the blueprint; "← <this entry>" leads back. With its
 * version for own blueprints (E3 b); an older one may stay, so it is no warning. Beside it the
 * button that moves this one entry on, and below what is still to fill in for that.
 */
const props = defineProps<{ entry: Entry }>();

const { t } = useI18n();
const blueprints = useBlueprintsStore();
const blueprintVersions = useBlueprintVersionsStore();
const studio = useStudioStore();

/** The file it runs on: for an older version its frozen copy. */
const blueprintRow = computed(() => blueprints.byUser.get(props.entry.entityId) ?? null);
const blueprintVersion = computed(() => blueprintRow.value?.version ?? null);
/** The blueprint itself: a frozen copy leads to its main file and name. */
const blueprintName = computed(
  () => blueprintVersion.value?.name ?? blueprintRow.value?.name ?? "",
);
const linkText = computed(() => t("blueprints.link", { name: blueprintName.value }));
const isBehind = computed(
  () =>
    blueprintVersion.value !== null &&
    blueprintVersion.value.number < blueprintVersion.value.latest,
);
const filling = computed(() => blueprintVersions.fillingFor(props.entry.entityId));

/** "Auf Version N umstellen …" for this automation only (E3 c). */
function moveOn(): void {
  const row = blueprintRow.value;
  const version = blueprintVersion.value;
  if (!row || !version) return;
  void blueprintVersions.openMove(
    { domain: row.domain, path: version.mainPath },
    [props.entry.entityId],
    { isFromEntry: true },
  );
}

/** Shows the blueprint in its place (the navigation node "Blueprints"), with the way back. */
function openBlueprint(): void {
  const row = blueprintRow.value;
  if (!row) return;
  const mainPath = blueprintVersion.value?.mainPath ?? row.path;
  blueprints.jump({
    target: { domain: row.domain, path: mainPath },
    from: { entityId: props.entry.entityId, name: props.entry.name, category: studio.category },
  });
  studio.selectCategory(CATEGORY_FILTER.blueprints);
  studio.selectEntry(null);
}
</script>

<style scoped>
.entry-blueprint-link {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin-top: 2px;
}

/* The frame is there at rest (transparent), so nothing jumps on hover */
.entry-blueprint-link__chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  height: 26px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: var(--kind-blueprint-soft);
  color: var(--kind-blueprint);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.entry-blueprint-link__chip:hover,
.entry-blueprint-link__chip:focus-visible {
  border-color: var(--kind-blueprint);
}

/* A narrow column cuts the name with "…" (the whole text is the title); the version stays */
.entry-blueprint-link__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.entry-blueprint-link__newer {
  font-weight: 500;
}
</style>
