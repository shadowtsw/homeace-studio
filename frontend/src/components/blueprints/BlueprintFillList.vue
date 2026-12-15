<template>
  <section v-if="current" class="fill-list" data-fill-list>
    <div class="fill-list__head">
      <button
        class="icon-btn fill-list__nav-toggle"
        type="button"
        :aria-label="t('nav.open')"
        @click="emit('openNav')"
      >
        <span class="mdi mdi-menu" />
      </button>
      <div class="fill-list__titles">
        <!-- A finished entry: the list goes back to its entries (scene A4) -->
        <button
          v-if="current.isEntry"
          type="button"
          class="fill-list__back"
          data-fill-list-back
          @click="current.mark(null)"
        >
          <span class="mdi mdi-arrow-left" />{{ t("blueprints.values.backToList") }}
        </button>
        <h2>{{ scopeName }}</h2>
        <button
          v-if="ingredient"
          type="button"
          class="fill-list__fits"
          :title="t('blueprints.fill.list.unmark')"
          data-fill-unmark
          @click="current.mark(null)"
        >
          {{ t("blueprints.fill.list.fits", { name: ingredient.name }) }}
          <span class="mdi mdi-close" />
        </button>
        <p v-else class="fill-list__hint">{{ t("blueprints.fill.list.pick") }}</p>
      </div>
    </div>

    <div v-if="ingredient" class="fill-list__body">
      <div class="fill-list__help">
        <span class="fill-list__expects">{{ t(selectorWordKey(ingredient)) }}</span>
        <p v-if="ingredient.description" :class="{ 'is-clamped': !isHelpOpen }">
          {{ ingredient.description }}
        </p>
        <button
          v-if="ingredient.description.length > LONG_HELP"
          type="button"
          class="fill-list__more"
          @click="isHelpOpen = !isHelpOpen"
        >
          {{ isHelpOpen ? t("blueprints.detail.less") : t("blueprints.detail.more") }}
        </button>
      </div>

      <!-- A choice: its options, the current one ticked -->
      <template v-if="ingredient.field === FIELD_KIND.select">
        <button
          v-for="option in selectOptions(ingredient)"
          :key="option.value"
          type="button"
          class="fill-list__row"
          :class="{ 'fill-list__row--on': chosenOption === option.value }"
          :data-fill-option="option.value"
          @click="current?.setValue(ingredient.key, option.value)"
        >
          <span class="fill-list__icon">
            <span
              class="mdi"
              :class="chosenOption === option.value ? 'mdi-check' : 'mdi-radiobox-blank'"
            />
          </span>
          <span class="fill-list__main">
            <span class="fill-list__name">{{ option.label }}</span>
            <span v-if="option.value === ingredient.default" class="fill-list__sub">
              {{ t("blueprints.fill.list.default") }}
            </span>
          </span>
        </button>
      </template>

      <!-- Things, or helpers for a value: what fits, where the navigation points -->
      <template v-else-if="candidates">
        <p v-if="helperUse" class="fill-list__say" data-fill-helper-hint>
          {{ t("blueprints.fill.list.helperHint") }}
        </p>
        <!-- Own steps: what a click does is said before the click (0.17.0, Fund 21) -->
        <p v-if="isSlot" class="fill-list__say" data-fill-slot>
          {{ t("blueprints.fill.list.slot", { name: ingredient.name }) }}
        </p>
        <input
          v-model="search"
          class="field-input fill-list__search"
          type="search"
          :placeholder="t('blueprints.fill.list.search')"
          :aria-label="t('blueprints.fill.list.search')"
        />
        <!-- Which filter the navigation sets, always (0.17-Fund 7); styled like the line of an open
             group that hides what cannot join it (EntryListHead). One run of text, so it wraps. -->
        <p class="fill-list__filter" role="status" data-fill-filter-line :data-scope="scope.kind">
          <template v-if="filterLabel">
            {{ filterLabel }}
            <span aria-hidden="true">·</span>
            <button
              class="fill-list__filter-show"
              type="button"
              data-fill-filter-everywhere
              @click="showEverywhere"
            >
              {{ t("blueprints.fill.list.showEverywhere") }}
            </button>
          </template>
          <template v-else>
            {{ t("blueprints.fill.list.notFiltered") }}
            <span aria-hidden="true">·</span>
            {{ t("blueprints.fill.list.narrowHint") }}
          </template>
        </p>
        <!-- "Je nachdem" (D1): where a helper goes in as a formula, rows of conditions go too -->
        <button
          v-if="isConditionalOffered && !search"
          type="button"
          class="fill-list__row"
          :class="{ 'fill-list__row--on': isConditional }"
          data-fill-conditional-row
          @click="conditionalStore.open(ingredient.key)"
        >
          <span class="fill-list__icon">
            <span class="mdi" :class="isConditional ? 'mdi-check' : 'mdi-call-split'" />
          </span>
          <span class="fill-list__main">
            <span class="fill-list__name">{{ t("blueprints.conditional.listRow") }}</span>
            <span class="fill-list__sub">{{
              t(`blueprints.conditional.example.${ingredient.field}`)
            }}</span>
          </span>
        </button>
        <!-- A long list in groups by area, the new entry's area first (0.17-Fund 5) -->
        <template v-if="hereGroups">
          <template v-for="group in hereGroups" :key="group.areaId ?? ''">
            <div class="fill-list__group" :data-fill-area-group="group.areaId ?? ''">
              {{ areaName(group.areaId) ?? t("blueprints.fill.list.noArea") }}
            </div>
            <FillListRow
              v-for="row in group.rows"
              :key="row.id"
              :row="row"
              :is-chosen="chosen.includes(row.id)"
              v-bind="selfOf(row.id)"
              :area-name="null"
              @toggle="toggle(row.id)"
            />
          </template>
        </template>
        <template v-else>
          <FillListRow
            v-for="row in shown(candidates.here)"
            :key="row.id"
            :row="row"
            :is-chosen="chosen.includes(row.id)"
            v-bind="selfOf(row.id)"
            :area-name="areaName(row.areaId)"
            @toggle="toggle(row.id)"
          />
        </template>
        <p v-if="candidates.here.length > LIMIT" class="fill-list__say">
          {{ t("blueprints.fill.list.more", { count: candidates.here.length - LIMIT }) }}
        </p>
        <div
          v-if="candidates.here.length === 0 && candidates.loose.length === 0"
          class="fill-list__say"
        >
          <span>{{
            candidates.fitCount > 0
              ? t("blueprints.fill.list.nothingHere")
              : search
                ? t("blueprints.fill.list.nothingFound")
                : t("blueprints.fill.list.nothingAtAll")
          }}</span>
          <button
            v-if="candidates.fitCount > 0 && scope.kind !== 'all'"
            type="button"
            class="btn"
            data-fill-everywhere
            @click="showEverywhere"
          >
            {{ t("blueprints.fill.list.everywhere", { count: candidates.fitCount }) }}
          </button>
        </div>

        <template v-if="candidates.loose.length > 0">
          <div class="fill-list__group">{{ t("blueprints.fill.list.loose") }}</div>
          <FillListRow
            v-for="row in shown(candidates.loose)"
            :key="row.id"
            :row="row"
            :is-chosen="chosen.includes(row.id)"
            v-bind="selfOf(row.id)"
            :area-name="null"
            @toggle="toggle(row.id)"
          />
        </template>

        <template v-if="candidates.others.length > 0">
          <template v-if="isOthersShown">
            <div class="fill-list__group">{{ t("blueprints.fill.list.others") }}</div>
            <FillListRow
              v-for="row in shown(candidates.others)"
              :key="row.id"
              :row="row"
              :is-chosen="chosen.includes(row.id)"
              v-bind="selfOf(row.id)"
              :area-name="areaName(row.areaId)"
              @toggle="toggle(row.id)"
            />
          </template>
          <button v-else type="button" class="fill-list__row" @click="isOthersShown = true">
            <span class="fill-list__icon"><span class="mdi mdi-dots-horizontal" /></span>
            <span class="fill-list__main">
              <span class="fill-list__name">{{ t("blueprints.fill.list.showOthers") }}</span>
            </span>
          </button>
        </template>
      </template>

      <!-- A value whose places take only a fixed one -->
      <p
        v-else-if="isTyped && HELPER_DOMAINS[ingredient.field]"
        class="fill-list__say"
        data-fill-fixed-only
      >
        {{ t("blueprints.fill.list.fixedOnly") }}
      </p>
      <!-- A value typed as YAML (0.17 point 6); the backend reads it -->
      <FillYamlField
        v-else-if="ingredient.field === FIELD_KIND.yaml"
        :ingredient="ingredient"
        :value="value"
      />
      <!-- Typed in the tile, or not possible here yet -->
      <p v-else class="fill-list__say">
        {{ isTyped ? t("blueprints.fill.list.typed") : t("blueprints.fill.list.notYet") }}
      </p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { useFlowDisplayOptions } from "@/composables/blueprints/useRecipeFlow";
