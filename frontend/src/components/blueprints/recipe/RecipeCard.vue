<template>
  <div class="recipe-card">
    <!-- A finished entry of a large blueprint: only what is its own, at first (dummy "Nur meine") -->
    <div v-if="canNarrow" class="recipe-card__tools">
      <div class="segmented">
        <button
          type="button"
          class="segmented__item"
          :class="{ 'is-on': isMineOnly }"
          :aria-pressed="isMineOnly"
          :title="t('blueprints.card.mineHint')"
          data-recipe-mine
          @click="isMineOnly = !isMineOnly"
        >
          {{ t("blueprints.card.mine") }}<span class="segmented__count">{{ mineCount }}</span>
        </button>
      </div>
    </div>

    <section
      v-if="form.need.length > 0 || isAuthoring"
      v-drop-zone="zoneOf?.('required', 'need') ?? null"
      class="recipe-card__group"
      :class="zoneClass?.('required', 'need')"
      data-recipe-zone="required"
    >
      <h3 class="recipe-card__title">{{ t("blueprints.card.need") }}</h3>
      <p v-if="form.need.length === 0" class="recipe-card__drop-hint">
        {{ t("blueprints.own.dropRequired") }}
      </p>
      <div v-else class="recipe-card__tiles" data-reorder-group="need">
        <RecipeTile
          v-for="key in form.need"
          :key="key"
          v-drop-zone="tileZoneOf?.(key) ?? null"
          :ingredient="ingredientOf(key)"
          :is-marked="marked === key"
          :tone="toneOf?.(key) ?? null"
          :note="noteOf?.(key) ?? null"
          :is-filling="isFilling"
          v-bind="tileAttrs?.(`in:${key}`) ?? {}"
          :class="tileDropClass?.(key)"
          @pick="(anchor) => emit('pick', { key, anchor })"
        >
          <template v-if="$slots.value" #value
            ><slot name="value" :ingredient="ingredientOf(key)"
          /></template>
        </RecipeTile>
      </div>
    </section>

    <section
      v-if="shownPlug.length > 0"
      v-drop-zone="zoneOf?.('optional', 'plug') ?? null"
      class="recipe-card__group"
      :class="zoneClass?.('optional', 'plug')"
      data-recipe-zone="optional"
    >
      <button
        type="button"
        class="recipe-card__fold"
        :aria-expanded="isPlugOpen"
        @click="openGroups = { ...openGroups, plug: !isPlugOpen }"
      >
        <span class="mdi" :class="isPlugOpen ? 'mdi-chevron-down' : 'mdi-chevron-right'" />
        <span class="recipe-card__title">{{ t("blueprints.card.plug") }}</span>
        <small>{{
          t("blueprints.card.plugHint", { count: form.plug.length }, form.plug.length)
        }}</small>
      </button>
      <div v-if="isPlugOpen" class="recipe-card__tiles" data-reorder-group="plug">
        <RecipeTile
          v-for="key in shownPlug"
          :key="key"
          v-drop-zone="tileZoneOf?.(key) ?? null"
          :ingredient="ingredientOf(key)"
          :is-marked="marked === key"
          :tone="toneOf?.(key) ?? null"
          :note="noteOf?.(key) ?? null"
          :is-filling="isFilling"
          v-bind="tileAttrs?.(`in:${key}`) ?? {}"
          :class="tileDropClass?.(key)"
          @pick="(anchor) => emit('pick', { key, anchor })"
        >
          <template v-if="$slots.value" #value
            ><slot name="value" :ingredient="ingredientOf(key)"
          /></template>
        </RecipeTile>
      </div>
    </section>

    <section
      v-if="settingsCount > 0 || isAuthoring"
      v-drop-zone="zoneOf?.('optional', 'settings') ?? null"
      class="recipe-card__group"
      :class="zoneClass?.('optional', 'settings')"
      data-recipe-zone="optional"
    >
      <div class="recipe-card__head">
        <span class="recipe-card__title">{{ t("blueprints.card.settings") }}</span>
        <small v-if="settingsCount > 0">{{
          t("blueprints.card.settingsHint", { count: settingsCount }, settingsCount)
        }}</small>
      </div>
      <p v-if="settingsCount === 0" class="recipe-card__drop-hint">
        {{ t("blueprints.own.dropOptional") }}
      </p>
      <input
        v-if="form.isLarge"
        v-model="search"
        class="field-input recipe-card__search"
        type="search"
        :placeholder="t('blueprints.card.search')"
        :aria-label="t('blueprints.card.search')"
      />
      <template v-for="section in shownSections" :key="section.key ?? ''">
        <button
          v-if="section.key !== null"
          type="button"
          class="recipe-card__fold recipe-card__fold--section"
          :aria-expanded="isSectionOpen(section.key)"
          @click="toggleSection(section.key)"
        >
          <span
            class="mdi"
            :class="isSectionOpen(section.key) ? 'mdi-chevron-down' : 'mdi-chevron-right'"
          />
          <span>{{ sectionName(section.key) }}</span>
          <small>{{ section.fields.length }}</small>
        </button>
        <div
          v-if="section.key === null || isSectionOpen(section.key)"
          class="recipe-card__tiles"
          :data-reorder-group="`settings:${section.key ?? '-'}`"
        >
          <RecipeTile
            v-for="key in section.fields"
            :key="key"
            v-drop-zone="tileZoneOf?.(key) ?? null"
            :ingredient="ingredientOf(key)"
            :is-marked="marked === key"
            :tone="toneOf?.(key) ?? null"
            :note="noteOf?.(key) ?? null"
            :is-filling="isFilling"
            v-bind="tileAttrs?.(`in:${key}`) ?? {}"
            :class="tileDropClass?.(key)"
            @pick="(anchor) => emit('pick', { key, anchor })"
          >
            <template v-if="$slots.value" #value
              ><slot name="value" :ingredient="ingredientOf(key)"
            /></template>
          </RecipeTile>
        </div>
      </template>
      <p v-if="search && shownSections.length === 0" class="recipe-card__none">
        {{ t("blueprints.card.noMatch") }}
      </p>
      <p v-else-if="isNarrowed && shownSections.length === 0" class="recipe-card__none">
        {{ t("blueprints.card.noneMine") }}
      </p>
    </section>

    <!-- What the author fixed: every automation has it (dummy version 69); the third drop place -->
    <section
      v-if="fixed && (fixed.length > 0 || isAuthoring) && !isFilling"
      v-drop-zone="zoneOf?.('fixed', 'fixed') ?? null"
      class="recipe-card__group"
      :class="zoneClass?.('fixed', 'fixed')"
      data-recipe-zone="fixed"
    >
      <button
        type="button"
        class="recipe-card__fold"
        :aria-expanded="isFixedOpen"
        data-recipe-fixed
        @click="openGroups = { ...openGroups, fixed: !isFixedOpen }"
      >
        <span class="mdi" :class="isFixedOpen ? 'mdi-chevron-down' : 'mdi-chevron-right'" />
        <span class="recipe-card__title">{{ t("blueprints.own.fixed") }}</span>
        <small>{{ t("blueprints.own.fixedHint", { count: fixed.length }, fixed.length) }}</small>
      </button>
      <template v-if="isFixedOpen">
        <p v-if="fixed.length === 0" class="recipe-card__drop-hint">
          {{ t("blueprints.own.dropFixed") }}
        </p>
        <div v-else class="recipe-card__tiles">
          <FixedTile
            v-for="place in fixed"
            :key="place.path"
            :place="place"
            :is-marked="markedFixed === place.path"
            :is-missing="isFixedMissing?.(place.path) ?? false"
            v-bind="tileAttrs?.(`fx:${place.path}`) ?? {}"
            @pick="(anchor) => emit('pickFixed', { path: place.path, anchor })"
          />
        </div>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { FormModel, FormSection } from "@/core/blueprints/form/formModel";
