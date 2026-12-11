import type { EditableTemplateKind, TemplateSettings } from "@/constants/templateHelpers";
import { DEVICE_CLASS_UNITS, unitsFor } from "@/core/sensors/sensorClasses";
import {
  stateClassChoices,
  templateProblemOf,
  type TemplateProblem,
} from "@/core/sensors/templateCheck";

export { stateClassChoices, type TemplateProblem };

/** Every unit HA knows for any device class, for the free unit field's suggestions. */
export const KNOWN_UNITS: readonly string[] = [
  ...new Set(
    Object.values(DEVICE_CLASS_UNITS).flatMap((units) =>
      units.filter((unit): unit is string => unit !== null),
    ),
  ),
].sort((first, second) => first.localeCompare(second));

/**
 * The first reason the settings cannot be saved; null when HA would take them. The backend runs the
 * same check (core `templateProblemOf`), so the field says it before the click.
 */
export function templateProblem({
  kind,
  settings,
}: {
  kind: EditableTemplateKind;
  settings: TemplateSettings;
}): TemplateProblem | null {
  return templateProblemOf({ kind, settings });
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
  if (stateClass !== null && !stateClassChoices(settings.deviceClass).includes(stateClass)) {
    fitted.stateClass = null;
  }

  return fitted;
}
