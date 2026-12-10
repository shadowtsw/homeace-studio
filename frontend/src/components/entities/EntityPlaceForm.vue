<template>
  <!-- The card "Ort" (docs/ui/layout.md → "Edit fields"): folder and area, saved with "Speichern" -->
  <form class="entity-place" @submit.prevent="form.save()">
    <FormSection :title="t('detail.place')">
      <PlaceFolderField v-model="folder" :all-paths="allPaths" :is-disabled="isLocked" />

      <FormField v-slot="{ id }" class="entity-place__field" :label="t('detail.area')">
        <SelectField
          v-if="mayOwnArea"
          :id="id"
          v-model="areaId"
          :options="areaOptions"
          :disabled="isLocked"
        />
        <!-- Named like its device: HA keeps the area at the device -->
        <button
          v-else
          :id="id"
          class="field-input entity-place__locked"
          type="button"
          :title="areaFromDeviceText"
          disabled
        >
          <span>{{ areaFromDeviceText }}</span>
          <span class="mdi mdi-lock-outline" aria-hidden="true" />
        </button>

        <small v-if="!mayOwnArea">{{ t("entity.areaNeedsName") }}</small>
        <small v-else-if="properties.deviceId">
          {{
            t(
              "entity.deviceStands",
              {
                device: deviceLabel,
                area: deviceAreaName,
                count: properties.deviceEntityCount,
              },
              properties.deviceEntityCount,
            )
          }}
        </small>
        <button
          v-if="properties.deviceId"
          class="entity-place__link"
          type="button"
          :disabled="isBusy"
          @click="emit('deviceArea')"
        >
          {{ t("entity.changeDeviceArea") }}
        </button>
      </FormField>

      <div class="entity-place__buttons">
        <button class="btn" type="button" :disabled="isLocked || !isEdited" @click="reset">
          {{ t("common.reset") }}
        </button>
        <button
          class="btn btn--primary"
          type="submit"
          :disabled="isLocked || !isEdited"
          :aria-busy="form.isSaving.value"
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
import PlaceFolderField from "@/components/entries/detail/PlaceFolderField.vue";
import { usePlaceForm } from "@/composables/usePlaceForm";
import { useAreasStore } from "@/stores/areasStore";
import type { EntityChanges, EntityProperties } from "@/types/entity";
import type { Area } from "@/types/entry";
import { canOwnArea } from "@/utils/entities/entityForm";

/**
 * Folder and area of a plain entity. An entity named like its device has no area of its own in HA
 * (since 2026.11): the field is locked and names the device's; a name of its own under "Identität"
 * opens it.
 */
const props = defineProps<{
  properties: EntityProperties;
  /** Its folder; null when none. */
  categoryPath: string | null;
  allPaths: string[];
  areas: Area[];
  isBusy: boolean;
  /** Saves the area. @returns The entity as HA has it then; null when it did not work. */
  saveChanges: (changes: EntityChanges) => Promise<EntityProperties | null>;
}>();

const emit = defineEmits<{
  /** null takes it out of every folder. */
  move: [path: string | null];
  /** "Bereich des Geräts ändern …": only with the dialog that asks first. */
  deviceArea: [];
}>();

const { t } = useI18n();

const form = usePlaceForm({
  id: computed(() => props.properties.entityId),
  values: computed(() => ({
    folder: props.categoryPath ?? "",
    areaId: props.properties.areaId,
  })),
  onSave: async ({ categoryPath, areaId: area }) => {
    if (categoryPath !== undefined) emit("move", categoryPath);
    if (area !== undefined) await props.saveChanges({ areaId: area });
  },
});
const { folder, areaId, isEdited, reset } = form;
const isLocked = computed(() => props.isBusy || form.isSaving.value);

/** With the name it has in HA (not one typed under "Identität" and not saved yet). */
const mayOwnArea = computed(() =>
  canOwnArea({ properties: props.properties, name: props.properties.name ?? "" }),
);

const areaName = (id: string | null): string =>
  props.areas.find((area) => area.areaId === id)?.name ?? t("detail.noArea");
const deviceAreaName = computed(() => areaName(props.properties.deviceAreaId));
const deviceLabel = computed(() => props.properties.deviceName ?? "");
/** The locked area field; a long device name ends with "…", the whole text is the tooltip. */
const areaFromDeviceText = computed(() =>
  t("entity.areaFromDevice", { area: deviceAreaName.value, device: deviceLabel.value }),
);

/** Value of "+ Neuer Bereich …"; never saved. */
const NEW_AREA = "__new_area__";
const areaOptions = computed(() => [
  {
    value: null,
    label: props.properties.deviceId
      ? t("entity.areaLikeDevice", { area: deviceAreaName.value })
      : t("detail.noArea"),
  },
  ...props.areas.map((area) => ({ value: area.areaId, label: area.name })),
  { value: NEW_AREA, label: t("areas.newAreaOption") },
]);

const areasStore = useAreasStore();
watch(areaId, (next, previous) => {
  if (next !== NEW_AREA) return;
  areaId.value = previous;
  areasStore.startCreate((area) => (areaId.value = area.areaId));
});
</script>

<style scoped>
.entity-place__field small {
  color: var(--faint);
  font-size: 12px;
  line-height: 1.4;
}

.entity-place__locked {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
  cursor: not-allowed;
}

.entity-place__locked span:first-child {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.entity-place__link {
  justify-self: start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}

.entity-place__buttons {
  display: flex;
  grid-column: 1 / -1;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
</style>
