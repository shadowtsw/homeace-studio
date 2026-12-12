<template>
  <!-- The card "Ort" (docs/ui/layout.md → "Edit fields"): folder and area, saved with "Speichern" -->
  <form class="entry-place" @submit.prevent="form.save()">
    <FormSection :title="t('detail.place')">
      <PlaceFolderField v-model="folder" :all-paths="allPaths" :is-disabled="isLocked" />
      <FormField v-slot="{ id }" :label="t('detail.area')">
        <SelectField
          :id="id"
          v-model="areaId"
          :options="areaOptions"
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
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import SelectField from "@/components/common/SelectField.vue";
import { NEW_AREA, usePlaceForm } from "@/composables/usePlaceForm";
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
const { folder, areaId, isEdited, isSaving, reset } = form;
/**
 * Also the spinner on "Speichern": the entry saves through its parent (isBusy), so the form's own
 * isSaving is over at once. The entity card awaits its save and shows isSaving there.
 */
const isLocked = computed(() => props.isBusy || isSaving.value);

const areaOptions = computed(() => [
  { value: null, label: t("detail.noArea") },
  ...props.areas.map((area) => ({ value: area.areaId, label: area.name })),
  { value: NEW_AREA, label: t("areas.newAreaOption") },
]);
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
