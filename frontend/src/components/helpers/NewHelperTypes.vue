<template>
  <div class="new-helper__types" role="radiogroup" :aria-label="t('helper.type')">
    <button
      v-for="option in HELPER_TYPES"
      :key="option"
      type="button"
      role="radio"
      class="new-helper__type"
      :class="{ 'new-helper__type--active': part === 'helper' && type === option }"
      :aria-checked="part === 'helper' && type === option"
      @click="emit('selectType', option)"
    >
      <span class="mdi" :class="HELPER_TYPE_ICON[option]" />
      <span>{{ t(`helper.types.${option}`) }}</span>
    </button>
    <button
      type="button"
      role="radio"
      class="new-helper__type"
      :class="{ 'new-helper__type--active': part === 'group' }"
      :aria-checked="part === 'group'"
      @click="emit('selectGroup')"
    >
      <span class="mdi" :class="GROUP_ICON" />
      <span>{{ t("group.label") }}</span>
    </button>
    <button
      type="button"
      role="radio"
      class="new-helper__type"
      :class="{ 'new-helper__type--active': part === 'template' }"
      :aria-checked="part === 'template'"
      data-new-template
      @click="emit('selectTemplate')"
    >
      <span class="mdi" :class="TEMPLATE_ICON" />
      <span>{{ t("templateHelper.label") }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { GROUP_ICON } from "@/constants/groupHelpers";
import { HELPER_TYPE_ICON, HELPER_TYPES, type HelperType } from "@/constants/helpers";
import { TEMPLATE_ICON } from "@/constants/templateHelpers";

/**
 * The tiles of "Neuen Helfer anlegen": each helper type, "Gruppe" and "Template", one of them
 * chosen. Part of `NewHelperDialog`, with its class names.
 */
defineProps<{
  part: "helper" | "group" | "template";
  /** The helper type, when `part` is "helper". */
  type: HelperType;
}>();

const emit = defineEmits<{
  selectType: [type: HelperType];
  selectGroup: [];
  selectTemplate: [];
}>();

const { t } = useI18n();
</script>

<style scoped>
.new-helper__types {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.new-helper__type {
  display: grid;
  justify-items: center;
  gap: 4px;
  padding: 10px 6px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  color: var(--muted);
  cursor: pointer;
  font-size: var(--font-size-12);
  font-weight: 600;
  text-align: center;
}

.new-helper__type .mdi {
  color: var(--kind-helper);
  font-size: var(--font-size-22);
}

.new-helper__type:hover {
  border-color: var(--line-strong);
}

.new-helper__type--active {
  border-color: var(--kind-helper);
  background: var(--kind-helper-soft);
  color: var(--fg);
}

@media (max-width: 520px) {
  .new-helper__types {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
