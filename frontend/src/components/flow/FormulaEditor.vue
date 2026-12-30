<template>
  <div class="formula-editor" data-formula-editor>
    <!-- Choose a helper or entity, then put it at the cursor (owner 08.12.: one above the other) -->
    <div class="formula-editor__pick">
      <EntityPickButton
        :label="chosenName ?? t('flow.formula.pick')"
        :title="t('flow.formula.pickTitle')"
        icon="mdi-magnify"
        :selected="chosenIds"
        :domains="EVERY_DOMAIN"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        data-formula-pick
        @pick="choose"
      />
      <!-- Its state, or one of its attributes with the value right now (0.18, Fund 160) -->
      <div class="formula-editor__attribute">
        <SelectField
          v-model="attribute"
          :options="options"
          :disabled="!chosen"
          :aria-label="t('flow.labels.attribute')"
          data-formula-attribute
        />
      </div>
      <button
        type="button"
        class="btn"
        :disabled="!chosen"
        :title="t('flow.formula.insertHint')"
        data-formula-insert
        @click="insert"
      >
        <span class="mdi mdi-arrow-down" /> {{ t("flow.formula.insert") }}
      </button>
    </div>

    <CodeEditor
      ref="code"
      :model-value="modelValue"
      :language="CODE_LANGUAGE.jinja2"
      :label="t('flow.formula.editorLabel')"
      :described-by="resultId"
      :rows="EDITOR_ROWS"
      :is-autofocus="isAutofocus"
      is-wrapping
      @update:model-value="(text: string) => emit('update:modelValue', text)"
    />

    <FormulaResult
      :id="resultId"
      :template="modelValue"
      :inputs="unknownNow"
      can-replace
      @replace="replace"
    />

    <!-- One room for all three: the lines below stay where they are while the attributes load -->
    <div class="formula-editor__hints">
      <p class="formula-editor__hint" :class="{ 'is-hidden': isLoading || isFailed }">
        {{ t("flow.formula.hint") }}
      </p>
      <p
        v-if="isLoading"
        class="formula-editor__hint"
        role="status"
        data-formula-attributes-loading
      >
        {{ t("flow.formula.attribute.loading") }}
      </p>
      <p v-else-if="isFailed" class="formula-editor__hint" data-formula-attributes-failed>
        {{ t("flow.formula.attribute.failed") }}
      </p>
    </div>
    <FormulaNotes
      v-if="use?.variables || use?.isSent"
      :formula="modelValue"
      :inputs="inputs"
      :use="use"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import CodeEditor from "@/components/common/CodeEditor.vue";
import EntityPickButton from "@/components/common/EntityPickButton.vue";
import { CODE_LANGUAGE } from "@/components/common/codeEditor/codeLanguage";
import SelectField from "@/components/common/SelectField.vue";
import { STATE_CHOICE, useFormulaAttributes } from "@/composables/flow/useFormulaAttributes";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { FormulaUse } from "@/types/flowChips";
import { ingredientsRead } from "@/utils/blueprints/formulaInputs";
import { attributeSnippet } from "@/utils/templates/attributeFormulas";
import { replaceEntityId, snippetFor, snippetKindOf } from "@/utils/templates/formulaPatterns";

import FormulaNotes from "./FormulaNotes.vue";
import FormulaResult from "./FormulaResult.vue";

/** Lines of the editor: room for the result below without the window growing. */
const EDITOR_ROWS = 7;
/** No domain filter in the picker: a formula may read any entity. */
const EVERY_DOMAIN: string[] = [];

/**
 * The formula window (0.17 #7, owner 08.12.): the app's picker with "In Formel einfügen" on top,
 * between them what of the entity goes in (its state or an attribute, 0.18), the code editor (Jinja2) below, then "Ergebnis jetzt" and "Beobachtet", which HA computes read only.
 * The same window for formulas in flows and in template helpers. The formula is plain text here;
 * nothing is rewritten that the user did not touch.
 */
const props = defineProps<{
  modelValue: string;
  isTechnicalDetailsVisible: boolean;
  /** Takes the focus when it opens (the formula window); a settings tab leaves it alone. */
  isAutofocus?: boolean;
  /** Where the formula stands: what a blueprint's may read, what an action does with it (0.18). */
  use?: FormulaUse;
}>();

const emit = defineEmits<{ "update:modelValue": [text: string] }>();

const { t } = useI18n();
const lookups = useLookupsStore();
const resultId = useId();
const code = useTemplateRef<InstanceType<typeof CodeEditor>>("code");

const chosen = ref<EntityOption | null>(null);
const chosenName = computed(() => chosen.value?.name ?? null);
const chosenIds = computed(() => (chosen.value ? [chosen.value.entityId] : []));
const { attribute, options, isLoading, isFailed } = useFormulaAttributes(chosen);

/** The ingredients the formula reads right now, by name. */
const inputs = computed(() => {
  const variables = props.use?.variables?.names;
  return variables ? ingredientsRead({ text: props.modelValue, variables }) : [];
});

/** What the result waits for: those ingredients, or the names only a run of the blueprint knows. */
const unknownNow = computed(() => {
  const variables = props.use?.runNames;
  return variables ? ingredientsRead({ text: props.modelValue, variables }) : inputs.value;
});

function choose(entityId: string): void {
  chosen.value = lookups.entities.find((entity) => entity.entityId === entityId) ?? null;
}

function insert(): void {
  const entity = chosen.value;
  if (!entity) return;

  const { entityId } = entity;
  const isEmpty = props.modelValue.trim() === "";
  const isNumberOnly = props.use?.isNumberOnly ?? false;
  const snippet =
    attribute.value === STATE_CHOICE
      ? snippetFor({ entityId, kind: snippetKindOf(entity), isEmpty })
      : attributeSnippet({ entityId, attribute: attribute.value, isNumberOnly, isEmpty });
  // An empty formula is the snippet itself; otherwise it goes where the cursor is
  if (isEmpty) emit("update:modelValue", snippet);
  else code.value?.insertAtCursor(snippet);
}

function replace(from: string, to: string): void {
  emit("update:modelValue", replaceEntityId({ text: props.modelValue, from, to }));
}

// The entity list, for the picker and for telling typos
void lookups.loadEntities();
</script>

<style scoped>
.formula-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}

/* Fixed columns: choosing an entity moves nothing, a long name is cut (review 328) */
.formula-editor__pick {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 120px auto;
  gap: 6px;
}

/* No flex box: only plain text gets the three dots */
.formula-editor__pick :deep(.entity-pick > .btn) {
  display: block;
  width: 100%;
  padding: 0 10px;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
}

.formula-editor__pick :deep(.entity-pick > .btn > .mdi) {
  margin-right: 6px;
}

/* A phone: the entity above, its state or attribute and the button below */
@media (max-width: 560px) {
  .formula-editor__pick {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .formula-editor__pick > :first-child {
    grid-column: 1 / -1;
  }
}

.formula-editor__attribute {
  min-width: 0;
}

/* Wide enough for a name and its value, and inside the window: the field stands at its right */
.formula-editor__attribute :deep(.select-field__list) {
  right: 0;
  left: auto;
  width: 290px;
}

.formula-editor__hints {
  display: grid;
}

.formula-editor__hints > * {
  grid-area: 1 / 1;
}

.formula-editor__hint.is-hidden {
  visibility: hidden;
}

.formula-editor__hint {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12);
}
</style>
