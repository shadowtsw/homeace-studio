<template>
  <div ref="root" class="text-suggest">
    <input
      ref="input"
      v-model="text"
      class="field-input text-suggest__input"
      role="combobox"
      autocomplete="off"
      :aria-expanded="isOpen"
      :aria-label="label"
      :placeholder="placeholder"
      :maxlength="maxlength"
      @focus="isOpen = true"
      @input="onInput"
      @keydown="onKey"
    />
    <ul
      v-if="isOpen && matches.length > 0"
      class="text-suggest__list"
      role="listbox"
      data-own-scroll
    >
      <li
        v-for="(item, index) in matches"
        :key="item"
        role="option"
        :aria-selected="index === active"
        :class="{ 'is-active': index === active }"
        @mousedown.prevent="pick(item)"
        @mousemove="active = index"
      >
        {{ item }}
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { onClickOutside } from "@vueuse/core";
import { computed, ref, useTemplateRef } from "vue";

import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";

/**
 * A text field with suggestions in HomeAce's own look (no browser datalist, Guidelines
 * stacks/vue.md): the suggestions that contain the typed text, ↑↓ and Enter to pick, Escape closes
 * the list (a second Escape reaches the field's owner).
 */
const props = defineProps<{
  suggestions: readonly string[];
  label: string;
  placeholder?: string;
  maxlength?: number;
}>();

const text = defineModel<string>({ required: true });

const MAX_SHOWN = 8;

const root = useTemplateRef("root");
const input = useTemplateRef("input");
const isOpen = ref(false);
const active = ref(-1);

const matches = computed(() => {
  const needle = text.value.trim().toLowerCase();
  return props.suggestions
    .filter((item) => item.toLowerCase().includes(needle) && item.toLowerCase() !== needle)
    .slice(0, MAX_SHOWN);
});

function onInput(): void {
  isOpen.value = true;
  active.value = -1;
}

function onKey(event: KeyboardEvent): void {
  if (!isOpen.value || !matches.value.length) return;

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    const count = matches.value.length;
    active.value = (active.value + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
  } else if (event.key === "Enter" && active.value >= 0) {
    pick(matches.value[active.value] as string);
  } else if (event.key === "Escape") {
    isOpen.value = false;
  } else {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
}

function pick(item: string): void {
  text.value = item;
  isOpen.value = false;
  active.value = -1;
  input.value?.focus();
}

onClickOutside(root, () => (isOpen.value = false));
// Scrolling the matches stays in them: the page behind stands still (0.17-Fund 6)
usePageScrollLock(() => isOpen.value && matches.value.length > 0);

defineExpose({ input });
</script>

<style scoped>
.text-suggest {
  position: relative;
  min-width: 0;
}

.text-suggest__input {
  width: 100%;
}

.text-suggest__list {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 5;
  min-width: 100%;
  max-height: 260px;
  margin: 0;
  padding: 4px;
  overflow: auto;
  list-style: none;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow);
}

.text-suggest__list li {
  padding: 5px 10px;
  border-radius: 6px;
  font-size: var(--font-size-13);
  white-space: nowrap;
  cursor: pointer;
}

.text-suggest__list li.is-active {
  background: var(--accent-soft);
}
</style>