import type { Ingredient, Recipe } from "@/core/blueprints/recipe/recipe";

import { vDropZone, type DropZone } from "@/composables/dragDrop/useDragSession";
import type { FixedPlace } from "@/utils/blueprints/ownPlaces";

import FixedTile from "./FixedTile.vue";
import RecipeTile, { type TileNote, type TileTone } from "./RecipeTile.vue";

/** The three drop places of an own blueprint's card. */
export type RecipeZone = "required" | "optional" | "fixed";

/**
 * The recipe card (0.17, dummy version 74): what a blueprint needs, what can be plugged in, and its
 * settings, as tiles. "Das brauchst du" always open; "Kannst du anschließen" open up to six; the
 * settings of a large blueprint in the author's sections, folded, with a search.
 */
const props = defineProps<{
  recipe: Recipe;
  form: FormModel;
  marked: string | null;
  /** A tile's frame while filling in: missing, wrong, or none. */
  toneOf?: (key: string) => TileTone | null;
  noteOf?: (key: string) => TileNote | null;
  /** Filling in (scene A3): tiles hold inputs. */
  isFilling?: boolean;
  /**
   * A finished entry: whether a value is its own (stored, changed, or in need of attention). With
   * it, a large blueprint shows only those at first ("Nur meine").
   */
  isMine?: (key: string) => boolean;
  /** The fixed values of the flow ("Fest eingestellt"); absent: no such group. */
  fixed?: FixedPlace[];
  markedFixed?: string | null;
  isFixedMissing?: (path: string) => boolean;
  /** An own blueprint being edited: groups are drop places, empty ones say what goes there. */
  isAuthoring?: boolean;
  /** The drop place of a group: required ("Das brauchst du"), optional, fixed. */
  zoneOf?: (zone: RecipeZone, group: string) => DropZone | null;
  /** How a group looks while a place is dragged (lights up, steps back, under the pointer). */
  zoneClass?: (zone: RecipeZone, group: string) => string;
  /** Context menu and drag of a tile (`in:<key>` / `fx:<path>`). */
  tileAttrs?: (place: string) => Record<string, unknown>;
  /** Filling in: each tile takes rows of the list dropped on it (0.17-Fund 2). */
  tileZoneOf?: (key: string) => DropZone | null;
  /** While a row is dragged: the tile lights up, or steps back where it does not fit. */
  tileDropClass?: (key: string) => string;
}>();

