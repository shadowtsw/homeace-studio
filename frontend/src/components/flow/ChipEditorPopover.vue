<template>
  <Teleport to="body">
    <div
      ref="popover"
      class="chip-editor"
      :class="{
        'chip-editor--sheet': isNarrow,
        'chip-editor--wide': isWide,
        'chip-editor--ways': isWide && variants.length > 0,
        'chip-editor--values': !isWide && editor.type === 'values',
        'chip-editor--rows': !isWide && editor.type === 'rows',
        'chip-editor--formula': !isWide && editor.type === 'template',
        'chip-editor--menu': isLongMenu,
        'chip-editor--over-dialog': isOverDialog,
      }"
      :style="positionStyle"
      role="dialog"
      :aria-label="edit.title"
      data-own-scroll
      @keydown.esc.stop="emit('close')"
    >
      <div class="chip-editor__head">
        <div class="chip-editor__title">{{ edit.title }}</div>
        <PopoverClose @close="emit('close')" />
      </div>

      <SegmentedControl
        v-if="variants.length > 0"
        v-model="variantKey"
        class="chip-editor__variants"
        :options="variants"
        :label="edit.title"
      />

      <EntityPicker
        v-if="editor.type === 'entity'"
        :entities="lookups.entities"
        :selected="selected"
        :domains="editor.domains"
        :device-classes="editor.deviceClasses"
        :used-ids="usedIds"
        :area-id="areaId"
        :can-pick-area="editor.areaPath !== undefined"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        @pick="pick"
        @pick-area="pickArea"
      />

      <ChoiceList
        v-else-if="listOptions"
        :options="listOptions"
        :selected="selected"
        :is-multiple="isMultiple"
        :is-searchable="listOptions.length > SEARCH_FROM"
        @pick="pick"
      />

      <template v-else-if="editor.type === 'duration'">
        <SegmentedControl
          v-if="directions.length > 0"
          v-model="direction"
          class="chip-editor__direction"
          :options="directions"
          :label="edit.title"
        />
        <div class="chip-editor__duration">
          <label v-for="part in durationParts" :key="part">
            <input
              v-model.number="duration[part]"
              class="field-input"
              type="number"
              min="0"
              :disabled="isDurationOff"
              @keydown.enter="applyInput"
            />
            <span>{{ t(`flow.units.${part}`) }}</span>
          </label>
        </div>
      </template>

      <ValuesEditor
        v-else-if="editor.type === 'values'"
        v-model:typed="typed"
        :items="chosen"
        :empty-text="isAny && editor.hasAny ? t('flow.anyState') : t('flow.edit.noValues')"
        :is-single="isSingle"
        @toggle="toggleValue"
        @add="addTyped"
        @enter="enterTyped"
      />

      <RowsEditor
        v-else-if="editor.type === 'rows'"
        class="chip-editor__fill"
        :rows="rows"
        :input="editor.input"
        :names="editor.names"
        :label="edit.title"
        :is-sentence="editor.isSentence"
        :problem="problem"
        @set="(index, value) => setRow({ index, text: value })"
        @add="addRow"
        @remove="removeRow"
        @enter="applyInput"
      />

      <!-- A formula: the formula window with HA's "Ergebnis jetzt" (0.17 #7) -->
      <FormulaEditor
        v-else-if="editor.type === 'template'"
        v-model="text"
        class="chip-editor__fill"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        is-autofocus
      />

      <textarea
        v-else-if="isMultiline"
        ref="firstInput"
        v-model="text"
        class="field-input chip-editor__area"
        rows="4"
        spellcheck="false"
      />

      <div v-else class="chip-editor__row">
        <input
          ref="firstInput"
          v-model="text"
          class="field-input"
          :type="inputType"
          :step="inputStep"
          :min="editor.type === 'number' ? editor.min : undefined"
          :max="editor.type === 'number' ? editor.max : undefined"
          autocomplete="off"
          @keydown.enter="applyInput"
        />
        <span v-if="editor.type === 'number' && editor.unit" class="chip-editor__unit">
          {{ shownUnit(editor.unit, unitWords) }}
        </span>
      </div>

      <template v-if="suggestions.length > 0 || hasAny">
        <div class="chip-editor__subtitle">{{ t("flow.edit.suggestions") }}</div>
        <div class="chip-editor__suggestions">
          <button
            v-if="hasAny"
            type="button"
            class="chip-editor__suggestion values-editor__any"
            :class="{ 'chip-editor__suggestion--on': isAny }"
            :aria-pressed="isAny"
            :title="t('flow.edit.anyStateHint')"
            @click="toggleAny"
          >
            {{ t("flow.anyState") }}
          </button>
          <button
            v-for="suggestion in suggestions"
            :key="suggestion.value"
            type="button"
            class="chip-editor__suggestion"
            :class="{ 'chip-editor__suggestion--on': isOn(suggestion.value) }"
            :title="suggestion.label === suggestion.value ? undefined : suggestion.value"
            @click="pickSuggestion(suggestion.value)"
          >
            {{ suggestion.label }}
          </button>
        </div>
      </template>

      <!-- What the popover's size leaves over, so the buttons stay at its end -->
      <div v-if="isSpaced" class="chip-editor__space" />

      <!-- On a blueprint's recipe page: why a state offers no setting (R36-6) -->
      <p v-if="note" class="chip-editor__keep" data-chip-note>{{ note }}</p>
      <!-- Why "Entfernen" is grey, said before the click (the last limit of a numeric state) -->
      <p
        v-if="canRemove && edit.keepReason"
        id="chip-editor-keep-why"
        class="chip-editor__keep"
        data-keep-reason
      >
        {{ keepText }}
      </p>
      <div v-if="canRemove || needsApply" class="chip-editor__buttons">
        <button
          v-if="canRemove"
          type="button"
          class="btn"
          :disabled="Boolean(edit.keepReason)"
          :title="edit.keepReason ? keepText : undefined"
          :aria-describedby="edit.keepReason ? 'chip-editor-keep-why' : undefined"
          data-chip-remove
          @click="emit('apply', undefined, edit.path)"
        >
          {{ t("flow.edit.remove") }}
        </button>
        <button
          v-if="needsApply"
          type="button"
          class="btn btn--primary"
          :disabled="problem !== null"
          @click="applyInput"
        >
          {{ t("flow.edit.apply") }}
        </button>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onClickOutside, useMediaQuery } from "@vueuse/core";
