<template>
  <Teleport to="body">
    <div class="version-dialog" role="presentation" @click.self="emit('close')">
      <section
        class="version-dialog__panel"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        data-blueprint-version-dialog
      >
        <header class="version-dialog__head">
          <h2>{{ title }}</h2>
          <p>{{ subtitle }}</p>
          <button
            class="icon-btn version-dialog__x"
            type="button"
            :aria-label="t('versions.compare.close')"
            @click="emit('close')"
          >
            <span class="mdi mdi-close" />
          </button>
        </header>

        <div class="version-dialog__bar">
          <SegmentedControl
            v-model="show"
            :options="showOptions"
            :label="t('versions.compare.showLabel')"
          />
          <span>{{ t("versions.compare.legend") }}</span>
          <span class="version-dialog__spacer" />
          <span>{{ t("versions.compare.diffs", { count: diffCount }, diffCount) }}</span>
        </div>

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
              <b>{{ t("blueprints.versions.number", { number }) }}</b> · {{ whenOf(version.at) }}
            </template>
          </div>
          <div class="version-dialog__right">
            <template v-if="mode === 'prev'">
              {{ t("versions.compare.after") }} ·
              <b>{{ t("blueprints.versions.number", { number }) }}</b>
            </template>
            <template v-else>
              <b>{{ t("versions.compare.now") }}</b> ·
              {{ t("blueprints.versions.number", { number: newest.number }) }}
              <span class="version-dialog__now">{{ t("versions.compare.nowTag") }}</span>
            </template>
          </div>
        </div>

        <div class="version-dialog__body" data-own-scroll>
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
        </div>

        <footer class="version-dialog__foot">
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
            <button
              v-if="canRestore"
              class="btn btn--primary"
              type="button"
              :disabled="!diffCount || isNewest || !recipeOf(number)"
              data-blueprint-version-restore
              @click="restore"
            >
              <span class="mdi mdi-history" />{{ t("blueprints.versions.restore", { number }) }}
            </button>
          </template>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onKeyStroke } from "@vueuse/core";
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import SegmentedControl from "@/components/common/SegmentedControl.vue";
import VersionCompareRows from "@/components/versions/VersionCompareRows.vue";
import VersionPicker from "@/components/versions/VersionPicker.vue";
import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";
import { useVersionLines } from "@/composables/versions/useVersionLines";
import type { BlueprintDomain } from "@/core/blueprints/blueprintFormat";
import type { Recipe } from "@/core/blueprints/recipe";
import {
  fetchOwnVersion,
  type BlueprintRef,
  type OwnVersionRow,
  type OwnVersionsView,
} from "@/services/blueprintsService";
import type { Version } from "@/services/versionsService";
import type { SegmentedOption } from "@/types/segmented";
import { ingredientLines, namedFlow } from "@/utils/blueprints/recipeVersionLines";
import { alignLines, type VersionLine } from "@/utils/versions/compareLines";

const SHOWS = ["sideBySide", "changesOnly"] as const;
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
}>();

const emit = defineEmits<{
  pick: [number: number];
  close: [];
  restore: [payload: { number: number; recipe: Recipe }];
}>();

const { t } = useI18n();
const show = ref<(typeof SHOWS)[number]>("sideBySide");
const showOptions = computed<SegmentedOption<(typeof SHOWS)[number]>[]>(() =>
  SHOWS.map((option) => ({ value: option, label: t(`versions.compare.${option}`) })),
);
const mode = ref<Mode>("view");
onKeyStroke("Escape", () => emit("close"));
// Scrolling inside stays inside: the page behind stands still (0.17-Fund 6, usePageScrollLock)
usePageScrollLock();

const kind = computed(() => ({ kind: props.target.domain, entityId: "" }));
const { linesFor, whenOf } = useVersionLines({ entry: kind });

const index = computed(() => props.view.versions.findIndex((item) => item.number === props.number));
const blank: OwnVersionRow = {
  number: 0,
  at: new Date(0).toISOString(),
  note: "",
  path: null,
  users: [],
};
const version = computed(() => props.view.versions[index.value] ?? blank);
const previous = computed(() => props.view.versions[index.value - 1] ?? null);
const newest = computed(() => props.view.versions.at(-1) ?? blank);
const isNewest = computed(() => version.value.number === newest.value.number);

