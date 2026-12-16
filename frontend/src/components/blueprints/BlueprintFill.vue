<template>
  <section v-if="current" class="blueprint-fill" data-blueprint-fill>
    <header class="blueprint-fill__head">
      <button class="back-link blueprint-fill__crumb" type="button" data-fill-back @click="leave">
        <span class="mdi mdi-arrow-left" />{{ current.blueprintName }}
      </button>
      <div class="blueprint-fill__kicker">
        {{ t("blueprints.fill.kicker", { name: current.blueprintName }) }}
      </div>
      <h1>{{ title }}</h1>
    </header>

    <div class="blueprint-fill__scroll">
      <div class="blueprint-fill__body">
        <!-- Two cards, always one below the other (docs/ui/layout.md → "Edit fields"); the area
             also guides the suggestions -->
        <div class="blueprint-fill__head-cards">
          <FormSection :title="t('detail.identity')" data-fill-identity>
            <FormField v-slot="{ field }" :label="t('blueprints.fill.name')" is-required>
              <input
                ref="nameInput"
                v-bind="field"
                :value="current.name"
                class="field-input"
                :class="{ 'is-missing': required.isMarked('name') }"
                :aria-invalid="required.isMarked('name') || undefined"
                autocomplete="off"
                data-fill-name
                @input="fillStore.setName(($event.target as HTMLInputElement).value)"
              />
            </FormField>
            <FormField :label="t('detail.icon')" is-group>
              <IconField
                :model-value="current.icon"
                :fallback="ENTRY_KIND_ICON[current.target.domain]"
                :label="t('detail.icon')"
                @update:model-value="(icon) => fillStore.setIcon(icon)"
              />
            </FormField>
            <!-- Labels as in the entry's edit form: chips, "+ Label" opens the picker -->
            <FormField :label="t('detail.labels')" is-group>
              <div ref="labelField" class="blueprint-fill__labels">
                <LabelChip
                  v-for="label in pickedLabels"
                  :key="label.labelId"
                  :label="label"
                  is-removable
                  @remove="toggleLabel(label.labelId)"
                />
                <button
                  class="btn btn--small"
                  type="button"
                  :aria-expanded="isLabelPickerOpen"
                  data-fill-labels
                  @click="isLabelPickerOpen = !isLabelPickerOpen"
                >
                  <span class="mdi mdi-plus" />{{ t("labels.add") }}
                </button>
              </div>
              <LabelPicker
                v-if="isLabelPickerOpen && labelField"
                :field="labelField"
                :labels="lookups.labels"
                :checked-ids="current.labelIds"
                :counts="labelActions.counts.value"
                :is-busy="labelActions.isBusy.value"
                @toggle="toggleLabel"
                @create="createLabel"
                @update="(labelId, fields) => void labelActions.update({ labelId, fields })"
                @delete="deleteLabel"
                @close="isLabelPickerOpen = false"
              />
            </FormField>
          </FormSection>

          <FormSection :title="t('blueprints.fill.place')" data-fill-place>
            <FormField v-slot="{ id }" :label="t('blueprints.fill.folder')">
              <FolderPathField
                :id="id"
                :model-value="current.categoryPath"
                :folders="allPaths"
                :label="t('blueprints.fill.folder')"
                :placeholder="t('detail.categoryPlaceholder')"
                @update:model-value="(path) => fillStore.setCategoryPath(path)"
              />
            </FormField>
            <FormField v-slot="{ id }" :label="t('blueprints.fill.area')">
              <SelectField
                :id="id"
                :model-value="current.areaId ?? NONE"
                :options="areaOptions"
                data-fill-area
                @update:model-value="(value) => fillStore.setArea(value === NONE ? null : value)"
              />
            </FormField>
          </FormSection>

          <FormSection v-if="current.target.domain === 'automation'" is-rows>
            <SettingsRow
              :title="t('blueprints.fill.isOn')"
              :hint="current.isOn ? t('blueprints.fill.onNote') : t('blueprints.fill.offNote')"
            >
              <SwitchToggle
                :model-value="current.isOn"
                :label="t('blueprints.fill.isOn')"
                data-fill-on
                @update:model-value="(isOn) => fillStore.setIsOn(isOn)"
              />
            </SettingsRow>
          </FormSection>
        </div>

        <RecipeView
          :recipe="current.recipe"
          :flow-id="`fill:${current.target.domain}:${current.target.path}`"
          :is-technical-details-visible="isTechnicalDetailsVisible"
          :values="current.values"
          :home="fillStore.home"
          :marked="current.marked"
          :tone-of="toneOf"
          :note-of="noteOf"
          :value-text="placeText"
          :is-open="isOpenPlace"
          is-filling
          @update:marked="(key) => fillStore.mark(key)"
          @set-value="(key, value) => fillStore.setValue(key, value)"
        >
          <template #value="{ ingredient }">
            <FillValue
              :ingredient="ingredient"
              :value="current.values[ingredient.key]"
              :names="names"
              @update="(value) => fillStore.setValue(ingredient.key, value)"
            />
          </template>
        </RecipeView>
      </div>
    </div>

    <div class="blueprint-fill__footer">
      <NewerHaNote :min-version="current.recipe.minVersion" where="fill" />
      <SaveFooter
        :is-saving="fillStore.isCreating"
        :label="t('blueprints.fill.notInHa')"
        :note="footerNote"
        :save-label="t('blueprints.fill.create')"
        :saving-label="t('blueprints.fill.creating')"
        :discard-label="t('blueprints.fill.discard')"
        :is-incomplete="!required.isComplete.value"
        :open-labels="required.openLabels.value"
        @save="create"
        @discard="drop"
      />
    </div>

    <ConfirmDialog
      v-if="isLeaving"
      :title="t('blueprints.fill.leaveTitle')"
      :text="t('blueprints.fill.leaveText')"
      :confirm-label="t('blueprints.fill.discard')"
      :cancel-label="t('blueprints.fill.keep')"
      :is-busy="false"
      @cancel="isLeaving = false"
      @confirm="drop"
    />
    <ConditionalDialog :is-technical-details-visible="isTechnicalDetailsVisible" />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import FolderPathField from "@/components/common/FolderPathField.vue";
