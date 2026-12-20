<template>
  <section class="blueprint-values" data-blueprint-values>
    <p v-if="loadError" class="blueprint-values__state">
      {{ messages.textFor({ error: loadError, fallback: t("errors.loadFailed") }) }}
    </p>
    <p v-else-if="!saved || !read || read.status === 'loading'" class="blueprint-values__state">
      {{ t("blueprints.values.loading") }}
    </p>
    <p v-else-if="!recipe" class="blueprint-values__note blueprint-values__note--err">
      <span class="mdi mdi-alert-circle-outline" />
      <span>{{ t("blueprints.values.unreadable") }}</span>
    </p>

    <template v-else>
      <!-- Why it stands still, and values the blueprint no longer has (dummy version 74) -->
      <p
        v-if="standStill.length > 0"
        class="blueprint-values__note blueprint-values__note--err"
        data-values-still
      >
        <span class="mdi mdi-link-off" />
        <span>{{ t("blueprints.values.standStill", { names: standStill.join(", ") }) }}</span>
      </p>
      <!-- "Wert eintragen …" onto a version without a place that has own steps (0.17 point 6) -->
      <p
        v-if="lostSteps.length > 0"
        class="blueprint-values__note blueprint-values__note--warn"
        data-values-lost-steps
      >
        <span class="mdi mdi-alert-outline" />
        <span>{{
          t("blueprints.versions.target.lostStepsMove", {
            names: lostSteps.join(", "),
            number: filling?.number ?? 0,
          })
        }}</span>
      </p>
      <p v-if="gone.length > 0" class="blueprint-values__note" data-values-gone>
        <span class="mdi mdi-information-outline" />
        <span>
          {{ t("blueprints.values.gone", { names: gone.join(", ") }) }}
          <button type="button" class="text-link" @click="removeGone">
            {{ t("blueprints.values.removeGone") }}
          </button>
        </span>
      </p>

      <RecipeView
        v-model:marked="marked"
        :recipe="recipe"
        :flow-id="entry.entityId"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        :values="values"
        :home="fillStore.home"
        :tone-of="toneOf"
        :note-of="noteOf"
        :is-mine="isMine"
        :value-text="placeText"
        :is-open="isOpenPlace"
        :own-mode="ownMode"
        is-filling
        @set-value="setValue"
      >
        <template #value="{ ingredient }">
          <FillValue
            :ingredient="ingredient"
            :value="values[ingredient.key]"
            :names="names"
            can-reset
            @update="(value) => setValue(ingredient.key, value)"
          />
        </template>
      </RecipeView>
    </template>

    <Teleport defer to="#entry-detail-footer">
      <SaveFooter
        v-if="saved && (isDirty || filling)"
        :is-saving="isSaving || versions.isBusy"
        :save-label="filling ? t('blueprints.versions.fillSave') : t('blueprints.values.save')"
        :note="isRunning ? t('blueprints.versions.runningNote') : null"
        :is-incomplete="!required.isComplete.value"
        :open-labels="required.openLabels.value"
        data-values-save
        @save="save"
        @discard="discard"
      />
    </Teleport>
    <ConditionalDialog :is-technical-details-visible="isTechnicalDetailsVisible" />
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import SaveFooter from "@/components/common/SaveFooter.vue";
import { useRunningNote } from "@/composables/blueprints/useRunningNote";
import { useValueTiles } from "@/composables/blueprints/useValueTiles";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { buildForm, FIELD_STATE } from "@/core/blueprints/form/formModel";
import { formInputsOf } from "@/core/blueprints/form/prefill";
import { INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe/recipe";
import type { Raw } from "@/core/blueprints/import/tree";
import {
  fetchBlueprintValues,
  saveBlueprintValues,
  type BlueprintFlowValues,
} from "@/services/blueprintsService";
import { useBlueprintFillStore, type FillSession } from "@/stores/blueprintFillStore";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useLoadOrderStore } from "@/stores/loadOrderStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import { withoutEmptyValues } from "@/core/blueprints/import/selectors";
import { valuesFor } from "@/utils/blueprints/versionTargets";

import ConditionalDialog from "../conditional/ConditionalDialog.vue";
import FillValue from "./FillValue.vue";
import RecipeView from "../recipe/RecipeView.vue";

/**
 * The flow tab of an automation or script made from a blueprint (0.17 scene A4, dummy version 74):
 * the same tiles as filling in, with the stored values; no mode of its own. Changes wait as a draft
 * per entry (the list shows the dot) until "In HA speichern".
 */
const props = defineProps<{
  entry: Entry;
  isTechnicalDetailsVisible: boolean;
  /** Its own `mode` beside the blueprint (HA lets it win); the mode row shows it. */
  ownMode?: string | null;
}>();

