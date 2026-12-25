<template>
  <DialogFrame
    v-if="draft && ingredient"
    :title="t('blueprints.conditional.title', { name: ingredient.name })"
    is-wide
    is-fixed-height
    @close="close"
    @submit="apply"
  >
    <div class="conditional" data-conditional-dialog>
      <p class="conditional__hint">{{ t("blueprints.conditional.hint") }}</p>
      <div class="conditional__rows">
        <ConditionalRow
          v-for="(row, index) in draft.rows"
          :key="rowKeys[index]"
          :row="row"
          :index="index"
          :field="ingredient.field"
          :unit="unit"
          :is-winner="winner === index"
          :entities="entities"
          :is-asked="isAsked"
          @update-condition="(at, condition) => (row.conditions[at] = condition)"
          @add-condition="row.conditions.push(newCondition(SIMPLE_KIND.sun))"
          @remove-condition="(at) => row.conditions.splice(at, 1)"
          @update-value="(value) => (row.value = value)"
          @pick-entity="(at, anchor) => openEntityPicker(index, at, anchor)"
          @menu="(anchor) => openRowMenu(index, anchor)"
        />
        <button type="button" class="conditional__add-row" data-conditional-add-row @click="addRow">
          <span class="mdi mdi-plus" />{{ t("blueprints.conditional.addRow") }}
        </button>
        <div
          class="conditional__otherwise"
          :class="{ 'conditional__otherwise--win': winner === -1 }"
          data-conditional-otherwise
        >
          <span class="conditional__word">{{ t("blueprints.conditional.otherwise") }}</span>
          <ConditionalValueInput
            :field="ingredient.field"
            :value="draft.otherwise"
            :unit="unit"
            :label="t('blueprints.conditional.otherwise')"
            :is-missing="isAsked && isValueOpen(draft.otherwise)"
            @update="(value) => draft && (draft.otherwise = value)"
          />
        </div>
      </div>
      <ConditionalTryOut
        v-model:is-on="isTrying"
        v-model:demo="demo"
        :needs="needs"
        :states="states"
        :entities="entities"
        :winner="winner ?? -1"
        :result-text="resultText"
      />
    </div>

    <template #buttons>
      <MissingNote :labels="required.openLabels.value" />
      <button type="button" class="btn" data-conditional-cancel @click="close">
        {{ t("blueprints.conditional.cancel") }}
      </button>
      <button
        type="submit"
        class="btn btn--primary"
        :class="{ 'btn--dimmed': !required.isComplete.value }"
        :aria-disabled="!required.isComplete.value || undefined"
        aria-busy="false"
        data-conditional-apply
      >
        <span class="mdi mdi-check" />{{ t("blueprints.conditional.apply") }}
      </button>
    </template>
  </DialogFrame>

  <ChipEditorPopover
    v-if="popover"
    :key="popover.key"
    :edit="popover.edit"
    :anchor="popover.anchor"
    :is-technical-details-visible="isTechnicalDetailsVisible"
    :used-ids="usedIds"
    :area-id="null"
    is-over-dialog
    @apply="onPopoverApply"
    @close="popover = null"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import ChipEditorPopover from "@/components/flow/ChipEditorPopover.vue";
import { useConditionalDraft } from "@/composables/blueprints/useConditionalDraft";
import { useConditionalPopover } from "@/composables/blueprints/useConditionalPopover";
import { useConditionalRequired } from "@/composables/blueprints/useConditionalRequired";
import { useTimeUnitWords } from "@/composables/texts/useTimeUnitWords";
import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { SIMPLE_KIND, simpleFormula, type SimpleValue } from "@/core/blueprints/form/conditional";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useConditionalStore } from "@/stores/conditionalStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { EntityOption } from "@/types/editor";
import {
  demoNeeds,
  demoOfHome,
  isValueOpen,
  newCondition,
  seedConditional,
  tryOutRow,
  type DraftValue,
  type TryOutDemo,
} from "@/utils/blueprints/conditionalValues";
import { unitOf } from "@/utils/blueprints/fillValues";

import ConditionalRow from "./ConditionalRow.vue";
import ConditionalTryOut from "./ConditionalTryOut.vue";
import ConditionalValueInput from "./ConditionalValueInput.vue";

/**
 * "Je nachdem" (0.17 D1, dummy version 74): rows "Wenn … → Wert" and "Sonst", the first row that
 * fits wins. Opened from the list column ("Je nachdem …") or the tile; "Übernehmen" writes one
 * formula into the value, nothing goes to HA before the page saves. The rows:
 * `useConditionalDraft`; entity and row menu: `useConditionalPopover`; what is still open:
 * `useConditionalRequired`.
 */
