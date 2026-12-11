import type { HaEntityRegistryEntry } from "../ha/ha.types";
import { ENTRY_KIND, type EntryKind } from "./entry.model";

/**
 * The platform of scenes from scenes.yaml (and packages); scenes of other integrations have no page in
 * HA and cannot be copied or deleted there.
 */
export const SCENE_PLATFORM = "homeassistant";

export type HaPageOptions = {
  entityId: string;
  kind: EntryKind;
  /** Null for an entity that exists only as state (YAML without unique_id). */
  registryEntry: Pick<HaEntityRegistryEntry, "platform" | "unique_id"> | null;
};

/**
 * HA's own page of an entry, the way HA links to it itself: its editor, or a page that only shows
 * an automation or script without an id of its own. HA has none for helpers.
 *
 * @example haPageOf({ entityId: "automation.x", kind: "automation", registryEntry })
 *   // "/config/automation/edit/1796044473927"
 */
export function haPageOf({ entityId, kind, registryEntry }: HaPageOptions): string | null {
  if (kind === ENTRY_KIND.helper) return null;

  // Automations and scripts are their own platform; the unique ID is the id HA's editor opens
  const ownPlatform = kind === ENTRY_KIND.scene ? SCENE_PLATFORM : kind;
  if (registryEntry?.platform === ownPlatform) {
    return `/config/${kind}/edit/${encodeURIComponent(registryEntry.unique_id)}`;
  }

  return kind === ENTRY_KIND.scene ? null : `/config/${kind}/show/${encodeURIComponent(entityId)}`;
}
