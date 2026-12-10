<template>
  <!-- The card "Ort" (docs/ui/layout.md → "Edit fields"): folder and area, saved with "Speichern" -->
  <form class="entry-place" @submit.prevent="form.save()">
    <FormSection :title="t('detail.place')">
      <PlaceFolderField v-model="folder" :all-paths="allPaths" :is-disabled="isLocked" />
      <FormField v-slot="{ id }" :label="t('detail.area')">
        <SelectField
          :id="id"
          v-model="areaId"
          :options="[
            { value: null, label: t('detail.noArea') },
            ...areas.map((area) => ({ value: area.areaId, label: area.name })),
            { value: NEW_AREA, label: t('areas.newAreaOption') },
          ]"
          :disabled="isLocked"
          data-entry-area
        />
      </FormField>

      <div class="entry-place__buttons">
        <button class="btn" type="button" :disabled="isLocked || !isEdited" @click="reset">
          {{ t("common.reset") }}
        </button>
        <button
          class="btn btn--primary"
          type="submit"
          :disabled="isLocked || !isEdited"
          :aria-busy="isLocked"
        >
          {{ t("common.save") }}
        </button>
      </div>
    </FormSection>
  </form>
</template>

<script setup lang="ts">
import { computed, watch } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import SelectField from "@/components/common/SelectField.vue";
import { usePlaceForm } from "@/composables/usePlaceForm";
import { useAreasStore } from "@/stores/areasStore";
import type { Area, Entry, EntryChanges } from "@/types/entry";

import PlaceFolderField from "./PlaceFolderField.vue";

/** Folder and area of an entry; the folder moves it, the area is saved like the identity. */
const props = defineProps<{
  entry: Entry;
  /** Existing folder paths, offered as suggestions. */
  allPaths: string[];
  areas: Area[];
  isBusy: boolean;
}>();

const emit = defineEmits<{
  /** null takes it out of every folder. */
  move: [path: string | null];
  save: [changes: EntryChanges];
}>();

const { t } = useI18n();

const form = usePlaceForm({
  id: computed(() => props.entry.entityId),
  values: computed(() => ({
    folder: props.entry.categoryPath ?? "",
    areaId: props.entry.area?.areaId ?? null,
  })),
  onSave: ({ categoryPath, areaId: area }) => {
    if (categoryPath !== undefined) emit("move", categoryPath);
    if (area !== undefined) emit("save", { areaId: area });
  },
});
const { folder, areaId, isEdited, reset } = form;
const isLocked = computed(() => props.isBusy || form.isSaving.value);

/** Value of "+ Neuer Bereich …"; never saved. */
const NEW_AREA = "__new_area__";
const areasStore = useAreasStore();

watch(areaId, (next, previous) => {
  if (next !== NEW_AREA) return;
  areaId.value = previous;
  areasStore.startCreate((area) => (areaId.value = area.areaId));
});
</script>

<style scoped>
.entry-place__buttons {
  display: flex;
  grid-column: 1 / -1;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
</style>
