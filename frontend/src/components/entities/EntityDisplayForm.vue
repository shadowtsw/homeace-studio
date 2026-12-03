<template>
  <form class="entity-display" @submit.prevent="save">
    <div class="entity-display__grid">
      <div v-if="display.deviceClassChoices.length > 0" class="entity-display__field">
        <label class="field-label" :for="classId">{{ t("entity.display.showAs") }}</label>
        <SelectField
          :id="classId"
          v-model="deviceClass"
          :options="classOptions"
          :disabled="isLocked"
        />
        <small>{{ t("entity.display.showAsHint") }}</small>
      </div>

      <div v-if="display.unitChoices.length > 0" class="entity-display__field">
        <label class="field-label" :for="unitId">{{ t("entity.display.unit") }}</label>
        <SelectField
          :id="unitId"
          v-model="unit"
          :options="display.unitChoices.map((choice) => ({ value: choice, label: choice }))"
          :disabled="isLocked"
        />
      </div>
      <div v-else-if="display.unit" class="entity-display__field">
        <span class="field-label">{{ t("entity.display.unit") }}</span>
        <span class="entity-display__static">{{ display.unit }}</span>
        <small>{{ t("entity.display.unitFixed") }}</small>
      </div>

      <div v-if="display.canSetPrecision" class="entity-display__field">
        <label class="field-label" :for="precisionId">{{ t("entity.display.precision") }}</label>
        <SelectField
          :id="precisionId"
          v-model="precision"
          :options="precisionOptions"
          :disabled="isLocked"
        />
      </div>
    </div>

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
  </form>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";

import SelectField from "@/components/common/SelectField.vue";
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
const classId = useId();
const unitId = useId();
const precisionId = useId();

const display = computed(() => props.properties.display);
/** "" stands for HA's default (a select value cannot be null in every case). */
const DEFAULT = "";
const deviceClass = ref<string>(DEFAULT);
const unit = ref<string | null>(null);
const precision = ref<string>(DEFAULT);
const isSaving = ref(false);
const isLocked = computed(() => props.isBusy || isSaving.value);

type DisplayValues = { deviceClass: string; unit: string | null; precision: string };
const valuesOf = (properties: EntityProperties): DisplayValues => ({
  deviceClass: properties.display.isDeviceClassChanged
    ? (properties.display.deviceClass ?? DEFAULT)
    : DEFAULT,
  unit: properties.display.unit,
  precision: properties.display.precision === null ? DEFAULT : String(properties.display.precision),
});
const base = ref<DisplayValues>(valuesOf(props.properties));

function reset(): void {
  base.value = valuesOf(props.properties);
  deviceClass.value = base.value.deviceClass;
  unit.value = base.value.unit;
  precision.value = base.value.precision;
}

const isEdited = computed(
  () =>
    deviceClass.value !== base.value.deviceClass ||
    unit.value !== base.value.unit ||
    precision.value !== base.value.precision,
);

watch(
  () => props.properties,
  (next, previous) => {
    const isOther = !previous || next.entityId !== previous.entityId;
    if (isOther || (!isSaving.value && !isEdited.value)) reset();
  },
  { immediate: true },
);

const classOptions = computed(() => {
  const own = display.value.isDeviceClassChanged ? null : display.value.deviceClass;
  const standard = own
    ? t("entity.display.standardWith", { value: deviceClassLabel({ t, deviceClass: own }) })
    : t("entity.display.standard");
  return [
    { value: DEFAULT, label: standard },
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
      value: DEFAULT,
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
  if (!display.value.canSetPrecision || unit.value !== base.value.unit) return "";
  return formatted(precision.value === DEFAULT ? null : Number(precision.value));
});

const unitWarning = computed(() => {
  if (unit.value === base.value.unit || props.flowNames.length === 0) return "";
  return t("entity.display.unitWarning", { flows: props.flowNames.join(", ") });
});

async function save(): Promise<void> {
  if (isSaving.value) return;
  isSaving.value = true;
  let saved: EntityProperties | null = null;

  try {
    if (deviceClass.value !== base.value.deviceClass) {
      saved = await props.saveClass({ deviceClass: deviceClass.value || null });
      if (!saved) return;
    }
    const changes: EntityDisplayChanges = {};
    if (unit.value !== base.value.unit) changes.unit = unit.value;
    if (precision.value !== base.value.precision)
      changes.precision = precision.value === DEFAULT ? null : Number(precision.value);
    if (Object.keys(changes).length > 0) saved = await props.saveDisplay(changes);
  } finally {
    isSaving.value = false;
    if (saved) reset();
  }
}
</script>

<style scoped>
.entity-display {
  display: grid;
  gap: 14px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}

.entity-display__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  align-items: start;
}

.entity-display__field {
  display: grid;
  gap: 5px;
  min-width: 0;
}

.entity-display__field small {
  color: var(--faint);
  font-size: 12px;
  line-height: 1.4;
}

.entity-display__static {
  padding: 8px 0;
  font-weight: 600;
}

.entity-display__preview,
.entity-display__warn {
  display: flex;
  gap: 8px;
  margin: 0;
  font-size: 12.5px;
}

.entity-display__preview {
  color: var(--muted);
}

.entity-display__warn {
  padding: 9px 11px;
  border-radius: 10px;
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
  font-size: 12.5px;
}

@media (max-width: 1000px) {
  .entity-display__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