import { FIELD_KIND } from "@/core/blueprints/blueprintFormat";
import { CATEGORY_FILTER } from "@/constants/entries";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useConditionalStore } from "@/stores/conditionalStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import {
  candidatesFor,
  groupByArea,
  helperCandidatesFor,
  LONG_FILL_LIST,
  scopeOf,
  slotSectionOf,
  stepCandidatesFor,
  type FillRow,
} from "@/utils/blueprints/fillCandidates";
import { canBeConditional, conditionalOf } from "@/utils/blueprints/conditionalValues";
import {
  isPickable,
  selectOptions,
  thingIds,
  withoutThing,
  withThing,
} from "@/utils/blueprints/fillValues";
import {
  HELPER_DOMAINS,
  helperIdOf,
  helperUseOf,
  helperValue,
} from "@/utils/blueprints/helperValues";
import { selectorWordKey } from "@/utils/blueprints/ingredientText";

import FillListRow from "./FillListRow.vue";
import FillYamlField from "./FillYamlField.vue";

/** Rows shown at once; the search narrows a long list. */
const LIMIT = 150;
const LONG_HELP = 160;
/** Fields typed right in their tile. */
const TYPED: ReadonlySet<string> = new Set([
  FIELD_KIND.number,
  FIELD_KIND.boolean,
  FIELD_KIND.text,
  FIELD_KIND.time,
  FIELD_KIND.duration,
  FIELD_KIND.formula,
]);

