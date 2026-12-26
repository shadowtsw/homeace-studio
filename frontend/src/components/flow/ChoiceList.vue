<template>
  <div class="choice-list">
    <input
      v-if="isSearchable"
      ref="searchInput"
      v-model="query"
      class="field-input choice-list__search"
      type="search"
      autocomplete="off"
      :placeholder="t('flow.edit.search')"
    />
    <div class="choice-list__items" role="listbox" :aria-multiselectable="isMultiple">
      <template v-for="option in visibleOptions" :key="option.value">
        <div
          v-if="option.heading && !query.trim()"
          class="choice-list__heading"
          role="presentation"
        >
          {{ option.heading }}
        </div>
        <!-- A line to read (how a menu goes on, why something is missing), like the context menu -->
        <p v-if="option.isNote" class="choice-list__note" role="presentation">
          <span v-if="option.icon" class="mdi choice-list__icon" :class="option.icon" />
          <span>{{ option.label }}</span>
        </p>
        <button
          v-else
          type="button"
          role="option"
          class="choice-list__item"
          :class="{ 'choice-list__item--danger': option.isDanger }"
          :aria-selected="selected.includes(option.value)"
          :disabled="option.isDisabled"
          @click="emit('pick', option.value)"
        >
          <span v-if="option.icon" class="mdi choice-list__icon" :class="option.icon" />
          <span class="choice-list__main">
            <span>{{ option.label }}</span>
            <small v-if="option.sub" :class="{ 'choice-list__sub--plain': option.isSubPlain }">{{
              option.sub
            }}</small>
          </span>
          <span v-if="selected.includes(option.value)" class="mdi mdi-check choice-list__check" />
        </button>
      </template>
      <p v-if="visibleOptions.length === 0" class="choice-list__empty">
        {{ t("flow.edit.nothingFound") }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { ChoiceOption } from "@/types/editor";

export type ListOption = ChoiceOption;

/** Long lists (1700+ entities) only show this many until the user searches. */
const MAX_VISIBLE = 250;

const props = defineProps<{
  options: ListOption[];
  selected: string[];
  isMultiple: boolean;
  isSearchable: boolean;
}>();

const emit = defineEmits<{ pick: [value: string] }>();

const { t } = useI18n();

const query = ref("");
const searchInput = ref<HTMLInputElement | null>(null);

const visibleOptions = computed(() => {
  const needle = query.value.trim().toLowerCase();
  const matching = needle
    ? props.options.filter(
        (option) =>
          option.label.toLowerCase().includes(needle) ||
          option.value.toLowerCase().includes(needle),
      )
    : props.options;

  return matching.slice(0, MAX_VISIBLE);
});

onMounted(() => searchInput.value?.focus({ preventScroll: true }));
</script>

<style scoped>
.choice-list {
  display: grid;
  gap: 6px;
  min-height: 0;
}

.choice-list__items {
  display: grid;
  gap: 1px;
  max-height: 280px;
  overflow: auto;
}

.choice-list__item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 9px;
  border: 0;
  border-radius: 8px;
  background: none;
  text-align: left;
  cursor: pointer;
}

.choice-list__item:hover:not(:disabled),
.choice-list__item:focus-visible {
  background: var(--hover);
}

/* Not possible here: grey, and the second line says why (as in the context menu) */
.choice-list__item:disabled,
.choice-list__item:disabled .choice-list__icon {
  color: var(--faint);
  cursor: not-allowed;
}

.choice-list__note {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0;
  padding: 8px 9px;
  color: var(--muted);
  font-size: var(--font-size-12-5);
  line-height: 1.4;
}

/* A new group; in the wide two-column form it takes the whole line. */
.choice-list__heading {
  grid-column: 1 / -1;
  padding: 9px 9px 3px;
  border-top: 1px solid var(--line);
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  letter-spacing: 0.05em;
}

.choice-list__heading:not(:first-child) {
  margin-top: 5px;
}

.choice-list__check {
  color: var(--accent);
  font-size: var(--font-size-18);
}

.choice-list__icon {
  color: var(--muted);
  font-size: var(--font-size-18);
}

.choice-list__item--danger,
.choice-list__item--danger .choice-list__icon {
  color: var(--err);
}

.choice-list__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.choice-list__main span,
.choice-list__main small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.choice-list__main small {
  color: var(--faint);
  font: var(--font-size-11) var(--font-mono);
}

/* Plain subtitles are short sentences (what a choice does); they wrap instead of being cut. */
.choice-list__main small.choice-list__sub--plain {
  font: var(--font-size-12) var(--font-body);
  white-space: normal;
}

.choice-list__empty {
  margin: 0;
  padding: 12px;
  color: var(--muted);
  text-align: center;
}
</style>
