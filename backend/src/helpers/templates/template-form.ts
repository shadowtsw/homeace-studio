/**
 * HA's form of a template helper (the dialogs of config entries of the integration `template`), read
 * and filled in safely. HA's form for a sensor takes a template, a device class, a state class and a
 * unit; every value is built here from a fixed list and checked against what HA allows, never passed
 * through. Fields HomeAce Studio does not change (device, availability, delays) go back as HA has them.
 */
import {
  BINARY_SENSOR_DEVICE_CLASSES,
  NON_NUMERIC_DEVICE_CLASSES,
  SENSOR_DEVICE_CLASSES,
  stateClassesFor,
  unitsFor,
} from "../../core/sensors/sensorClasses";
import { MAX_TEMPLATE_LENGTH } from "../../templates/templates.constants";
import { currentOf, type FlowForm, type FlowFormField, isRecord } from "../config-flow/flow-form";
import type { EditableTemplateKind } from "./template-kinds";

/** A template helper's settings as HomeAce Studio shows and changes them. */
export type TemplateSettings = {
  /** HA's "Zustand": the template that gives the state. */
  state: string;
  deviceClass: string | null;
  /** Sensor only. */
  stateClass?: string | null;
  /** Sensor only. */
  unit?: string | null;
};

/** One template HA has stored for a helper, by HA's field name ("state", "value_template" …). */
export type StoredTemplate = { field: string; template: string };

export type TemplateSettingsReason =
  /** Not a value of this kind (no text, a device class HA does not know …). */
  | "format"
  /** An empty template. */
  | "empty"
  | "tooLong"
  /** A unit the device class does not allow. */
  | "unit"
  /** A state class the device class does not allow. */
  | "stateClass"
  /** A field HA requires that HomeAce Studio cannot fill. */
  | "onlyInHa";

/** A setting HomeAce Studio does not send to HA, and why. */
export class TemplateSettingsError extends Error {
  readonly field: string;
  readonly reason: TemplateSettingsReason;

  constructor({ field, reason }: { field: string; reason: TemplateSettingsReason }) {
    super(`${field}: ${reason}`);
    this.field = field;
    this.reason = reason;
  }
}

/** Longer than any unit HA knows ("m³/h", "μg/m³", "kWh/100km"); HA itself has no limit. */
export const MAX_UNIT_LENGTH = 32;
/** Control characters have no place in a unit (they would show as boxes in HA). */
const CONTROL_CHARACTER = /\p{Cc}/u;
const TEMPLATE_SELECTOR = "template";
const NAME_FIELD = "name";

/** HA's field names, and the setting each is built from. */
const KNOWN_FIELDS = {
  state: "state",
  device_class: "deviceClass",
  state_class: "stateClass",
  unit_of_measurement: "unit",
} as const;

type KnownField = keyof typeof KNOWN_FIELDS;
type Setting = (typeof KNOWN_FIELDS)[KnownField];

const isKnown = (name: string): name is KnownField => Object.hasOwn(KNOWN_FIELDS, name);

const fieldOf = (form: FlowForm, name: string): FlowFormField | undefined =>
  form.fields.find((item) => item.name === name);

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

/** The settings as HA has them stored, read from its options form. */
export function templateSettingsOf({
  form,
  kind,
}: {
  form: FlowForm;
  kind: EditableTemplateKind;
}): TemplateSettings {
  const value = (name: KnownField): string | null => {
    const field = fieldOf(form, name);
    return field ? textOrNull(currentOf(field)) : null;
  };
  const settings: TemplateSettings = {
    state: value("state") ?? "",
    deviceClass: value("device_class"),
  };

  if (kind === "sensor") {
    settings.stateClass = value("state_class");
    settings.unit = value("unit_of_measurement");
  }

  return settings;
}

/** Every template HA has stored for a helper of any kind, in the form's order (sections too). */
export function storedTemplatesOf(form: FlowForm): StoredTemplate[] {
  const read = (fields: FlowFormField[]): StoredTemplate[] =>
    fields.flatMap((field): StoredTemplate[] => {
      if (field.fields) return read(field.fields);
      const template = currentOf(field);
      const isTemplate = Object.hasOwn(field.selector, TEMPLATE_SELECTOR);

      return isTemplate && typeof template === "string" && template.trim() !== ""
        ? [{ field: field.name, template }]
        : [];
    });

  return read(form.fields);
}

/** The device HA links the helper to; null for none. */
export function deviceOf(form: FlowForm): string | null {
  const field = fieldOf(form, "device_id");

  return field ? textOrNull(currentOf(field)) : null;
}

function deviceClassesOf(kind: EditableTemplateKind): readonly string[] {
  return kind === "sensor" ? SENSOR_DEVICE_CLASSES : BINARY_SENSOR_DEVICE_CLASSES;
}

/**
 * The settings to send, checked: a template that is text and not empty, a device class HA knows for
 * this kind, and for a sensor a state class and a unit its device class allows (HA refuses the rest
 * with a line of English). Left out settings keep `current`.
 *
 * @throws TemplateSettingsError for the first setting HA must not get.
 */
