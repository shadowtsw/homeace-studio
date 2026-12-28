import type {
  EditableTemplateKind,
  LockableSetting,
  TemplateSettings,
} from "@/constants/templateHelpers";

import { apiFetch, apiPost, apiSend } from "./api";
import { sameEntryHeader } from "./registryIds";

/** One template HA has stored for a helper, by HA's field name ("state", "value_template" …). */
export type StoredTemplate = { field: string; template: string };

/** A template helper as HA has it. */
export type TemplateView = {
  kind: string;
  /** Sensor and binary sensor: changed here; the other kinds in HA. */
  isEditable: boolean;
  settings: TemplateSettings | null;
  /** Settings this HA version does not let change after creating; shown locked. */
  lockedSettings: LockableSetting[];
  templates: StoredTemplate[];
  device: { id: string; name: string } | null;
};

/** HA's own words for the form, in one language. */
export type TemplateWords = {
  fields: Record<string, string>;
  kinds: Record<string, string>;
  deviceClasses: { sensor: Record<string, string>; binary_sensor: Record<string, string> };
  stateClasses: Record<string, string>;
};

export type NewTemplate = {
  kind: EditableTemplateKind;
  name: string;
  /** Folder to sort the helper into right away; null for none. */
  categoryPath: string | null;
  settings: TemplateSettings;
};

/** As the dialog gives it: the icon is set after HA created the helper. */
export type NewTemplateWithIcon = NewTemplate & { icon?: string };

const templatePath = (entityId: string): string =>
  `/helpers/${encodeURIComponent(entityId)}/template`;

export function fetchTemplate(entityId: string): Promise<TemplateView> {
  return apiFetch<TemplateView>({ path: templatePath(entityId) });
}

/** Saves the settings; @returns the helper as HA has it now. */
export function saveTemplate({
  entityId,
  settings,
  base,
}: {
  entityId: string;
  settings: TemplateSettings;
  /**
   * The settings as the view shows HA's version; when HA's differs, nothing is saved (409
   * `FLOW_CHANGED_IN_HA`). Without it the save overwrites.
   */
  base?: TemplateSettings;
}): Promise<TemplateView> {
  return apiSend<TemplateView>({
    method: "PUT",
    path: templatePath(entityId),
    body: { settings, base },
    headers: sameEntryHeader({ entityId }),
  });
}

/** Creates a template helper in HA; @returns its entity ID. */
export async function createTemplate(template: NewTemplate): Promise<string> {
  const result = await apiPost<{ entityId: string }>({
    path: "/helpers/templates",
    body: template,
  });

  return result.entityId;
}

export function fetchTemplateWords(language: string): Promise<TemplateWords> {
  return apiFetch<TemplateWords>({
    path: `/helpers/templates/words?lang=${encodeURIComponent(language)}`,
  });
}