/**
 * The list column while filling in a blueprint (0.17 scene A3): what can go into the marked
 * ingredient. The navigation narrows it down and never changes where the new entry goes.
 */
const emit = defineEmits<{
  openNav: [];
  /** A click put something into the flow: on a phone the detail must come up to show it. */
  openDetail: [];
}>();

const { t } = useI18n();
const { catalog } = useFlowDisplayOptions();
const fillStore = useBlueprintFillStore();
const conditionalStore = useConditionalStore();
const lookups = useLookupsStore();
const studio = useStudioStore();
const search = ref("");
const isOthersShown = ref(false);
const isHelpOpen = ref(false);

const current = computed(() => fillStore.session);
const ingredient = computed(() => {
  const key = current.value?.marked;
  return key ? (current.value?.recipe.ingredients.find((item) => item.key === key) ?? null) : null;
});
const value = computed(() =>
  ingredient.value ? current.value?.values[ingredient.value.key] : undefined,
);
/** A place for own steps: the list offers what can become a step there (Fund 21). */
const slotSection = computed(() => (ingredient.value ? slotSectionOf(ingredient.value) : null));
const isSlot = computed(() => ingredient.value?.field === FIELD_KIND.slot && !!slotSection.value);
/**
 * The open entry itself in the list of a place for its own steps (A4): it would start itself, so
 * its row says "diese Automation" and why it cannot be taken (0.17.0, Fund 21).
 */
