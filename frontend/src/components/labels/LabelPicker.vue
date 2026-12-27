<template>
  <div
    ref="panel"
    class="label-picker"
    role="dialog"
    :aria-label="t('labels.title')"
    :style="style"
  >
    <LabelEditForm
      v-if="editing"
      :key="editing.labelId"
      :label="editing"
      :labels="labels"
      :entry-count="counts[editing.labelId] ?? 0"
      :is-busy="isBusy"
      @save="(fields) => emit('update', editing!.labelId, fields)"
      @delete="emit('delete', editing!)"
      @back="editing = null"
    />

    <template v-else>
      <div class="label-picker__title">{{ t("labels.title") }}</div>
      <input
        ref="search"
        v-model="query"
        class="field-input label-picker__search"
        :placeholder="t('labels.search')"
        autocomplete="off"
        @keydown.enter.prevent="onEnter"
      />
      <div class="label-picker__list" data-own-scroll>
        <div v-for="label in shown" :key="label.labelId" class="label-picker__row">
          <button
            type="button"
            class="label-picker__pick"
            v-bind="picking.dim(label.labelId)"
            @click="pick(label.labelId)"
          >
            <span class="mdi label-picker__check" :class="checkIcon(label.labelId)" />
            <LabelChip :label="label" />
            <small>{{ counts[label.labelId] ?? 0 }}</small>
          </button>
          <button
            type="button"
            class="icon-btn label-picker__edit"
            :title="t('labels.edit', { name: label.name })"
            :aria-label="t('labels.edit', { name: label.name })"
            @click="editing = label"
          >
            <span class="mdi mdi-pencil-outline" />
          </button>
        </div>
        <p v-if="labels.length === 0 && !query.trim()" class="label-picker__empty">
          {{ t("labels.emptyList") }}
        </p>
        <button
          v-if="canCreate"
          type="button"
          class="label-picker__create"
          v-bind="picking.dim(null)"
          @click="create"
        >
          <span class="mdi mdi-plus" />
          <span>
            {{ t("labels.create", { name: query.trim() }) }}
            <small>{{ t("labels.createSub") }}</small>
          </span>
        </button>
      </div>
      <LabelPickerFoot :reason="picking.shown.value" />
      <!-- Clicking next to it closes too, but beginners look for a button. Ticks act at once, so "Fertig", not "Schließen". -->
      <div class="label-picker__done">
        <button type="button" class="btn" @click="emit('close')">{{ t("labels.done") }}</button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onClickOutside, onKeyStroke, useEventListener } from "@vueuse/core";
import { computed, nextTick, onMounted, ref, toRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { useCloseWhenFieldScrolls } from "@/composables/panels/useCloseWhenFieldScrolls";
import { useNoCoverPlacement } from "@/composables/panels/useNoCoverPlacement";
import { useLabelPick } from "@/composables/labels/useLabelPick";
import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";
import type { LabelFields } from "@/services/labelsService";
import type { Label } from "@/types/entry";

import LabelChip from "./LabelChip.vue";
import LabelEditForm from "./LabelEditForm.vue";
import LabelPickerFoot from "./LabelPickerFoot.vue";

const props = defineProps<{
  /** The label field it belongs to: the picker opens next to it and never covers it. */
  field: HTMLElement;
  labels: Label[];
  /** Ticked labels; `partialIds` are on some of several entries (Mehrfachauswahl). */
  checkedIds: readonly string[];
  partialIds?: readonly string[];
  /** How many entries carry each label. */
  counts: Record<string, number>;
  isBusy: boolean;
  /** How many the one entry has in HA, and why a label cannot be added: see useLabelPick. */
  labelCountInHa?: number;
  addBlockedBy?: (labelId: string | null) => string | null;
}>();

const emit = defineEmits<{
  toggle: [labelId: string];
  create: [name: string];
  update: [labelId: string, fields: LabelFields];
  delete: [label: Label];
  close: [];
}>();

const { t } = useI18n();
const query = ref("");
const editing = ref<Label | null>(null);
const panel = useTemplateRef("panel");
const search = useTemplateRef("search");
const placement = useNoCoverPlacement({ field: toRef(props, "field"), panel });
const style = placement.style;

const shown = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase();
  return props.labels.filter((label) => label.name.toLocaleLowerCase().includes(needle));
});
const exact = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase();
  return props.labels.find((label) => label.name.toLocaleLowerCase() === needle) ?? null;
});
const canCreate = computed(() => query.value.trim() !== "" && exact.value === null);

