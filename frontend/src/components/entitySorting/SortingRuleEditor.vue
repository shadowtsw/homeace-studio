<template>
  <form ref="form" class="rule-editor" @submit.prevent="save">
    <div v-for="(condition, index) in conditions" :key="index" class="rule-editor__row">
      <span class="rule-editor__label" :class="{ 'field-label--required': index === 0 }">
        {{ index ? t("entitySorting.rules.and") : t("entitySorting.rules.when") }}
      </span>
      <SelectField
        :model-value="condition.type"
        :options="
          CONDITION_TYPES.map((type) => ({ value: type, label: texts.conditionType(type) }))
        "
        :aria-label="t('entitySorting.rules.when')"
        @update:model-value="(type) => setType({ index, type })"
      />
      <input
        v-if="condition.type === 'nameContains'"
        v-model="condition.value"
        class="field-input"
        :class="{ 'is-missing': required.isMarked('condition') }"
        data-condition-value
        :placeholder="t('entitySorting.rules.namePlaceholder')"
        :aria-label="texts.conditionType(condition.type)"
      />
      <SelectField
        v-else
        v-model="condition.value"
        :class="{ 'is-missing': required.isMarked('condition') }"
        data-condition-value
        :options="[
          { value: '', label: t('entitySorting.rules.choose') },
          ...valueOptions(condition.type),
        ]"
        :aria-label="texts.conditionType(condition.type)"
      />
      <button
        v-if="conditions.length > 1"
        class="icon-btn"
        type="button"
        :aria-label="t('entitySorting.rules.removeCondition')"
        @click="conditions.splice(index, 1)"
      >
        <span class="mdi mdi-close" />
      </button>
    </div>

    <div class="rule-editor__row">
      <button
        class="btn btn--sm"
        type="button"
        @click="conditions.push({ type: 'integration', value: '' })"
      >
        {{ t("entitySorting.rules.addCondition") }}
      </button>
    </div>

    <div class="rule-editor__row">
      <span class="rule-editor__label field-label--required">
        {{ t("entitySorting.rules.folder") }}
      </span>
      <FolderPathField
        ref="targetField"
        v-model="target"
        :class="{ 'is-missing': required.isMarked('folder') }"
        :folders="folderPaths"
        :label="t('entitySorting.rules.folder')"
        :placeholder="t('entitySorting.rules.targetPlaceholder', { example: areaToken })"
        appends-separator
      />
      <button
        class="btn btn--sm rule-editor__placeholder"
        type="button"
        @click="insert(words.area)"
      >
        {{ areaToken }}
      </button>
      <button
        class="btn btn--sm rule-editor__placeholder"
        type="button"
        @click="insert(words.floor)"
      >
        {{ floorToken }}
      </button>
    </div>

    <p class="rule-editor__preview">{{ preview }}</p>

    <div class="rule-editor__row rule-editor__buttons">
      <MissingNote :labels="required.openLabels.value" />
      <button class="btn" type="button" @click="emit('cancel')">
        {{ t("entitySorting.rules.cancel") }}
      </button>
      <button
        class="btn btn--primary"
        type="submit"
        :class="{ 'btn--dimmed': !isComplete }"
        :aria-disabled="!isComplete || undefined"
      >
        {{ t("entitySorting.rules.save") }}
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import FolderPathField from "@/components/common/FolderPathField.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import { useRequiredFields } from "@/composables/forms/useRequiredFields";
import SelectField from "@/components/common/SelectField.vue";
import { useSortingTexts } from "@/composables/texts/useSortingTexts";
import { useEntitySortingStore } from "@/stores/entitySortingStore";
import type { SortingCondition, SortingConditionType, SortingRule } from "@/types/entitySorting";
import { CONDITION_TYPES } from "@/utils/entitySorting/constants";
import { fromDisplayTarget } from "@/utils/entitySorting/placeholders";
import { conditionValues, type ConditionValue } from "@/utils/entitySorting/ruleIdeas";
import { rulePreview, ruleScope } from "@/utils/entitySorting/rules";

