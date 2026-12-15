<template>
  <!-- Filling in or changing values (0.17 point 6): the place holds the own steps, editable -->
  <div
    v-if="block.slot && marks?.slotLane"
    class="flow-block flow-block--slot flow-block--lane"
    :class="placeClass(block.slot)"
    :data-block-id="block.id"
    :data-input="block.slot"
  >
    <button
      type="button"
      class="flow-block__slot-head"
      @click="marks.pick({ key: block.slot, blockId: block.id })"
    >
      <span class="mdi mdi-playlist-plus" />
      <span>{{ t("blueprints.flow.slot", { name: block.title }) }}</span>
      <b v-if="marks.valueText?.(block.slot)">{{ marks.valueText(block.slot) }}</b>
    </button>
    <component
      :is="marks.slotLane"
      :slot-key="block.slot"
      :is-technical-details-visible="isTechnicalDetailsVisible"
    />
  </div>
  <!-- An own blueprint's place for own steps: the block names it, its menu changes it (0.17-Fund 15) -->
  <div
    v-else-if="block.slot && marks && editing?.isEditable.value"
    class="flow-block flow-block--slot flow-block--slot-own"
    :class="[placeClass(block.slot), { 'flow-block--lifted': isLifted }]"
    :data-block-id="block.id"
    :data-input="block.slot"
    @pointerdown="pressSlot"
  >
    <button
      type="button"
      class="flow-block__slot-head"
      @click="marks.pick({ key: block.slot, blockId: block.id })"
    >
      <span class="mdi mdi-playlist-plus" />
      <span>{{ t("blueprints.flow.slot", { name: block.title }) }}</span>
    </button>
    <button
      type="button"
      class="icon-btn flow-block__menu"
      :aria-label="t('flow.block.menuLabel')"
      :title="t('flow.block.menuLabel')"
      @click="(event: MouseEvent) => openMenu(event)"
    >
      <span class="mdi mdi-dots-vertical" />
    </button>
  </div>
  <!-- A blueprint's place for own steps (0.17): one block that names it -->
  <button
    v-else-if="block.slot && marks"
    type="button"
    class="flow-block flow-block--slot"
    :class="placeClass(block.slot)"
    :data-block-id="block.id"
    :data-input="block.slot"
    @click="marks.pick({ key: block.slot, blockId: block.id })"
  >
    <span class="mdi mdi-playlist-plus" />
    <span>{{ t("blueprints.flow.slot", { name: block.title }) }}</span>
    <b v-if="marks.valueText?.(block.slot)">{{ marks.valueText(block.slot) }}</b>
  </button>
  <div
    v-else
    class="flow-block"
    :data-block-id="block.id"
    :class="[
      {
        'flow-block--disabled': block.isDisabled,
        'flow-block--unknown': block.isUnknown,
        'flow-block--place-now': marks?.currentBlock.value === block.id,
        'flow-block--folded': isFolded,
        'flow-block--lifted': isLifted,
      },
      runState ? `flow-block--run-${runStatusTone(runState.status)}` : '',
    ]"
  >
    <!-- The head grabs the block (0.17.0, Fund 14); a value chip that drags itself goes first -->
    <div
      class="flow-block__head"
      :class="{
        'flow-block__head--dwell': folds?.dwellId.value === block.id,
        'flow-block__head--grab': canGrab,
      }"
      :data-folded-block="isFolded ? block.id : undefined"
      @pointerdown="pressHead"
    >
      <!-- Blocks with branches fold to one line (0.17.0, Fund 16), like the groups of the list -->
      <button
        v-if="isFoldable"
        type="button"
        class="icon-btn flow-block__fold"
        :aria-expanded="!isFolded"
        :aria-label="foldLabel"
        :title="foldLabel"
        data-fold-toggle
        @click="folds?.toggle(block.id)"
      >
        <span class="mdi" :class="isFolded ? 'mdi-chevron-right' : 'mdi-chevron-down'" />
      </button>
      <span class="flow-block__icon"><span class="mdi" :class="block.icon" /></span>
      <div class="flow-block__sentence">
        <span class="flow-block__title">{{
          isScriptStart ? t("flow.scriptStart.title") : block.title
        }}</span>
        <span
          v-if="isScriptStart"
          class="mdi mdi-information-outline flow-block__info"
          role="img"
          :title="t('flow.scriptStart.hint')"
          :aria-label="t('flow.scriptStart.hint')"
        />
        <!-- The user's own words for the block (0.17.0, Fund 17): HA's alias, typed in place -->
        <template v-if="isDescribing">
          <span class="flow-block__sep" aria-hidden="true">·</span>
          <InlineNameInput
            class="flow-block__describe"
            :value="block.description ?? ''"
            :label="t('flow.block.describe')"
            :placeholder="t('flow.block.describePlaceholder')"
            :limit="DESCRIPTION_MAX_LENGTH"
            is-clearable
            data-describe-input
            @length="(count) => (describedLength = count)"
            @save="(text) => editing?.describe({ block, text })"
            @cancel="editing?.stopDescribing()"
          />
        </template>
        <template v-else-if="block.description">
          <span class="flow-block__sep" aria-hidden="true">·</span>
          <span class="flow-block__description" data-block-description>{{
            block.description
          }}</span>
        </template>
        <!-- Folded: one line instead of the chips; what is missing inside stays in sight -->
        <template v-if="isFolded">
          <span
            v-if="!block.description && !isDescribing"
            class="flow-block__sep"
            aria-hidden="true"
            >·</span
          >
          <span
            v-if="summaryText"
            class="flow-block__summary"
            :title="summaryText"
            data-fold-summary
            >{{ summaryText }}</span
          >
          <span v-if="marksInside.hasMissing" class="flow-block__mark" data-fold-missing>
            <span class="mdi mdi-alert-circle-outline" />{{ t("flow.fold.missing") }}
          </span>
          <span
            v-if="marksInside.hasGone"
            class="flow-block__mark flow-block__mark--gone"
            data-fold-gone
          >
            <span class="mdi mdi-alert-circle-outline" />{{ t("flow.fold.gone") }}
          </span>
        </template>
        <template v-for="(chip, index) in shownChips" :key="index">
          <!-- A place of a blueprint ingredient (0.17): named by it, a click marks it -->
          <button
            v-if="chip.input && marks"
            type="button"
            class="flow-block__place"
            :class="placeClass(chip.input)"
            :data-input="chip.input"
            :data-ctx="marks.isAuthoring ? `place:in:${chip.input}` : undefined"
            @pointerdown="(event: PointerEvent) => marks?.pressPlace?.(event, `in:${chip.input}`)"
            @click="marks.pick({ key: chip.input, blockId: block.id })"
          >
            <span v-if="chip.label" class="flow-block__place-label">{{ chip.label }}</span>
            {{ marks.valueText?.(chip.input) ?? chip.text }}
          </button>
          <!-- A formula: the ingredients it reads, its text on demand -->
          <span v-else-if="chip.formula && marks" class="flow-block__formula">
            <span v-if="chip.label" class="flow-block__place-label">{{ chip.label }}</span>
            <span class="flow-block__formula-word">{{ t("blueprints.flow.formula") }}</span>
            <button
              v-for="key in chip.formula"
              :key="key"
              type="button"
              class="flow-block__place"
              :class="placeClass(key)"
              :data-input="key"
              :data-ctx="marks.isAuthoring ? `place:in:${key}` : undefined"
              @click="marks.pick({ key, blockId: block.id })"
            >
              {{ marks.nameOf(key) }}
            </button>
            <button
              type="button"
              class="flow-block__formula-toggle"
              :aria-expanded="openFormulas.has(index)"
              @click="toggleFormula(index)"
            >
              {{ t("blueprints.flow.formulaText") }}
            </button>
            <code v-if="openFormulas.has(index)" class="flow-block__formula-text">{{
              chip.text
            }}</code>
          </span>
          <!-- A fixed value of an own blueprint (0.17): it can be dragged into the recipe -->
          <span
            v-else-if="fixedOf(chip)"
            class="flow-block__fixed"
            :class="{ 'flow-place--marked': marks?.markedFixed?.value === fixedOf(chip) }"
            :data-ctx="`place:fx:${fixedOf(chip)}`"
            :data-fixed="fixedOf(chip)"
            @pointerdown="
              (event: PointerEvent) => marks?.pressPlace?.(event, `fx:${fixedOf(chip)}`)
            "
          >
            <FlowBlockChip
              :kind="chip.kind"
              :text="chip.text"
              :items="chip.items"
              :label="chip.label"
              :is-editable="isChipEditable(chip)"
              :is-missing="chip.isMissing || marks?.isFixedMissing?.(fixedOf(chip) ?? '')"
              :is-gone="chip.isGone"
              :path="pathOf(chip)"
              @open="(event) => openChip({ chip, event })"
            />
          </span>
          <FlowBlockChip
            v-else
            :kind="chip.kind"
            :text="chip.text"
            :items="chip.items"
            :label="chip.label"
            :is-editable="isChipEditable(chip)"
            :is-missing="chip.isMissing"
            :is-gone="chip.isGone"
            :path="pathOf(chip)"
            :formula-look="chip.formulaLook"
            @open="(event) => openChip({ chip, event })"
          />
        </template>
        <FlowBlockChip
          v-if="editing?.isEditable.value && block.addable.length > 0 && !isFolded"
          kind="add"
          icon="mdi-plus"
          :text="t('flow.edit.add')"
          @open="openAdd"
        />
        <span v-if="block.isDisabled" class="flow-block__tag">{{ t("flow.disabled") }}</span>
        <!-- A line of its own: what HA takes anyway, quiet until it is changed (owner 01.12.) -->
        <div v-if="hasDefaults && !isFolded" class="flow-block__defaults">
          <FlowBlockChip
            v-for="chip in block.defaults"
            :key="pathOf(chip)"
            kind="default"
            :text="chip.text"
            :label="chip.label"
            is-editable
            :path="pathOf(chip)"
            @open="(event) => openChip({ chip, event })"
          />
        </div>
      </div>
      <button
        v-if="editing?.isEditable.value"
        type="button"
        class="icon-btn flow-block__menu"
        :aria-label="t('flow.block.menuLabel')"
        :title="t('flow.block.menuLabel')"
        @click="(event: MouseEvent) => openMenu(event)"
      >
        <span class="mdi mdi-dots-vertical" />
      </button>
    </div>

    <FlowBlockRunNote v-if="runState" :run-state="runState" />

    <p v-if="isDescribing && describedLength > DESCRIPTION_MAX_LENGTH" class="flow-block__over">
      {{ t("flow.block.describeTooLong", { max: DESCRIPTION_MAX_LENGTH, count: describedLength }) }}
    </p>

    <p v-if="block.isUnknown" class="flow-block__hint">{{ t("flow.unknownHint") }}</p>
    <p v-if="eventLine" class="flow-block__hint" data-event-check>{{ eventLine }}</p>
    <!-- Only where the rest of the flow can be changed; a read-only flow says so once above -->
    <p v-if="block.readOnly && editing?.isEditable.value" class="flow-block__hint">
      {{ t(READ_ONLY_HINTS[block.readOnly]) }}
    </p>
    <!-- Making an own blueprint: this device stays fixed with the entity HA acts on (0.17) -->
    <p v-if="block.pinnedDevice && marks?.isAuthoring" class="flow-block__hint" data-pinned-device>
      {{ t("blueprints.own.pinnedDevice", { name: block.pinnedDevice }) }}
    </p>
    <!-- Making an own blueprint: the device stays, only the entity counts and is swappable (0.17) -->
    <p
      v-if="block.deviceBesideEntity && marks?.isAuthoring"
      class="flow-block__hint"
      data-device-beside-entity
    >
      {{ t("blueprints.own.deviceBesideEntity", { name: block.deviceBesideEntity }) }}
    </p>
    <pre
      v-if="(block.isUnknown || block.readOnly) && isTechnicalDetailsVisible"
      class="flow-block__raw"
      >{{ rawText }}</pre>

    <div
      v-for="(branch, index) in shownBranches"
      :key="index"
      class="flow-block__branch"
      :class="{
        'flow-block__branch--open': isOpenFor(branch),
        'flow-block__branch--drop': dropKeysOf(branch).includes(editing?.dropHoverKey.value ?? ''),
      }"
      :data-drop-key="dropKeysOf(branch)[0]"
      :data-drop-alt="dropKeysOf(branch)[1]"
    >
      <div v-if="branch.label" class="flow-block__branch-label">{{ branch.label }}</div>
      <FlowBlock
        v-for="child in branch.blocks"
        :key="child.id"
        :block="child"
        :is-technical-details-visible="isTechnicalDetailsVisible"
      />
      <p v-if="branch.blocks.length === 0 && !editing?.isEditable.value" class="flow-block__hint">
        {{ t("flow.emptyBranch") }}
      </p>
      <div v-if="branch.add.length > 0" class="flow-block__adds">
        <AddBlockButton
          v-for="target in branch.add"
          :key="target.listPath.join('.')"
          :target="target"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { useI18n } from "vue-i18n";