import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import SaveFooter from "@/components/common/SaveFooter.vue";
import SelectField from "@/components/common/SelectField.vue";
import SwitchToggle from "@/components/common/SwitchToggle.vue";
import IconField from "@/components/iconpicker/IconField.vue";
import LabelChip from "@/components/labels/LabelChip.vue";
import LabelPicker from "@/components/labels/LabelPicker.vue";
import SettingsRow from "@/components/settings/SettingsRow.vue";
import { useLabelActions } from "@/composables/actions/useLabelActions";
import { useFillNames } from "@/composables/blueprints/useFillNames";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { ENTRY_KIND_ICON } from "@/constants/entries";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { buildForm, FIELD_STATE, VALUE_PROBLEM } from "@/core/blueprints/form/formModel";
import { formInputsOf } from "@/core/blueprints/form/prefill";
import { INGREDIENT_ROLE } from "@/core/blueprints/recipe/recipe";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";
import { thingText } from "@/utils/blueprints/fillValues";
import { helperIdOf } from "@/utils/blueprints/helperValues";
import { isEmptyValue } from "@/core/blueprints/import/tree";
import { valueText } from "@/utils/blueprints/ingredientText";
import { suggestedText } from "@/utils/blueprints/suggestedText";
import type { Label } from "@/types/entry";
import { toggleItem } from "@/utils/list";
import ConditionalDialog from "./conditional/ConditionalDialog.vue";
import FillValue from "./fill/FillValue.vue";
import NewerHaNote from "./import/NewerHaNote.vue";
import RecipeView from "./recipe/RecipeView.vue";
import type { TileNote, TileTone } from "./recipe/RecipeTile.vue";

/** "Kein Bereich" in the area field (SelectField takes strings). */
const NONE = "";
const PROBLEM_CODES: ReadonlySet<string> = new Set(Object.values(VALUE_PROBLEM));