import { computed, nextTick, onMounted, ref, toRef } from "vue";
import { useI18n } from "vue-i18n";

import PopoverClose from "@/components/common/PopoverClose.vue";
import SegmentedControl from "@/components/common/SegmentedControl.vue";
import { useChipEditorValue } from "@/composables/flow/useChipEditorValue";
import { useTimeUnitWords } from "@/composables/texts/useTimeUnitWords";
import { useAnchoredPlacement } from "@/composables/panels/useAnchoredPlacement";
import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { ChipEdit, ConfigPath } from "@/types/editor";
import { shownUnit } from "@/utils/timeUnit";

import ChoiceList from "./ChoiceList.vue";
import EntityPicker from "./EntityPicker.vue";
import FormulaEditor from "./FormulaEditor.vue";
import RowsEditor from "./RowsEditor.vue";
import ValuesEditor from "./ValuesEditor.vue";

const props = defineProps<{
  edit: ChipEdit;
  /** The clicked chip; the popover opens next to it. */
  anchor: HTMLElement;
  isTechnicalDetailsVisible: boolean;
  /** Entities the flow already uses, suggested first by the entity picker. */
  usedIds: string[];
  /** The automation's area, for suggestions. */
  areaId: string | null;
  /** Opened from a dialog ("Je nachdem"): it lies above the dialog's scrim. */
  isOverDialog?: boolean;
  /** A line above the buttons, e.g. why a value stays fixed in a blueprint. */
  note?: string | null;
}>();

const emit = defineEmits<{
  /** The new value (undefined removes it), and its place in the config. */
  apply: [value: unknown, path: ConfigPath];
  /** A whole area instead of entities, at the target's area path. */
  applyArea: [areaPath: ConfigPath, areaId: string];
  close: [];
}>();

const { t } = useI18n();
const unitWords = useTimeUnitWords();
const lookups = useLookupsStore();

/** Lists get a search field from this length on. */
const SEARCH_FROM = 8;

const popover = ref<HTMLElement | null>(null);
const firstInput = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);
/** On phones the editor is a sheet at the bottom instead of a popover. */
const isNarrow = useMediaQuery("(max-width: 560px)");

const {
  editor,
  problem,
  variantKey,
  variants,
  isWide,
  isLongMenu,
  isMultiline,
  isMultiple,
  isSingle,
  selected,
  text,
  duration,
  durationParts,
  direction,
  directions,
  isDurationOff,
  listOptions,
  suggestions,
  isOn,
  chosen,
  isAny,
  typed,
  toggleValue,
  toggleAny,
  addTyped,
  enterTyped,
  rows,
  setRow,
  addRow,
  removeRow,
  inputType,
  inputStep,
  canRemove,
  needsApply,
  pick,
  pickSuggestion,
  pickArea,
  applyInput,
} = useChipEditorValue({
  edit: toRef(props, "edit"),
  onApply: ({ value, path }) => emit("apply", value, path),
  onApplyArea: ({ areaPath, areaId }) => emit("applyArea", areaPath, areaId),
  onClose: () => emit("close"),
});

const hasAny = computed(() => editor.value.type === "values" && editor.value.hasAny === true);
/** Fixed in size, but without a list that fills it. */
/** Why "Entfernen" is grey (R36-6): HA saves no numeric state without a limit. */
const keepText = computed(() => (props.edit.keepReason ? t("flow.edit.keepLastLimit") : ""));

const isSpaced = computed(
  () => isWide.value && editor.value.type !== "entity" && editor.value.type !== "rows",
);

// While it is open the page behind does not scroll; its own lists and the code editor do (0.17 find 6)
usePageScrollLock();

// A click on the chip itself reopens the editor (FlowView handles it), so it is not "outside".
onClickOutside(popover, () => emit("close"), { ignore: [toRef(props, "anchor")] });
const { place, positionStyle } = useAnchoredPlacement({
  panel: popover,
  anchor: toRef(props, "anchor"),
  isSheet: isNarrow,
});

