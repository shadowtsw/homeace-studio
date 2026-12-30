/**
 * Raw shapes of the Home Assistant WebSocket API. Only the fields we use; names as HA sends them.
 */

export type HaEntityRegistryEntry = {
  /**
   * HA's own ID of the entry (32 hex characters); stays when the entity ID is renamed, so newer
   * device blocks name their entity by it. Missing in older demo data.
   */
  id?: string;
  entity_id: string;
  /** The integration's own id, e.g. the storage id of a helper ("gaestemodus"). */
  unique_id: string;
  /** Name set by the user; null means "use the name the integration provides". */
  name: string | null;
  original_name: string | null;
  /** Icon set by the user, e.g. "mdi:lightbulb"; null means "use the integration's icon". */
  icon: string | null;
  platform: string;
  /** What the integration calls this kind of entity in its texts ("solar_rising"), if it does. */
  translation_key?: string | null;
  config_entry_id: string | null;
  /** One category id per scope, e.g. `{ automation: "01J…" }`. */
  categories: Partial<Record<string, string>>;
  labels: string[];
  area_id: string | null;
  /** The device the entity belongs to; null for entities without one (helpers, templates). */
  device_id?: string | null;
  disabled_by: string | null;
  hidden_by: string | null;
  /** "diagnostic" (battery, signal …) or "config" (restart button, offset …); null for regular ones. */
  entity_category?: "config" | "diagnostic" | null;
  /**
   * True when the name is "device name + original_name". Not in `config/entity_registry/list` of HA
   * 2026.11 (only in `get`), so expect it missing.
   */
  has_entity_name?: boolean;
  /**
   * When HA registered the entity, in seconds since 1970. Missing before HA 2024.7; entities older
   * than that carry the time of HA's update or 0.
   */
  created_at?: number;
  /**
   * Only in `config/entity_registry/get`, not in the list: other names for Assist. Newer HA versions
   * keep a `null` in it that stands for the entity's own name.
   */
  aliases?: (string | null)[];
  /** Only in `get`: the device class the user chose; null means the integration's. */
  device_class?: string | null;
  /** Only in `get`: the integration's device class. */
  original_device_class?: string | null;
  /** Only in `get`: the integration's icon. */
  original_icon?: string | null;
  /** Only in `get`: e.g. `{ state_class: "measurement" }`. */
  capabilities?: Record<string, unknown> | null;
  /**
   * Display options per domain (`{ sensor: { unit_of_measurement, display_precision } }`). Can hold
   * the default code of a lock or an alarm panel: **never** pass it on (UI, log, versions, AI).
   */
  options?: Record<string, Record<string, unknown> | undefined> | null;
};

/** The answer of `config/entity_registry/update`. */
export type HaEntityRegistryUpdateResult = {
  entity_entry: HaEntityRegistryEntry;
  /** Seconds until the integration is reloaded after enabling (HA reloads it, 25.8 waits). */
  reload_delay?: number;
  /** Enabling a YAML entity without config entry: HA must restart (or reload) first. */
  require_restart?: boolean;
};

/** A device from `config/device_registry/list`. */
export type HaDevice = {
  id: string;
  name: string | null;
  /** Name set by the user; wins over `name`. */
  name_by_user: string | null;
  /** Own area; a child device without one takes its parent's (see `ha/device-context.ts`). */
  area_id: string | null;
  /**
   * Set only on child devices (HA 2026.9+): the product they are part of, e.g. the power strip of
   * an outlet. Older HA versions and regular devices leave it out.
   */
  parent_device_id?: string | null;
  /** Label ids; HA sends them, older demo data may leave them out. */
  labels?: string[];
  manufacturer?: string | null;
  model?: string | null;
  /** The product's model number as the integration reports it; blueprint device filters ask for it. */
  model_id?: string | null;
  /** "service" for devices that are a service, not hardware (Sun, Backup, a weather service). */
  entry_type?: "service" | null;
};

/** `frontend/get_translations` resources: flat keys like "component.zone.triggers.entered.name". */
export type HaTranslations = Record<string, string>;

export type HaState = {
  entity_id: string;
  state: string;
  /** `options` exists on select-like entities; unchecked, so read it as unknown. */
  attributes: {
    friendly_name?: string;
    icon?: string;
    options?: unknown;
    unit_of_measurement?: string;
    /** "motion", "door", "temperature" …; set by the integration. */
    device_class?: string;
    /** "measurement", "total" …: a sensor with one can have decimal places. */
    state_class?: string;
    /** Automations and scripts: when they last ran; null when never. */
    last_triggered?: string | null;
    /** Automations and scripts: how many runs are in progress right now. */
    current?: number;
    /** Scenes and groups: their member entities. */
    entity_id?: unknown;
    /** Event entities: what the last event was ("2_short_release"); null before the first. */
    event_type?: unknown;
  };
  /** What wrote this state. */
  context?: HaContext;
  /** When the state itself last changed (ISO time). */
  last_changed?: string;
  /** When the state or an attribute was last written. */
  last_updated?: string;
  /**
   * When the integration last reported, also with an unchanged value (HA 2024.3+). The best sign
   * that a battery device still lives.
   */
  last_reported?: string;
};

/**
 * The first event of `subscribe_entities`: the entities that exist, by ID, with their state (`s`) and
 * attributes (`a`).
 */
export type HaEntitiesEvent = {
  a?: Record<string, { s: string; a?: Record<string, unknown>; lc?: number }>;
};

export type HaLabel = {
  label_id: string;
  name: string;
  icon: string | null;
  /** A theme color name like "indigo" or a hex value; null when unset. */
  color: string | null;
};

export type HaArea = {
  area_id: string;
  name: string;
  icon: string | null;
  /** The floor it is on; null when none is set (older demo data leaves it out). */
  floor_id?: string | null;
  /** Label ids; HA sends them, older demo data may leave them out. */
  labels?: string[];
};

/** A floor from `config/floor_registry/list`; flows can target it (`target.floor_id`). */
export type HaFloor = {
  floor_id: string;
  name: string;
  icon: string | null;
  /** HA sorts floors by it (0 = ground floor); null when the user set none. */
  level: number | null;
};

/** A tag (`tag/list`); HA sends more, which is nobody's business here. */
export type HaTag = { id: string; name?: string | null };

/** A dashboard resource (`lovelace/resources`): a card, a theme helper or an icon pack. */
export type HaLovelaceResource = {
  id: string;
  /** "module", "js", "css" or "html". */
  type: string;
  url: string;
};

/** What an event or a state goes back to; a run below a call has the call's ID as its parent. */
export type HaContext = {
  id: string;
  parent_id: string | null;
  user_id: string | null;
};

/** The answer of `call_service`. */
export type HaServiceAnswer = { context?: HaContext };

/** An event from `subscribe_events`, e.g. `state_changed`. */
export type HaEvent = {
  event_type: string;
  data: Record<string, unknown>;
};

export type HaCategory = {
  category_id: string;
  name: string;
  icon: string | null;
};

/** One integration from `manifest/list`: its domain ("hue") and its name ("Philips Hue"). */
export type HaManifest = {
  domain: string;
  name: string;
};

export type HaConfigEntry = {
  entry_id: string;
  domain: string;
  title: string;
  /** When HA last changed the entry or its options (seconds since 1970). */
  modified_at?: number;
};
