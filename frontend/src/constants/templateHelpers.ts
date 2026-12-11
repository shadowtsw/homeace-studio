import type { EditableTemplateKind, TemplateSettings } from "@/core/sensors/templateCheck";

/** The kinds, the settings and the lockable fields live once in core, next to the check. */
export {
  EDITABLE_TEMPLATE_KINDS,
  isEditableTemplateKind,
  type EditableTemplateKind,
  type LockableSetting,
  type TemplateSettings,
} from "@/core/sensors/templateCheck";

/** The icon of a template helper in "Neuen Helfer anlegen" and next to its kind. */
export const TEMPLATE_ICON = "mdi-code-braces";

/** The settings a new template helper of a kind starts with. */
export function emptyTemplateSettings(kind: EditableTemplateKind): TemplateSettings {
  return kind === "sensor"
    ? { state: "", deviceClass: null, stateClass: null, unit: null }
    : { state: "", deviceClass: null };
}
