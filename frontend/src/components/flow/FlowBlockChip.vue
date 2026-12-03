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
        'flow-block-chip--gone': isGone,
        'flow-block-chip--list': isList,
      },
    ]"
    :data-path="path"
    @click="(event: MouseEvent) => emit('open', event)"
  >
    <span v-if="icon" class="mdi" :class="icon" />
    <span v-if="label" class="flow-block-chip__label">{{ label }}</span>
    <!-- Several entities: one small chip each, so every name reads on its own (owner 28.11.) -->
    <template v-if="isList">
      <span v-for="(item, index) in shownItems" :key="index" class="flow-block-chip__item">
        {{ item }}
      </span>
    </template>
    <template v-else>{{ text }}</template>
  </component>
  <!-- Its own button next to the chip: the chip itself opens the editor -->
  <button
    v-if="isLong"
    class="flow-block-chip__more"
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

import type { BlockChip } from "@/types/editor";

/** A long entity list shows this many names, the rest unfolds (owner 28.11., ~80 batteries). */
const LIST_PREVIEW = 5;

/**
 * One chip of a block: an entity, a value or a text in its sentence, a field at HA's default in the
 * line below (`default`), or "+ Option" (`add`).
 */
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
  /** The names of an entity list; more than five fold away. */
  items?: string[];
  /** Where its value sits in the config ("triggers.0.options.for"). */
  path?: string;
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
</script>

<style scoped>
.flow-block-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  max-width: 100%;
  padding: 2px 9px;
  border-radius: 7px;
  background: var(--sunken);
  font-size: 13.5px;
  font-weight: 600;
  overflow-wrap: anywhere;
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
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.flow-block-chip__more:hover {
  text-decoration: underline;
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

/* At HA's default: quiet text, with the thin line of everything that can be changed. */
button.flow-block-chip--default {
  padding: 1px 7px;
  background: transparent;
  box-shadow: inset 0 -1px 0 var(--line);
  color: var(--muted);
  font-size: 12.5px;
  font-weight: 500;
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
  border-radius: 7px;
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

.flow-block-chip__label {
  /* A long value may wrap; the short label in front of it must not break mid-word. */
  flex: none;
  white-space: nowrap;
  color: var(--muted);
  font-size: 12px;
  font-weight: 500;
}
</style>
