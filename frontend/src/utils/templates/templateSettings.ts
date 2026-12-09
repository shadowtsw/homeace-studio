import type { EditableTemplateKind, TemplateSettings } from "@/constants/templateHelpers";
import {
  DEVICE_CLASS_UNITS,
  NON_NUMERIC_DEVICE_CLASSES,
  stateClassesFor,
  unitsFor,
} from "@/core/sensors/sensorClasses";

/** What keeps a template helper from being saved, the same checks the backend makes. */
export type TemplateProblem = "stateEmpty" | "unitMissing" | "unitNotAllowed" | "stateClassNotAllowed";

/** The state classes a sensor of this device class may have (none for dates, texts …). */
export function stateClassChoices(deviceClass: string | null): readonly string[] {
  if (deviceClass && NON_NUMERIC_DEVICE_CLASSES.includes(deviceClass)) return [];
  return stateClassesFor(deviceClass);
}

/** Every unit HA knows for any device class, for the free unit field's suggestions. */
export const KNOWN_UNITS: readonly string[] = [
  ...new Set(
    Object.values(DEVICE_CLASS_UNITS).flatMap((units) =>
      units.filter((unit): unit is string => unit !== null),
    ),
  ),
].sort((first, second) => first.localeCompare(second));

/** The first reason the settings cannot be saved; null when HA would take them. */
export function templateProblem({
  kind,
  settings,
}: {
  kind: EditableTemplateKind;
  settings: TemplateSettings;
}): TemplateProblem | null {
  if (settings.state.trim() === "") return "stateEmpty";
  if (kind !== "sensor") return null;

  const unit = settings.unit ?? null;
  const units = unitsFor(settings.deviceClass);
  if (units && !units.includes(unit)) return unit === null ? "unitMissing" : "unitNotAllowed";

  const stateClass = settings.stateClass ?? null;
  if (stateClass && !stateClassChoices(settings.deviceClass).includes(stateClass)) {
    return "stateClassNotAllowed";
  }

  return null;
}

/**
 * After another device class was chosen, like HA's own form: a unit or state class the new class
 * does not allow goes, and the only unit there is is taken.
 */
export function fitToDeviceClass({
  kind,
  settings,
}: {
  kind: EditableTemplateKind;
  settings: TemplateSettings;
}): TemplateSettings {
  const fitted = { ...settings };
  // A binary sensor has neither unit nor state class (its "power" is no sensor's "power")
  if (kind !== "sensor") return fitted;

  const units = unitsFor(settings.deviceClass);
  const unit = settings.unit ?? null;

  if (units && !units.includes(unit)) fitted.unit = null;
  if (units?.length === 1) fitted.unit = units[0] ?? null;

  const stateClass = settings.stateClass ?? null;
  if (stateClass && !stateClassChoices(settings.deviceClass).includes(stateClass)) {
    fitted.stateClass = null;
  }

  return fitted;
}