import InlineNameInput from "@/components/common/InlineNameInput.vue";
import { runStatusTone } from "@/composables/texts/useRunTexts";
import { DESCRIPTION_MAX_LENGTH } from "@/core/flow/descriptions";
import type { BlockChip, DisplayBlock, DisplayBranch, ReadOnlyReason } from "@/types/editor";
import { dropKey } from "@/utils/flow/dropTargets";
import { foldMarks, foldSummary, isFoldable as canFold } from "@/utils/flow/foldState";
import { isScriptStartBlock } from "@/utils/flow/scriptStart";

import AddBlockButton from "./AddBlockButton.vue";
import FlowBlockChip from "./FlowBlockChip.vue";
import FlowBlockRunNote from "./FlowBlockRunNote.vue";
import { RECIPE_MARKS } from "../blueprints/recipe/recipeMarks";
import {
  FLOW_EDITING,
  FLOW_EVENT_LINES,
  FLOW_FOLDS,
  FLOW_RUN_STATES,
  FLOW_TRIGGER_THINGS,
} from "./flowEditing";

const JSON_INDENT = 2;

/** Why a block is only shown, in one line: where it is changed, or why it cannot be. */
const READ_ONLY_HINTS: Record<ReadOnlyReason, string> = {
  device: "flow.deviceHint",
  templateAction: "flow.templateActionHint",
};

