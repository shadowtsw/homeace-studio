<template>
  <div
    class="conditional-row"
    :class="{ 'conditional-row--win': isWinner }"
    :data-conditional-row="index"
    @contextmenu="onContextMenu"
  >
    <div class="conditional-row__conditions">
      <div
        v-for="(condition, conditionIndex) in row.conditions"
        :key="conditionIndex"
        class="conditional-row__line"
        :data-conditional-condition="conditionIndex"
      >
        <span class="conditional-row__word">{{
          conditionIndex === 0 ? t("blueprints.conditional.if") : t("blueprints.conditional.and")
        }}</span>
        <SelectField
          :model-value="condition.kind"
          :options="kindOptions"
          class="field-input conditional-row__kind"
          :aria-label="t('blueprints.conditional.kindLabel')"
          data-conditional-kind
          @update:model-value="(kind) => setKind(conditionIndex, kind)"
        />

        <template v-if="condition.kind === SIMPLE_KIND.presence">
          <SegmentedControl
            :model-value="condition.isSomeone"
            :options="presenceOptions"
            :label="t('blueprints.conditional.kinds.presence')"
            @update:model-value="(isSomeone) => update(conditionIndex, { ...condition, isSomeone })"
          />
          <span>{{ t("blueprints.conditional.atHome") }}</span>
        </template>

        <template v-else-if="condition.kind === SIMPLE_KIND.sun">
          <span>{{ t("blueprints.conditional.sunIs") }}</span>
          <SegmentedControl
            :model-value="condition.isDown"
            :options="sunOptions"
            :label="t('blueprints.conditional.kinds.sun')"
            @update:model-value="(isDown) => update(conditionIndex, { ...condition, isDown })"
          />
        </template>

        <template v-else-if="condition.kind === SIMPLE_KIND.onOff">
          <button
            type="button"
            class="conditional-row__entity"
            :class="{ 'is-missing': isAsked && condition.entityId === '' }"
            data-conditional-entity
            :title="entityText(condition.entityId)"
            @click="(event) => pickEntity(conditionIndex, event)"
          >
            <span class="conditional-row__entity-name">{{ entityText(condition.entityId) }}</span>
            <span class="mdi mdi-chevron-down" />
          </button>
          <span>{{ t("blueprints.conditional.is") }}</span>
          <SegmentedControl
            :model-value="condition.isOn"
            :options="onOffOptions"
            :label="t('blueprints.conditional.kinds.onOff')"
            @update:model-value="(isOn) => update(conditionIndex, { ...condition, isOn })"
          />
        </template>

        <template v-else-if="condition.kind === SIMPLE_KIND.number">
          <button
            type="button"
            class="conditional-row__entity"
            :class="{ 'is-missing': isAsked && condition.entityId === '' }"
            data-conditional-entity
            :title="entityText(condition.entityId)"
            @click="(event) => pickEntity(conditionIndex, event)"
          >
            <span class="conditional-row__entity-name">{{ entityText(condition.entityId) }}</span>
            <span class="mdi mdi-chevron-down" />
          </button>
          <SegmentedControl
            :model-value="condition.isAbove"
            :options="aboveOptions"
            :label="t('blueprints.conditional.kinds.number')"
            @update:model-value="(isAbove) => update(conditionIndex, { ...condition, isAbove })"
          />
          <input
            class="field-input conditional-row__number"
            :class="{
              'is-missing': isAsked && !Number.isFinite(condition.limit),
            }"
            type="number"
            step="any"
            :value="Number.isFinite(condition.limit) ? condition.limit : ''"
            :aria-label="t('blueprints.conditional.limit')"
            data-conditional-limit
            @input="(event) => setLimit(conditionIndex, event)"
          />
          <span v-if="unitOfEntity(condition.entityId)" class="conditional-row__unit">{{
            unitOfEntity(condition.entityId)
          }}</span>
        </template>

        <template v-else>
          <input
            class="field-input conditional-row__time"
            type="time"
            :value="condition.from"
            :aria-label="t('blueprints.conditional.from')"
            data-conditional-from
            @input="(event) => update(conditionIndex, { ...condition, from: inputOf(event) })"
          />
          <span>{{ t("blueprints.conditional.until") }}</span>
          <input
            class="field-input conditional-row__time"
            type="time"
            :value="condition.to"
            :aria-label="t('blueprints.conditional.to')"
            data-conditional-to
            @input="(event) => update(conditionIndex, { ...condition, to: inputOf(event) })"
          />
        </template>

        <button
          v-if="conditionIndex > 0"
          type="button"
          class="conditional-row__remove"
          :aria-label="t('blueprints.conditional.removeAnd')"
          :title="t('blueprints.conditional.removeAnd')"
          data-conditional-remove-and
          @click="emit('removeCondition', conditionIndex)"
        >
          <span class="mdi mdi-close" />
        </button>
      </div>
      <button
        type="button"
        class="conditional-row__add-and"
        :title="t('blueprints.conditional.addAndHint')"
        data-conditional-add-and
        @click="emit('addCondition')"
      >
        <span class="mdi mdi-plus" />{{ t("blueprints.conditional.and") }}
      </button>
    </div>

    <ConditionalValueInput
      ref="valueInput"
      class="conditional-row__value"
      :field="field"
      :value="row.value"
      :unit="unit"
      :label="t('blueprints.conditional.valueOf', { row: index + 1 })"
      :is-missing="isValueMarked"
      @update="(value) => emit('updateValue', value)"
    />

    <button
      ref="menuButton"
      type="button"
      class="icon-btn conditional-row__menu"
      :aria-label="t('blueprints.conditional.rowMenu')"
      :title="t('blueprints.conditional.rowMenu')"
      data-conditional-menu
      @click="emit('menu', menuButton!)"
    >
      <span class="mdi mdi-dots-vertical" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import SegmentedControl from "@/components/common/SegmentedControl.vue";
