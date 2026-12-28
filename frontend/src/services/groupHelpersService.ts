import type { GroupKind, GroupSettings } from "@/constants/groupHelpers";

import { apiFetch, apiPost, apiSend } from "./api";
import { sameEntryHeader } from "./registryIds";

/** A group helper as HA has it, with the members HA does not have (any more). */
export type GroupView = { kind: GroupKind; settings: GroupSettings; missing: string[] };

export type NewGroup = {
  kind: GroupKind;
  name: string;
  /** Folder to sort the group into right away; null for none. */
  categoryPath: string | null;
  settings: GroupSettings;
};

/** A new group from "Neuen Helfer anlegen": the icon is set right after (HA's group form has none). */
export type NewGroupWithIcon = NewGroup & { icon?: string };

const groupPath = (entityId: string): string => `/helpers/${encodeURIComponent(entityId)}/group`;

/** The kinds of group helpers this HA offers, in HA's order. */
export function fetchGroupKinds(): Promise<GroupKind[]> {
  return apiFetch<GroupKind[]>({ path: "/helpers/groups/kinds" });
}

/** The types of a sensor group this HA's form offers, in its order. */
export function fetchSensorGroupTypes(): Promise<string[]> {
  return apiFetch<string[]>({ path: "/helpers/groups/sensor-types" });
}

/** Creates a group helper in HA; @returns its entity ID. */
export async function createGroup(group: NewGroup): Promise<string> {
  const result = await apiPost<{ entityId: string }>({ path: "/helpers/groups", body: group });

  return result.entityId;
}

export function fetchGroup(entityId: string): Promise<GroupView> {
  return apiFetch<GroupView>({ path: groupPath(entityId) });
}

export type SaveGroupOptions = {
  entityId: string;
  settings: GroupSettings;
  /** Members taken out of a group that hides its members, to be seen again in HA. */
  showAgain: string[];
  /**
   * The settings as the view shows HA's version; when HA's differs, nothing is saved (409
   * `FLOW_CHANGED_IN_HA`). Without it the save overwrites.
   */
  base?: GroupSettings;
};

/** Saves the settings; @returns the group as HA has it now. */
export function saveGroup({
  entityId,
  settings,
  showAgain,
  base,
}: SaveGroupOptions): Promise<GroupView> {
  return apiSend<GroupView>({
    method: "PUT",
    path: groupPath(entityId),
    body: { settings, showAgain, base },
    headers: sameEntryHeader({ entityId }),
  });
}
