import type { EntryChanges, FlowSetUp } from "./entry";

/**
 * Plain entities (light, sensor …) as their detail view shows them (0.16). Mirrors the backend's
 * `EntityProperties` (docs/api.md → Entities); the registry field `options` never comes along.
 */

/** Who switched it off or hid it; only "user" can be set back by the user. */
export type RegistryFlagBy = "user" | "integration" | "device" | "config_entry" | "other" | null;

export type EntityDisplay = {
  /** The chosen device class, else the integration's; null when it has none. */
  deviceClass: string | null;
  /** The user changed it ("Anzeigen als"); false means the integration's. */
  isDeviceClassChanged: boolean;
  /** What "Anzeigen als" may offer; empty when HA offers no choice. */
  deviceClassChoices: string[];
  /** The unit it is shown in now; null without a unit. */
  unit: string | null;
  /** Units it can be shown in; empty when the unit cannot be changed. */
  unitChoices: string[];
  /** Decimal places; null means HA's default. */
  precision: number | null;
  /** HA's own number of decimal places, for "Standard von Home Assistant". */
  suggestedPrecision: number | null;
  canSetPrecision: boolean;
};

export type EntityProperties = {
  entityId: string;
  /** HA's own ID of it, which stays when the entity ID changes; missing without a registry entry. */
  registryId?: string;
  domain: string;
  /** False for YAML without unique_id: nothing of HA's can be set, only note and favorite. */
  isInRegistry: boolean;
  /** The user's name (after the device's); null means the integration's. */
  name: string | null;
  /** What the integration calls it; null for one named like its device. */
  originalName: string | null;
  /** The full name HA shows. */
  displayName: string;
  icon: string | null;
  originalIcon: string | null;
  deviceId: string | null;
  deviceName: string | null;
  /** The device's area; null without a device or area. */
  deviceAreaId: string | null;
  /** Entities of the device that follow its area, this one included. */
  deviceEntityCount: number;
  /** Its own area; null means "the device's". */
  areaId: string | null;
  /** Since HA 2026.11 only an entity with a name of its own may have an area of its own. */
  hasOwnName: boolean;
  labelIds: string[];
  aliases: string[];
  isHidden: boolean;
  hiddenBy: RegistryFlagBy;
  isDisabled: boolean;
  disabledBy: RegistryFlagBy;
  /** False while its device or integration is switched off. */
  canEnable: boolean;
  display: EntityDisplay;
  isFavorite: boolean;
  note: string | null;
};

/** What the entity form and the switches can change; null goes back to HA's. */
export type EntityChanges = EntryChanges & { deviceClass?: string | null };

export type EntityDisplayChanges = { unit?: string | null; precision?: number | null };

export type EntityUpdateResult = {
  properties: EntityProperties;
  /** Seconds until the integration has loaded it again after enabling. */
  reloadDelay: number | null;
  /** HA must restart (or reload its YAML) before it is there. */
  requiresRestart: boolean;
  /** An automation or script was enabled: what Home Assistant's reload for it came to. */
  flowSetUp: FlowSetUp | null;
};

export type DeviceAreaResult = {
  deviceId: string;
  deviceName: string | null;
  followingEntityIds: string[];
};

/** "Several ticked": only what makes sense for many at once; missing fields stay. */
export type BulkEntityChanges = {
  areaId?: string | null;
  /** Entities named like their device: change the device's area instead. */
  useDeviceArea?: boolean;
  addLabelIds?: string[];
  removeLabelIds?: string[];
  icon?: string | null;
  isHidden?: boolean;
  isDisabled?: boolean;
  deviceClass?: string | null;
  isFavorite?: boolean;
  note?: string | null;
};

/** One entity of several; the next one is tried either way. */
export type BulkEntityResult = {
  entityId: string;
  isOk: boolean;
  message?: string;
  params?: Record<string, string | number>;
  /** An automation or script was enabled: what Home Assistant's reload for it came to. */
  flowSetUp?: FlowSetUp;
};

export type EntityExtras = { favorites: string[]; notes: Record<string, string> };
