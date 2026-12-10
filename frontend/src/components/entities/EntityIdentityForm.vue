<template>
  <!-- Variante A (docs/ui/layout.md → "Edit fields"): name and labels on a full row, icon and
       area share one; the card narrows with the detail column, not the window. -->
  <form class="entity-identity" @submit.prevent="form.save()">
    <FormSection :title="t('detail.identity')">
      <FormField
        v-slot="{ field }"
        class="entity-identity__field"
        :label="t('detail.name')"
        :hint="properties.deviceId ? t('entity.devicePrefixHint') : undefined"
      >
        <!-- With a device HA puts the device's name in front; only the rest is the entity's own -->
        <div v-if="properties.deviceId" class="entity-identity__name">
          <span class="entity-identity__device" :title="t('entity.devicePrefixHint')">
            {{ properties.deviceName }}
          </span>
          <input
            v-bind="field"
            v-model="name"
            class="entity-identity__name-input"
            autocomplete="off"
            :placeholder="properties.originalName ?? t('entity.noOwnName')"
            :disabled="isLocked"
            maxlength="100"
          />
        </div>
        <input
          v-else
          v-bind="field"
          v-model="name"
          class="field-input"
          autocomplete="off"
          :placeholder="properties.originalName ?? ''"
          :disabled="isLocked"
          maxlength="100"
        />
      </FormField>

      <FormField class="entity-identity__field" :label="t('detail.icon')" is-group is-half>
        <IconField
          v-model="icon"
          :fallback="fallbackIcon"
          :label="t('detail.icon')"
          :is-disabled="isLocked"
        />
      </FormField>

      <FormField v-slot="{ id }" class="entity-identity__field" :label="t('detail.area')" is-half>
        <SelectField
          v-if="!properties.deviceId || mayOwnArea"
          :id="id"
          v-model="areaId"
          :options="areaOptions"
          :disabled="isLocked"
        />
        <!-- Named like its device: HA keeps the area at the device -->
        <button
          v-else
          :id="id"
          class="field-input entity-identity__locked"
          type="button"
          :title="areaFromDeviceText"
          disabled
        >
          <span>{{ areaFromDeviceText }}</span>
          <span class="mdi mdi-lock-outline" aria-hidden="true" />
        </button>

        <p
          v-if="properties.deviceId && !mayOwnArea && properties.areaId"
          class="entity-identity__note"
        >
          <span class="mdi mdi-information-outline" />
          {{ t("entity.areaWillFall", { own: areaName(properties.areaId), area: deviceAreaName }) }}
        </p>
        <small v-if="properties.deviceId && !mayOwnArea">{{ t("entity.areaNeedsName") }}</small>
        <small v-else-if="properties.deviceId && !properties.hasOwnName">
          {{ t("entity.areaWithName") }}
        </small>
        <small v-if="properties.deviceId && mayOwnArea">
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
          class="entity-identity__link"
          type="button"
          :disabled="isBusy"
          @click="emit('deviceArea')"
        >
          {{ t("entity.changeDeviceArea") }}
        </button>
      </FormField>

      <FormField class="entity-identity__field" :label="t('detail.labels')" is-group>
        <div ref="labelField" class="entity-identity__labels">
          <LabelChip
            v-for="label in pickedLabels"
            :key="label.labelId"
            :label="label"
            is-removable
            :is-disabled="isLocked"
            @remove="toggleLabel(label.labelId)"
          />
          <button
            class="btn btn--small"
            type="button"
            :disabled="isLocked"
            :aria-expanded="isPickerOpen"
            data-label-toggle
            @click="isPickerOpen = !isPickerOpen"
          >
            <span class="mdi mdi-plus" />{{ t("labels.add") }}
          </button>
        </div>
        <LabelPicker
          v-if="isPickerOpen && labelField"
          :field="labelField"
          :labels="labels"
          :checked-ids="labelIds"
          :counts="labelActions.counts.value"
          :is-busy="labelActions.isBusy.value"
          @toggle="toggleLabel"
          @create="createLabel"
          @update="(labelId, fields) => void labelActions.update({ labelId, fields })"
          @delete="deleteLabel"
          @close="isPickerOpen = false"
        />
      </FormField>

      <div class="entity-identity__buttons">
        <span class="entity-identity__hint">{{ t("detail.nameHint") }}</span>
        <button class="btn" type="button" :disabled="isLocked || !isEdited" @click="reset">
          {{ t("common.reset") }}
        </button>
        <button
          class="btn btn--primary"
          type="submit"
          :disabled="isLocked || !isEdited"
          :aria-busy="isSaving"
        >
          {{ t("common.save") }}
        </button>
      </div>
    </FormSection>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, toRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import SelectField from "@/components/common/SelectField.vue";