/**
 * The lists of a branch that take a dropped entity, the one of the block's own kind first ("dann" /
 * "sonst" of a Wenn, the actions of a choose option), then the others (a Wenn's conditions, the
 * triggers a wait is for, the conditions of a choose option).
 */
function dropKeysOf(branch: DisplayBranch): string[] {
  const own = branch.add.filter((item) => item.section === props.block.section);
  const others = branch.add.filter((item) => item.section !== props.block.section);

  return [...own, ...others].map(dropKey);
}

/** Takes the dragged entity as something else than its section would, so it is marked. */
function isOpenFor(branch: DisplayBranch): boolean {
  return dropKeysOf(branch).some((key) => editing?.dropOpenKeys.value.has(key));
}

const props = defineProps<{
  block: DisplayBlock;
  isTechnicalDetailsVisible: boolean;
}>();

const { t } = useI18n();

const rawText = computed(() => JSON.stringify(props.block.raw, null, JSON_INDENT));
/** HA names script.turn_on "Einschalten", but it runs the script, only without waiting for it. */
const isScriptStart = computed(() => isScriptStartBlock(props.block.raw));

/** Provided by FlowView; missing only when a block is rendered on its own. */
const editing = inject(FLOW_EDITING, null);

/** Set while a run is shown on the flow: what this block did in it. */
const runStates = inject(FLOW_RUN_STATES, null);
const runState = computed(() => runStates?.value?.get(props.block.id) ?? null);