/**
 * A new automation or script from a blueprint (0.17 scene A3, dummy version 74): the cards
 * "Identität" and "Ort" and the switch "Gleich einschalten" on top (0.17-Fund 1), the tiles over the
 * full width, the flow below. A click on a tile marks it and the
 * list column shows what can go in; numbers, switches and texts are typed in the tile.
 */
defineProps<{
  allPaths: string[];
  isTechnicalDetailsVisible: boolean;
}>();

const emit = defineEmits<{
  /** It is in HA now; the page opens it. */
  created: [entityId: string];
  /** Dropped: back to the blueprint. */
  dropped: [];
}>();

const { t } = useI18n();
const fillStore = useBlueprintFillStore();
const blueprints = useBlueprintsStore();
const entriesStore = useEntriesStore();
const lookups = useLookupsStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const flowTexts = useFlowTexts();
const nameInput = useTemplateRef("nameInput");
const isLeaving = ref(false);

const current = computed(() => fillStore.fill);
/** The flow's name as typed so far, or "Ohne Namen". */
const title = computed(() => {
  const name = current.value?.name.trim() ?? "";
  return name === "" ? t("blueprints.fill.noName") : name;
});

const areaOptions = computed(() => [
  { value: NONE, label: t("blueprints.fill.noArea") },
  ...lookups.areas.map((area) => ({ value: area.areaId, label: area.name })),
]);

const names = useFillNames();

const form = computed(() =>
  current.value
    ? buildForm({
        inputs: formInputsOf(current.value.recipe.ingredients),
        sections: current.value.recipe.sections,
        values: current.value.values,
        home: fillStore.home,
      })
    : null,
);
const fieldOf = (key: string) => form.value?.fields.find((field) => field.key === key) ?? null;
// A marked ingredient that HA now hides (`visible`) is no longer marked, its list goes with it
watch(
  () => form.value?.hidden.includes(current.value?.marked ?? ""),
  (isHidden) => {
    if (isHidden) fillStore.mark(null);
  },
);
const ingredientOf = (key: string) =>
  current.value?.recipe.ingredients.find((item) => item.key === key) ?? null;

/** The name and every required ingredient: "*", "Noch offen: …", the cursor into the first. */
const required = useRequiredFields(() => [
  {
    key: "name",
    label: t("blueprints.fill.name"),
    isEmpty: (current.value?.name.trim() ?? "") === "",
    focusTarget: () => nameInput.value,
  },
  ...(current.value?.recipe.ingredients ?? [])
    .filter((item) => item.role === INGREDIENT_ROLE.required)
    .map((item) => ({
      key: item.key,
      label: item.name,
      isEmpty: fieldOf(item.key)?.state === FIELD_STATE.missing,
      focusTarget: () => ({ focus: () => focusIngredient(item.key) }),
    })),
  // A YAML text still being read or refused (0.17 point 6): creating waits for it
  ...fillStore.yamlOpen.map((key) => ({
    key: `yaml:${key}`,
    label: t("blueprints.fill.yaml.open", { name: ingredientOf(key)?.name ?? key }),
    isEmpty: true,
    focusTarget: () => ({ focus: () => focusIngredient(key) }),
  })),
]);

/** Marks the ingredient; its own input takes the cursor when it has one. */
function focusIngredient(key: string): void {
  fillStore.mark(key);
  void nextTick(() => {
    const input = document.querySelector<HTMLElement>(`[data-fill-input="${CSS.escape(key)}"]`);
    input?.focus();
  });
}

function toneOf(key: string): TileTone | null {
  if (fieldOf(key)?.state === FIELD_STATE.wrong) return "wrong";
  return required.isMarked(key) ? "missing" : null;
}

/** Under the value: why it may not fit, or that HomeAce suggested it. */
function noteOf(key: string): TileNote | null {
  const problem = fieldOf(key)?.problems[0];
  if (problem) {
    const code = PROBLEM_CODES.has(problem.code) ? problem.code : VALUE_PROBLEM.wrongType;
    return { text: t(`blueprints.fill.problems.${code}`), isWarning: true };
  }
  if (current.value?.suggested.includes(key)) {
    const areaId = current.value.areaId;
    return { text: suggestedText({ areaId, areas: lookups.areas, t }), isWarning: false };
  }
  return helperNote(key, current.value?.values[key]);
}

