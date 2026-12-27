<template>
  <!-- Variante A (docs/ui/layout.md → "Edit fields"): name, icon and labels, each on its own row;
       the area is in the card "Ort" below. -->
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
        <!-- Taking the name away gives the area back to the device (HA 2026.11) -->
        <p v-if="areaWillFall" class="entity-identity__note">
          <span class="mdi mdi-information-outline" />
          {{ t("entity.areaWillFall", { own: areaName(properties.areaId), area: deviceAreaName }) }}
        </p>
      </FormField>

      <FormField class="entity-identity__field" :label="t('detail.icon')" is-group>
        <IconField
          v-model="icon"
          :fallback="fallbackIcon"
          :label="t('detail.icon')"
          :is-disabled="isLocked"
        />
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
          :label-count-in-ha="labelCountInHa"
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
import IconField from "@/components/iconpicker/IconField.vue";
import LabelChip from "@/components/labels/LabelChip.vue";
import LabelPicker from "@/components/labels/LabelPicker.vue";
import { useLabelActions } from "@/composables/actions/useLabelActions";
import { useEntityForm } from "@/composables/useEntityForm";
import type { EntityChanges, EntityProperties } from "@/types/entity";
import type { Area, Label } from "@/types/entry";
import { toggleItem } from "@/utils/list";

/**
 * Name, icon and labels of a plain entity; saved together with "Speichern". The area is in "Ort";
 * it stays in the form values only so a name taken away also takes away the own area (HA's rule).
 */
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

const { t } = useI18n();

const form = useEntityForm({
  properties: toRef(props, "properties"),
  onSave: (changes) => props.saveChanges(changes),
});
const { name, icon, labelIds, labelCountInHa, isEdited, isSaving, mayOwnArea, reset } = form;
const isLocked = computed(() => props.isBusy || isSaving.value);

const areaName = (id: string | null): string =>
  props.areas.find((area) => area.areaId === id)?.name ?? t("detail.noArea");
const deviceAreaName = computed(() => areaName(props.properties.deviceAreaId));
/** The typed name takes the own area away when saved. */
const areaWillFall = computed(
  () => props.properties.deviceId !== null && !mayOwnArea.value && props.properties.areaId !== null,
);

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
.entity-identity__note {
  display: flex;
  gap: 6px;
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--warn-soft);
  color: var(--warn);
  font-size: var(--font-size-12-5);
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
  font-size: var(--font-size-12-5);
}
</style>
