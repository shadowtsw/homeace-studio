<template>
  <VersionDialogFrame
    v-model:show="show"
    :title="title"
    :subtitle="subtitle"
    :subtitle-hint="hintOf(version)"
    :diff-count="diffCount"
    data-blueprint-version-dialog
    @close="emit('close')"
  >
    <template #above>
      <VersionPicker
        :mode="mode"
        :versions="pickerVersions"
        :version-id="String(number)"
        :label-of="labelOf"
        @pick="(id) => emit('pick', Number(id))"
      />

      <!-- Older left, newer right, "Jetzt" always right with the same tag (owner rule) -->
      <div class="version-dialog__sides">
        <div>
          <template v-if="mode === 'prev' && previous">
            {{ t("versions.compare.before") }} ·
            <b>{{ t("blueprints.versions.number", { number: previous.number }) }}</b>
          </template>
          <template v-else>
            <b>{{ t("blueprints.versions.number", { number }) }}</b> ·
            <HintedText :text="timeOf(version)" :hint="hintOf(version)" />
          </template>
        </div>
        <div class="version-dialog__right">
          <template v-if="mode === 'prev'">
            {{ t("versions.compare.after") }} ·
            <b>{{ t("blueprints.versions.number", { number }) }}</b>
          </template>
          <template v-else>
            <b>{{ t("versions.compare.now") }}</b> ·
            {{
              outsideRecipe
                ? t("versions.source.outside")
                : t("blueprints.versions.number", { number: newest.number })
            }}
            <span class="version-dialog__now">{{ t("versions.compare.nowTag") }}</span>
          </template>
        </div>
      </div>
    </template>

    <p v-if="isLoading" class="version-dialog__same">{{ t("versions.loading") }}</p>
    <p v-else-if="loadError" class="version-dialog__same">{{ t("versions.loadFailed") }}</p>
    <template v-else>
      <p v-if="!diffCount && mode !== 'prev'" class="version-dialog__same">
        {{ t("versions.compare.sameAsNow") }}
      </p>
      <VersionCompareRows
        :rows="rows"
        :show="show"
        :is-restore="false"
        :older-side="sides.olderSide"
        :newer-side="sides.newerSide"
        :only-old-text="sides.onlyOld"
        :only-new-text="sides.onlyNew"
      />
    </template>

    <template #foot>
      <template v-if="mode === 'prev'">
        <button class="btn" type="button" @click="mode = 'view'">
          <span class="mdi mdi-arrow-left" />{{ t("versions.compare.back") }}
        </button>
      </template>
      <template v-else>
        <button v-if="previous" class="btn" type="button" @click="mode = 'prev'">
          <span class="mdi mdi-compare-horizontal" />{{ t("versions.compare.withPrevious") }}
        </button>
        <span class="version-dialog__spacer" />
        <!-- Changed outside HomeAce: bringing a version back sets the file to it (Fund 96) -->
        <span
          v-if="canRestore && outsideRecipe && diffCount"
          class="version-dialog__keep"
          data-blueprint-version-outside
          >{{ t("blueprints.versions.restoreOutside", { number }) }}</span
        >
        <button
          v-if="canRestore"
          class="btn btn--primary"
          type="button"
          :disabled="!diffCount || (isNewest && !outsideRecipe) || !recipeOf(number)"
          data-blueprint-version-restore
          @click="restore"
        >
          <span class="mdi mdi-history" />{{ t("blueprints.versions.restore", { number }) }}
        </button>
      </template>
    </template>
  </VersionDialogFrame>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import HintedText from "@/components/common/HintedText.vue";
import VersionCompareRows from "@/components/versions/VersionCompareRows.vue";
import VersionDialogFrame from "@/components/versions/VersionDialogFrame.vue";
import VersionPicker from "@/components/versions/VersionPicker.vue";
import { useOwnVersionRecipes } from "@/composables/blueprints/useOwnVersionRecipes";
import { useOwnVersionTime } from "@/composables/blueprints/useOwnVersionTime";
import { useVersionLines } from "@/composables/versions/useVersionLines";
import type { BlueprintDomain } from "@/core/blueprints/import/blueprintFormat";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { BlueprintRef, OwnVersionsView } from "@/services/blueprintsService";
import type { Version } from "@/services/versionsService";
import { BLANK_VERSION } from "@/types/ownVersion";
import { ingredientLines, namedFlow, placeNamesOf } from "@/utils/blueprints/recipeVersionLines";
import { alignLines, type CompareShow, type VersionLine } from "@/utils/versions/compareLines";

type Mode = "view" | "prev";

/**
 * One version of an own blueprint against the newest (E3 a, dummy version 73): the same compare
 * dialog as for automations, the flow as lines and below it the recipe ingredient by ingredient.
 * "Version N zurückholen …" makes a draft from it; saving asks for the next number as usual.
 */