defineProps<{ isTechnicalDetailsVisible: boolean }>();

const { t } = useI18n();
const fillStore = useBlueprintFillStore();
const conditional = useConditionalStore();
const lookups = useLookupsStore();

const { draft, rowKeys, start, addRow: addRowOf, rowAction } = useConditionalDraft();
const { popover, openEntityPicker, openRowMenu, onPopoverApply } = useConditionalPopover({
  draft,
  rowAction,
});
const { required, isAsked } = useConditionalRequired(draft);

const isTrying = ref(false);
const demo = ref<TryOutDemo>(demoOfHome({ states: {}, now: new Date() }));

const session = computed(() => fillStore.session);
const ingredient = computed(() => {
  const key = conditional.openKey;
  return key ? (session.value?.recipe.ingredients.find((item) => item.key === key) ?? null) : null;
});
const unitWords = useTimeUnitWords();
const unit = computed(() =>
  ingredient.value?.field === FIELD_KIND.number ? unitOf(ingredient.value, unitWords.value) : "",
);

const entities = computed(
  () => new Map<string, EntityOption>(lookups.entities.map((item) => [item.entityId, item])),
);
const states = computed(() =>
  Object.fromEntries(lookups.entities.map((item) => [item.entityId, item.state])),
);

// --- "Ausprobieren": which row wins with the demo values --------------------------------------

const needs = computed(() => demoNeeds(draft.value?.rows ?? []));
const winner = computed(() =>
  isTrying.value && draft.value
    ? tryOutRow({ rows: draft.value.rows, demo: demo.value, states: states.value, now: new Date() })
    : null,
);
const resultText = computed(() => {
  const current = draft.value;
  if (!current || winner.value === null) return "";
  const value = winner.value < 0 ? current.otherwise : current.rows[winner.value]?.value;
  return valueText(value ?? "");
});
const usedIds = computed(() =>
  (draft.value?.rows ?? []).flatMap((row) =>
    row.conditions.flatMap((condition) =>
      "entityId" in condition && condition.entityId ? [condition.entityId] : [],
    ),
  ),
);

function valueText(value: DraftValue): string {
  if (value === "") return "–";
  if (typeof value === "boolean") return value ? t("blueprints.fill.on") : t("blueprints.fill.off");
  return unit.value ? `${value} ${unit.value}` : String(value);
}

// Opening starts from the value as it is; another session or a dropped form closes it
watch(
  ingredient,
  (current, before) => {
    if (current?.key === before?.key && draft.value) return;
    popover.value = null;
    if (!current || !session.value) {
      start(null);
      if (conditional.openKey && !current) conditional.close();
      return;
    }
    start(seedConditional({ ingredient: current, value: session.value.values[current.key] }));
    isTrying.value = false;
    demo.value = demoOfHome({ states: states.value, now: new Date() });
    required.reset();
    void lookups.loadEntities();
  },
  { immediate: true },
);

function addRow(): void {
  if (ingredient.value) addRowOf(ingredient.value.field);
}

function close(): void {
  popover.value = null;
  conditional.close();
}

/** Writes the formula into the value; the page saves it to HA with everything else. */
function apply(): void {
  const current = draft.value;
  const key = ingredient.value?.key;
  if (!current || !key || !session.value || !required.check()) return;
  const written = simpleFormula({
    rows: current.rows.map((row) => ({ ...row, value: row.value as SimpleValue })),
    otherwise: current.otherwise as SimpleValue,
  });
  if (!written.isOk) return;
  session.value.setValue(key, written.template);
  close();
}
</script>

<style scoped>
/* Fills the fixed dialog: the rows scroll, "Ausprobieren" and the buttons stay in view */
.conditional.conditional {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
}

.conditional__hint {
  margin: -4px 0 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.conditional__rows {
  display: grid;
  flex: 1 1 auto;
  align-content: start;
  gap: 8px;
  min-height: 0;
  overflow: auto;
  padding: 2px;
}

.conditional__add-row {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 6px;
  padding: 6px 12px;
  border: 1px dashed var(--line-strong);
  border-radius: 9px;
  background: none;
  color: var(--accent);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.conditional__add-row:hover {
  background: var(--hover);
}

.conditional__otherwise {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 14px;
  padding: 9px 44px 9px 12px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--surface-2);
}

.conditional__otherwise--win {
  border-color: var(--accent);
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.conditional__word {
  color: var(--muted);
  font: 700 var(--font-size-11-5)/1.4 var(--font-display);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
</style>