/** A place in the flow shows the value while filling in; none keeps the ingredient's name. */
function placeText(key: string): string | null {
  const ingredient = ingredientOf(key);
  const value = current.value?.values[key];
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

function isOpenPlace(key: string): boolean {
  return fieldOf(key)?.state === FIELD_STATE.missing;
}

/** HA takes values that do not fit; the footer says so before creating. */
const footerNote = computed(() => {
  const wrong = form.value?.wrong ?? [];
  if (wrong.length === 0) return undefined;
  const list = wrong.map((key) => ingredientOf(key)?.name ?? key).join(", ");
  return t("blueprints.fill.wrongNote", { names: list });
});

async function create(): Promise<void> {
  if (!required.check()) return;
  const name = current.value?.name.trim() ?? "";
  try {
    const created = await fillStore.create();
    if (!created) return;
    // It is in HA now: whatever reloading does, the form must not be sent twice
    await Promise.allSettled([entriesStore.load(), blueprints.load()]);
    toasts.show({ text: t("blueprints.fill.created", { name }) });
    if (!created.isPlaced) toasts.show({ text: t("blueprints.fill.notPlaced"), tone: "error" });
    if (created.isLeftOn) {
      toasts.show({ text: t("blueprints.fill.leftOn", { name }), tone: "error" });
    }
    emit("created", created.entityId);
    fillStore.drop();
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  }
}

// ---- labels: as in the entry's edit form ----------------------------------------------------

const labelActions = useLabelActions();
const labelField = useTemplateRef<HTMLElement>("labelField");
const isLabelPickerOpen = ref(false);

const pickedLabels = computed(() =>
  (current.value?.labelIds ?? []).map(
    (labelId) =>
      lookups.labels.find((label) => label.labelId === labelId) ?? {
        labelId,
        name: labelId,
        icon: null,
        color: null,
      },
  ),
);

function toggleLabel(labelId: string): void {
  const fill = current.value;
  if (fill) fill.labelIds = toggleItem({ items: fill.labelIds, item: labelId });
}

/** A new label is made in HA right away and ticked here; creating gives it to the new entry. */
async function createLabel(labelName: string): Promise<void> {
  const label = await labelActions.create(labelName);
  const fill = current.value;
  if (label && fill && !fill.labelIds.includes(label.labelId)) {
    fill.labelIds = [...fill.labelIds, label.labelId];
  }
}

function deleteLabel(label: Label): void {
  isLabelPickerOpen.value = false;
  void labelActions.startDelete(label);
}

/** "← <blueprint>": asks first when something was typed or picked. */
function leave(): void {
  if (fillStore.isDirty) isLeaving.value = true;
  else drop();
}

function drop(): void {
  isLeaving.value = false;
  fillStore.drop();
  emit("dropped");
}

onMounted(() => nameInput.value?.focus());
</script>

<style scoped>
/* Header on top, the content scrolls in between, the footer at the bottom (as "Neue Gruppe"). */
.blueprint-fill {
  container: blueprint-detail / inline-size;
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.blueprint-fill__head {
  flex: none;
  padding: 14px 28px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}

.blueprint-fill__crumb {
  margin: 0 0 6px;
}

.blueprint-fill__kicker {
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.blueprint-fill__head h1 {
  margin: 1px 0 0;
  font: 700 26px/1.15 var(--font-display);
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.blueprint-fill__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.blueprint-fill__body {
  display: grid;
  gap: 16px;
  padding: 18px 28px 60px;
}

.blueprint-fill__head-cards {
  display: grid;
  gap: 16px;
}

.blueprint-fill__labels {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.blueprint-fill__footer {
  flex: none;
}

/* "Braucht eine neuere Home Assistant." stands right above "In HA anlegen" (Fund 27) */
.blueprint-fill__footer > .newer-ha-note {
  margin: 10px 28px;
}

@media (max-width: 820px) {
  .blueprint-fill__footer > .newer-ha-note {
    margin-inline: 16px;
  }

  .blueprint-fill__head,
  .blueprint-fill__body {
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }
}
</style>
