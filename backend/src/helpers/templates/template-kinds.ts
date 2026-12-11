/**
 * The integration behind template helpers, one name for HA's flow handler, config entry domain and
 * registry platform; never taken from a request.
 */
export const TEMPLATE_INTEGRATION = "template";

/** The kinds HomeAce Studio creates and changes (0.17.0); switch and button follow in a patch. */
export const EDITABLE_TEMPLATE_KINDS = ["sensor", "binary_sensor"] as const;

export type EditableTemplateKind = (typeof EDITABLE_TEMPLATE_KINDS)[number];

/** Every kind HA 2026.12 offers for a template helper (`TEMPLATE_TYPES`); all of them can be read. */
export const TEMPLATE_KINDS = [
  "alarm_control_panel",
  "binary_sensor",
  "button",
  "climate",
  "cover",
  "device_tracker",
  "event",
  "fan",
  "image",
  "light",
  "lock",
  "media_player",
  "number",
  "select",
  "sensor",
  "switch",
  "update",
  "vacuum",
  "water_heater",
  "weather",
] as const;

export const isEditableTemplateKind = (kind: string): kind is EditableTemplateKind =>
  (EDITABLE_TEMPLATE_KINDS as readonly string[]).includes(kind);

export const isTemplateKind = (kind: string): boolean =>
  (TEMPLATE_KINDS as readonly string[]).includes(kind);
