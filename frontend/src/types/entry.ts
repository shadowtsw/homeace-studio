/** Mirrors `backend/src/entries/entry.model.ts` (GET /api/entries). */

export type EntryKind = "automation" | "script" | "scene" | "helper";

/** What Home Assistant's reload for an enabled automation or script came to (backend `FlowSetUp`). */
export type FlowSetUp = "done" | "doneAll" | "pending";

export type EntryArea = {
  areaId: string;
  name: string;
};

export type EntryLabel = {
  labelId: string;
  name: string;
  /** HA theme color name like "indigo" or a hex value; null when unset. */
  color: string | null;
};

export type Entry = {
  entityId: string;
  kind: EntryKind;
  domain: string;
  name: string;
  /** HA icon name like "mdi:lightbulb"; null means "use the default icon of the kind". */
  icon: string | null;
  categoryId: string | null;
  /** Full HA category name, e.g. "Haus/Terrasse"; null when not categorized. */
  categoryPath: string | null;
  labels: EntryLabel[];
  area: EntryArea | null;
  state: string | null;
  /** The value of a password helper stays hidden: `state` is "" then, and says nothing. */
  isStateHidden?: true;
  /** Only with `isStateHidden`: when the value last changed, so what shows it reads it again. */
  stateChangedAt?: string;
  /** Where HA's words for its states are (`StateWords`), unless only its domain has some. */
  statePlaces?: string[];
  isDisabled: boolean;
  /**
   * Only in the answer to enabling an automation or script: whether Home Assistant reloaded and has
   * set it up (`done`) or not (`pending`). The store hands it to the caller and does not keep it.
   */
  flowSetUp?: FlowSetUp;
  isHidden: boolean;
  /** False for YAML entities without unique_id: no category, labels or area possible. */
  isInRegistry: boolean;
  /** HA's own ID of it, which stays when its entity ID changes; left out without one. */
  registryId?: string;
  /** HA's own page of it ("/config/automation/edit/17"); null where HA has none. */
  haPage: string | null;
  /** A group helper made in HA's UI (config entry); YAML groups never carry it. */
  isGroupHelper?: true;
  /** A "Schalter als …" helper (HA's `switch_as_x`): the switch it shows as a light, cover …. */
  switchAs?: { switchId: string; invert: boolean };
  /** A template helper made in HA's UI (config entry); sensors and binary sensors are changed here. */
  isTemplateHelper?: true;
  /**
   * A scene of an integration (Hue, Zigbee …), not from scenes.yaml or a package: HA keeps it, so
   * HomeAce Studio can neither copy nor delete it. Left out for everything else.
   */
  isIntegrationScene?: true;
  /** Own extras (overlay); HA does not know about them. */
  isFavorite: boolean;
  note: string | null;
};

/** Changes to name, icon, area or labels; missing fields stay as they are. */
export type EntryChanges = {
  name?: string | null;
  icon?: string | null;
  areaId?: string | null;
  labelIds?: string[];
  /** Other names for Assist. */
  aliases?: string[];
  /** Hidden in dashboards HA builds itself. */
  isHidden?: boolean;
  /** HA does not load the entity at all. */
  isDisabled?: boolean;
};

/** What "Entity-ID ändern" needs of an entry or a plain entity. */
export type RenameTarget = Pick<Entry, "entityId" | "name" | "registryId">;

/** Registry fields the list does not carry (aliases), for the open entry. */
export type EntryDetails = { aliases: string[] };

export type Area = { areaId: string; name: string; icon: string | null };

export type Floor = { floorId: string; name: string; icon: string | null };

export type Label = { labelId: string; name: string; icon: string | null; color: string | null };

/** Something HA scans (NFC, QR code); triggers name it by its ID. */
export type Tag = { tagId: string; name: string };
