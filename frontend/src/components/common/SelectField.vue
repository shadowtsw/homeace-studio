<template>
  <!-- Phones: the native picker is the better touch UI there (Guidelines stacks/vue.md) -->
  <select
    v-if="isTouch"
    ref="native"
    v-bind="$attrs"
    class="field-input"
    :value="selectedIndex"
    :disabled="disabled"
    @change="pickIndex(Number(($event.target as HTMLSelectElement).value))"
  >
    <option v-for="(option, index) in options" :key="String(option.value)" :value="index">
      {{ option.label }}
    </option>
  </select>

  <div v-else ref="root" class="select-field" :class="{ 'select-field--up': opensUp }">
    <button
      ref="button"
      v-bind="$attrs"
      type="button"
      class="field-input select-field__button"
      role="combobox"
      aria-haspopup="listbox"
      :aria-expanded="isOpen"
      :aria-controls="listId"
      :aria-activedescendant="isOpen && active >= 0 ? optionId(active) : undefined"
      :disabled="disabled"
      @click="isOpen ? close() : open()"
      @keydown="onKey"
    >
      <span class="select-field__label">{{ selected?.label ?? placeholder ?? "" }}</span>
      <span class="mdi mdi-chevron-down select-field__chevron" aria-hidden="true" />
    </button>

    <!-- mousedown.prevent: a click anywhere in the list keeps the focus (and Escape) on the button -->
    <ul
      v-if="isOpen"
      :id="listId"
      ref="list"
      class="select-field__list"
      role="listbox"
      data-own-scroll
      @mousedown.prevent
    >
      <li
        v-for="(option, index) in options"
        :id="optionId(index)"
        :key="String(option.value)"
        role="option"
        :aria-selected="index === selectedIndex"
        :class="{
          'select-field__option--active': index === active,
          'select-field__option--selected': index === selectedIndex,
        }"
        @mousedown.prevent="pickIndex(index)"
        @mousemove="active = index"
      >
        <span class="select-field__option-label">{{ option.label }}</span>
        <span v-if="index === selectedIndex" class="mdi mdi-check" aria-hidden="true" />
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts" generic="T extends string | number | null">
import { onClickOutside, useMediaQuery } from "@vueuse/core";
import { computed, nextTick, onBeforeUnmount, ref, useId, useTemplateRef } from "vue";

import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";
import { useOpensUp } from "@/composables/useOpensUp";

export type SelectOption<V> = { value: V; label: string };

/**
 * A choice in HomeAce's own look instead of the browser's <select> (Guidelines stacks/vue.md): a
 * button with the chosen label, a list in the app's colours below it (above it near the bottom of a
 * window). Keyboard like a native one: ↑↓ Home End move, Enter or Space pick, Escape closes only the
 * list, typing a letter jumps to the next option starting with it. `class`, `id`, `aria-label` and
 * `title` go to the button. On touch screens it stays the native picker.
 */
defineOptions({ inheritAttrs: false });

const props = defineProps<{
  options: readonly SelectOption<T>[];
  disabled?: boolean;
  /** Shown while the value matches no option. */
  placeholder?: string;
}>();

const value = defineModel<T>({ required: true });

/** Room the list needs below the field; with less there, it opens upwards. */
const LIST_ROOM = 290;
/** Letters typed within this time count as one search ("ka" finds "Kategorie"). */
const TYPE_AHEAD_MS = 700;

const isTouch = useMediaQuery("(pointer: coarse)");
const root = useTemplateRef<HTMLElement>("root");
const button = useTemplateRef<HTMLButtonElement>("button");
const native = useTemplateRef<HTMLSelectElement>("native");
const list = useTemplateRef<HTMLElement>("list");
const { opensUp, place } = useOpensUp(root);
const isOpen = ref(false);
const active = ref(-1);
const listId = useId();
let typed = "";
let typedTimer: ReturnType<typeof setTimeout> | undefined;

const selectedIndex = computed(() => props.options.findIndex((item) => item.value === value.value));
const selected = computed(() => props.options[selectedIndex.value]);

const optionId = (index: number): string => `${listId}-${index}`;

function open(): void {
  if (props.disabled || !props.options.length) return;
  place(LIST_ROOM);
  isOpen.value = true;
  active.value = Math.max(selectedIndex.value, 0);
  void showActive();
}

function close(): void {
  isOpen.value = false;
}

function pickIndex(index: number): void {
  const option = props.options[index];
  if (option) value.value = option.value;
  close();
  button.value?.focus();
}

async function showActive(): Promise<void> {
  await nextTick();
  list.value?.children[active.value]?.scrollIntoView({ block: "nearest" });
}

function move(to: number): void {
  const count = props.options.length;
  active.value = Math.min(Math.max(to, 0), count - 1);
  void showActive();
}

/** Jumps to the next option whose label starts with what was typed just now. */
function typeAhead(letter: string): void {
  clearTimeout(typedTimer);
  typed += letter.toLowerCase();
  typedTimer = setTimeout(() => (typed = ""), TYPE_AHEAD_MS);

  const count = props.options.length;
  const current = isOpen.value ? active.value : selectedIndex.value;
  const from = typed.length === 1 ? current + 1 : Math.max(current, 0);
  for (let step = 0; step < count; step++) {
    const index = (from + step) % count;
    if (props.options[index]?.label.toLowerCase().startsWith(typed)) {
      if (isOpen.value) move(index);
      else pickIndex(index);
      return;
    }
  }
}

function onKey(event: KeyboardEvent): void {
  const { key } = event;
  if (!isOpen.value) {
    if (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" || key === " ") open();
    else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) typeAhead(key);
    else return;
  } else if (key === "ArrowDown") move(active.value + 1);
  else if (key === "ArrowUp") move(active.value - 1);
  else if (key === "Home") move(0);
  else if (key === "End") move(props.options.length - 1);
  else if (key === "Enter" || key === " ") pickIndex(active.value);
  else if (key === "Escape") close();
  else if (key === "Tab") {
    close();
    return;
  } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
    typeAhead(key);
  } else return;
  // Escape closes only the list, never the dialog around it
  event.preventDefault();
  event.stopPropagation();
}

onClickOutside(root, close);
// Scrolling the list stays in the list: the page behind stands still (0.17-Fund 6)
usePageScrollLock(isOpen);
onBeforeUnmount(() => clearTimeout(typedTimer));

/** Focuses the field, e.g. as the first field of a dialog. */
function focus(): void {
  (isTouch.value ? native.value : button.value)?.focus();
}

defineExpose({ focus });
</script>

<style scoped>
.select-field {
  position: relative;
  min-width: 0;
}

.select-field__button {
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  cursor: pointer;
}

.select-field__button:disabled {
  cursor: default;
  opacity: 0.6;
}

.select-field__label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.select-field__chevron {
  color: var(--faint);
  transition: transform 0.15s;
}

.select-field__button[aria-expanded="true"] .select-field__chevron {
  transform: rotate(180deg);
}

.select-field__list {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: var(--layer-20);
  min-width: 100%;
  max-width: min(420px, 90vw);
  max-height: 280px;
  margin: 0;
  padding: 4px;
  overflow: auto;
  list-style: none;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow);
}

.select-field--up .select-field__list {
  top: auto;
  bottom: calc(100% + 4px);
}

.select-field__list li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: var(--font-size-13);
  white-space: nowrap;
  cursor: pointer;
}

.select-field__option-label {
  flex: 1;
}

.select-field__list .mdi-check {
  color: var(--accent);
}

.select-field__option--selected {
  font-weight: 600;
}

.select-field__option--active {
  background: var(--accent-soft);
}
</style>