function checkIcon(labelId: string): string {
  if (props.checkedIds.includes(labelId)) return "mdi-checkbox-marked label-picker__check--on";
  if (props.partialIds?.includes(labelId)) return "mdi-minus-box label-picker__check--on";
  return "mdi-checkbox-blank-outline";
}

// At the label limit a click that would add one says why; taking one away always works
const picking = useLabelPick(props);
const pick = (labelId: string) => picking.run(labelId, () => emit("toggle", labelId));

/** Enter: the label with exactly this name is ticked, otherwise a new one is made. */
function onEnter(): void {
  if (exact.value) pick(exact.value.labelId);
  else if (canCreate.value) create();
}

function create(): void {
  picking.run(null, () => {
    emit("create", query.value.trim());
    query.value = "";
  });
}

// Ticking adds chips to the field; after each change the picker checks it still does not cover them
watch(
  () => [props.checkedIds, props.partialIds, props.labels, editing.value],
  () => void nextTick(placement.place),
  { deep: true },
);
// Saved (the label changed in HA) or deleted (it is gone): back to the list, as in the dummy.
// A failed save changes nothing, so the form stays with its input.
watch(
  () => props.labels,
  (labels) => {
    const open = editing.value;
    if (!open) return;
    const fresh = labels.find((label) => label.labelId === open.labelId);
    const isChanged =
      !fresh || fresh.name !== open.name || fresh.color !== open.color || fresh.icon !== open.icon;
    if (isChanged) editing.value = null;
  },
);
onMounted(async () => {
  await nextTick();
  placement.place();
  // Without scrolling: the page behind would move, and an open label picker would take that for
  // the user scrolling away
  search.value?.focus({ preventScroll: true });
});

// Only the button that opens it is not "outside" (it toggles); the rest of the field is, so a click
// next to the chips closes it (owner's feedback: the whole label row used to keep it open)
onClickOutside(panel, () => emit("close"), { ignore: ["[data-label-toggle]"] });
onKeyStroke("Escape", () => (editing.value ? (editing.value = null) : emit("close")));
useEventListener(window, "resize", () => emit("close"));
// The page behind does not scroll with wheel or finger while it is open; only its list does
usePageScrollLock();
// Fixed in the window: when its field scrolls away anyway (scrollbar, keyboard), it closes
useCloseWhenFieldScrolls({
  field: toRef(props, "field"),
  isOwnScroll: placement.isOwnScroll,
  onClose: () => emit("close"),
});
</script>

<style scoped>
.label-picker {
  position: fixed;
  z-index: var(--layer-120);
  display: flex;
  flex-direction: column;
  width: min(340px, calc(100vw - 24px));
  max-height: min(460px, 80vh);
  padding: 8px;
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.label-picker__title {
  padding: 4px 6px 8px;
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.label-picker__search {
  margin-bottom: 6px;
}

.label-picker__list {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.label-picker__row {
  display: flex;
  align-items: center;
  border-radius: 8px;
}

.label-picker__row:hover {
  background: var(--hover);
}

.label-picker__pick {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 6px 8px;
  border: 0;
  background: none;
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

/* Adding at the label limit: dimmed like `.btn.btn--dimmed`, still clickable to say why. */
.label-picker__pick.btn--dimmed,
.label-picker__create.btn--dimmed {
  opacity: 0.5;
}

.label-picker__pick small {
  margin-left: auto;
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-variant-numeric: tabular-nums;
}

.label-picker__check {
  color: var(--faint);
  font-size: var(--font-size-18);
}

.label-picker__check--on {
  color: var(--accent);
}

/* The pencil shows on hover; on touch it is always there. */
.label-picker__edit {
  margin-right: 2px;
  opacity: 0;
}

.label-picker__row:hover .label-picker__edit,
.label-picker__edit:focus-visible {
  opacity: 1;
}

@media (hover: none) {
  .label-picker__edit {
    opacity: 1;
  }
}

.label-picker__create {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  margin-top: 4px;
  padding: 8px;
  border: 0;
  border-top: 1px solid var(--line);
  background: none;
  color: var(--fg);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.label-picker__create:hover {
  background: var(--hover);
}

.label-picker__create small {
  display: block;
  color: var(--muted);
  font-size: var(--font-size-11-5);
}

.label-picker__empty {
  margin: 10px 8px;
  color: var(--muted);
  font-size: var(--font-size-13);
}

.label-picker__done {
  display: flex;
  justify-content: flex-end;
  padding: 8px 2px 0;
}
</style>