const { t } = useI18n();
const fillStore = useBlueprintFillStore();
const blueprints = useBlueprintsStore();
const versions = useBlueprintVersionsStore();
const drafts = useDraftsStore();
const loadOrder = useLoadOrderStore();
const messages = useMessagesStore();
const toasts = useToastStore();

/** What HA has stored, with the blueprint it comes from. */
const stored = ref<BlueprintFlowValues | null>(null);
const loadError = ref<unknown>(null);
const marked = ref<string | null>(null);
const isSaving = ref(false);

const saved = computed(() => stored.value?.values ?? null);
/** "Wert eintragen …" (E3 c): the tiles of the newest version; saving moves it onto that one. */
const filling = computed(() => versions.fillingFor(props.entry.entityId));
const read = computed(() => blueprints.readOf(filling.value?.target ?? stored.value));
const recipe = computed(() =>
  read.value?.status === "ok" && read.value.view.checked.isOk
    ? read.value.view.checked.recipe
    : null,
);
const values = computed<Raw>(
  () => drafts.blueprintValues[props.entry.entityId]?.value ?? saved.value ?? {},
);
const isDirty = computed(() => props.entry.entityId in drafts.blueprintValues);

async function loadStored(entityId: string): Promise<void> {
  try {
    const answer = await loadOrder.load({ entityId, fetch: () => fetchBlueprintValues(entityId) });
    if (entityId !== props.entry.entityId) return;
    stored.value = answer;
    await blueprints.read({ domain: answer.domain, path: answer.path });
  } catch (error) {
    if (entityId === props.entry.entityId) loadError.value = error;
  }
}

watch(
  () => props.entry.entityId,
  async (entityId) => {
    stored.value = null;
    loadError.value = null;
    marked.value = null;
    void fillStore.loadDevices();
    await loadStored(entityId);
  },
  { immediate: true },
);

function setValue(key: string, value: unknown): void {
  if (!saved.value) return;
  const next = { ...values.value };
  if (value === undefined) delete next[key];
  else next[key] = value;
  drafts.keepBlueprintValues({ entityId: props.entry.entityId, saved: saved.value, value: next });
}

// The list column offers things for a marked thing of this entry, like while filling in
const session = reactive<FillSession>({
  get recipe() {
    // Handed to the list column only while the recipe is there
    return recipe.value as Recipe;
  },
  get values() {
    return values.value;
  },
  get marked() {
    return marked.value;
  },
  setValue,
  mark: (key) => (marked.value = key),
  isEntry: true,
  entityId: props.entry.entityId,
});
watch(recipe, (current) => fillStore.setEntrySession(current ? (session as FillSession) : null), {
  immediate: true,
});
onBeforeUnmount(() => fillStore.setEntrySession(null));

const form = computed(() =>
  recipe.value
    ? buildForm({
        inputs: formInputsOf(recipe.value.ingredients),
        sections: recipe.value.sections,
        values: values.value,
        home: fillStore.home,
      })
    : null,
);
const fieldOf = (key: string) => form.value?.fields.find((field) => field.key === key) ?? null;
// A marked ingredient that HA now hides (`visible`) is no longer marked, its list goes with it
watch(
  () => form.value?.hidden.includes(marked.value ?? ""),
  (isHidden) => {
    if (isHidden) marked.value = null;
  },
);
const ingredientOf = (key: string) =>
  recipe.value?.ingredients.find((item) => item.key === key) ?? null;

/** Required values the blueprint asks for and the entry lacks: HA does not run it then. */
const standStill = computed(() =>
  (form.value?.missing ?? []).map((key) => ingredientOf(key)?.name ?? key),
);
/** Values for inputs the blueprint no longer has: harmless, without effect. */
const gone = computed(() =>
  recipe.value ? Object.keys(values.value).filter((key) => !ingredientOf(key)) : [],
);

/**
 * "Wert eintragen …": own steps in places the newest version no longer has. Moving leaves them
 * behind (the state before stays a version of the automation), so the page says so first.
 */
const lostSteps = computed(() => {
  const before = blueprints.readOf(stored.value);
  if (!filling.value || before?.status !== "ok" || !before.view.checked.isOk) return [];
  const old = before.view.checked.recipe;
  return Object.keys(saved.value ?? {})
    .filter((key) => !ingredientOf(key))
    .map((key) => old.ingredients.find((item) => item.key === key))
    .filter((item) => item?.field === FIELD_KIND.slot)
    .map((item) => t("blueprints.own.quoted", { name: item?.name ?? "" }));
});

