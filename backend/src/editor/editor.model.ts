import type { StateWords } from "../ha/state-words";

/** One input of a trigger, condition or action, e.g. "for" of zone.entered. */
export type CatalogField = {
  /** Translated name, e.g. "Für mindestens"; null when HA has none. */
  name: string | null;
  description: string | null;
  required: boolean;
  default?: unknown;
  /** HA selector as it comes, e.g. `{ duration: { enable_second: true } }`; null when missing. */
  selector: Record<string, unknown> | null;
};

/** A trigger, condition or action type the editor can show. */
export type CatalogEntry = {
  /** Translated name, e.g. "Zone betreten"; the key itself when HA has no translation. */
  name: string;
  description: string | null;
  fields: Record<string, CatalogField>;
  /** Which entities the block targets, as HA describes it; null when it has no target. */
  target: unknown;
};

/** Everything the editor needs to turn blocks into readable sentences, for one language. */
export type EditorCatalog = {
  /** Keyed like the `trigger` value, e.g. "zone.entered". */
  triggers: Record<string, CatalogEntry>;
  /** Keyed like the `condition` value, e.g. "switch.is_on". */
  conditions: Record<string, CatalogEntry>;
  /** Keyed like the `action` value, e.g. "climate.set_temperature". */
  actions: Record<string, CatalogEntry>;
  /** HA's words for states; which of them are an entity's say its `statePlaces`. */
  states: StateWords;
  /** HA's names of attributes ("fan_mode" → "Lüftermodus"), at the same places as the states. */
  attributes: StateWords;
  /**
   * HA's version ("2026.12.0"), for the words of HA's own page that HomeAce keeps and HA changed with a
   * release. Missing when HA does not say.
   */
  haVersion?: string;
};

export const FLOW_KIND = {
  automation: "automation",
  script: "script",
} as const;

export type FlowKind = (typeof FLOW_KIND)[keyof typeof FLOW_KIND];

/**
 * What enabling an automation or script came to (Fund 112): `done`, HA reloaded for it and has set
 * it up; `doneAll`, the same, but HA reloaded all its automations where only the one was meant
 * (it refused the narrow way); `pending`, HA did not set it up (the entry is enabled, but only
 * there once HA reloads).
 */
export const FLOW_SET_UP = { done: "done", doneAll: "doneAll", pending: "pending" } as const;
export type FlowSetUpResult = (typeof FLOW_SET_UP)[keyof typeof FLOW_SET_UP];

/** The blueprint a flow is made from (`use_blueprint`), as stored. */
export type BlueprintUse = {
  kind: FlowKind;
  path: string;
  input: Record<string, unknown>;
  /** The whole stored config: its own keys replace those of the blueprint. */
  stored: Record<string, unknown>;
};

/** The configuration of an automation or script, as HA stores it, plus names for display. */
export type Flow = {
  entityId: string;
  kind: FlowKind;
  /** Untouched HA config; the editor keeps every field it does not know. */
  config: Record<string, unknown>;
  /** Friendly names of every entity the config mentions, e.g. { "person.x": "Mara" }. */
  entityNames: Record<string, string>;
  /**
   * Where HA's words for the states of these entities are (see `statePlacesOf`); without those that
   * only have the words of their domain.
   */
  statePlaces: Record<string, string[]>;
  /**
   * HomeAce Studio can save it: it lives in automations.yaml / scripts.yaml and is not built from
   * a blueprint. Flows from packages or other YAML files are shown read-only.
   */
  isEditable: boolean;
  /**
   * The blueprint's path when the flow is built from one; HomeAce Studio shows it read-only then.
   * Read from the stored config: HA's `automation/config` answer is already filled in.
   */
  blueprint: string | null;
  /**
   * A blueprint flow's own `mode` beside `use_blueprint`, as stored: HA lets it win over the
   * blueprint's (probe9). Only there when it has one; `config` is filled in and cannot tell.
   */
  ownMode?: string;
  /** Read-only because it holds a number that could only be saved rounded (beyond 2^53). */
  hasUnsafeNumber: boolean;
  /**
   * The devices of its device blocks by ID: their name, or null when HA no longer has the device.
   * Empty when the flow has none, or HA did not hand out its device registry.
   */
  deviceNames: Record<string, string | null>;
  /**
   * The entities of its device blocks as the blocks name them (entity ID, or newer HA's registry
   * ID): the entity ID, or null when HA no longer has the entity. Their names are in `entityNames`.
   */
  deviceEntities: Record<string, string | null>;
};

/**
 * HA's words of device blocks per integration, keyed below `device_automation`:
 * `{ light: { "action_type.turn_on": "Turn on {entity_name}" } }`.
 */
export type DeviceWords = Record<string, Record<string, string>>;