import SelectField from "@/components/common/SelectField.vue";
import type { FieldKind } from "@/core/blueprints/import/blueprintFormat";
import { SIMPLE_KIND, type SimpleCondition, type SimpleKind } from "@/core/blueprints/form/conditional";
import type { EntityOption } from "@/types/editor";
import { newCondition, type DraftValue } from "@/utils/blueprints/conditionalValues";
import { keepsBrowserMenu } from "@/utils/contextMenu";

import ConditionalValueInput from "./ConditionalValueInput.vue";

/**
 * One row of "Je nachdem": "Wenn [Bedingung] und … → [Wert]". The menu "⋮" (also a right click)
 * moves, copies and deletes the row like the menu of a step in the flow editor; "✕" takes one
 * "und" away (dummy version 74).
 */
const props = defineProps<{
  row: { conditions: SimpleCondition[]; value: DraftValue };
  index: number;
  field: FieldKind;
  unit: string;
  isWinner: boolean;
  entities: Map<string, EntityOption>;
  /** Asked for by "Übernehmen" while something here is empty. */
  isAsked: boolean;
}>();

const emit = defineEmits<{
  updateCondition: [index: number, condition: SimpleCondition];
  addCondition: [];
  removeCondition: [index: number];
  updateValue: [value: DraftValue];
  pickEntity: [index: number, anchor: HTMLElement];
  menu: [anchor: HTMLElement];
}>();

const { t } = useI18n();
const menuButton = useTemplateRef<HTMLButtonElement>("menuButton");
const valueInput = useTemplateRef<{ focus: () => void }>("valueInput");

const kindOptions = computed(() =>
  Object.values(SIMPLE_KIND).map((kind) => ({
    value: kind,
    label: t(`blueprints.conditional.kinds.${kind}`),
  })),
);
const presenceOptions = computed(() => [
  { value: false, label: t("blueprints.conditional.nobody") },
  { value: true, label: t("blueprints.conditional.somebody") },
]);
const sunOptions = computed(() => [
  { value: true, label: t("blueprints.conditional.sunDown") },
  { value: false, label: t("blueprints.conditional.sunUp") },
]);
const onOffOptions = computed(() => [
  { value: true, label: t("blueprints.fill.on") },
  { value: false, label: t("blueprints.fill.off") },
]);
const aboveOptions = computed(() => [
  { value: false, label: t("blueprints.conditional.below") },
  { value: true, label: t("blueprints.conditional.above") },
]);

