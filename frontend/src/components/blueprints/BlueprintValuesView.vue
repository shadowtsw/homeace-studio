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
          <button type="button" class="blueprint-values__link" @click="removeGone">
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
        v-if="isDirty || filling"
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
import { useIntervalFn } from "@vueuse/core";
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import SaveFooter from "@/components/common/SaveFooter.vue";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { FIELD_KIND } from "@/core/blueprints/blueprintFormat";
import { buildForm, FIELD_STATE, VALUE_PROBLEM } from "@/core/blueprints/formModel";
import { formInputsOf } from "@/core/blueprints/prefill";
import { INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe";
import type { Raw } from "@/core/blueprints/tree";
import {
  fetchBlueprintValues,
  fetchRunning,
  saveBlueprintValues,
  type BlueprintFlowValues,
} from "@/services/blueprintsService";
import { useBlueprintFillStore, type FillSession } from "@/stores/blueprintFillStore";
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import { givenValues, thingText } from "@/utils/blueprints/fillValues";
import { helperIdOf } from "@/utils/blueprints/helperValues";
import { isEmptyValue, valueText } from "@/utils/blueprints/ingredientText";
import { valuesFor } from "@/utils/blueprints/versionTargets";

import ConditionalDialog from "./ConditionalDialog.vue";
import FillValue from "./FillValue.vue";
import RecipeView from "./RecipeView.vue";
import type { TileNote, TileTone } from "./RecipeTile.vue";

const PROBLEM_CODES: ReadonlySet<string> = new Set(Object.values(VALUE_PROBLEM));
/** How often the save line asks whether a run is in progress, while there is something to save. */
const RUNNING_POLL_MS = 5000;

/**
 * The flow tab of an automation or script made from a blueprint (0.17 scene A4, dummy version 74):
 * the same tiles as filling in, with the stored values; no mode of its own. Changes wait as a draft
 * per entry (the list shows the dot) until "In HA speichern".
 */
const props = defineProps<{
  entry: Entry;
  isTechnicalDetailsVisible: boolean;
}>();

const { t } = useI18n();
const fillStore = useBlueprintFillStore();
const blueprints = useBlueprintsStore();
const versions = useBlueprintVersionsStore();
const drafts = useDraftsStore();
const lookups = useLookupsStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const flowTexts = useFlowTexts();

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
    const answer = await fetchBlueprintValues(entityId);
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
});
watch(recipe, (current) => fillStore.setEntrySession(current ? (session as FillSession) : null), {
  immediate: true,
});
onBeforeUnmount(() => fillStore.setEntrySession(null));

const names = computed<Record<string, string>>(() => ({
  ...Object.fromEntries(lookups.areas.map((area) => [area.areaId, area.name])),
  ...Object.fromEntries(fillStore.devices.map((device) => [device.deviceId, device.name])),
  ...lookups.entityNames,
}));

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
  const next = Object.fromEntries(
    Object.entries(values.value).filter(([key]) => ingredientOf(key) !== null),
  );
  if (saved.value) {
    drafts.keepBlueprintValues({ entityId: props.entry.entityId, saved: saved.value, value: next });
  }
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
      // A YAML text still being read or refused (0.17 point 6): saving waits for it
      fillStore.yamlOpen.map((key) => ({
        key: `yaml:${key}`,
        label: t("blueprints.fill.yaml.open", { name: ingredientOf(key)?.name ?? key }),
        isEmpty: true,
        focusTarget: () => ({ focus: () => (marked.value = key) }),
      })),
    ),
);

function toneOf(key: string): TileTone | null {
  if (fieldOf(key)?.state === FIELD_STATE.wrong) return "wrong";
  return fieldOf(key)?.state === FIELD_STATE.missing ? "missing" : null;
}

function noteOf(key: string): TileNote | null {
  const problem = fieldOf(key)?.problems[0];
  if (!problem) return helperNote(key, values.value[key]);
  const code = PROBLEM_CODES.has(problem.code) ? problem.code : VALUE_PROBLEM.wrongType;
  return { text: t(`blueprints.fill.problems.${code}`), isWarning: true };
}

function placeText(key: string): string | null {
  const ingredient = ingredientOf(key);
  const value = values.value[key];
  if (!ingredient || isEmptyValue(value)) return null;
  if (ingredient.field === FIELD_KIND.thing) {
    const more = (count: number) => t("blueprints.fill.more", { count });
    return thingText({ value, names: names.value, more }) || null;
  }
  return (
    valueText({
      ingredient,
      value,
      entityNames: names.value,
      texts: flowTexts.value,
      fromHelper: (name) => t("blueprints.fill.fromHelper", { name }),
      fromConditional: (count) => t("blueprints.conditional.cases", { count }),
      ownSteps: (count) => t("blueprints.fill.ownSteps", { count }, count),
      yamlLines: (count) => t("blueprints.fill.yamlLines", { count }, count),
    }) || null
  );
}

/** A helper in place of the value: what it holds right now ("aus dem Helfer, gerade 21 °C"). */
function helperNote(key: string, value: unknown): TileNote | null {
  const ingredient = ingredientOf(key);
  const helperId = ingredient ? helperIdOf({ field: ingredient.field, value }) : null;
  const entity = helperId ? lookups.entities.find((item) => item.entityId === helperId) : null;
  if (!entity) return null;
  const state = entity.unit ? `${entity.state} ${entity.unit}` : entity.state;
  return { text: t("blueprints.fill.helperNow", { state }), isWarning: false };
}

/** "Nur meine": stored in the entry (even if equal to the default), changed now, or to look at. */
function isMine(key: string): boolean {
  const state = fieldOf(key)?.state;
  return (
    Object.hasOwn(saved.value ?? {}, key) ||
    Object.hasOwn(values.value, key) ||
    state === FIELD_STATE.wrong ||
    state === FIELD_STATE.missing
  );
}

function isOpenPlace(key: string): boolean {
  return fieldOf(key)?.state === FIELD_STATE.missing;
}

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
watch(
  filling,
  (move) => {
    if (move) void blueprints.read(move.target);
  },
  { immediate: true },
);

// Point 11 of the rest package: saving ends a run in progress, so the save line says so while
// one runs; asked again every few seconds while there is something to save
const isRunning = ref(false);
useIntervalFn(
  async () => {
    if (!isDirty.value && !filling.value) {
      isRunning.value = false;
      return;
    }
    const entityId = props.entry.entityId;
    const running = await fetchRunning([entityId]).catch((): string[] => []);
    if (entityId === props.entry.entityId) isRunning.value = running.includes(entityId);
  },
  RUNNING_POLL_MS,
  { immediateCallback: true },
);

async function save(): Promise<void> {
  if (!required.check() || !stored.value) return;
  const entityId = props.entry.entityId;
  const wasStill = standStill.value.length > 0;
  const next = givenValues(values.value);
  if (filling.value) {
    // Saving the values for the newest version is what moves it onto that one
    const isMoved = await versions.finishFilling(next);
    if (isMoved) {
      drafts.dropBlueprintValues(entityId);
      stored.value = null;
      await loadStored(entityId);
    }
    return;
  }
  isSaving.value = true;
  try {
    await saveBlueprintValues({ entityId, values: next });
    stored.value = { ...stored.value, values: next };
    drafts.dropBlueprintValues(entityId);
    toasts.show({ text: wasStill ? t("blueprints.values.awake") : t("blueprints.values.saved") });
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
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

.blueprint-values__link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  cursor: pointer;
}
</style>
