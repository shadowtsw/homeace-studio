<template>
  <!-- A card under the heading of EntityProperties (it also heads "Als Leuchte … anzeigen …"):
       "Anzeigen als" on a full row, unit and decimal places sharing one (docs/ui/layout.md →
       "Edit fields") -->
  <form class="entity-display" @submit.prevent="save">
    <FormSection>
      <FormField
        v-if="display.deviceClassChoices.length > 0"
        v-slot="{ id }"
        :label="t('entity.display.showAs')"
        :hint="t('entity.display.showAsHint')"
      >
        <SelectField :id="id" v-model="deviceClass" :options="classOptions" :disabled="isLocked" />
      </FormField>

      <FormField
        v-if="display.unitChoices.length > 0"
        v-slot="{ id }"
        :label="t('entity.display.unit')"
        is-half
      >
        <SelectField
          :id="id"
          v-model="unit"
          :options="display.unitChoices.map((choice) => ({ value: choice, label: choice }))"
          :disabled="isLocked"
        />
      </FormField>
      <FormField
        v-else-if="display.unit"
        :label="t('entity.display.unit')"
        :hint="t('entity.display.unitFixed')"
        is-group
        is-half
      >
        <span class="entity-display__static">{{ display.unit }}</span>
      </FormField>

      <FormField
        v-if="display.canSetPrecision"
        v-slot="{ id }"
        :label="t('entity.display.precision')"
        is-half
      >
        <SelectField
          :id="id"
          v-model="precision"
          :options="precisionOptions"
          :disabled="isLocked"
        />
      </FormField>

      <p v-if="preview" class="entity-display__preview">
        <span class="mdi mdi-eye-outline" />
        <span
          >{{ t("entity.display.preview") }} <b>{{ preview }}</b></span
        >
      </p>
      <p v-if="unitWarning" class="entity-display__warn">
        <span class="mdi mdi-alert-outline" />
        <span>{{ unitWarning }}</span>
      </p>

      <div class="entity-display__buttons">
        <span class="entity-display__hint">{{ t("entity.display.onlyHa") }}</span>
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
import { computed, toRef } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import FormSection from "@/components/common/FormSection.vue";
import SelectField from "@/components/common/SelectField.vue";
import { DISPLAY_DEFAULT, useEntityDisplayForm } from "@/composables/useEntityDisplayForm";
import type { EntityChanges, EntityDisplayChanges, EntityProperties } from "@/types/entity";
import { deviceClassLabel, PRECISION_CHOICES } from "@/utils/entities/entityDisplay";

/**
 * "Anzeige in Home Assistant": "Anzeigen als", unit and decimal places, only where HA offers them
 * and only from HA's lists. Saved together with "Speichern".
 */
const props = defineProps<{
  properties: EntityProperties;
  /** Its state now (a number for sensors), for the preview of the decimal places. */
  state: string | null;
  /** Automations and scripts that use it: a new unit changes the value they compare. */
  flowNames: string[];
  isBusy: boolean;
  saveClass: (changes: EntityChanges) => Promise<EntityProperties | null>;
  saveDisplay: (changes: EntityDisplayChanges) => Promise<EntityProperties | null>;
}>();

const { t, locale } = useI18n();

const display = computed(() => props.properties.display);
const form = useEntityDisplayForm({
  properties: toRef(props, "properties"),
  saveClass: (changes) => props.saveClass(changes),
  saveDisplay: (changes) => props.saveDisplay(changes),
});
const { deviceClass, unit, precision, isUnitEdited, isEdited, isSaving, reset, save } = form;
const isLocked = computed(() => props.isBusy || isSaving.value);

const classOptions = computed(() => {
  const own = display.value.isDeviceClassChanged ? null : display.value.deviceClass;
  const standard = own
    ? t("entity.display.standardWith", { value: deviceClassLabel({ t, deviceClass: own }) })
    : t("entity.display.standard");
  return [
    { value: DISPLAY_DEFAULT, label: standard },
    ...display.value.deviceClassChoices.map((choice) => ({
      value: choice,
      label: deviceClassLabel({ t, deviceClass: choice }),
    })),
  ];
});

const numberValue = computed(() => {
  const value = Number(props.state);
  return props.state !== null && props.state.trim() !== "" && Number.isFinite(value) ? value : null;
});

/** "1.527,46 W" with the chosen decimal places; only while the unit stays (no conversion here). */
function formatted(places: number | null): string {
  if (numberValue.value === null) return "";
  const digits = places ?? display.value.suggestedPrecision;
  const number = numberValue.value.toLocaleString(locale.value, {
    minimumFractionDigits: digits ?? 0,
    maximumFractionDigits: digits ?? 3,
  });
  return [number, display.value.unit].filter(Boolean).join(" ");
}

const precisionOptions = computed(() => {
  const standard = formatted(null);
  return [
    {
      value: DISPLAY_DEFAULT,
      label: standard
        ? t("entity.display.standardWith", { value: standard })
        : t("entity.display.standard"),
    },
    ...PRECISION_CHOICES.map((places) => ({
      value: String(places),
      label: formatted(places) || String(places),
    })),
  ];
});

const preview = computed(() => {
  if (!display.value.canSetPrecision || isUnitEdited.value) return "";
  return formatted(precision.value === DISPLAY_DEFAULT ? null : Number(precision.value));
});

const unitWarning = computed(() => {
  if (!isUnitEdited.value || props.flowNames.length === 0) return "";
  return t("entity.display.unitWarning", { flows: props.flowNames.join(", ") });
});
</script>

<style scoped>
.entity-display__static {
  padding: 8px 0;
  font-weight: 600;
}

.entity-display__preview,
.entity-display__warn,
.entity-display__buttons {
  grid-column: 1 / -1;
}

.entity-display__preview,
.entity-display__warn {
  display: flex;
  gap: 8px;
  margin: 0;
  font-size: var(--font-size-12-5);
}

.entity-display__preview {
  color: var(--muted);
}

.entity-display__warn {
  padding: 9px 11px;
  border-radius: var(--radius-md);
  background: var(--warn-soft);
  color: var(--warn);
}

.entity-display__buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.entity-display__hint {
  flex: 1;
  color: var(--faint);
  font-size: var(--font-size-12-5);
}
</style>