/** One rule being written: AND-ed conditions, a folder with placeholders, and a live preview. */
const props = defineProps<{
  rule: SortingRule | null;
}>();

const emit = defineEmits<{
  save: [rule: SortingRule];
  cancel: [];
}>();

const MAX_EXAMPLES = 3;

const { t } = useI18n();
const sorting = useEntitySortingStore();
const texts = useSortingTexts();
const words = computed(() => texts.placeholderWords());
/** "{Bereich}", "{Etage}": the placeholders as the user types them. */
const areaToken = computed(() => `{${words.value.area}}`);
const floorToken = computed(() => `{${words.value.floor}}`);
const targetField = useTemplateRef("targetField");
/** Existing folders, for the tree and the suggestions while typing. */
const folderPaths = computed(() => [...(sorting.computation?.folders ?? [])].sort());

// The rule as written so far
const conditions = ref<SortingCondition[]>(
  props.rule
    ? props.rule.conditions.map((condition) => ({ ...condition }))
    : [{ type: "label", value: "" }],
);
const target = ref(props.rule ? texts.target(props.rule.target) : "");
const draft = computed<SortingRule>(() => ({
  conditions: conditions.value.filter((condition) => (condition.value ?? "").trim()),
  target: fromDisplayTarget({ text: target.value, words: words.value }),
}));
const form = useTemplateRef("form");
/** A condition with a value and a folder: "*", and marked on a click while missing. */
const required = useRequiredFields(() => [
  {
    key: "condition",
    label: t("entitySorting.rules.condition"),
    isEmpty: draft.value.conditions.length === 0,
    focusTarget: () => form.value?.querySelector<HTMLElement>("[data-condition-value]"),
  },
  {
    key: "folder",
    label: t("entitySorting.rules.folder"),
    isEmpty: draft.value.target === "",
    focusTarget: () => targetField.value?.input,
  },
]);
const isComplete = computed(() => required.isComplete.value);

// What it would do, as one sentence
const scope = computed(() =>
  ruleScope({
    entities: sorting.home?.context.entities ?? [],
    isResortingSorted: sorting.options.isResortingSorted,
    includeHidden: sorting.options.includeHidden,
  }),
);

const preview = computed(() => {
  const home = sorting.home;
  if (!isComplete.value || !home) return t("entitySorting.rules.previewEmpty");

  const facts = rulePreview({
    rule: draft.value,
    rules: sorting.rules,
    scope: scope.value,
    home,
    isResortingSorted: sorting.options.isResortingSorted,
    maxExamples: MAX_EXAMPLES,
  });

  return texts.rulePreview(facts);
});

/** Values that occur in this home, so a rule is picked rather than typed. */
function valueOptions(type: SortingConditionType): ConditionValue[] {
  return sorting.home ? conditionValues({ type, home: sorting.home }) : [];
}

function setType({ index, type }: { index: number; type: SortingConditionType }): void {
  conditions.value[index] = { type, value: "" };
}

/** Like typing: replaces marked text, and the cursor ends up behind the placeholder. */
async function insert(word: string): Promise<void> {
  const input = targetField.value?.input;
  const start = input?.selectionStart ?? target.value.length;
  const end = input?.selectionEnd ?? start;
  const token = `{${word}}`;

  target.value = `${target.value.slice(0, start)}${token}${target.value.slice(end)}`;
  await nextTick();
  input?.focus();
  input?.setSelectionRange(start + token.length, start + token.length);
}

function save(): void {
  if (required.check()) emit("save", draft.value);
}
</script>

<style scoped>
.rule-editor {
  display: grid;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--accent);
  border-radius: 12px;
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.rule-editor__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.rule-editor__row > .field-input {
  flex: 1 1 160px;
  min-width: 0;
}

.rule-editor__label {
  min-width: 52px;
  font-size: var(--font-size-13);
  font-weight: 600;
}

.rule-editor__placeholder {
  font-family: var(--font-mono);
}

.rule-editor__preview {
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--muted);
  font-size: var(--font-size-13);
}

.rule-editor__buttons {
  justify-content: flex-end;
}
</style>