// ---- Folding (0.17.0, Fund 16) and the description (Fund 17)
const folds = inject(FLOW_FOLDS, null);
// An event trigger of an entity that sends values says what is checked (0.17.0, Fund 18)
const eventLines = inject(FLOW_EVENT_LINES, null);
const eventLine = computed(() => eventLines?.value.get(props.block.id) ?? null);
const isFoldable = computed(() => Boolean(folds) && canFold(props.block));
const isFolded = computed(() => isFoldable.value && Boolean(folds?.isFolded(props.block.id)));
const foldLabel = computed(() =>
  isFolded.value ? t("flow.fold.expand") : t("flow.fold.collapse"),
);
const isDescribing = computed(() => editing?.describingId.value === props.block.id);
// What the triggers watch, so a condition on the same thing does not say it again (Fund 23)
const triggerThings = inject(FLOW_TRIGGER_THINGS, null);
/** Folded, the chips give way to the one line; the branches are hidden. */
const shownChips = computed(() => (isFolded.value ? [] : props.block.chips));
const shownBranches = computed(() => (isFolded.value ? [] : props.block.branches));

/**
 * "Wenn / Dann · Ereignistyp ist 1_short_release → Licht hell + 2 weitere" (dummy 88). A block with
 * a description of its own says only that (Fund 23, owner 14.12.); without one, the condition
 * leaves out the entity the triggers watch anyway.
 */