const props = defineProps<{
  target: BlueprintRef & { domain: BlueprintDomain };
  name: string;
  view: OwnVersionsView;
  number: number;
  /** An own blueprint HomeAce can edit: it offers to bring a version back. */
  canRestore: boolean;
  /**
   * The main file now, when it was changed outside HomeAce since it wrote it last (0.17.3, Fund
   * 96): "Jetzt" is the file, and the newest version can be brought back too. Else null.
   */
  outsideRecipe?: Recipe | null;
}>();

const emit = defineEmits<{
  pick: [number: number];
  close: [];
  restore: [payload: { number: number; recipe: Recipe }];
}>();

const { t } = useI18n();
const show = ref<CompareShow>("sideBySide");
const mode = ref<Mode>("view");

const kind = computed(() => ({ kind: props.target.domain, entityId: "" }));
const { linesFor } = useVersionLines({ entry: kind });
const { timeOf, hintOf } = useOwnVersionTime();

const index = computed(() => props.view.versions.findIndex((item) => item.number === props.number));
const version = computed(() => props.view.versions[index.value] ?? BLANK_VERSION);
const previous = computed(() => props.view.versions[index.value - 1] ?? null);
const newest = computed(() => props.view.versions.at(-1) ?? BLANK_VERSION);
const isNewest = computed(() => version.value.number === newest.value.number);

watch(
  () => props.number,
  () => (mode.value = "view"),
);

const needed = computed(() =>
  mode.value === "prev" && previous.value
    ? [previous.value.number, props.number]
    : [props.number, newest.value.number],
);
const { recipeOf, isLoading, loadError } = useOwnVersionRecipes({
  target: () => props.target,
  wanted: () => [props.number, previous.value?.number, newest.value.number],
  needed,
});

function valueText(value: unknown): string {
  if (value === undefined || value === null || value === "") return t("blueprints.card.nothing");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function linesOf(number: number, { isNow = false } = {}): VersionLine[] {
  // "Jetzt" is the file when it was changed outside HomeAce, not the newest version (Fund 96)
  const recipe = (isNow && props.outsideRecipe) || recipeOf(number);
  if (!recipe) return [];
  const words = {
    title: t("blueprints.versions.compare.ingredient"),
    required: t("blueprints.window.required"),
    optional: (fallback: string) => t("blueprints.versions.compare.optional", { fallback }),
  };
  return [
    ...linesFor(namedFlow(recipe), { names: placeNamesOf(recipe) }),
    ...ingredientLines(recipe, { words, valueText }),
  ];
}

/** Always in time order: the older version left, the newer (or "Jetzt") right (owner rule). */
const rows = computed(() => {
  const [older, newer] = needed.value;
  if (older === undefined || newer === undefined) return [];
  const isNow = mode.value === "view";
  return alignLines({ older: linesOf(older), newer: linesOf(newer, { isNow }) });
});
const diffCount = computed(() => rows.value.filter((row) => row.change !== "same").length);

const sides = computed(() =>
  mode.value === "prev"
    ? {
        olderSide: t("versions.compare.before"),
        newerSide: t("versions.compare.after"),
        onlyOld: t("versions.compare.removed"),
        onlyNew: t("versions.compare.added"),
      }
    : {
        olderSide: t("versions.compare.past"),
        newerSide: t("versions.compare.nowShort"),
        onlyOld: t("versions.compare.onlyThen"),
        onlyNew: t("versions.compare.onlyNow"),
      },
);

/** The picker's chips: "Version 1", "Version 2" … (numbers, not times: automations point at them). */
const pickerVersions = computed<Version[]>(() =>
  props.view.versions.map((item) => ({
    id: String(item.number),
    at: item.at,
    source: "homeace",
    config: {},
  })),
);
const labelOf = (item: Pick<Version, "at" | "name">) =>
  t("blueprints.versions.number", { number: (item as Version).id });

const title = computed(() =>
  mode.value === "prev"
    ? t("blueprints.versions.compare.titlePrev", { number: props.number })
    : t("blueprints.versions.number", { number: props.number }),
);
const subtitle = computed(() =>
  [props.name, timeOf(version.value), version.value.user?.name, version.value.note]
    .filter((part) => part)
    .join(" · "),
);

function restore(): void {
  const recipe = recipeOf(props.number);
  if (recipe) emit("restore", { number: props.number, recipe });
}
</script>

<style scoped>
/* The sides head: which version stands left and right (the frame is VersionDialogFrame) */
.version-dialog__sides {
  display: grid;
  flex: none;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  margin-bottom: 8px;
  border: 1px solid var(--line);
  border-radius: 12px;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.version-dialog__sides > div {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 8px 12px;
}

.version-dialog__sides b {
  color: var(--fg);
  font-weight: 600;
}

.version-dialog__right {
  border-left: 1px solid var(--line);
}

.version-dialog__now {
  margin-left: auto;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: var(--font-size-10-5);
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}
</style>