onMounted(async () => {
  // The entity list, where this editor needs it
  const current = editor.value;
  const isAboutStates = current.type === "values" && current.stateOf !== undefined;

  if (isWide.value || isAboutStates) void lookups.loadEntities();

  // Next to the chip, then ready to type
  await nextTick();
  place();
  // preventScroll: focusing must not shift the panes (their overflow is hidden, but still scrollable).
  const row = popover.value?.querySelector<HTMLInputElement>(".rows-editor input");
  const input = firstInput.value ?? row;
  input?.focus({ preventScroll: true });
  if (input instanceof HTMLInputElement) input.select();
});
</script>

<style scoped>
/* The entity picker: one fixed height, so opening a criterion does not change the size. */
.chip-editor--wide {
  width: 440px;
  height: min(460px, 75vh);
}

/* Several values or rows: fixed too, so a chosen state or another row moves nothing. */
.chip-editor--values {
  height: min(380px, 75vh);
}

.chip-editor--rows {
  height: min(250px, 75vh);
}

/*
 * The formula window: wide for code, one fixed size whatever the result says (owner 08.12.).
 * Two classes, so it wins over the base rule below; on phones the sheet keeps its own width.
 */
.chip-editor.chip-editor--formula {
  height: min(520px, 82vh);
  max-height: min(520px, 82vh);
}

.chip-editor--formula:not(.chip-editor--sheet) {
  width: 520px;
}

/*
 * A column: title, search and buttons stay in view, only the list in between scrolls.
 * It stands out from the card below (owner 07.12.): a raised ground (lighter in dark versions,
 * white in light ones) and an accent frame like a marked block. Buttons and chips inside use the
 * same ground, as they use the surface elsewhere.
 */
.chip-editor {
  --surface: var(--surface-raised);
  position: fixed;
  z-index: 100;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 320px;
  max-width: calc(100vw - 24px);
  max-height: min(460px, 75vh);
  overflow: hidden;
  padding: 10px;
  border: 1px solid var(--accent);
  border-radius: 12px;
  background: var(--surface);
  box-shadow:
    var(--shadow),
    0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent);
}

/* Opened from a dialog: above its scrim (DialogFrame lies at 110) */
.chip-editor--over-dialog {
  z-index: 120;
}

/* A number or an entity: room for the picker from the start, so changing over moves nothing. */
.chip-editor--ways {
  height: min(400px, 75vh);
}

/* Long menus: wide, two columns, and only the list scrolls (search and title stay). */
.chip-editor--menu {
  display: flex;
  flex-direction: column;
  width: 520px;
  max-height: min(640px, 82vh);
  overflow: hidden;
}

.chip-editor--menu :deep(.choice-list) {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.chip-editor--menu :deep(.choice-list__items) {
  flex: 1;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  align-content: start;
  min-height: 0;
  max-height: none;
}

.chip-editor--menu :deep(.choice-list__main small) {
  font-family: var(--font-body);
}

.chip-editor--sheet {
  left: 12px;
  right: 12px;
  bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  width: auto;
  max-width: none;
}

.chip-editor__title,
.chip-editor__subtitle {
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.chip-editor__head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.chip-editor__title {
  padding: 2px 2px 0;
}

.chip-editor__row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.chip-editor__unit {
  color: var(--muted);
  font-weight: 600;
}

/* One column per field: three, or four with days. */
.chip-editor__duration {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 8px;
}

.chip-editor__direction,
.chip-editor__variants {
  justify-self: start;
  align-self: flex-start;
  max-width: 100%;
}

.chip-editor__duration input:disabled {
  opacity: 0.45;
}

.chip-editor__duration label {
  display: grid;
  gap: 3px;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}

.chip-editor__area {
  height: auto;
  min-height: 90px;
  padding: 8px 10px;
  resize: vertical;
  line-height: 1.45;
}

.chip-editor__suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.chip-editor__suggestion {
  padding: 4px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  color: var(--muted);
  font-size: 12.5px;
  cursor: pointer;
}

.chip-editor__suggestion:hover {
  border-color: var(--line-strong);
  color: var(--fg);
}

.chip-editor__suggestion--on {
  border-color: var(--fg);
  background: var(--fg);
  color: var(--bg);
}

.chip-editor > * {
  flex: none;
}

/* The room a fixed size leaves goes to what can scroll. */
.chip-editor--values > .chip-editor__suggestions {
  flex: 1 1 auto;
  align-content: flex-start;
  min-height: 0;
  overflow: auto;
}

.chip-editor > .chip-editor__fill,
.chip-editor > .chip-editor__space {
  flex: 1 1 auto;
  min-height: 0;
}

.chip-editor > .entity-picker,
.chip-editor > .choice-list {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
}

.chip-editor :deep(.entity-picker__list),
.chip-editor :deep(.choice-list__items) {
  flex: 1 1 auto;
  min-height: 0;
  max-height: none;
}

.chip-editor__keep {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.4;
  text-align: right;
}

.chip-editor__buttons {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
</style>
