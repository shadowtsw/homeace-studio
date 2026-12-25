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
      :inputs="inputs"
      can-replace
      @replace="replace"
    />

    <p class="formula-editor__hint">{{ t("flow.formula.hint") }}</p>
    <!-- A blueprint's notes, in one room kept while typing, so the window never grows: a trigger
         reads it, only a fixed value then (0.17.3, Fund 84); a thing of this home stands fixed in
         it, every automation reads exactly that one (Fund 95). Both fit, longer ones scroll -->
    <div
      v-if="variables"
      class="formula-editor__notes"
      :class="{ 'formula-editor__notes--early': variables.isEarly }"
      data-formula-notes
    >
      <p
        v-if="variables.isEarly"
        class="formula-editor__hint"
        :class="{ 'is-hidden': fixedOnly.length === 0 }"
        data-formula-fixed-only
      >
        {{ fixedOnlyText }}
      </p>
      <p class="formula-editor__hint" data-formula-fixed-thing>{{ fixedThingText }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import CodeEditor from "@/components/common/CodeEditor.vue";
import EntityPickButton from "@/components/common/EntityPickButton.vue";
import { CODE_LANGUAGE } from "@/components/common/codeEditor/codeLanguage";
import { SHARED_ENTITIES } from "@/core/entityId";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import type { FormulaVariables } from "@/types/flowChips";
import { ingredientsRead } from "@/utils/blueprints/formulaInputs";
import {
  entityIdsIn,
  replaceEntityId,
  snippetFor,
  snippetKindOf,
} from "@/utils/templates/formulaPatterns";

import FormulaResult from "./FormulaResult.vue";

/** Lines of the editor: room for the result below without the window growing. */
const EDITOR_ROWS = 7;
/** No domain filter in the picker: a formula may read any entity. */
const EVERY_DOMAIN: string[] = [];

/**
 * The formula window (0.17 #7, owner 08.12.): the app's picker with "In Formel einfügen" on top, the
 * code editor (Jinja2) below, then "Ergebnis jetzt" and "Beobachtet", which HA computes read only.
 * The same window for formulas in flows and in template helpers. The formula is plain text here;
 * nothing is rewritten that the user did not touch.
 */
const props = defineProps<{
  modelValue: string;
  isTechnicalDetailsVisible: boolean;
  /** Takes the focus when it opens (the formula window); a settings tab leaves it alone. */
  isAutofocus?: boolean;
  /** In a blueprint: the variables its formulas may read, with the ingredient's name. */
  variables?: FormulaVariables;
}>();

const emit = defineEmits<{ "update:modelValue": [text: string] }>();

const { t } = useI18n();
const lookups = useLookupsStore();
const resultId = useId();
const code = useTemplateRef<InstanceType<typeof CodeEditor>>("code");

const chosen = ref<EntityOption | null>(null);
const chosenName = computed(() => chosen.value?.name ?? null);
const chosenIds = computed(() => (chosen.value ? [chosen.value.entityId] : []));

/** The ingredients the formula reads right now, by name. */
const inputs = computed(() => {
  const variables = props.variables?.names;
  return variables ? ingredientsRead({ text: props.modelValue, variables }) : [];
});
/** Those a trigger reads: they take no helper then, only a fixed value. */
const fixedOnly = computed(() => (props.variables?.isEarly ? inputs.value : []));
const fixedOnlyText = computed(() => {
  const names = fixedOnly.value.map((name) => t("blueprints.own.quoted", { name })).join(", ");
  return t("flow.formula.fixedOnly", { names }, Math.max(fixedOnly.value.length, 1));
});

/**
 * Entities of this home the formula names, in a blueprint: every automation from it reads exactly
 * those, and where it is shared they do not exist (Fund 95). `sun.sun` and `zone.home` every home has.
 */
const fixedThingText = computed(() => {
  if (!props.variables) return "";
  const names = new Map(lookups.entities.map((entity) => [entity.entityId, entity.name]));
  const fixed = entityIdsIn(props.modelValue).filter(
    (id) => names.has(id) && !SHARED_ENTITIES.has(id),
  );
  if (fixed.length === 0) return "";
  const quoted = fixed.map((id) => t("blueprints.own.quoted", { name: names.get(id) ?? id }));
  return t("flow.formula.fixedThing", { names: quoted.join(", ") }, fixed.length);
});

function choose(entityId: string): void {
  chosen.value = lookups.entities.find((entity) => entity.entityId === entityId) ?? null;
}

function insert(): void {
  const entity = chosen.value;
  if (!entity) return;

  const isEmpty = props.modelValue.trim() === "";
  const snippet = snippetFor({ entityId: entity.entityId, kind: snippetKindOf(entity), isEmpty });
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

.formula-editor__pick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.formula-editor__pick :deep(.btn) {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.formula-editor__hint {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12);
}

/* Three lines from the start (five where a trigger reads it: both sentences), longer ones scroll:
   the window keeps its size while typing */
.formula-editor__notes {
  display: flex;
  flex-direction: column;
  gap: 2px;
  height: calc(3 * 1.4em);
  overflow: auto;
  font-size: var(--font-size-12);
  line-height: 1.4;
}

.formula-editor__notes--early {
  height: calc(5 * 1.4em);
}

/* The room is kept by the notes: an empty line takes none of it */
.formula-editor__notes .is-hidden,
.formula-editor__notes .formula-editor__hint:empty {
  display: none;
}
</style>