function selfOf(id: string): { selfWhy?: string; selfLabel?: string } {
  const own = current.value?.entityId;
  if (!isSlot.value || !own || own !== id) return {};
  const kind = own.startsWith("script.") ? "script" : "automation";
  return {
    selfWhy: t(`blueprints.fill.list.selfWhy.${kind}`),
    selfLabel: t(`blueprints.fill.list.self.${kind}`),
  };
}
const helperUse = computed(() =>
  current.value && ingredient.value && !isPickable(ingredient.value) && !isSlot.value
    ? helperUseOf({ recipe: current.value.recipe, ingredient: ingredient.value })
    : null,
);
const chosen = computed(() => {
  // Steps can repeat: nothing in a place's list is ticked
  if (isSlot.value) return [];
  if (!helperUse.value || !ingredient.value) return thingIds(value.value);
  const helperId = helperIdOf({ field: ingredient.value.field, value: value.value });
  return helperId ? [helperId] : [];
});
const isConditionalOffered = computed(() =>
  current.value && ingredient.value
    ? canBeConditional({ recipe: current.value.recipe, ingredient: ingredient.value })
    : false,
);
const isConditional = computed(() => conditionalOf(value.value) !== null);
const chosenOption = computed(() =>
  typeof value.value === "string" ? value.value : ingredient.value?.default,
);
const isTyped = computed(() => TYPED.has(ingredient.value?.field ?? ""));

// Another ingredient starts with an empty search and without what does not fit
watch(
  () => ingredient.value?.key,
  () => {
    search.value = "";
    isOthersShown.value = false;
    isHelpOpen.value = false;
  },
);

const scope = computed(() => scopeOf(studio.category));
const areaName = (areaId: string | null): string | null =>
  areaId ? (lookups.areas.find((area) => area.areaId === areaId)?.name ?? null) : null;

const scopeName = computed(() => {
  const current = scope.value;
  if (current.kind === "area") return areaName(current.areaId) ?? t("blueprints.fill.list.noArea");
  if (current.kind === "folder") {
    return current.path?.split("/").pop() ?? t("nav.uncategorized");
  }
  return t("nav.all");
});

const candidates = computed(() => {
  if (!ingredient.value) return null;
  if (isPickable(ingredient.value)) {
    return candidatesFor({
      ingredient: ingredient.value,
      entities: lookups.entities,
      devices: fillStore.devices,
      home: fillStore.home,
      scope: scope.value,
      search: search.value,
    });
  }
  if (isSlot.value && slotSection.value) {
    return stepCandidatesFor({
      section: slotSection.value,
      entities: lookups.entities,
      catalog: catalog.value,
      scope: scope.value,
      search: search.value,
    });
  }
  return helperUse.value
    ? helperCandidatesFor({
        domains: helperUse.value.domains,
        entities: lookups.entities,
        scope: scope.value,
        search: search.value,
      })
    : null;
});

const shown = (rows: FillRow[]): FillRow[] => rows.slice(0, LIMIT);

/**
 * The line under the search (0.17-Fund 7): "Gefiltert: Bereich „…“" or "Ordner „…“" while the
 * navigation narrows the list; null under "Alle", where the line says how to narrow (Fund 5).
 */
const filterLabel = computed(() => {
  const current = scope.value;
  if (current.kind === "area") {
    return t("blueprints.fill.list.filteredArea", { name: scopeName.value });
  }
  if (current.kind === "folder") {
    return t("blueprints.fill.list.filteredFolder", { name: scopeName.value });
  }
  return null;
});

/** "Überall zeigen": the navigation goes to "Alle"; the new entry's folder stays as it is. */
function showEverywhere(): void {
  studio.category = CATEGORY_FILTER.all;
}

/** 0.17-Fund 5: past about a dozen, the list groups by area. */
const isLong = computed(() => (candidates.value?.here.length ?? 0) > LONG_FILL_LIST);
/** Null while short, or when the navigation already points at one area. */
const hereGroups = computed(() => {
  const list = candidates.value;
  if (!list || !isLong.value || scope.value.kind === "area") return null;
  return groupByArea({
    rows: shown(list.here),
    firstAreaId: fillStore.fill?.areaId ?? null,
    nameOf: (areaId) => areaName(areaId) ?? areaId,
  });
});

