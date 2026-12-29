import type { FlowSetUpResult } from "../editor/editor.model";

export const ENTRY_KIND = {
  automation: "automation",
  script: "script",
  scene: "scene",
  helper: "helper",
} as const;

export type EntryKind = (typeof ENTRY_KIND)[keyof typeof ENTRY_KIND];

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

/** One automation, script, scene or helper, as the UI lists it. */
export type Entry = {
  entityId: string;
  kind: EntryKind;
  /** Part of the entity ID before the dot, e.g. "input_number" or "sensor" (template helper). */
  domain: string;
  name: string;
  /** HA icon name like "mdi:lightbulb"; null means "use the default icon of the kind". */
  icon: string | null;
  categoryId: string | null;
  /** Full category name as stored in HA, e.g. "Haus/Terrasse"; null when not categorized. */
  categoryPath: string | null;
  labels: EntryLabel[];
  area: EntryArea | null;
  /** Current state; null when HA has no state, e.g. for a disabled entity. */
  state: string | null;
  /** Set when the value of a password helper stays out of `state` (then ""); else left out. */
  isStateHidden?: true;
  /**
   * Only with `isStateHidden`: when HA last changed the value (ISO time), so the tab "Value" sees that
   * it has to read again.
   */
  stateChangedAt?: string;
  /**
   * Where HA's words for its states are (see `statePlacesOf`); left out when only its domain has some.
   */
  statePlaces?: string[];
  isDisabled: boolean;
  /**
   * Only in the answer to enabling an automation or script (Fund 112): whether HA reloaded and set
   * it up (`done`) or not (`pending`); see `FlowSetUp`.
   */
  flowSetUp?: FlowSetUpResult;
  isHidden: boolean;
  /**
   * False for entities that exist only as state (YAML without unique_id).
   * They cannot get a category, labels or an area.
   */
  isInRegistry: boolean;
  /**
   * HA's own ID of the registry entry, which stays whatever the entity ID is: only it tells an entry
   * from another one that was given its entity ID (0.18). Left out without a registry entry.
   */
  registryId?: string;
  /**
   * HA's own page of it, e.g. "/config/automation/edit/17", or "…/show/automation.x" where HA can
   * only show it. Null where HA has none (helpers, scenes of integrations).
   */
  haPage: string | null;
  /**
   * A group helper (config entry of the integration "group"), whose settings HomeAce Studio can
   * change; left out for everything else. The backend checks it again on every change.
   */
  isGroupHelper?: true;
  /**
   * A "Schalter als …" helper (config entry of HA's `switch_as_x`): the switch it shows as a light,
   * cover … and whether it inverts. Left out for everything else; checked again on delete.
   */
  switchAs?: { switchId: string; invert: boolean };
  /**
   * A template helper (config entry of the integration "template"); HomeAce Studio changes sensors
   * and binary sensors and shows the other kinds. Left out for everything else; checked again on
   * every change.
   */
  isTemplateHelper?: true;
  /**
   * A scene of an integration (Hue, Zigbee …), not from scenes.yaml or a package: HA keeps it, so
   * HomeAce Studio can neither copy nor delete it. Left out for everything else.
   */
  isIntegrationScene?: true;
  /** Own extras from the overlay; HA does not know about them. */
  isFavorite: boolean;
  note: string | null;
};

/** What the user can change about an entry in HA (entity registry). Missing fields stay as they are. */
export type EntryChanges = {
  /** null goes back to the name the integration provides. */
  name?: string | null;
  /** "mdi:…"; null goes back to the default icon. */
  icon?: string | null;
  areaId?: string | null;
  labelIds?: string[];
  /** Other names for the voice assistant (Assist). */
  aliases?: string[];
  /** Hidden in dashboards HA builds itself (`hidden_by: user`). */
  isHidden?: boolean;
  /** Disabled: HA does not load the entity at all (`disabled_by: user`). */
  isDisabled?: boolean;
};

/** Registry fields the list does not carry; read for the open entry only. */
export type EntryDetails = {
  aliases: string[];
};

export const ENTRY_ACTION = {
  run: "run",
  turnOn: "turnOn",
  turnOff: "turnOff",
} as const;

export type EntryAction = (typeof ENTRY_ACTION)[keyof typeof ENTRY_ACTION];
