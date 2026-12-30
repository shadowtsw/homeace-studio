import type { AddTarget, BlockPosition, BranchAdd, DisplayBranch } from "./flowBranches";
import type { BlockChip, ChipEdit, TriggerIdUse } from "./flowChips";

// Where a block stands and what its branches are (0.17.0, Fund 39), named here as well
export type * from "./flowBranches";
// The chips of a block and their editors (0.17.0, G2: their own file)
export type * from "./flowChips";
export type * from "./stateSources";

/** Mirrors `backend/src/editor/editor.model.ts`. */

export type CatalogField = {
  name: string | null;
  description: string | null;
  required: boolean;
  default?: unknown;
  selector: Record<string, unknown> | null;
};

export type CatalogEntry = {
  name: string;
  description: string | null;
  fields: Record<string, CatalogField>;
  target: unknown;
};

/**
 * HA's words for states, by the place HA keeps them at: "sun", "binary_sensor.door",
 * "sun.binary_sensor.solar_rising", "climate:hvac_action" → state → word.
 */
export type StateWords = Record<string, Record<string, string>>;

export type EditorCatalog = {
  triggers: Record<string, CatalogEntry>;
  conditions: Record<string, CatalogEntry>;
  actions: Record<string, CatalogEntry>;
  /** Missing in old answers. */
  states?: StateWords;
  /** HA's names of attributes, at the same places; missing in old answers. */
  attributes?: StateWords;
  /** HA's version ("2026.12.0"), for words of HA's page that HA changed with a release. */
  haVersion?: string;
};

export type FlowKind = "automation" | "script";

export type Flow = {
  entityId: string;
  kind: FlowKind;
  config: Record<string, unknown>;
  entityNames: Record<string, string>;
  /** Where HA's words for the states of these entities are (`StateWords`); missing in old answers. */
  statePlaces?: Record<string, string[]>;
  /** Lives in automations.yaml / scripts.yaml and can be saved; otherwise read-only. */
  isEditable: boolean;
  /** The blueprint's path when the flow is built from one (then read-only); missing in old answers. */
  blueprint?: string | null;
  /** A blueprint flow's own `mode` beside `use_blueprint`, as stored; only there when it has one. */
  ownMode?: string;
  /** Read-only because of a number that could only be saved rounded; missing in old answers. */
  hasUnsafeNumber?: boolean;
  /** Names of the devices of its device blocks; null for those HA no longer has. Missing in old answers. */
  deviceNames?: Record<string, string | null>;
  /**
   * The entities of its device blocks as the blocks name them (entity or registry ID) → entity ID;
   * null for those HA no longer has. Missing in old answers.
   */
  deviceEntities?: Record<string, string | null>;
};

/**
 * HA's words of device blocks per integration (`GET /api/editor/device-words`), keyed below
 * `device_automation`: `{ light: { "action_type.turn_on": "{entity_name} einschalten" } }`.
 */
export type DeviceWords = Record<string, Record<string, string>>;

/** An entity from `GET /api/entities`, for the entity picker. */
export type EntityOption = {
  entityId: string;
  /** Full friendly name. */
  name: string;
  /** Name within its device ("Batterie"); the full name without a device. */
  shortName: string;
  domain: string;
  state: string;
  /** The value of a password helper stays hidden: `state` is "" then, and says nothing. */
  isStateHidden?: true;
  unit: string | null;
  /** What a `number` or `input_number` takes; left out for every other entity (Fund 88). */
  limits?: { min?: number; max?: number; step?: number };
  /** HA's device class ("motion", "door" …), or null. */
  deviceClass: string | null;
  /**
   * A group only, for blueprint filters: the device classes of the members HA runs, through groups
   * inside it (one without a class of its own); an entry is null for a member without a class.
   * Null: HA shows no members right now. Left out for everything that is no group.
   */
  memberClasses?: (string | null)[] | null;
  /**
   * Event entities only: what the last event was ("2_short_release"); the state is when it came.
   * Left out before the first event (finding 11).
   */
  eventType?: string;
  /**
   * Event entities only: what the last event brought besides its kind ({ button: "up" }; 0.17.0,
   * Fund 18). Left out when it brought nothing: then the entity sends no values.
   */
  eventValues?: Record<string, string>;
  /** The integration that provides it (the registry's `platform`), for blueprint filters. */
  integration?: string | null;
  options: string[] | null;
  /** What its attributes can be ("fan_mode" → ["auto", "high"]), where it lists that. */
  attributeValues?: Record<string, string[]>;
  /** Where HA's words for its states are (`StateWords`), unless only its domain has some. */
  statePlaces?: string[];
  /** HA's own ID of the registry entry; newer device blocks name their entity by it. */
  registryId?: string;
  deviceId: string | null;
  deviceName: string | null;
  /** Own area, else the device's. */
  areaId: string | null;
  areaName: string | null;
  labels: string[];
  /** HA's label IDs, for adding and taking away several at once. */
  labelIds: string[];
  /** Hidden in dashboards HA builds itself. */
  isHidden: boolean;
  /** Disabled: HA does not load it, it has no state. Never offered in the flow editor. */
  isDisabled: boolean;
  /** Its folder (HomeAce Studio's own category scope in HA); null when none. */
  categoryPath: string | null;
  /** Without a registry entry (YAML without unique_id) it cannot have a folder. */
  isInRegistry: boolean;
  /** Scripts only: the key in scripts.yaml, which `action: script.<key>` calls (and waits for). */
  scriptKey?: string;
};

export type BlockSection = "trigger" | "condition" | "action";

/** Where a value sits in the config, e.g. ["actions", 2, "data", "brightness_pct"]. */
export type ConfigPath = (string | number)[];