import IconField from "@/components/iconpicker/IconField.vue";
import LabelChip from "@/components/labels/LabelChip.vue";
import LabelPicker from "@/components/labels/LabelPicker.vue";
import { useLabelActions } from "@/composables/actions/useLabelActions";
import { useEntityForm } from "@/composables/useEntityForm";
import { useAreasStore } from "@/stores/areasStore";
import type { EntityChanges, EntityProperties } from "@/types/entity";
import type { Area, Label } from "@/types/entry";
import { toggleItem } from "@/utils/list";

/** Name, icon, area and labels of a plain entity; saved together with "Speichern". */
const props = defineProps<{
  properties: EntityProperties;
  areas: Area[];
  labels: Label[];
  /** Shown while the icon field is empty: HA's icon or the domain's. */
  fallbackIcon: string;
  isBusy: boolean;
  /** Saves the changes. @returns The entity as HA has it then; null when it did not work. */
  saveChanges: (changes: EntityChanges) => Promise<EntityProperties | null>;
}>();

const emit = defineEmits<{
  /** "Bereich des Geräts ändern …": only with the dialog that asks first. */
  deviceArea: [];
}>();

const { t } = useI18n();

const form = useEntityForm({
  properties: toRef(props, "properties"),
  onSave: (changes) => props.saveChanges(changes),
});
const { name, icon, areaId, labelIds, isEdited, isSaving, mayOwnArea, reset } = form;
const isLocked = computed(() => props.isBusy || isSaving.value);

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

// ---- labels: given ones as chips, the picker for the rest (as in the entry form) ------------

const labelActions = useLabelActions();
const labelField = useTemplateRef<HTMLElement>("labelField");
const isPickerOpen = ref(false);

const pickedLabels = computed(() =>
  labelIds.value.map(
    (labelId) =>
      props.labels.find((label) => label.labelId === labelId) ?? {
        labelId,
        name: labelId,
        icon: null,
        color: null,
      },
  ),
);

async function createLabel(labelName: string): Promise<void> {
  const label = await labelActions.create(labelName);
  if (label && !labelIds.value.includes(label.labelId)) {
    labelIds.value = [...labelIds.value, label.labelId];
  }
}

function deleteLabel(label: Label): void {
  isPickerOpen.value = false;
  void labelActions.startDelete(label);
}

function toggleLabel(labelId: string): void {
  labelIds.value = toggleItem({ items: labelIds.value, item: labelId });
}

watch(
  () => props.properties.entityId,
  () => (isPickerOpen.value = false),
);
</script>

<style scoped>
.entity-identity__field small {
  color: var(--faint);
  font-size: 12px;
  line-height: 1.4;
}

/* The device's name in front of the entity's own part, in one frame like a field */
.entity-identity__name {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 0 10px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--sunken);
}

.entity-identity__name:focus-within {
  border-color: var(--accent);
}

.entity-identity__device {
  flex: none;
  max-width: 50%;
  overflow: hidden;
  color: var(--muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.entity-identity__name-input {
  flex: 1;
  min-width: 0;
  height: 36px;
  border: 0;
  background: none;
  color: var(--fg);
  font: inherit;
  outline: none;
}

.entity-identity__locked {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
  cursor: not-allowed;
}

.entity-identity__locked span:first-child {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.entity-identity__note {
  display: flex;
  gap: 6px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 12.5px;
}

.entity-identity__link {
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

.entity-identity__labels {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.entity-identity__buttons {
  display: flex;
  grid-column: 1 / -1;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.entity-identity__hint {
  flex: 1;
  color: var(--faint);
  font-size: 12.5px;
}
</style>