const emit = defineEmits<{
  /** A tile was clicked: mark it and open its window next to it. */
  pick: [options: { key: string; anchor: HTMLElement }];
  /** A fixed value's tile was clicked. */
  pickFixed: [options: { path: string; anchor: HTMLElement }];
}>();

defineSlots<{
  /** The value line of a tile while filling in; empty while only looking. */
  value?: (props: { ingredient: Ingredient }) => unknown;
}>();

const { t, locale } = useI18n();
const search = ref("");
/** Folded or open by a click; until then the rule of the form decides. */
const openGroups = ref<Record<string, boolean>>({});

const byKey = computed(() => new Map(props.recipe.ingredients.map((item) => [item.key, item])));

function ingredientOf(key: string): Ingredient {
  // The form is built from the same recipe, so every key is there
  return byKey.value.get(key) as Ingredient;
}

// ---- "Nur meine": a large blueprint in a finished entry starts with its own values only ----

const isMineOnly = ref(true);
/** Tiles marked while narrowed stay, so a value set back to its default does not vanish. */
const kept = ref<ReadonlySet<string>>(new Set());
const canNarrow = computed(() => Boolean(props.isMine) && props.form.isLarge);
const isNarrowed = computed(
  () => canNarrow.value && isMineOnly.value && search.value.trim() === "",
);
const settingKeys = computed(() => props.form.settings.flatMap((section) => section.fields));
const mineCount = computed(
  () => [...props.form.plug, ...settingKeys.value].filter((key) => props.isMine?.(key)).length,
);

function isShown(key: string): boolean {
  return (
    !isNarrowed.value ||
    key === props.marked ||
    kept.value.has(key) ||
    (props.isMine?.(key) ?? true)
  );
}

watch(
  () => props.marked,
  (_key, previous) => {
    if (previous && isNarrowed.value) kept.value = new Set([...kept.value, previous]);
  },
);
// Another entry starts narrowed again
watch(
  () => props.recipe,
  () => {
    isMineOnly.value = true;
    kept.value = new Set();
  },
);

