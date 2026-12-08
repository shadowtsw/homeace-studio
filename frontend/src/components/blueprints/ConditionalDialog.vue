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
import { useEventListener } from "@vueuse/core";
import { computed, ref, toRaw, watch } from "vue";
import { useI18n } from "vue-i18n";

import DialogFrame from "@/components/common/DialogFrame.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import ChipEditorPopover from "@/components/flow/ChipEditorPopover.vue";
import { useRequiredFields, type RequiredField } from "@/composables/forms/useRequiredFields";
import { FIELD_KIND } from "@/core/blueprints/blueprintFormat";
import {
  SIMPLE_KIND,
  simpleFormula,
  type SimpleCondition,
  type SimpleValue,
} from "@/core/blueprints/conditional";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useConditionalStore } from "@/stores/conditionalStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { ChipEdit, EntityOption } from "@/types/editor";
import {
  demoNeeds,
  demoOfHome,
  emptyValue,
  isConditionOpen,
  isValueOpen,
  newCondition,
  NUMBER_DOMAINS,
  ON_OFF_DOMAINS,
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
 * formula into the value, nothing goes to HA before the page saves.
 */
defineProps<{ isTechnicalDetailsVisible: boolean }>();

type Draft = {
  rows: { conditions: SimpleCondition[]; value: DraftValue }[];
  otherwise: DraftValue;
};

const MENU = { up: "up", down: "down", duplicate: "duplicate", remove: "remove" } as const;

const { t } = useI18n();
const fillStore = useBlueprintFillStore();
const conditional = useConditionalStore();
const lookups = useLookupsStore();

const draft = ref<Draft | null>(null);
/** Keys that move with the rows, so a moved row keeps its fields. */
const rowKeys = ref<number[]>([]);
let nextRowKey = 1;
const isTrying = ref(false);
const demo = ref<TryOutDemo>(demoOfHome({ states: {}, now: new Date() }));
const popover = ref<{
  key: number;
  edit: ChipEdit;
  anchor: HTMLElement;
  onPick: (value: string) => void;
} | null>(null);
let nextPopoverKey = 1;

const session = computed(() => fillStore.session);
const ingredient = computed(() => {
  const key = conditional.openKey;
  return key ? (session.value?.recipe.ingredients.find((item) => item.key === key) ?? null) : null;
});
const unit = computed(() =>
  ingredient.value?.field === FIELD_KIND.number ? unitOf(ingredient.value) : "",
);

const entities = computed(
  () => new Map<string, EntityOption>(lookups.entities.map((item) => [item.entityId, item])),
);
const states = computed(() =>
  Object.fromEntries(lookups.entities.map((item) => [item.entityId, item.state])),
);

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

const required = useRequiredFields(() => {
  const current = draft.value;
  if (!current) return [];
  const fields: RequiredField[] = current.rows.flatMap((row, index) => [
    ...row.conditions.map((condition, at) => ({
      key: `r${index}c${at}`,
      label: t("blueprints.conditional.openCondition", { row: index + 1 }),
      isEmpty: isConditionOpen(condition),
    })),
    {
      key: `r${index}v`,
      label: t("blueprints.conditional.openValue", { row: index + 1 }),
      isEmpty: isValueOpen(row.value),
    },
  ]);
  fields.push(
    {
      key: "otherwise",
      label: t("blueprints.conditional.otherwise"),
      isEmpty: isValueOpen(current.otherwise),
    },
    {
      key: "rows",
      label: t("blueprints.conditional.openRows"),
      isEmpty: current.rows.length === 0,
    },
  );
  // One label per row is enough for "Noch offen: …"
  const seen = new Set<string>();
  return fields.filter((field) => {
    if (!field.isEmpty) return true;
    if (seen.has(field.label)) return false;
    seen.add(field.label);
    return true;
  });
});
const isAsked = computed(() => required.openLabels.value.length > 0);

// Opening starts from the value as it is; another session or a dropped form closes it
watch(
  ingredient,
  (current, before) => {
    if (current?.key === before?.key && draft.value) return;
    popover.value = null;
    if (!current || !session.value) {
      draft.value = null;
      if (conditional.openKey && !current) conditional.close();
      return;
    }
    const seed = seedConditional({
      ingredient: current,
      value: session.value.values[current.key],
    });
    draft.value = structuredClone(seed) as Draft;
    rowKeys.value = draft.value.rows.map(() => nextRowKey++);
    isTrying.value = false;
    demo.value = demoOfHome({ states: states.value, now: new Date() });
    required.reset();
    void lookups.loadEntities();
  },
  { immediate: true },
);

function addRow(): void {
  if (!draft.value || !ingredient.value) return;
  draft.value.rows.push({
    conditions: [newCondition(SIMPLE_KIND.presence)],
    value: emptyValue(ingredient.value.field),
  });
  rowKeys.value.push(nextRowKey++);
}

function openEntityPicker(row: number, at: number, anchor: HTMLElement): void {
  const condition = draft.value?.rows[row]?.conditions[at];
  if (!condition || !("entityId" in condition)) return;
  popover.value = {
    key: nextPopoverKey++,
    anchor,
    edit: {
      path: [],
      title: t(`blueprints.conditional.kinds.${condition.kind}`),
      editor: {
        type: "entity",
        domains: condition.kind === SIMPLE_KIND.onOff ? ON_OFF_DOMAINS : NUMBER_DOMAINS,
        isMultiple: false,
      },
      value: condition.entityId || undefined,
      isRemovable: false,
    },
    onPick: (entityId) => {
      const current = draft.value?.rows[row]?.conditions[at];
      if (current && "entityId" in current) {
        draft.value!.rows[row]!.conditions[at] = { ...current, entityId };
      }
    },
  };
}

/** The menu of a step in the flow editor: up, down (only where there is room), copy, delete. */
function openRowMenu(row: number, anchor: HTMLElement): void {
  const count = draft.value?.rows.length ?? 0;
  popover.value = {
    key: nextPopoverKey++,
    anchor,
    edit: {
      path: [],
      title: t("blueprints.conditional.rowMenuTitle"),
      editor: {
        type: "choice",
        isMultiple: false,
        options: [
          ...(row > 0 ? [{ value: MENU.up, label: t("flow.block.up"), icon: "mdi-arrow-up" }] : []),
          ...(row < count - 1
            ? [{ value: MENU.down, label: t("flow.block.down"), icon: "mdi-arrow-down" }]
            : []),
          { value: MENU.duplicate, label: t("flow.block.duplicate"), icon: "mdi-content-copy" },
          {
            value: MENU.remove,
            label: t("flow.block.remove"),
            icon: "mdi-delete-outline",
            isDanger: true,
          },
        ],
      },
      value: undefined,
      isRemovable: false,
    },
    onPick: (action) => rowAction(row, action),
  };
}

function rowAction(row: number, action: string): void {
  const current = draft.value;
  if (!current || !current.rows[row]) return;
  const move = (to: number): void => {
    const [item] = current.rows.splice(row, 1);
    const [key] = rowKeys.value.splice(row, 1);
    current.rows.splice(to, 0, item!);
    rowKeys.value.splice(to, 0, key!);
  };
  if (action === MENU.up && row > 0) move(row - 1);
  else if (action === MENU.down && row < current.rows.length - 1) move(row + 1);
  else if (action === MENU.duplicate) {
    current.rows.splice(row + 1, 0, structuredClone(toRaw(current.rows[row]!)));
    rowKeys.value.splice(row + 1, 0, nextRowKey++);
  } else if (action === MENU.remove) {
    current.rows.splice(row, 1);
    rowKeys.value.splice(row, 1);
  }
}

function onPopoverApply(value: unknown): void {
  const current = popover.value;
  popover.value = null;
  if (current && typeof value === "string") current.onPick(value);
}

function close(): void {
  popover.value = null;
  conditional.close();
}

// Escape with a menu open closes only the menu, before the dialog hears it (it listens on window)
useEventListener(
  window,
  "keydown",
  (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !popover.value) return;
    event.stopImmediatePropagation();
    popover.value = null;
  },
  { capture: true },
);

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
  font-size: 12.5px;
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
  font: 700 11.5px/1.4 var(--font-display);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
</style>
