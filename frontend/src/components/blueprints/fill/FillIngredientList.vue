<template>
  <div v-if="session" class="fill-ingredients" data-fill-ingredients>
    <CardNothingToFill v-if="form" :recipe="session.recipe" :form="form" />
    <template v-for="group in groups" :key="group.id">
      <div class="pick-group fill-ingredients__group" :data-fill-ingredient-group="group.id">
        {{ group.title }}
      </div>
      <button
        v-for="row in group.rows"
        :key="row.key"
        type="button"
        class="pick-row fill-ingredients__row"
        :data-fill-ingredient="row.key"
        :data-fill-ingredient-state="row.state"
        @click="pick(row.key)"
      >
        <span
          class="pick-icon fill-ingredients__icon"
          :class="{
            'fill-ingredients__icon--filled': row.state === 'filled',
            'fill-ingredients__icon--warn': row.isWarning,
          }"
        >
          <span class="mdi" :class="ICON[row.state]" />
        </span>
        <span class="pick-main">
          <span class="pick-clip" :title="row.name">{{ row.name }}</span>
          <span
            class="pick-clip pick-sub fill-ingredients__sub"
            :title="row.sub"
            :class="{ 'fill-ingredients__sub--warn': row.isWarning }"
            >{{ row.sub }}</span
          >
        </span>
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useMediaQuery } from "@vueuse/core";
import { computed, nextTick } from "vue";
import { useI18n } from "vue-i18n";

import CardNothingToFill from "@/components/blueprints/recipe/CardNothingToFill.vue";
import { useValueTiles } from "@/composables/blueprints/useValueTiles";
import { buildForm, FIELD_STATE } from "@/core/blueprints/form/formModel";
import { formInputsOf } from "@/core/blueprints/form/prefill";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useFillOutlineStore } from "@/stores/fillOutlineStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { isTypedIngredient } from "@/utils/blueprints/fillValues";
import { scrollToPlace } from "@/utils/scrollToPlace";
import { suggestedText } from "@/utils/blueprints/suggestedText";

/** How a row stands: a value still missing, one that does not fit, one set, or the default. */
type RowState = "missing" | "wrong" | "filled" | "default";
type Row = { key: string; name: string; state: RowState; sub: string; isWarning: boolean };

/** ○ still to fill in · ✓ set · a dash: it can stay as it is. */
const ICON: Record<RowState, string> = {
  missing: "mdi-circle-outline",
  wrong: "mdi-alert-outline",
  filled: "mdi-check",
  default: "mdi-minus",
};

/**
 * The list column while filling in and no ingredient is marked (Fund 41): the ingredients of the
 * blueprint as rows, in the groups and the order of the card, each saying where it stands. A click
 * does what a click on its tile does (marks it) and brings the tile into view when it is hidden.
 */
const { t } = useI18n();
const fillStore = useBlueprintFillStore();
const outline = useFillOutlineStore();
const lookups = useLookupsStore();
const session = computed(() => fillStore.session);
/** A touch screen: the cursor stays out of the tile, or the keyboard would jump up at once. */
const isTouch = useMediaQuery("(pointer: coarse)");

const form = computed(() =>
  session.value
    ? buildForm({
        inputs: formInputsOf(session.value.recipe.ingredients),
        sections: session.value.recipe.sections,
        values: session.value.values,
        home: fillStore.home,
      })
    : null,
);
const fieldOf = (key: string) => form.value?.fields.find((field) => field.key === key) ?? null;
const ingredientOf = (key: string) =>
  session.value?.recipe.ingredients.find((item) => item.key === key) ?? null;

// The same words as under the tiles: the value, or why it does not fit
const { placeText, noteOf } = useValueTiles({
  values: computed(() => session.value?.values ?? {}),
  saved: computed(() => null),
  fieldOf,
  ingredientOf,
});

/** What the tile says for a value HomeAce suggested; the list says it in the same words. */
function suggestionOf(key: string): string | null {
  const current = fillStore.fill;
  if (!current?.suggested.includes(key)) return null;
  return suggestedText({ areaId: current.areaId, areas: lookups.areas, t });
}

function rowOf(key: string): Row | null {
  const ingredient = ingredientOf(key);
  const field = fieldOf(key);
  if (!ingredient || !field) return null;
  const base = { key, name: ingredient.name };
  switch (field.state) {
    case FIELD_STATE.missing:
      // Grey like the tile; the warning colour comes with the first "In HA anlegen" (outlined)
      return {
        ...base,
        state: "missing",
        sub: t("blueprints.fill.missing"),
        isWarning: outline.keys.includes(key),
      };
    case FIELD_STATE.wrong:
      return {
        ...base,
        state: "wrong",
        sub: noteOf(key)?.text ?? placeText(key) ?? "",
        isWarning: true,
      };
    case FIELD_STATE.byDefault:
      return {
        ...base,
        state: "default",
        sub: t("blueprints.fill.list.canStay"),
        isWarning: false,
      };
    default:
      return {
        ...base,
        state: "filled",
        sub: [placeText(key), suggestionOf(key)].filter(Boolean).join(" · "),
        isWarning: false,
      };
  }
}

const groups = computed(() => {
  const model = form.value;
  if (!model) return [];
  const settings = model.settings.flatMap((section) => section.fields);
  return [
    { id: "need", title: t("blueprints.card.need"), keys: model.need },
    { id: "plug", title: t("blueprints.card.plug"), keys: model.plug },
    { id: "settings", title: t("blueprints.card.settings"), keys: settings },
  ]
    .map((group) => ({
      id: group.id,
      title: group.title,
      rows: group.keys.map(rowOf).filter((row): row is Row => row !== null),
    }))
    .filter((group) => group.rows.length > 0);
});

/**
 * Marks the ingredient like its tile, then brings the tile into view when it is hidden (the card
 * opens its section first). A value typed in the tile gets the cursor, as "Noch offen: …" does;
 * a touch screen gets none. Things and choices are picked in this list, so they only scroll.
 */
function pick(key: string): void {
  session.value?.mark(key);
  void nextTick(() => {
    const tile = document.querySelector(`[data-tile="${CSS.escape(key)}"]`);
    if (tile) scrollToPlace(tile, { isOnlyWhenHidden: true });
    const ingredient = ingredientOf(key);
    if (isTouch.value || !ingredient || !isTypedIngredient(ingredient)) return;
    // The scroll above brings the tile; the cursor must not jump the page a second time
    document
      .querySelector<HTMLElement>(`[data-fill-input="${CSS.escape(key)}"]`)
      ?.focus({ preventScroll: true });
  });
}
</script>

<style scoped>
.fill-ingredients {
  display: grid;
  gap: 2px;
}

.fill-ingredients__group:first-child {
  margin-top: 4px;
}

/* Set: the accent, like a ticked row of the candidates */
.fill-ingredients__icon--filled {
  background: var(--accent-soft);
  color: var(--accent);
}

/* Missing after "In HA anlegen", or not fitting: the colour of the tile's frame */
.fill-ingredients__icon--warn {
  color: var(--warn);
}

.fill-ingredients__sub--warn {
  color: var(--warn);
  font-weight: 600;
}
</style>
