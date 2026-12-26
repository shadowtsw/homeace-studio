<template>
  <div v-if="blueprintRow" class="entry-blueprint-link" data-blueprint-row>
    <button
      class="entry-blueprint-link__chip"
      type="button"
      :title="wholeText"
      data-blueprint-link
      @click="openBlueprint"
    >
      <span class="mdi mdi-floor-plan" />
      <span class="entry-blueprint-link__name">{{ linkText }}</span>
      <span v-if="blueprintVersion" data-blueprint-link-version>
        · {{ t("blueprints.versions.number", { number: blueprintVersion.number }) }}</span
      >
      <span
        v-if="blueprintVersion?.isForeign"
        class="entry-blueprint-link__foreign"
        data-blueprint-link-foreign
      >
        · {{ t("blueprints.versions.otherInstallation") }}</span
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
/** Another app's copy (Fund 118) is never behind here: no history of this app knows it. */
const isBehind = computed(
  () =>
    blueprintVersion.value !== null &&
    blueprintVersion.value.isForeign !== true &&
    blueprintVersion.value.number < blueprintVersion.value.latest,
);
/**
 * The whole line for the tooltip: a narrow column cuts the name, then "es gibt Version n" or
 * "andere Installation" (another app's copy, Fund 118: its number is that app's).
 */
const wholeText = computed(() => {
  const version = blueprintVersion.value;
  if (!version) return linkText.value;
  const number = t("blueprints.versions.number", { number: version.number });
  const foreign = version.isForeign ? ` · ${t("blueprints.versions.otherInstallation")}` : "";
  const newer = isBehind.value
    ? t("blueprints.versions.newerExists", { number: version.latest })
    : "";
  return `${linkText.value} · ${number}${foreign}${newer}`;
});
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
  font-size: var(--font-size-13);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  cursor: pointer;
}

.entry-blueprint-link__chip:hover,
.entry-blueprint-link__chip:focus-visible {
  border-color: var(--kind-blueprint);
}

/* A narrow column cuts the name with "…" first, down to a few letters, then "es gibt Version n" or
   "andere Installation" (the whole line is the title); the version stays. So the text never leaves
   the chip */
.entry-blueprint-link__name,
.entry-blueprint-link__newer,
.entry-blueprint-link__foreign {
  overflow: hidden;
  text-overflow: ellipsis;
}

.entry-blueprint-link__name {
  flex-shrink: 1000;
  min-width: 4em;
}

.entry-blueprint-link__newer,
.entry-blueprint-link__foreign {
  min-width: 0;
  font-weight: 500;
}
</style>