/**
 * Why a block is only shown (`DisplayBlock.readOnly`); each says so in a line of its own.
 * `wholePart`: formulas stand for whole parts of it, and nothing is left beside them to change.
 */
export type ReadOnlyReason = "device" | "templateAction" | "wholePart";

/** A block as the flow view shows it; built from HA config by `toDisplayFlow`. */
export type DisplayBlock = {
  /** Stable within one flow: its path in the config, e.g. "actions.2.then.0". */
  id: string;
  section: BlockSection;
  icon: string;
  title: string;
  chips: BlockChip[];
  /**
   * Fields at HA's default ("Für mindestens 0 s"). They say nothing new, so they stand apart, and only
   * where they can be changed.
   */
  defaults: BlockChip[];
  /** Nested blocks with a label, e.g. "dann" / "sonst" of an if. */
  branches: DisplayBranch[];
  /** Where the block sits: its list in the config, its index and the list length. */
  position: BlockPosition;
  isDisabled: boolean;
  /** HA takes nothing beside its list (a list of triggers), so it cannot be disabled. */
  isAlwaysOn?: boolean;
  /** Whether it is active is a formula (0.17.0, G3): shown in the quiet line, changed only in HA. */
  enabledChip?: BlockChip;
  /**
   * Its item in the list is no mapping (0.17.0, G3): the short form of a template condition, a list
   * of steps in a list. It has no room for `enabled` and `alias`, and HomeAce does not rewrite it.
   */
  isShortForm?: boolean;
  /**
   * The user's own words for the block (0.17.0, Fund 17): HA's `alias`, which HA's editor calls
   * "Umbenennen". Shown in the head and in the folded line.
   */
  description?: string;
  /** HA takes no `alias` here: a list of triggers has only its one key. */
  isWithoutDescription?: boolean;
  /** A trigger's ID (0.17.0, G2): in the quiet line under its sentence, also where it is only read. */
  idChip?: BlockChip;
  /** Optional fields that are not set yet, offered behind a "+" chip. */
  addable: ChipEdit[];
  /** HomeAce Studio does not know this kind of block; it is kept as it is. */
  isUnknown: boolean;
  /**
   * Shown, but its values cannot be changed here, and why: a device block (changed in HA), an action
   * named by a template (known only when it runs), a whole part that is a formula. Moving, deleting
   * and the like still work.
   */
  readOnly?: ReadOnlyReason;
  /** The block's own config, e.g. for the technical view. */
  raw: unknown;
  /** A blueprint's place for own steps (0.17): the ingredient's key. */
  slot?: string;
  /**
   * A blueprint's device block that names its entity by registry ID (0.17, "Geräte-Falle"): the
   * name of the device that stays fixed with it.
   */
  pinnedDevice?: string;
  /**
   * A blueprint's device block whose entity is an ingredient (0.17, Demo-Fund 1): the name of the
   * device that stays in it and does nothing, since HA acts on the entity alone.
   */
  deviceBesideEntity?: string;
  /** Branches the block can get (0.17.0, Fund 39): one more option of "Auswählen", or "Sonst". */
  branchAdds?: BranchAdd[];
};

/** One change to a flow; the editor store applies it to the draft with `applyFlowChange`. */
export type FlowChange =
  /**
   * `isBranch`: "Sonst" goes as a whole (`value` is undefined), so "Rückgängig" is offered.
   * `name`: what it is called on the page, here and in `remove`, for "„…“ gelöscht" (0.17.2).
   */
  | { type: "set"; path: ConfigPath; value: unknown; isBranch?: boolean; name?: string }
  | { type: "insert"; listPath: ConfigPath; item: unknown }
  | { type: "move"; listPath: ConfigPath; from: number; to: number }
  /**
   * A block to another list or another place (0.17.0, Fund 14: dragging, "Verschieben nach …").
   * `to.index` is the place in the target list as shown, before the block leaves its old one.
   */
  | {
      type: "moveTo";
      from: { listPath: ConfigPath; index: number };
      to: { listPath: ConfigPath; index: number };
    }
  | { type: "duplicate"; listPath: ConfigPath; index: number }
  | { type: "remove"; listPath: ConfigPath; index: number; name?: string }
  /** "Rückgängig" after "Löschen" (0.17.1): the removed block or option back at its place. */
  | { type: "putBack"; listPath: ConfigPath; index: number; item: unknown }
  | { type: "toggle"; listPath: ConfigPath; index: number };

/**
 * Why HomeAce cannot set a field of HA's catalog (0.17.0, G7): `threshold` (above, below, between; a
 * number or an entity) has no editor here yet.
 */
export type FieldLock = "threshold";

/** A block type offered when adding: a catalog key ("zone.entered") or a hand-made kind ("delay"). */
export type BlockType = {
  key: string;
  label: string;
  icon: string;
  isClassic: boolean;
  /** It cannot do without such a field: listed in grey with the reason, not to be picked. */
  lock?: FieldLock;
};

/** How a running flow reacts when it is started again (HA's `mode`). */
export const FLOW_MODES = ["single", "restart", "queued", "parallel"] as const;
export type FlowMode = (typeof FLOW_MODES)[number];

export type DisplayFlow = {
  /** HA's default is "single" when the config has no mode. */
  mode: string;
  triggers: DisplayBlock[];
  conditions: DisplayBlock[];
  actions: DisplayBlock[];
  /** Where new top-level blocks go (the keys the config really uses). */
  add: { triggers: AddTarget; conditions: AddTarget; actions: AddTarget };
  /** Where trigger IDs are used besides these blocks; only in a flow with triggers. */
  triggerIdUse?: TriggerIdUse;
};
