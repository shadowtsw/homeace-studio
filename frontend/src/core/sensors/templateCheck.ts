// Copied from core/sensors/templateCheck.ts by scripts/sync-core.mjs. Edit it there and run the script.
// The check of a template helper's settings before they go to HA (0.17, review point 9a). The
// backend runs it on every save; the form runs the same one, so the field says before the click what
// the backend would refuse.

import {
  BINARY_SENSOR_DEVICE_CLASSES,
  NON_NUMERIC_DEVICE_CLASSES,
  SENSOR_DEVICE_CLASSES,
  stateClassesFor,
  unitsFor,
} from "./sensorClasses";

/**
 * The longest template HomeAce sends to HA ("Zustand", "Ergebnis jetzt"). Real ones are a few lines;
 * the biggest template helper on the owner's HA has about 1,500 characters.
 */
export const TEMPLATE_MAX_LENGTH = 10_000;

/** Longer than any unit HA knows ("m³/h", "μg/m³", "kWh/100km"); HA itself has no limit. */
export const TEMPLATE_UNIT_MAX_LENGTH = 32;

/**
 * The kinds of template helper HomeAce creates and changes (0.17.0); the others are read here and
 * changed in HA. Switch and button follow in a patch.
 */
export const EDITABLE_TEMPLATE_KINDS = ["sensor", "binary_sensor"] as const;

export type EditableTemplateKind = (typeof EDITABLE_TEMPLATE_KINDS)[number];

/** Whether HomeAce creates and changes template helpers of this kind. */

export const isEditableTemplateKind = (kind: string): kind is EditableTemplateKind =>
  (EDITABLE_TEMPLATE_KINDS as readonly string[]).includes(kind);

/**
 * Settings an older HA takes only when a helper is created (binary sensor's device class before HA
 * 2026.5): the backend names them, the form shows them locked.
 */
export type LockableSetting = "deviceClass" | "stateClass" | "unit";

/** A template helper's settings as HomeAce shows and changes them; null leaves a field empty. */
export type TemplateSettings = {
  /** HA's "Zustand": the template that gives the state. */
  state: string;
  deviceClass: string | null;
  /** Sensor only. */
  stateClass?: string | null;
  /** Sensor only. */
  unit?: string | null;
};

export const TEMPLATE_PROBLEM = {
  /** HA's "Zustand" is empty. */
  stateEmpty: "stateEmpty",
  /** Longer than TEMPLATE_MAX_LENGTH. */
  stateTooLong: "stateTooLong",
  /** A device class HA does not know for this kind. */
  deviceClassUnknown: "deviceClassUnknown",
  /** A state class the device class does not allow. */
  stateClassNotAllowed: "stateClassNotAllowed",
  /** A unit that is blank, longer than TEMPLATE_UNIT_MAX_LENGTH or has control characters. */
  unitFormat: "unitFormat",
  /** The device class needs a unit and there is none. */
  unitMissing: "unitMissing",
  /** A unit the device class does not allow. */
  unitNotAllowed: "unitNotAllowed",
} as const;

export type TemplateProblem = (typeof TEMPLATE_PROBLEM)[keyof typeof TEMPLATE_PROBLEM];

/** Control characters have no place in a unit (they would show as boxes in HA). */
const CONTROL_CHARACTER = /\p{Cc}/u;

/** The device classes HA knows for a kind. */
export function deviceClassesOf(kind: EditableTemplateKind): readonly string[] {
  return kind === "sensor" ? SENSOR_DEVICE_CLASSES : BINARY_SENSOR_DEVICE_CLASSES;
}

/** The state classes a sensor of this device class may have (none for dates, texts …). */
export function stateClassChoices(deviceClass: string | null): readonly string[] {
  if (deviceClass !== null && NON_NUMERIC_DEVICE_CLASSES.includes(deviceClass)) return [];
  return stateClassesFor(deviceClass);
}

/**
 * The first reason HA must not get these settings, in the order of the form; null when HA takes
 * them. A binary sensor has neither state class nor unit.
 *
 * @example templateProblemOf({ kind: "sensor", settings: { state: "{{ 1 }}", deviceClass: "power", unit: null } })
 *   // "unitMissing"
 */
export function templateProblemOf({
  kind,
  settings,
}: {
  kind: EditableTemplateKind;
  settings: TemplateSettings;
}): TemplateProblem | null {
  if (settings.state.trim() === "") return TEMPLATE_PROBLEM.stateEmpty;
  if (settings.state.length > TEMPLATE_MAX_LENGTH) return TEMPLATE_PROBLEM.stateTooLong;

  const deviceClass = settings.deviceClass;
  if (deviceClass !== null && !deviceClassesOf(kind).includes(deviceClass)) {
    return TEMPLATE_PROBLEM.deviceClassUnknown;
  }
  if (kind === "binary_sensor") return null;

  const stateClass = settings.stateClass ?? null;
  if (stateClass !== null && !stateClassChoices(deviceClass).includes(stateClass)) {
    return TEMPLATE_PROBLEM.stateClassNotAllowed;
  }

  const unit = settings.unit ?? null;
  if (unit !== null && !isUnitText(unit)) return TEMPLATE_PROBLEM.unitFormat;
  const units = unitsFor(deviceClass);
  if (units !== null && !units.includes(unit)) {
    return unit === null ? TEMPLATE_PROBLEM.unitMissing : TEMPLATE_PROBLEM.unitNotAllowed;
  }

  return null;
}

function isUnitText(unit: string): boolean {
  return (
    unit.trim() !== "" && unit.length <= TEMPLATE_UNIT_MAX_LENGTH && !CONTROL_CHARACTER.test(unit)
  );
}
