<template>
  <component
    :is="isButton ? 'button' : 'span'"
    :type="isButton ? 'button' : undefined"
    class="flow-block-chip"
    :class="[
      `flow-block-chip--${kind}`,
      {
        'flow-block-chip--editable': isEditable,
        'flow-block-chip--missing': isMissing,
        'flow-block-chip--gone': isGone || formulaLook?.hasUnknown,
        'flow-block-chip--list': isList,
        'flow-block-chip--formula': formulaLook?.kind === 'formula',
      },
    ]"
    :data-path="path"
    :data-formula="formulaLook?.kind"
    :title="formulaTitle ?? cutTitle"
    v-bind="$attrs"
    @click="(event: MouseEvent) => emit('open', event)"
  >
    <span v-if="icon" class="mdi" :class="icon" />
    <!-- The space stays in the text: copied or read out, "Übergang 30 s" must not become one word -->
    <span v-if="label" class="flow-block-chip__label">{{ `${label} ` }}</span>
    <!-- Several entities: one small chip each, so every name reads on its own (owner 28.11.) -->
    <template v-if="isList">
      <span v-for="(item, index) in shownItems" :key="index" class="flow-block-chip__item">
        {{ item }}<SameNameId :entity-id="itemIds?.[index]" />
      </span>
    </template>
    <FlowChipFormula v-else-if="formulaLook" :look="formulaLook" :text="text" />
    <template v-else>{{ shownText }}<SameNameId :entity-id="sameNameId" /></template>
  </component>
  <!-- Its own button next to the chip: the chip itself opens the editor -->
  <button
    v-if="isLong"
    class="text-link flow-block-chip__more"
    type="button"
    :aria-expanded="isExpanded"
    @click="isExpanded = !isExpanded"
  >
    {{ isExpanded ? t("flow.listLess") : t("flow.listMore", { count: hidden }, hidden) }}
  </button>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import SameNameId from "@/components/common/SameNameId.vue";
import type { BlockChip, FormulaLook } from "@/types/editor";

import FlowChipFormula from "./FlowChipFormula.vue";

/** A long entity list shows this many names, the rest unfolds (owner 28.11., ~80 batteries). */
const LIST_PREVIEW = 5;
/** A text marked as to be cut (`isCut`) shows this many characters. */
const CUT_LENGTH = 120;

/**
 * One chip of a block: an entity, a value or a text in its sentence, a field at HA's default in the
 * line below (`default`), or "+ Option" (`add`). Other attributes go onto the chip itself, not onto
 * "mehr" beside it (a tile's duration names its ingredient, 0.17.3).
 */
defineOptions({ inheritAttrs: false });

const props = defineProps<{
  kind: BlockChip["kind"] | "default" | "add";
  text: string;
  /** Field name in front of the value, e.g. "Für mindestens". */
  label?: string;
  /** An mdi icon in front of the text, for "+ Hinzufügen". */
  icon?: string;
  /** Opens the chip's editor when clicked; only while the flow can be edited. */
  isEditable?: boolean;
  isMissing?: boolean;
  isGone?: boolean;
  /** A long text is cut; the whole of it shows on hover. */
  isCut?: boolean;
  /** The names of an entity list; more than five fold away. */
  items?: string[];
  /** The ID of its one entity, whose name another one has too: small and grey after the name. */
  sameNameId?: string;
  /** The same for a list, beside `items`: an ID where the name is double, else null. */
  itemIds?: (string | null)[];
  /** Where its value sits in the config ("triggers.0.options.for"). */
  path?: string;
  /** The value is a formula (#7): words for a simple pattern, else the formula; red for a typo. */
  formulaLook?: FormulaLook;
}>();

const emit = defineEmits<{
  /** Clicked; the block opens the editor or the add menu next to the chip. */
  open: [event: MouseEvent];
}>();

const { t } = useI18n();
const isExpanded = ref(false);

/** Editable chips and "+ Hinzufügen" can be clicked; the others are plain text. */
const isButton = computed(() => props.isEditable || props.kind === "add");
const isList = computed(() => (props.items?.length ?? 0) > 1);
const isLong = computed(() => (props.items?.length ?? 0) > LIST_PREVIEW);
const hidden = computed(() => (props.items?.length ?? 0) - LIST_PREVIEW);
const shownItems = computed(() =>
  isLong.value && !isExpanded.value
    ? (props.items ?? []).slice(0, LIST_PREVIEW)
    : (props.items ?? []),
);

const isTooLong = computed(() => props.isCut === true && props.text.length > CUT_LENGTH);
const shownText = computed(() =>
  isTooLong.value ? `${props.text.slice(0, CUT_LENGTH)}…` : props.text,
);
const cutTitle = computed(() => (isTooLong.value ? props.text : undefined));

