<template>
  <div class="formula-editor" data-formula-editor>
    <!-- Choose a helper or entity, then put it at the cursor (owner 08.12.: one above the other) -->
    <div class="formula-editor__pick">
      <EntityPickButton
        :label="chosenName ?? t('flow.formula.pick')"
        :title="t('flow.formula.pickTitle')"
        icon="mdi-magnify"
        :selected="chosen ? [chosen.entityId] : []"
        :domains="[]"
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
      is-autofocus
      is-wrapping
      @update:model-value="(text: string) => emit('update:modelValue', text)"
    />

    <!-- A blank line, then the result; another, then what HA watches (owner 08.12.) -->
    <div :id="resultId" class="formula-editor__result" aria-live="polite" data-formula-result>
      <p class="formula-editor__line" :data-formula-state="result.state">
        <span class="formula-editor__key">{{ t("flow.formula.resultNow") }}</span>{{ " " }}
        <span :class="resultClass">{{ resultLine }}</span>
      </p>
      <p
        v-for="item in unknown"
        :key="item.id"
        class="formula-editor__line formula-editor__line--err"
        data-formula-unknown
      >
        <span class="mdi mdi-link-variant-off" />
        <span>
          {{ t("flow.formula.missing", { id: item.id }) }}
          <template v-if="item.suggestion">
            {{ t("flow.formula.didYouMean", item.suggestion) }}
            <button
              type="button"
              class="formula-editor__replace"
              data-formula-replace
              @click="replace(item.id, item.suggestion.id)"
            >
              {{ t("flow.formula.replace") }}
            </button>
          </template>
        </span>
      </p>
      <p class="formula-editor__line formula-editor__watched" data-formula-watched>
        <span class="formula-editor__key">{{ t("flow.formula.watched") }}</span>{{ " " }}
        <span>{{ watchedLine }}</span>
      </p>
    </div>

    <p class="formula-editor__hint">{{ t("flow.formula.hint") }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, toRef, useId, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import CodeEditor from "@/components/common/CodeEditor.vue";
import EntityPickButton from "@/components/common/EntityPickButton.vue";
import { CODE_LANGUAGE } from "@/components/common/codeEditor/codeLanguage";
import { useFormulaResult } from "@/composables/templates/useFormulaResult";
import { MAX_TEMPLATE_LENGTH } from "@/constants/templates";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import {
  closestEntityId,
  replaceEntityId,
  snippetFor,
  snippetKindOf,
  unknownEntityIdsIn,
} from "@/utils/templates/formulaPatterns";
import { resultText } from "@/utils/templates/resultText";

/** Lines of the editor: room for the result below without the window growing. */
const EDITOR_ROWS = 7;
/** Typos named at once; more would push the rest out of the window. */
const MAX_UNKNOWN = 3;

/**
 * The formula window (0.17 #7, owner 08.12.): the app's picker with "In Formel einfügen" on top, the
 * code editor (Jinja2) below, then "Ergebnis jetzt" and "Beobachtet", which HA computes read only.
 * The same window for formulas in flows and in template helpers. The formula is plain text here;
 * nothing is rewritten that the user did not touch.
 */
const props = defineProps<{
  modelValue: string;
  isTechnicalDetailsVisible: boolean;
}>();

const emit = defineEmits<{ "update:modelValue": [text: string] }>();

const { t, locale } = useI18n();
const lookups = useLookupsStore();
const resultId = useId();
const code = useTemplateRef<InstanceType<typeof CodeEditor>>("code");

const chosen = ref<EntityOption | null>(null);
const chosenName = computed(() => chosen.value?.name ?? null);

const { result } = useFormulaResult(toRef(props, "modelValue"));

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

/** IDs HA does not have, each with the closest one it has (at most three letters away). */
const unknown = computed(() => {
  const known = lookups.knownEntities;
  if (!known) return [];

  return unknownEntityIdsIn({ text: props.modelValue, known })
    .slice(0, MAX_UNKNOWN)
    .map((id) => {
      const closest = closestEntityId({ id, ids: known.ids });
      const suggestion = closest
        ? { id: closest, name: lookups.entityNames[closest] ?? closest }
        : null;
      return { id, suggestion };
    });
});

const resultLine = computed((): string => {
  const current = result.value;
  switch (current.state) {
    case "empty":
      return t("flow.formula.emptyFormula");
    case "tooLong":
      return t("flow.formula.tooLong", {
        max: MAX_TEMPLATE_LENGTH.toLocaleString(locale.value),
      });
    case "computing":
      return t("flow.formula.computing");
    case "error":
      return `${t("flow.formula.error")} ${current.message}`;
    case "notNow":
      return t("flow.formula.notNow");
    default:
      if (current.warning) return `${t("flow.formula.warning")} ${current.warning}`;
      return resultText({
        result: current.result,
        locale: locale.value,
        words: {
          yes: t("flow.formula.yes"),
          no: t("flow.formula.no"),
          empty: t("flow.formula.emptyResult"),
        },
      });
  }
});

const resultClass = computed(() => {
  const current = result.value;
  if (current.state === "error") return "formula-editor__value formula-editor__value--err";
  if (current.state === "done" && current.warning) {
    return "formula-editor__value formula-editor__value--warn";
  }
  if (current.state === "done") return "formula-editor__value";
  return "formula-editor__value formula-editor__value--quiet";
});

const watchedLine = computed((): string => {
  const current = result.value;
  if (current.state !== "done") return "–";
  if (current.watchesAll) return t("flow.formula.allStates");
  if (current.entities.length === 0) return t("flow.formula.nothingWatched");

  return current.entities.map((id) => lookups.entityNames[id] ?? id).join(", ");
});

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

/* A blank line between formula and result, and between result and "Beobachtet" (owner 08.12.) */
.formula-editor__result {
  display: grid;
  flex: 1 1 auto;
  align-content: start;
  gap: 4px;
  min-height: 0;
  margin-top: 10px;
  padding: 8px 10px;
  overflow: auto;
  border-radius: 8px;
  background: var(--sunken);
  font-size: 13px;
}

.formula-editor__line {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  overflow-wrap: anywhere;
}

.formula-editor__watched {
  margin-top: 1.2em;
}

.formula-editor__key {
  flex: none;
  color: var(--muted);
}

.formula-editor__value {
  font-weight: 700;
}

.formula-editor__value--quiet {
  color: var(--muted);
  font-weight: 500;
}

.formula-editor__value--err,
.formula-editor__line--err {
  color: var(--err);
}

.formula-editor__value--warn {
  color: var(--warn);
}

.formula-editor__replace {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}

.formula-editor__hint {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}
</style>
