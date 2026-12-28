import type { HelperSettings, HelperType } from "@/constants/helpers";
import type { ThingRef } from "@/utils/entries/listChanges";

import { apiFetch, apiPost, apiSend } from "./api";
import { sameEntryHeader } from "./registryIds";

export type NewHelper = {
  type: HelperType;
  name: string;
  icon?: string;
  /** Folder to sort the helper into right away; null for none. */
  categoryPath: string | null;
  settings: HelperSettings;
};

/** @returns The entity ID of the new helper, e.g. "input_boolean.gaestemodus". */
export async function createHelper(helper: NewHelper): Promise<string> {
  const result = await apiPost<{ entityId: string }>({ path: "/helpers", body: helper });

  return result.entityId;
}

/** The settings of a storage helper, as the form shows them. */
export type HelperSettingsView = {
  type: HelperType;
  settings: HelperSettings;
  /** A schedule: HA's time zone, so "now" in the week editor is HA's time. */
  timeZone?: string;
};

const settingsPath = (entityId: string): string =>
  `/helpers/${encodeURIComponent(entityId)}/settings`;

/** Reads the settings of a storage helper (input_*, counter, timer). */
export function fetchHelperSettings(entityId: string): Promise<HelperSettingsView> {
  return apiFetch<HelperSettingsView>({ path: settingsPath(entityId) });
}

export type SaveHelperSettingsOptions = {
  entityId: string;
  settings: HelperSettings;
  /**
   * The settings as the view shows HA's version; when HA's differs, nothing is saved (409
   * `FLOW_CHANGED_IN_HA`). Without it the save overwrites.
   */
  base?: HelperSettings;
};

/** Saves the settings; @returns them as HA now has them. */
export function saveHelperSettings({
  entityId,
  settings,
  base,
}: SaveHelperSettingsOptions): Promise<HelperSettingsView> {
  return apiSend<HelperSettingsView>({
    method: "PUT",
    path: settingsPath(entityId),
    body: { settings, base },
    headers: sameEntryHeader({ entityId }),
  });
}

/** Deletes a helper in HA (storage helpers only). */
export async function deleteHelper(ref: ThingRef): Promise<void> {
  await apiFetch<null>({
    path: `/helpers/${encodeURIComponent(ref.entityId)}`,
    options: { method: "DELETE", headers: sameEntryHeader(ref) },
  });
}