/**
 * A click on a row of a place's list does what dropping it at the end of the place does (Fund 21).
 * The place sits in the flow of the detail column; on a phone that comes up first.
 */
async function appendStep(slotKey: string, entityId: string): Promise<void> {
  emit("openDetail");
  if (fillStore.appendToSlot(slotKey, entityId)) return;
  await nextTick();
  fillStore.appendToSlot(slotKey, entityId);
}

/** A click takes it, or gives it back when it is in already (a value then has its default). */
function toggle(id: string): void {
  const item = ingredient.value;
  if (!item) return;
  if (isSlot.value) {
    void appendStep(item.key, id);
    return;
  }
  const use = helperUse.value;
  if (use) {
    const next = chosen.value.includes(id)
      ? undefined
      : helperValue({ field: item.field, entityId: id, as: use.as });
    if (next !== null) current.value?.setValue(item.key, next);
    return;
  }
  const next = chosen.value.includes(id)
    ? withoutThing({ ingredient: item, value: value.value, id })
    : withThing({ ingredient: item, value: value.value, id });
  current.value?.setValue(item.key, next);
}
</script>

<style scoped>
.fill-list {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.fill-list__head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 14px 16px 12px;
  border-bottom: 1px solid var(--line);
}

.fill-list__titles {
  display: grid;
  justify-items: start;
  gap: 6px;
  min-width: 0;
}

.fill-list__head h2 {
  margin: 0;
  font: 700 22px/1.15 var(--font-display);
  letter-spacing: -0.015em;
}

.fill-list__fits {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 3px 8px;
  border: 1px solid var(--accent);
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--fg);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.fill-list__back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: -6px;
  padding: 2px 6px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}

.fill-list__back:hover {
  background: var(--hover);
  color: var(--fg);
}

.fill-list__hint {
  margin: 0;
  color: var(--muted);
  font-size: 12.5px;
}

.fill-list__nav-toggle {
  display: none;
}

.fill-list__body {
  display: grid;
  flex: 1;
  align-content: start;
  gap: 2px;
  overflow: auto;
  padding: 8px 10px 30px;
}

.fill-list__help {
  display: grid;
  gap: 4px;
  margin: 0 6px 8px;
  color: var(--muted);
  font-size: 12.5px;
}

.fill-list__help p {
  margin: 0;
  white-space: pre-line;
}

.fill-list__help p.is-clamped {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.fill-list__expects {
  color: var(--fg);
  font-weight: 600;
}

.fill-list__more {
  justify-self: start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  cursor: pointer;
}

.fill-list__search {
  margin: 0 0 6px;
}

/* Quiet like the line of an open group that hides what cannot join it (EntryListHead) */
.fill-list__filter {
  margin: 0 6px 6px;
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.5;
}

.fill-list__filter-show {
  padding: 1px 4px;
  border: 0;
  border-radius: 7px;
  background: none;
  color: var(--accent);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.fill-list__filter-show:hover {
  background: var(--sunken);
}

.fill-list__group {
  margin: 12px 6px 4px;
  color: var(--muted);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.fill-list__say {
  display: grid;
  justify-items: start;
  gap: 8px;
  margin: 8px 6px;
  color: var(--muted);
  font-size: 13px;
}

/* The same row as the blueprint list */
.fill-list__row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 7px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: none;
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.fill-list__row:hover {
  background: var(--hover);
}

.fill-list__row--on,
.fill-list__row--on:hover {
  border-color: var(--line-strong);
  background: var(--surface);
}

.fill-list__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 17px;
}

.fill-list__main {
  display: grid;
  min-width: 0;
}

.fill-list__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fill-list__sub {
  color: var(--muted);
  font-size: 12px;
}

@media (max-width: 820px) {
  .fill-list__nav-toggle {
    display: inline-grid;
  }
}
</style>
