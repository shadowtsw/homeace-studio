<template>
  <!-- A blank line, then the result; another, then what HA watches (owner 08.12.) -->
  <div class="formula-result" aria-live="polite" data-formula-result>
    <p class="formula-result__line" :data-formula-state="result.state">
      <span class="formula-result__key">{{ t("flow.formula.resultNow") }}</span>{{ " " }}
      <span :class="resultClass">{{ resultLine }}</span>
    </p>
    <p
      v-for="item in unknown"
      :key="item.id"
      class="formula-result__line formula-result__line--err"
      data-formula-unknown
    >
      <span class="mdi mdi-link-variant-off" />
      <span>
        {{ t("flow.formula.missing", { id: item.id }) }}
        <template v-if="item.suggestion && canReplace">
          {{ t("flow.formula.didYouMean", item.suggestion) }}
          <button
            type="button"
            class="formula-result__replace"
            data-formula-replace
            @click="emit('replace', item.id, item.suggestion.id)"
          >
            {{ t("flow.formula.replace") }}
          </button>
        </template>
      </span>
    </p>
    <p class="formula-result__line formula-result__watched" data-formula-watched>
      <span class="formula-result__key">{{ t("flow.formula.watched") }}</span>{{ " " }}
      <span>{{ watchedLine }}</span>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useFormulaResult } from "@/composables/templates/useFormulaResult";
import { TEMPLATE_MAX_LENGTH } from "@/core/sensors/templateCheck";
import { useLookupsStore } from "@/stores/lookupsStore";
import { closestEntityId, unknownEntityIdsIn } from "@/utils/templates/formulaPatterns";
import { resultText } from "@/utils/templates/resultText";

/** Typos named at once; more would push the rest out of the window. */
const MAX_UNKNOWN = 3;

/**
 * "Ergebnis jetzt" and "Beobachtet" of a formula (0.17 #7): HA computes it read only, after a pause
 * in typing. Entity IDs HA does not have are named, with the closest one it has; "Ersetzen" only
 * where the formula can be changed.
 */
const props = defineProps<{
  template: string;
  canReplace: boolean;
  /** In a blueprint: the ingredients the formula reads. Their values come with each automation. */
  inputs?: string[];
}>();

const emit = defineEmits<{ replace: [from: string, to: string] }>();

const { t, locale } = useI18n();
const lookups = useLookupsStore();

/** With an ingredient in it HA would only answer "undefined": nothing is asked then. */
const hasInputs = computed(() => (props.inputs ?? []).length > 0);
const { result } = useFormulaResult(computed(() => (hasInputs.value ? "" : props.template)));

/** IDs HA does not have, each with the closest one it has (at most three letters away). */
const unknown = computed(() => {
  const known = lookups.knownEntities;
  if (!known) return [];

  return unknownEntityIdsIn({ text: props.template, known })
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
  if (hasInputs.value) {
    const names = (props.inputs ?? []).map((name) => t("blueprints.own.quoted", { name }));
    return t("flow.formula.fromInputs", { names: names.join(", ") });
  }
  const current = result.value;
  switch (current.state) {
    case "empty":
      return t("flow.formula.emptyFormula");
    case "tooLong":
      return t("flow.formula.tooLong", {
        max: TEMPLATE_MAX_LENGTH.toLocaleString(locale.value),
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
  if (current.state === "error") return "formula-result__value formula-result__value--err";
  if (current.state === "done" && current.warning) {
    return "formula-result__value formula-result__value--warn";
  }
  if (current.state === "done") return "formula-result__value";
  return "formula-result__value formula-result__value--quiet";
});

const watchedLine = computed((): string => {
  const current = result.value;
  if (current.state !== "done") return "–";
  if (current.watchesAll) return t("flow.formula.allStates");
  if (current.entities.length === 0) return t("flow.formula.nothingWatched");

  return current.entities.map((id) => lookups.entityNames[id] ?? id).join(", ");
});

// The entity list, for the names and for telling typos
void lookups.loadEntities();
</script>

<style scoped>
/* A blank line between formula and result, and between result and "Beobachtet" (owner 08.12.) */
.formula-result {
  display: grid;
  flex: 1 1 auto;
  align-content: start;
  gap: 4px;
  /* The result itself stays readable, whatever else the window has to say */
  min-height: 36px;
  margin-top: 10px;
  padding: 8px 10px;
  overflow: auto;
  border-radius: 8px;
  background: var(--sunken);
  font-size: var(--font-size-13);
}

.formula-result__line {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  overflow-wrap: anywhere;
}

.formula-result__watched {
  margin-top: 1.2em;
}

.formula-result__key {
  flex: none;
  color: var(--muted);
}

.formula-result__value {
  font-weight: 700;
}

.formula-result__value--quiet {
  color: var(--muted);
  font-weight: 500;
}

.formula-result__value--err,
.formula-result__line--err {
  color: var(--err);
}

.formula-result__value--warn {
  color: var(--warn);
}

.formula-result__replace {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}
</style>