watch(
  () => props.number,
  () => (mode.value = "view"),
);

// Each version's recipe is read once while the dialog is open
const recipes = reactive(new Map<number, Recipe | "loading" | "error">());
function recipeOf(number: number): Recipe | null {
  const known = recipes.get(number);
  return known && known !== "loading" && known !== "error" ? known : null;
}
watch(
  () => [props.number, previous.value?.number, newest.value.number],
  (numbers) => {
    for (const number of numbers) {
      if (typeof number !== "number" || number < 1 || recipes.has(number)) continue;
      recipes.set(number, "loading");
      fetchOwnVersion(props.target, number).then(
        (recipe) => recipes.set(number, recipe),
        () => recipes.set(number, "error"),
      );
    }
  },
  { immediate: true },
);

const needed = computed(() =>
  mode.value === "prev" && previous.value
    ? [previous.value.number, props.number]
    : [props.number, newest.value.number],
);
const isLoading = computed(() => needed.value.some((number) => recipes.get(number) === "loading"));
const loadError = computed(() => needed.value.some((number) => recipes.get(number) === "error"));

function valueText(value: unknown): string {
  if (value === undefined || value === null || value === "") return t("blueprints.card.nothing");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function linesOf(number: number): VersionLine[] {
  const recipe = recipeOf(number);
  if (!recipe) return [];
  const words = {
    title: t("blueprints.versions.compare.ingredient"),
    required: t("blueprints.window.required"),
    optional: (fallback: string) => t("blueprints.versions.compare.optional", { fallback }),
  };
  return [...linesFor(namedFlow(recipe)), ...ingredientLines(recipe, { words, valueText })];
}

/** Always in time order: the older version left, the newer (or "Jetzt") right (owner rule). */
const rows = computed(() => {
  const [older, newer] = needed.value;
  if (older === undefined || newer === undefined) return [];
  return alignLines({ older: linesOf(older), newer: linesOf(newer) });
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
function labelOf(item: Pick<Version, "at" | "name">): string {
  const number = (item as Version).id;
  return t("blueprints.versions.number", { number });
}

const title = computed(() =>
  mode.value === "prev"
    ? t("blueprints.versions.compare.titlePrev", { number: props.number })
    : t("blueprints.versions.number", { number: props.number }),
);
const subtitle = computed(() =>
  [props.name, whenOf(version.value.at), version.value.user?.name, version.value.note]
    .filter((part) => part)
    .join(" · "),
);

function restore(): void {
  const recipe = recipeOf(props.number);
  if (recipe) emit("restore", { number: props.number, recipe });
}
</script>

<style scoped>
.version-dialog {
  position: fixed;
  inset: 0;
  z-index: 110;
  display: grid;
  place-items: center;
  padding: 20px max(16px, env(safe-area-inset-right, 0px)) 20px
    max(16px, env(safe-area-inset-left, 0px));
  background: var(--scrim);
}

/* Fixed size (owner rule), like the compare dialog of automations: the body scrolls. */
.version-dialog__panel {
  display: flex;
  flex-direction: column;
  width: min(920px, 100%);
  height: min(640px, 100%);
  overflow: hidden;
  padding: 20px 22px 0;
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.version-dialog__head {
  position: relative;
  flex: none;
}

.version-dialog__head h2 {
  margin: 0 32px 4px 0;
  font: 700 19px/1.25 var(--font-display);
}

.version-dialog__head p,
.version-dialog__bar,
.version-dialog__same {
  margin: 0;
  color: var(--muted);
  font-size: 12.5px;
}

.version-dialog__x {
  position: absolute;
  top: -4px;
  right: -6px;
}

.version-dialog__bar {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin: 12px 0 10px;
}

.version-dialog__spacer {
  flex: 1;
}

.version-dialog__sides {
  display: grid;
  flex: none;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  margin-bottom: 8px;
  border: 1px solid var(--line);
  border-radius: 12px;
  color: var(--muted);
  font-size: 12.5px;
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
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.version-dialog__body {
  display: grid;
  flex: 1;
  align-content: start;
  gap: 10px;
  min-height: 0;
  overflow: auto;
}

.version-dialog__foot {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 -22px;
  padding: 12px 22px 16px;
  border-top: 1px solid var(--line);
}
</style>