const summaryText = computed(() => {
  if (!isFolded.value) return "";
  if (props.block.description || isDescribing.value) return "";
  const { condition, first, more } = foldSummary(props.block, triggerThings?.value);
  const step = first ?? t("flow.fold.nothing");
  const line = condition ? `${condition} → ${step}` : step;

  return more > 0 ? `${line} ${t("flow.fold.more", { count: more }, more)}` : line;
});
const marksInside = computed(() =>
  isFolded.value ? foldMarks(props.block) : { hasMissing: false, hasGone: false },
);

/** The length of the typed description, for the line that says it is too long. */
const describedLength = ref(0);

/** Provided by a blueprint page (0.17): places of ingredients show and mark them. */
const marks = inject(RECIPE_MARKS, null);
/** Formulas whose text is open, by chip index. */
const openFormulas = ref<ReadonlySet<number>>(new Set());

function toggleFormula(index: number): void {
  const next = new Set(openFormulas.value);
  if (!next.delete(index)) next.add(index);
  openFormulas.value = next;
}

/** A place lights up with its marked ingredient; an open required one says it needs a value. */
function placeClass(key: string): Record<string, boolean> {
  return {
    "flow-place--marked": marks?.marked.value === key,
    "flow-place--open": Boolean(marks?.isOpen?.(key)),
    "flow-place--filled": marks?.valueText?.(key) !== undefined && marks?.valueText?.(key) !== null,
  };
}

/** Fields at HA's default only matter to someone who can change them. */
const hasDefaults = computed(
  () => Boolean(editing?.isEditable.value) && props.block.defaults.length > 0,
);

/** Where the chip's value sits in the config; tells the chips of a block apart. */
function pathOf(chip: BlockChip): string | undefined {
  return chip.edit?.path.join(".");
}

function isChipEditable(chip: BlockChip): boolean {
  // An own blueprint keeps its formulas as they are (0.17 scene E2: only readable)
  if (marks?.isAuthoring && chip.edit?.editor.type === "template") return false;
  return Boolean(editing?.isEditable.value && chip.edit);
}

/** The path of a fixed value an own blueprint can open as an ingredient; null for others. */
function fixedOf(chip: BlockChip): string | null {
  const path = pathOf(chip);
  return path && marks?.isFixed?.(path) ? path : null;
}

function openChip({ chip, event }: { chip: BlockChip; event: MouseEvent }): void {
  const anchor = event.currentTarget as HTMLElement;
  // A thing in an own blueprint: "welche Zutat?" instead of an entity of this home
  if (marks?.askThing && chip.edit && marks.askThing({ edit: chip.edit, anchor })) return;
  const fixed = fixedOf(chip);
  if (fixed) marks?.pickFixed?.({ path: fixed, blockId: props.block.id });
  if (!editing || !chip.edit || !isChipEditable(chip)) return;

  editing.openEditor({ edit: chip.edit, anchor });
}

function openAdd(event: MouseEvent): void {
  editing?.openAddMenu({ fields: props.block.addable, anchor: event.currentTarget as HTMLElement });
}

