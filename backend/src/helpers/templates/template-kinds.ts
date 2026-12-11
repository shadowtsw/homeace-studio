/**
 * The integration behind template helpers, one name for HA's flow handler, config entry domain and
 * registry platform; never taken from a request.
 */
export const TEMPLATE_INTEGRATION = "template";

/** The kinds HomeAce Studio creates and changes live once in core, next to the check. */
export {
  EDITABLE_TEMPLATE_KINDS,
  isEditableTemplateKind,
  type EditableTemplateKind,
} from "../../core/sensors/templateCheck";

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

export const isTemplateKind = (kind: string): boolean =>
  (TEMPLATE_KINDS as readonly string[]).includes(kind);
