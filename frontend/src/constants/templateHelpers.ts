/** The kinds HomeAce Studio creates and changes (0.17.0); the others are read here, changed in HA. */
export const EDITABLE_TEMPLATE_KINDS = ["sensor", "binary_sensor"] as const;

export type EditableTemplateKind = (typeof EDITABLE_TEMPLATE_KINDS)[number];

/** The icon of a template helper in "Neuen Helfer anlegen" and next to its kind. */
export const TEMPLATE_ICON = "mdi-code-braces";

/** A template helper's settings, as the backend reads and takes them; null leaves a field empty. */
export type TemplateSettings = {
  /** HA's "Zustand": the template that gives the state. */
  state: string;
  deviceClass: string | null;
  /** Sensor only. */
  stateClass?: string | null;
  /** Sensor only. */
  unit?: string | null;
};

/**
 * Settings an older HA takes only when a helper is created (binary sensor's device class before HA
 * 2026.5): the backend names them, the form shows them locked.
 */
export type LockableSetting = "deviceClass" | "stateClass" | "unit";

/** The settings a new template helper of a kind starts with. */
export function emptyTemplateSettings(kind: EditableTemplateKind): TemplateSettings {
  return kind === "sensor"
    ? { state: "", deviceClass: null, stateClass: null, unit: null }
    : { state: "", deviceClass: null };
}

export const isEditableTemplateKind = (kind: string): kind is EditableTemplateKind =>
  (EDITABLE_TEMPLATE_KINDS as readonly string[]).includes(kind);