const isValueMarked = computed(() => props.isAsked && props.row.value === "");

function entityText(entityId: string): string {
  if (entityId === "") return t("blueprints.conditional.pickEntity");
  return props.entities.get(entityId)?.name ?? entityId;
}

const unitOfEntity = (entityId: string): string => props.entities.get(entityId)?.unit ?? "";

function update(index: number, condition: SimpleCondition): void {
  emit("updateCondition", index, condition);
}

/** Another kind: the entity stays where the new kind names one too. */
function setKind(index: number, kind: SimpleKind): void {
  const before = props.row.conditions[index];
  if (!before || before.kind === kind) return;
  const entityId = "entityId" in before ? before.entityId : "";
  update(index, newCondition(kind, entityId));
}

function setLimit(index: number, event: Event): void {
  const condition = props.row.conditions[index];
  if (condition?.kind !== SIMPLE_KIND.number) return;
  const raw = (event.target as HTMLInputElement).value;
  update(index, { ...condition, limit: raw.trim() === "" ? Number.NaN : Number(raw) });
}

const inputOf = (event: Event): string => (event.target as HTMLInputElement).value;

function pickEntity(index: number, event: MouseEvent): void {
  emit("pickEntity", index, event.currentTarget as HTMLElement);
}

/** A right click on the row opens its menu, except in a field or on selected text. */
function onContextMenu(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null;
  const selectedText = window.getSelection()?.toString() ?? "";
  if (event.shiftKey || !target || !menuButton.value) return;
  if (keepsBrowserMenu({ target, selectedText })) return;
  event.preventDefault();
  emit("menu", menuButton.value);
}

defineExpose({ focusValue: () => valueInput.value?.focus() });
</script>

<style scoped>
.conditional-row {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px 14px;
  align-items: start;
  padding: 9px 44px 9px 12px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--surface);
  transition:
    border-color 0.15s,
    background-color 0.15s,
    box-shadow 0.15s;
}

/* The row that wins in "Ausprobieren": framed in the accent, like a marked block */
.conditional-row--win {
  border-color: var(--accent);
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.conditional-row__conditions {
  display: grid;
  gap: 6px;
  min-width: 0;
  font-size: var(--font-size-13-5);
}

.conditional-row__line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  min-width: 0;
}

.conditional-row__word {
  min-width: 3.2em;
  color: var(--muted);
  font: 700 var(--font-size-11-5)/1.4 var(--font-display);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.conditional-row__kind {
  width: auto;
  min-width: 11em;
  height: 30px;
}

.conditional-row__entity {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 16em;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--fg);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.conditional-row__entity:hover {
  border-color: var(--accent);
}

.conditional-row__entity.is-missing {
  border-color: var(--warn);
}

.conditional-row__entity-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conditional-row__number {
  width: 6em;
  height: 30px;
}

.conditional-row__time {
  width: 8em;
  height: 30px;
}

.conditional-row__unit {
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.conditional-row__remove {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--muted);
  cursor: pointer;
}

.conditional-row__remove:hover {
  background: var(--hover);
  color: var(--fg);
}

.conditional-row__add-and {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 2px;
  padding: 2px 8px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-sm);
  background: none;
  color: var(--muted);
  font: inherit;
  font-size: var(--font-size-12);
  font-weight: 600;
  cursor: pointer;
}

.conditional-row__add-and:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.conditional-row__value {
  grid-column: 2;
  grid-row: 1;
}

.conditional-row__menu {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 28px;
  height: 28px;
}

@media (max-width: 640px) {
  .conditional-row {
    grid-template-columns: minmax(0, 1fr);
  }

  .conditional-row__value {
    grid-column: 1;
    grid-row: auto;
  }
}
</style>
