<template>
  <div class="fill-yaml">
    <textarea
      :id="fieldId"
      v-model="text"
      class="field-input fill-yaml__text"
      :class="{ 'is-missing': state?.state === 'refused' }"
      :aria-label="ingredient.name"
      :aria-invalid="state?.state === 'refused' || undefined"
      :aria-describedby="noteId"
      :data-fill-input="ingredient.key"
      data-fill-yaml
      spellcheck="false"
      autocomplete="off"
      placeholder="YAML"
      @input="onInput"
    />
    <!-- Space kept for the note, so the field does not jump when it appears -->
    <p
      :id="noteId"
      class="fill-yaml__note"
      :class="{ 'fill-yaml__note--err': state?.state === 'refused' }"
      aria-live="polite"
      data-fill-yaml-note
    >
      {{ note }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";

import { GATE_PROBLEM, type GateProblem } from "@/core/blueprints/blueprintFormat";
import type { Ingredient } from "@/core/blueprints/recipe";
import { writeYaml } from "@/core/blueprints/yamlWriter";
import { checkYamlValue } from "@/services/blueprintsService";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { isEmptyValue } from "@/utils/blueprints/ingredientText";

/** Wait this long after the last key before the backend reads the text. */
const CHECK_DELAY_MS = 450;

/** Problems of a YAML value with a text of their own; the rest reads "unreadable". */
const PROBLEM_WORD: Partial<Record<GateProblem["code"], string>> = {
  [GATE_PROBLEM.unreadable]: "unreadable",
  [GATE_PROBLEM.tooManyAliases]: "unreadable",
  [GATE_PROBLEM.forbiddenTag]: "tag",
  [GATE_PROBLEM.duplicateKey]: "duplicateKey",
  [GATE_PROBLEM.tooLarge]: "tooLarge",
  [GATE_PROBLEM.limit]: "limit",
  [GATE_PROBLEM.wrongType]: "wrongType",
  [GATE_PROBLEM.timeout]: "timeout",
};

/**
 * A value typed as YAML (selector `object`, 0.17 point 6, dummy: in the list column). The browser
 * never reads the YAML itself: the backend reads it in its worker and answers with plain JSON, which
 * becomes the value. Saving checks it again.
 */
const props = defineProps<{
  ingredient: Ingredient;
  value: unknown;
}>();

const { t } = useI18n();
const fillStore = useBlueprintFillStore();
const fieldId = useId();
const noteId = useId();

const state = computed(() => fillStore.yamlTexts[props.ingredient.key] ?? null);
const text = ref(state.value?.text ?? textOf(props.value));
/** Tells late answers apart: only the newest counts. */
let asked = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function textOf(value: unknown): string {
  return isEmptyValue(value) ? "" : writeYaml(value);
}

// Another ingredient in the same field: its own text
watch(
  () => props.ingredient.key,
  () => {
    stop();
    text.value = state.value?.text ?? textOf(props.value);
  },
);

const note = computed(() => {
  const current = state.value;
  if (current?.state === "checking") return t("blueprints.fill.yaml.checking");
  if (current?.state === "refused") return current.problem ?? "";
  return t("blueprints.fill.yaml.hint");
});

function onInput(): void {
  const key = props.ingredient.key;
  fillStore.setYamlText(key, { text: text.value, state: "checking" });
  stop();
  timer = setTimeout(() => void check(key, text.value), CHECK_DELAY_MS);
}

async function check(key: string, typed: string): Promise<void> {
  const mine = ++asked;
  // The form or entry it was typed in, also when the field is gone by the time the answer comes
  const session = fillStore.session;
  if (typed.trim() === "") {
    fillStore.setYamlText(key, null);
    session?.setValue(key, undefined);
    return;
  }
  try {
    const answer = await checkYamlValue(typed);
    if (mine !== asked) return;
    if (answer.isOk) {
      fillStore.setYamlText(key, { text: typed, state: "ok" });
      session?.setValue(key, isEmptyValue(answer.value) ? undefined : answer.value);
      return;
    }
    fillStore.setYamlText(key, { text: typed, state: "refused", problem: problemText(answer) });
  } catch {
    if (mine !== asked) return;
    fillStore.setYamlText(key, {
      text: typed,
      state: "refused",
      problem: t("blueprints.fill.yaml.notNow"),
    });
  }
}

function problemText(answer: { problems: GateProblem[] }): string {
  const problem = answer.problems[0];
  const word = (problem && PROBLEM_WORD[problem.code]) ?? "unreadable";
  const what = t(`blueprints.fill.yaml.${word}`);
  const line = problem?.params?.line;
  return typeof line === "number" ? t("blueprints.fill.yaml.atLine", { line, what }) : what;
}

function stop(): void {
  if (timer) clearTimeout(timer);
  timer = null;
}

// Leaving with a text that was never read: it waits in the store and is read when shown again
onBeforeUnmount(() => {
  if (!timer) return;
  stop();
  void check(props.ingredient.key, text.value);
});
</script>

<style scoped>
.fill-yaml {
  display: grid;
  gap: 4px;
}

.fill-yaml__text {
  min-height: 180px;
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.5;
  resize: vertical;
  white-space: pre;
}

.fill-yaml__note {
  min-height: 1.5em;
  margin: 0;
  color: var(--muted);
  font-size: 12.5px;
}

.fill-yaml__note--err {
  color: var(--err);
}
</style>
