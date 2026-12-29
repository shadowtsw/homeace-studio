import { computed, ref, watch, type Ref } from "vue";

import { useUnsavedForm } from "@/composables/forms/useUnsavedForm";
import type { EntityChanges, EntityDisplayChanges, EntityProperties } from "@/types/entity";
import { isSameThing } from "@/utils/entries/listChanges";
import { isOvertaken } from "@/utils/entries/overtaken";

/** Stands for HA's default (a select value cannot be null in every case). */
export const DISPLAY_DEFAULT = "";

type DisplayValues = { deviceClass: string; unit: string | null; precision: string };

type UseEntityDisplayFormOptions = {
  properties: Ref<EntityProperties>;
  /** Both save to HA. @returns The entity as HA has it then; null when it did not work. */
  saveClass: (changes: EntityChanges) => Promise<EntityProperties | null>;
  saveDisplay: (changes: EntityDisplayChanges) => Promise<EntityProperties | null>;
};

function valuesOf({ display }: EntityProperties): DisplayValues {
  return {
    deviceClass: display.isDeviceClassChanged
      ? (display.deviceClass ?? DISPLAY_DEFAULT)
      : DISPLAY_DEFAULT,
    unit: display.unit,
    precision: display.precision === null ? DISPLAY_DEFAULT : String(display.precision),
  };
}

/** The form "Anzeige in Home Assistant": "Anzeigen als", unit and decimal places. */
export function useEntityDisplayForm({
  properties,
  saveClass,
  saveDisplay,
}: UseEntityDisplayFormOptions) {
  const deviceClass = ref<string>(DISPLAY_DEFAULT);
  const unit = ref<string | null>(null);
  const precision = ref<string>(DISPLAY_DEFAULT);
  const isSaving = ref(false);
  const base = ref<DisplayValues>(valuesOf(properties.value));

  function reset(): void {
    base.value = valuesOf(properties.value);
    deviceClass.value = base.value.deviceClass;
    unit.value = base.value.unit;
    precision.value = base.value.precision;
  }

  const isUnitEdited = computed(() => unit.value !== base.value.unit);
  const isEdited = computed(
    () =>
      isUnitEdited.value ||
      deviceClass.value !== base.value.deviceClass ||
      precision.value !== base.value.precision,
  );
  useUnsavedForm(isEdited);
  /** HA has something else by now in a field that was edited: "Speichern" overwrites it. */
  const isOvertakenInHa = computed(() => {
    if (isSaving.value) return false;
    const { value: was } = base;
    const now = valuesOf(properties.value);
    // The unit comes with the state: none while HA starts or the entity is off, and nobody changed it
    const hasUnits = was.unit !== null && now.unit !== null;
    return (
      isOvertaken({ typed: deviceClass.value, was: was.deviceClass, now: now.deviceClass }) ||
      (hasUnits && isOvertaken({ typed: unit.value, was: was.unit, now: now.unit })) ||
      isOvertaken({ typed: precision.value, was: was.precision, now: now.precision })
    );
  });

  watch(
    properties,
    (next, previous) => {
      const isOther = !previous || !isSameThing(next, previous);
      if (isOther || (!isSaving.value && !isEdited.value)) reset();
    },
    { immediate: true },
  );

  async function save(): Promise<void> {
    if (isSaving.value) return;
    isSaving.value = true;
    let saved: EntityProperties | null = null;

    try {
      if (deviceClass.value !== base.value.deviceClass) {
        saved = await saveClass({ deviceClass: deviceClass.value || null });
        if (!saved) return;
      }
      const changes: EntityDisplayChanges = {};
      if (isUnitEdited.value) changes.unit = unit.value;
      if (precision.value !== base.value.precision)
        changes.precision = precision.value === DISPLAY_DEFAULT ? null : Number(precision.value);
      if (Object.keys(changes).length > 0) saved = await saveDisplay(changes);
    } finally {
      isSaving.value = false;
      if (saved) reset();
    }
  }

  return {
    deviceClass,
    unit,
    precision,
    isUnitEdited,
    isEdited,
    isSaving,
    isOvertakenInHa,
    reset,
    save,
  };
}