const shownPlug = computed(() => props.form.plug.filter(isShown));
/** Open on an own blueprint (it is edited there), folded on others. */
const isFixedOpen = computed(() => openGroups.value.fixed ?? Boolean(props.isAuthoring));
const isPlugOpen = computed(
  () => openGroups.value.plug ?? (isNarrowed.value || props.form.isPlugOpen),
);
const settingsCount = computed(() =>
  props.form.settings.reduce((count, section) => count + section.fields.length, 0),
);

/** The sections with the tiles that match the search; a search opens every section. */
const shownSections = computed<FormSection[]>(() => {
  const words = search.value.trim().toLocaleLowerCase(locale.value);
  if (!words && !isNarrowed.value) return props.form.settings;
  const fits = (key: string): boolean =>
    words ? ingredientOf(key).name.toLocaleLowerCase(locale.value).includes(words) : isShown(key);
  return props.form.settings
    .map((section) => ({ ...section, fields: section.fields.filter(fits) }))
    .filter((section) => section.fields.length > 0);
});

/** A tile marked from elsewhere (the flow, "Noch offen: …") opens its folded group. */
watch(
  () => props.marked,
  (key) => {
    if (!key) return;
    if (props.form.plug.includes(key) && !isPlugOpen.value) {
      openGroups.value = { ...openGroups.value, plug: true };
    }
    const section = props.form.settings.find((item) => item.fields.includes(key));
    if (section?.key && !isSectionOpen(section.key)) toggleSection(section.key);
  },
);

watch(
  () => props.markedFixed,
  (path) => {
    if (path && !isFixedOpen.value) openGroups.value = { ...openGroups.value, fixed: true };
  },
);

function isSectionOpen(key: string): boolean {
  if (search.value.trim() !== "" || isNarrowed.value) return true;
  const section = props.recipe.sections.find((item) => item.key === key);
  return openGroups.value[`section:${key}`] ?? !(props.form.isLarge || section?.collapsed);
}

function toggleSection(key: string): void {
  openGroups.value = { ...openGroups.value, [`section:${key}`]: !isSectionOpen(key) };
}

function sectionName(key: string): string {
  return props.recipe.sections.find((item) => item.key === key)?.name || key;
}
</script>

<style scoped>
.recipe-card {
  display: grid;
  gap: 14px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

/* The switch sits at the right of the first group's title line, not in a row of its own */
.recipe-card__tools {
  z-index: 1;
  grid-row: 1;
  grid-column: 1;
  align-self: start;
  justify-self: end;
  margin-top: -6px;
}

.recipe-card__tools + .recipe-card__group {
  grid-row: 1;
  grid-column: 1;
}

.recipe-card__group {
  display: grid;
  gap: 8px;
}

.recipe-card__title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
}

.recipe-card__head,
.recipe-card__fold {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.recipe-card__head small,
.recipe-card__fold small {
  color: var(--muted);
  font-size: 12px;
}

.recipe-card__fold {
  padding: 2px 0;
  border: 0;
  background: none;
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.recipe-card__fold--section {
  font-size: 13px;
  font-weight: 600;
}

.recipe-card__tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 8px;
}

.recipe-card__search {
  width: 100%;
}

.recipe-card__drop-hint {
  margin: 0;
  padding: 10px;
  border: 1px dashed var(--line-strong);
  border-radius: 10px;
  color: var(--muted);
  font-size: 12.5px;
}

/* While a place is dragged (0.17): fitting groups light up, the others step back */
.recipe-card__group.is-drop-ok {
  outline: 2px dashed var(--accent);
  outline-offset: 4px;
  border-radius: 10px;
}

.recipe-card__group.is-drop-over {
  outline-style: solid;
  background: var(--accent-soft);
}

.recipe-card__group.is-drop-no {
  opacity: 0.4;
}

/* Filling in: a row of the list dragged onto a tile (0.17-Fund 2), like the groups above */
.recipe-card__tiles > .is-drop-ok {
  outline: 2px dashed var(--accent);
  outline-offset: 2px;
}

.recipe-card__tiles > .is-drop-over {
  outline-style: solid;
  background: var(--accent-soft);
}

.recipe-card__tiles > .is-drop-no {
  opacity: 0.4;
}

.recipe-card__none {
  margin: 0;
  color: var(--muted);
  font-size: 12.5px;
}
</style>