// ---- Dragging the block (0.17.0, Fund 14): at its head, not while its description is typed
const canGrab = computed(
  () => Boolean(editing?.isEditable.value && editing.pressBlock) && !isDescribing.value,
);
const isLifted = computed(() => editing?.liftedId?.value === props.block.id);

function pressHead(event: PointerEvent): void {
  if (!canGrab.value) return;
  editing?.pressBlock?.({ event, block: props.block });
}

function pressSlot(event: PointerEvent): void {
  if (!editing?.isEditable.value) return;
  const name = t("blueprints.flow.slot", { name: props.block.title });
  editing.pressBlock?.({ event, block: props.block, name });
}

function openMenu(event: MouseEvent): void {
  editing?.openBlockMenu({ block: props.block, anchor: event.currentTarget as HTMLElement });
}
</script>

<style scoped>
.flow-block {
  display: grid;
  gap: 6px;
  padding: 9px 12px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--surface);
}

/* A run shown on the flow: the border says how the block did, a line below says what it did. */
.flow-block--run-ok {
  border-color: color-mix(in srgb, var(--ok) 55%, var(--line));
}

.flow-block--run-warn {
  border-color: color-mix(in srgb, var(--warn) 60%, var(--line));
}

.flow-block--run-err {
  border-color: var(--err);
  box-shadow: 0 0 0 1px var(--err);
}

.flow-block--run-run {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}

.flow-block--run-none > .flow-block__head {
  opacity: 0.55;
}

/* The ⋮ menu shows on hover of its own block only (not of every parent), always on touch. */
.flow-block__menu {
  flex: none;
  width: 28px;
  height: 28px;
  margin: -2px -6px 0 0;
  font-size: 18px;
  opacity: 0;
}

.flow-block:hover > .flow-block__head > .flow-block__menu,
.flow-block--slot-own:hover > .flow-block__menu,
.flow-block__menu:focus-visible {
  opacity: 1;
}

@media (hover: none) {
  .flow-block__menu {
    opacity: 1;
  }
}

.flow-block__adds {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.flow-block--disabled {
  border-style: dashed;
  background: var(--surface-2);
}

.flow-block--disabled .flow-block__sentence {
  opacity: 0.55;
}

.flow-block--unknown {
  border-style: dashed;
  border-color: var(--warn);
}

.flow-block__head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.flow-block__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 28px;
  height: 28px;
  margin-top: 1px;
  border-radius: 7px;
  background: var(--section-soft);
  color: var(--section-color);
  font-size: 17px;
}

.flow-block__sentence {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  line-height: 1.4;
}

.flow-block__title {
  font-weight: 600;
}

/* Folding (0.17.0, Fund 16): the arrow before the icon, like the groups of the list */
.flow-block__fold {
  flex: none;
  width: 28px;
  height: 28px;
  margin: 1px -6px 0 -6px;
  font-size: 18px;
}

.flow-block--folded > .flow-block__head > .flow-block__sentence {
  flex-wrap: nowrap;
}

.flow-block__summary {
  min-width: 0;
  overflow: hidden;
  color: var(--muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-block__mark {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 3px;
  padding: 0 7px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--warn) 16%, transparent);
  color: var(--warn);
  font-size: 12px;
  font-weight: 700;
  line-height: 20px;
  white-space: nowrap;
}

.flow-block__mark--gone {
  background: color-mix(in srgb, var(--err) 14%, transparent);
  color: var(--err);
}

/* Grabbed at the head (Fund 14); chips and buttons keep their own pointer */
.flow-block__head--grab {
  cursor: grab;
}

/* The block being dragged stays pale at its place, like a row of the list */
.flow-block--lifted {
  opacity: 0.4;
}

/* A drag rests on a folded block: it opens in a moment (F2) */
.flow-block__head--dwell {
  border-radius: 8px;
  outline: 2px dotted var(--accent);
  outline-offset: 4px;
}

/* The user's own words (Fund 17) */
.flow-block__sep {
  color: var(--faint);
}