/**
 * The formula itself on hover, since the chip shows words, or cuts a long one that has no window to
 * show it; and why it is red.
 */
const formulaTitle = computed(() => {
  const look = props.formulaLook;
  if (!look) return undefined;

  const unknown = look.hasUnknown ? t("flow.formula.unknownEntity") : "";
  return (
    [unknown, look.kind === "formula" && props.isEditable ? "" : props.text]
      .filter(Boolean)
      .join("\n") || undefined
  );
});
</script>

<style scoped>
.flow-block-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  max-width: 100%;
  padding: 2px 9px;
  border-radius: var(--radius-sm);
  background: var(--sunken);
  font-size: var(--font-size-13-5);
  font-weight: 600;
}

button.flow-block-chip {
  border: 0;
  color: inherit;
  font-family: inherit;
  line-height: inherit;
  text-align: left;
}

.flow-block-chip--editable {
  cursor: pointer;
  box-shadow: inset 0 -2px 0 var(--line-strong);
  transition: background 0.12s;
}

.flow-block-chip--editable:hover {
  background: var(--line);
}

.flow-block-chip__more {
  padding: 2px 4px;
  font-size: var(--font-size-12-5);
}

/* Names an entity HA no longer has (check-up): red. */
.flow-block-chip--gone,
.flow-block-chip--gone.flow-block-chip--entity {
  background: var(--err-soft);
  color: var(--err);
  box-shadow: inset 0 0 0 1.5px var(--err);
}

/* A required value is still empty: outlined in the warning color, like in the click dummy. */
.flow-block-chip--missing,
.flow-block-chip--missing.flow-block-chip--entity {
  background: transparent;
  box-shadow: inset 0 0 0 1.5px var(--warn);
  color: var(--warn);
}

.flow-block-chip--missing.flow-block-chip--editable:hover {
  background: var(--warn-soft);
}

.flow-block-chip--add {
  align-items: center;
  background: transparent;
  color: var(--faint);
  font-weight: 500;
  cursor: pointer;
}

.flow-block-chip--add:hover {
  background: var(--sunken);
  color: var(--fg);
}

/* At HA's default, or a trigger's ID: quiet text, with the thin line of all that can be changed. */
.flow-block-chip--default {
  padding: 1px 7px;
  background: transparent;
  color: var(--muted);
  font-size: var(--font-size-12-5);
  font-weight: 500;
}

button.flow-block-chip--default {
  box-shadow: inset 0 -1px 0 var(--line);
}

button.flow-block-chip--default:hover {
  background: var(--sunken);
  color: var(--fg);
}

.flow-block-chip--default .flow-block-chip__label {
  color: var(--faint);
}

.flow-block-chip--entity {
  background: var(--section-soft);
  box-shadow: inset 0 -2px 0 color-mix(in srgb, var(--section-color) 40%, transparent);
}

.flow-block-chip--entity.flow-block-chip--editable:hover {
  background: color-mix(in srgb, var(--section-color) 22%, var(--surface));
}

/*
 * An entity list: the chip itself steps back (no fill, no line) and each name is a small chip of
 * its own in the entity look. The whole group still opens the picker for the list.
 */
.flow-block-chip--list,
.flow-block-chip--list.flow-block-chip--entity,
.flow-block-chip--list.flow-block-chip--entity.flow-block-chip--editable:hover {
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 0;
  background: none;
  box-shadow: none;
}

.flow-block-chip__item {
  padding: 2px 9px;
  border-radius: var(--radius-sm);
  background: var(--section-soft, var(--sunken));
  box-shadow: inset 0 -2px 0
    color-mix(in srgb, var(--section-color, var(--line-strong)) 40%, transparent);
  transition: background 0.12s;
}

.flow-block-chip--editable:hover .flow-block-chip__item {
  background: color-mix(in srgb, var(--section-color, var(--line-strong)) 22%, var(--surface));
}

.flow-block-chip--gone .flow-block-chip__item {
  background: var(--err-soft);
  color: var(--err);
}

/* A formula as it is written, on one line (FlowChipFormula) */
.flow-block-chip--formula {
  align-items: center;
  max-width: min(100%, 520px);
}

.flow-block-chip__label {
  /* A long value may wrap; a label only when it is longer than this (a script's own field name). */
  flex: none;
  max-width: 220px;
  color: var(--muted);
  font-size: var(--font-size-12);
  font-weight: 500;
}

/* A narrow block leaves the value no room beside its label: it goes on right after it, like text
   (0.17.1, Fund 49); the margin and the space in the text make the gap of a wide chip */
@container flow-head (max-width: 440px) {
  .flow-block-chip:not(.flow-block-chip--list, .flow-block-chip--add) {
    display: inline-block;
  }

  .flow-block-chip__label {
    margin-right: 2px;
  }
}
</style>
