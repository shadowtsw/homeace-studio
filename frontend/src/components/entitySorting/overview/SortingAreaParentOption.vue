<template>
  <!-- A choice that applies at once: a row like the switches above it (SettingsRow) -->
  <SettingsRow
    class="area-parent"
    :title="t('entitySorting.overview.areaParent')"
    :hint="t('entitySorting.overview.areaParentHint')"
  >
    <template #below>
      <span class="area-parent__example">
        {{ t("entitySorting.overview.areaParentExample", { path: example }) }}
      </span>
    </template>
    <div class="area-parent__controls">
      <template v-if="isTyping">
        <FolderPathField
          ref="pathField"
          v-model="typed"
          :folders="folderPaths"
          :label="t('entitySorting.overview.areaParentInput')"
          :placeholder="t('entitySorting.overview.areaParentPlaceholder')"
          @keydown.enter.prevent="takeTyped"
          @keydown.escape.stop="isTyping = false"
        />
        <button class="btn btn--sm" type="button" @click="takeTyped">
          {{ t("entitySorting.suggestions.take") }}
        </button>
        <button class="btn btn--sm" type="button" @click="isTyping = false">
          {{ t("entitySorting.rules.cancel") }}
        </button>
      </template>
      <SelectField
        v-else
        :model-value="current"
        :options="choices"
        :aria-label="t('entitySorting.overview.areaParent')"
        @update:model-value="choose"
      />
    </div>
  </SettingsRow>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import FolderPathField from "@/components/common/FolderPathField.vue";
import SelectField from "@/components/common/SelectField.vue";
import SettingsRow from "@/components/settings/SettingsRow.vue";
import { useEntitySortingStore } from "@/stores/entitySortingStore";
import { cleanFolderPath } from "@/utils/categories/categoryPath";
import { areaParents } from "@/utils/entitySorting/home";

/**
 * Where new area folders go: at the top ("Küche") or under a parent ("Haus/Küche"). Taste differs,
 * so the user decides; the tool preselects how the folders lie today. Kept for all users.
 */
const CUSTOM = "\u0000custom";

const { t } = useI18n();
const sorting = useEntitySortingStore();
const isTyping = ref(false);
const typed = ref("");
const pathField = useTemplateRef("pathField");
const folderPaths = computed(() => [...(sorting.computation?.folders ?? [])].sort());

const detected = computed(() =>
  sorting.home && sorting.computation
    ? areaParents({ home: sorting.home, folders: sorting.computation.folders })
    : [],
);
const current = computed(() => sorting.computation?.areaParent ?? "");
const labelOf = (parent: string): string => parent || t("entitySorting.overview.areaParentTop");

const options = computed(() => {
  const list = detected.value.map((item) => ({
    value: item.parent,
    label: t("entitySorting.overview.areaParentFound", {
      path: labelOf(item.parent),
      count: item.count,
    }),
  }));
  const values = new Set(list.map((item) => item.value));

  if (!values.has("")) list.push({ value: "", label: labelOf("") });
  if (!values.has(current.value) && current.value)
    list.push({ value: current.value, label: current.value });

  return list;
});

/** The options with "Eigenen Pfad eingeben …" last. */
const choices = computed(() => [
  ...options.value,
  { value: CUSTOM, label: t("entitySorting.overview.areaParentCustom") },
]);

/** "Haus/Küche" with the first area as the example. */
const example = computed(() => {
  const area = sorting.home?.context.areas[0]?.name ?? "…";

  return current.value ? `${current.value}/${area}` : area;
});

async function choose(value: string): Promise<void> {
  if (value === CUSTOM) {
    typed.value = current.value;
    isTyping.value = true;
    await nextTick();
    pathField.value?.input?.focus();
    return;
  }

  await sorting.setAreaParent(value);
}

async function takeTyped(): Promise<void> {
  const path = cleanFolderPath(typed.value);

  isTyping.value = false;
  await sorting.setAreaParent(path);
}
</script>

<style scoped>
.area-parent__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  max-width: 100%;
}

.area-parent__controls .field-input {
  flex: 1 1 180px;
  max-width: 280px;
}

.area-parent__example {
  display: block;
  margin-top: 4px;
  color: var(--faint);
  font-family: var(--font-mono);
  font-size: var(--font-size-12);
}
</style>