.flow-block__description {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.flow-block--folded .flow-block__description {
  flex: none;
  max-width: 50%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-block__describe {
  flex: 1 1 220px;
  min-width: 160px;
  height: 28px;
  font-weight: 600;
}

.flow-block__over {
  margin: 0;
  color: var(--warn);
  font-size: 12.5px;
}

@media (max-width: 820px) {
  /* Phones zoom into smaller fields */
  .flow-block__describe {
    font-size: 16px;
  }
}

.flow-block__defaults {
  display: flex;
  flex: 0 0 100%;
  flex-wrap: wrap;
  gap: 2px 4px;
  /* The text starts below the title, not the padding of the first chip. */
  margin: -2px 0 0 -7px;
}

.flow-block__info {
  color: var(--muted);
  cursor: help;
}

.flow-block__tag {
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--sunken);
  color: var(--muted);
  font-size: 11px;
  font-weight: 700;
}

.flow-block__hint {
  margin: 0;
  color: var(--muted);
  font-size: 12.5px;
}

.flow-block__raw {
  margin: 0;
  padding: 8px 10px;
  overflow-x: auto;
  border-radius: 8px;
  background: var(--sunken);
  font: 12px/1.45 var(--font-mono);
}

/* Takes the dragged entity although its section may not: a condition inside "Dann". */
.flow-block__branch--open {
  border-radius: 10px;
  outline: 2px dashed var(--accent);
  outline-offset: 3px;
}

.flow-block__branch--drop {
  border-radius: 10px;
  outline: 2px solid var(--accent);
  outline-offset: 3px;
  background: var(--accent-soft);
}

.flow-block__branch {
  display: grid;
  gap: 6px;
  margin-left: 14px;
  padding-left: 14px;
  border-left: 2px solid var(--line);
}

.flow-block__branch-label {
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}
/* Blueprint places (0.17 scene A2): dashed until filled, the marked ingredient in the accent */
.flow-block__place {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  max-width: 100%;
  padding: 1px 8px;
  border: 1.5px dashed var(--line-strong);
  border-radius: 7px;
  background: var(--surface);
  color: inherit;
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.flow-block__place:hover {
  background: var(--hover);
}

.flow-block__place.flow-place--filled {
  border-style: solid;
  border-color: var(--line);
  background: var(--sunken);
}

.flow-block__place.flow-place--open {
  border-color: var(--warn);
}

.flow-block__place.flow-place--marked,
.flow-block__place.flow-place--marked:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.flow-block__place-label {
  color: var(--muted);
  font-weight: 500;
}

.flow-block__formula {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
}

.flow-block__formula-word {
  color: var(--muted);
  font-style: italic;
  font-weight: 600;
}

.flow-block__formula-toggle {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: 12.5px;
  text-decoration: underline;
  cursor: pointer;
}

.flow-block__formula-text {
  flex: 0 0 100%;
  padding: 6px 8px;
  border-radius: 7px;
  background: var(--sunken);
  font-family: var(--font-mono);
  font-size: 12px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.flow-block--slot {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  border-style: dashed;
  border-width: 1.5px;
  color: var(--muted);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.flow-block--slot:hover {
  background: var(--hover);
}

.flow-block--slot b {
  color: var(--fg);
}

.flow-block--slot.flow-place--marked,
.flow-block--slot.flow-place--marked:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
}

/* An own blueprint's place: the head marks it, the menu beside it changes it (0.17-Fund 15) */
.flow-block--slot-own {
  cursor: default;
}

.flow-block--slot-own > .flow-block__slot-head {
  flex: 1;
  min-width: 0;
}

/* A place with its own steps (0.17 point 6): a dashed frame around the lane, not a button */
.flow-block--lane {
  display: grid;
  align-items: stretch;
  gap: 8px;
  cursor: default;
}

.flow-block--lane:hover {
  background: none;
}

.flow-block--lane.flow-place--marked:hover {
  background: var(--accent-soft);
}

.flow-block__slot-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.flow-block__slot-head b {
  color: var(--fg);
}

/* The current place of the marked ingredient ("2 von 5 Stellen") */
.flow-block--place-now {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}

/* A fixed value of an own blueprint: marked with its tile (0.17), grabbed to drag it */
.flow-block__fixed {
  display: inline-flex;
  border-radius: 8px;
}

.flow-block__fixed.flow-place--marked {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
</style>
