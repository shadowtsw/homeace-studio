<template>
  <div v-if="session" class="fill-ingredients" data-fill-ingredients>
    <template v-for="group in groups" :key="group.id">
      <div class="fill-ingredients__group" :data-fill-ingredient-group="group.id">
        {{ group.title }}
      </div>
      <button
        v-for="row in group.rows"
        :key="row.key"
        type="button"
        class="fill-ingredients__row"
        :data-fill-ingredient="row.key"
        :data-fill-ingredient-state="row.state"
        @click="session.mark(row.key)"
      >
        <span class="fill-ingredients__icon" :class="`fill-ingredients__icon--${row.state}`">
          <span class="mdi" :class="ICON[row.state]" />
        </span>
        <span class="fill-ingredients__main">
          <span class="fill-ingredients__name" :title="row.name">{{ row.name }}</span>
          <span
            class="fill-ingredients__sub"
            :class="{
              'fill-ingredients__sub--warn': row.state === 'missing' || row.state === 'wrong',
            }"
            >{{ row.sub }}</span
          >
        </span>
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useValueTiles } from "@/composables/blueprints/useValueTiles";
import { buildForm, FIELD_STATE } from "@/core/blueprints/form/formModel";
import { formInputsOf } from "@/core/blueprints/form/prefill";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";

/** How a row stands: a value still missing, one that does not fit, one set, or the default. */
type RowState = "missing" | "wrong" | "filled" | "default";
type Row = { key: string; name: string; state: RowState; sub: string };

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
 * marks it, like a click on its tile.
 */
const { t } = useI18n();
const fillStore = useBlueprintFillStore();
const session = computed(() => fillStore.session);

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

function rowOf(key: string): Row | null {
  const ingredient = ingredientOf(key);
  const field = fieldOf(key);
  if (!ingredient || !field) return null;
  const base = { key, name: ingredient.name };
  switch (field.state) {
    case FIELD_STATE.missing:
      return { ...base, state: "missing", sub: t("blueprints.fill.missing") };
    case FIELD_STATE.wrong:
      return { ...base, state: "wrong", sub: noteOf(key)?.text ?? placeText(key) ?? "" };
    case FIELD_STATE.byDefault:
      return { ...base, state: "default", sub: t("blueprints.fill.list.canStay") };
    default:
      return { ...base, state: "filled", sub: placeText(key) ?? "" };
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
</script>

<style scoped>
.fill-ingredients {
  display: grid;
  gap: 2px;
}

.fill-ingredients__group {
  margin: 12px 6px 4px;
  color: var(--muted);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.fill-ingredients__group:first-child {
  margin-top: 4px;
}

/* The same row as the rows of the candidates (FillListRow) */
.fill-ingredients__row {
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

.fill-ingredients__row:hover {
  background: var(--hover);
}

.fill-ingredients__icon {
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

.fill-ingredients__icon--filled {
  background: var(--accent-soft);
  color: var(--accent);
}

.fill-ingredients__icon--missing,
.fill-ingredients__icon--wrong {
  color: var(--warn);
}

.fill-ingredients__main {
  display: grid;
  min-width: 0;
}

.fill-ingredients__name,
.fill-ingredients__sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fill-ingredients__sub {
  color: var(--muted);
  font-size: 12px;
}

/* A missing value: the colour and the word of the tile's frame ("fehlt noch") */
.fill-ingredients__sub--warn {
  color: var(--warn);
  font-weight: 600;
}
</style>