function removeGone(): void {
  if (!saved.value) return;
  const value = Object.fromEntries(
    Object.entries(values.value).filter(([key]) => ingredientOf(key) !== null),
  );
  drafts.keepBlueprintValues({ entityId: props.entry.entityId, saved: saved.value, value });
}

const required = useRequiredFields(() =>
  (recipe.value?.ingredients ?? [])
    .filter((item) => item.role === INGREDIENT_ROLE.required)
    .map((item) => ({
      key: item.key,
      label: item.name,
      isEmpty: fieldOf(item.key)?.state === FIELD_STATE.missing,
      focusTarget: () => ({ focus: () => (marked.value = item.key) }),
    }))
    .concat(
      // A value HA refuses (a duration it cannot read): saving waits until it is fixed
      (form.value?.blocked ?? []).map((key) => ({
        key: `blocked:${key}`,
        label: ingredientOf(key)?.name ?? key,
        isEmpty: true,
        focusTarget: () => ({ focus: () => (marked.value = key) }),
      })),
      // A YAML text still being read or refused (0.17 point 6): saving waits for it
      fillStore.yamlOpen.map((key) => ({
        key: `yaml:${key}`,
        label: t("blueprints.fill.yaml.open", { name: ingredientOf(key)?.name ?? key }),
        isEmpty: true,
        focusTarget: () => ({ focus: () => (marked.value = key) }),
      })),
    ),
);

// What the tiles say: wrong or missing, a problem or a helper's state, the value in a place
const { names, toneOf, noteOf, placeText, isMine, isOpenPlace } = useValueTiles({
  values,
  saved,
  fieldOf,
  ingredientOf,
});

// "Wert eintragen …": the newest version is read, the values it no longer has are left out, and
// the first missing tile is marked (dummy version 73)
watch(
  () => [filling.value, recipe.value, saved.value] as const,
  ([move, next, values]) => {
    if (!move || !next || !values || props.entry.entityId in drafts.blueprintValues) return;
    void blueprints.read(move.target);
    drafts.keepBlueprintValues({
      entityId: props.entry.entityId,
      saved: values,
      value: valuesFor(values, next),
    });
    const first = (form.value?.missing ?? [])[0];
    if (first) marked.value = first;
  },
  { immediate: true },
);
watch(filling, (move) => move && void blueprints.read(move.target), { immediate: true });

// Saving ends a run in progress: the save line says so while one runs (point 11)
const { isRunning } = useRunningNote({
  entityId: () => props.entry.entityId,
  isWanted: () => isDirty.value || filling.value !== null,
});

async function save(): Promise<void> {
  if (!required.check() || !stored.value) return;
  const entityId = props.entry.entityId;
  const wasStill = standStill.value.length > 0;
  const next = withoutEmptyValues({ values: values.value, inputs: recipe.value?.ingredients });
  // What is changed until HA answers stays a draft
  const sending = drafts.sendBlueprintValues(entityId);
  if (filling.value) {
    // Saving the values for the newest version is what moves it onto that one
    const send = () => versions.finishFilling(next);
    if (!(await loadOrder.save({ entityId, send }))) return sending.failed();
    sending.saved(next);
    if (entityId !== props.entry.entityId) return;
    stored.value = null;
    return loadStored(entityId);
  }
  isSaving.value = true;
  try {
    await loadOrder.save({ entityId, send: () => saveBlueprintValues({ entityId, values: next }) });
    sending.saved(next);
    // Another entry opened meanwhile keeps its own; one opened again loads what is saved
    if (entityId === props.entry.entityId && stored.value) stored.value.values = next;
    toasts.show({ text: wasStill ? t("blueprints.values.awake") : t("blueprints.values.saved") });
  } catch (error) {
    sending.failed();
    const text = messages.textFor({ error, fallback: t("errors.actionFailed") });
    toasts.show({ text, tone: "error" });
  } finally {
    isSaving.value = false;
  }
}

function discard(): void {
  drafts.dropBlueprintValues(props.entry.entityId);
  fillStore.forgetYamlTexts();
  required.reset();
  // Discarding ends "Wert eintragen …": it stays on its version
  if (filling.value) versions.stopFilling();
}
</script>

<style scoped>
.blueprint-values {
  container: blueprint-detail / inline-size;
  display: grid;
  gap: 12px;
}

.blueprint-values__state {
  margin: 0;
  color: var(--muted);
}

.blueprint-values__note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--muted);
  font-size: 13px;
  line-height: 1.45;
}

.blueprint-values__note--err {
  border-color: var(--err);
  color: var(--fg);
}

.blueprint-values__note--err .mdi {
  color: var(--err);
}

.blueprint-values__note--warn {
  border-color: var(--warn);
  color: var(--fg);
}

.blueprint-values__note--warn .mdi {
  color: var(--warn);
}
</style>