export function checkTemplateSettings({
  kind,
  settings,
  current,
}: {
  kind: EditableTemplateKind;
  settings: Record<string, unknown>;
  current: TemplateSettings;
}): TemplateSettings {
  const has = (setting: Setting): boolean =>
    Object.hasOwn(settings, setting) && settings[setting] !== undefined;
  const fail = (field: Setting, reason: TemplateSettingsReason): TemplateSettingsError =>
    new TemplateSettingsError({ field, reason });

  const state = has("state") ? settings.state : current.state;
  if (typeof state !== "string") throw fail("state", "format");
  if (state.trim() === "") throw fail("state", "empty");
  if (state.length > MAX_TEMPLATE_LENGTH) throw fail("state", "tooLong");

  const deviceClass = has("deviceClass") ? settings.deviceClass : current.deviceClass;
  if (deviceClass !== null && typeof deviceClass !== "string") throw fail("deviceClass", "format");
  if (deviceClass !== null && !deviceClassesOf(kind).includes(deviceClass)) {
    throw fail("deviceClass", "format");
  }

  if (kind === "binary_sensor") return { state, deviceClass };

  const stateClass = has("stateClass") ? settings.stateClass : (current.stateClass ?? null);
  if (stateClass !== null && typeof stateClass !== "string") throw fail("stateClass", "format");
  const isNumeric = deviceClass === null || !NON_NUMERIC_DEVICE_CLASSES.includes(deviceClass);
  const allowedClasses: readonly string[] = isNumeric ? stateClassesFor(deviceClass) : [];
  if (stateClass !== null && !allowedClasses.includes(stateClass)) {
    throw fail("stateClass", "stateClass");
  }

  const unit = has("unit") ? settings.unit : (current.unit ?? null);
  if (unit !== null && typeof unit !== "string") throw fail("unit", "format");
  if (unit !== null && (unit.trim() === "" || unit.length > MAX_UNIT_LENGTH)) {
    throw fail("unit", "format");
  }
  if (unit !== null && CONTROL_CHARACTER.test(unit)) throw fail("unit", "format");
  const units = unitsFor(deviceClass);
  if (units && !units.includes(unit)) throw fail("unit", "unit");

  return { state, deviceClass, stateClass, unit };
}

/** HA's field name → the checked value; null leaves the field out (HA then stores nothing). */
function knownValueOf(name: KnownField, settings: TemplateSettings): string | null | undefined {
  const value = settings[KNOWN_FIELDS[name]];

  return value === undefined ? undefined : value;
}

/**
 * A section ("Zusätzliche Optionen": availability, delays) as HA has it, rebuilt from its own fields
 * only; a section HA answered without values inside keeps the values it named for itself, again only
 * for its own fields.
 */
function sectionValueOf(field: FlowFormField): Record<string, unknown> | undefined {
  const inner = field.fields ?? [];
  const names = new Set(inner.map((item) => item.name));
  const fromFields = Object.fromEntries(
    inner.flatMap((item): [string, unknown][] => {
      const value = currentOf(item);
      return value === undefined ? [] : [[item.name, value]];
    }),
  );
  if (Object.keys(fromFields).length > 0) return fromFields;

  const own = isRecord(field.suggested) ? field.suggested : {};
  const kept = Object.fromEntries(Object.entries(own).filter(([name]) => names.has(name)));

  return Object.keys(kept).length > 0 ? kept : undefined;
}

/** What HA has for a field HomeAce Studio does not change. */
function keptValueOf(field: FlowFormField): unknown {
  return field.fields ? sectionValueOf(field) : currentOf(field);
}

/**
 * The fields to send with HA's options dialog: every field of the form, the known ones from the
 * checked settings, the others as HA has them, nothing else. Leaving a field out of HA's options form
 * removes it, so every field HA has a value for goes back.
 *
 * @throws TemplateSettingsError when HA requires a field HomeAce Studio cannot fill.
 */
export function buildTemplateOptions({
  form,
  settings,
}: {
  form: FlowForm;
  settings: TemplateSettings;
}): Record<string, unknown> {
  const options: Record<string, unknown> = {};

  for (const field of form.fields) {
    const name = field.name;
    const value = isKnown(name) ? knownValueOf(name, settings) : keptValueOf(field);

    if ((value === undefined || value === null) && field.required) {
      throw new TemplateSettingsError({
        field: isKnown(name) ? KNOWN_FIELDS[name] : name,
        reason: "onlyInHa",
      });
    }
    if (value !== undefined && value !== null) options[name] = value;
  }

  return options;
}

/**
 * What a new template helper is created with: its name, the checked settings, and for a copy what
 * the original has in the fields HomeAce Studio does not change (`kept`, read from HA's own form).
 *
 * @throws TemplateSettingsError when HA requires a field HomeAce Studio cannot fill.
 */
export function buildTemplateCreate({
  form,
  name,
  settings,
  kept = {},
}: {
  form: FlowForm;
  /** Trimmed, not empty. */
  name: string;
  settings: TemplateSettings;
  kept?: Record<string, unknown>;
}): Record<string, unknown> {
  const body: Record<string, unknown> = {};

  for (const field of form.fields) {
    const fieldName = field.name;
    let value: unknown;
    if (fieldName === NAME_FIELD) value = name;
    else if (isKnown(fieldName)) value = knownValueOf(fieldName, settings);
    else value = kept[fieldName] ?? field.default;

    if ((value === undefined || value === null) && field.required) {
      throw new TemplateSettingsError({
        field: isKnown(fieldName) ? KNOWN_FIELDS[fieldName] : fieldName,
        reason: "onlyInHa",
      });
    }
    if (value !== undefined && value !== null) body[fieldName] = value;
  }

  return body;
}

/** The fields of a helper HomeAce Studio does not change, as HA has them: what a copy takes along. */
export function keptValuesOf(form: FlowForm): Record<string, unknown> {
  return Object.fromEntries(
    form.fields.flatMap((field): [string, unknown][] => {
      if (isKnown(field.name) || field.name === NAME_FIELD) return [];
      const value = keptValueOf(field);
      return value === undefined || value === null ? [] : [[field.name, value]];
    }),
  );
}
