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

/** Whose state a value is. */
export type StateSource = {
  entityIds: string[];
  /** The kinds of entities it can be, where none are named (a whole area). */
  domains?: string[];
  /**
   * Where to look for things not known by ID, one list each like an entity's: an empty ingredient
   * of a blueprint, by its selector (`["binary_sensor.moisture", "binary_sensor"]`).
   */
  places?: string[][];
  /** It is the value of this attribute, not the state. */
  attribute?: string;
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
  unit: string | null;
  /** HA's device class ("motion", "door" …), or null. */
  deviceClass: string | null;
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

/** Whose attribute a value is. */
export type AttributeSource = {
  entityIds: string[];
  /** Attributes HA does not offer there. */
  hidden: string[];
};

export type BlockSection = "trigger" | "condition" | "action";

/** Where a value sits in the config, e.g. ["actions", 2, "data", "brightness_pct"]. */
export type ConfigPath = (string | number)[];

export type ChoiceOption = {
  value: string;
  label: string;
  /** Second line, e.g. the technical key. */
  sub?: string;
  /** The second line is plain text (where a list goes), not a technical key in mono. */
  isSubPlain?: boolean;
  /** mdi class shown before the label, for menus. */
  icon?: string;
  /** Shown in red, e.g. "Löschen". */
  isDanger?: boolean;
  /** A heading above this option: a new group starts here. Gone while the user searches. */
  heading?: string;
  /** A line to read, not to pick (like the notes of the context menu). */
  isNote?: boolean;
  /** Shown in grey and not to be picked; `sub` says why. */
  isDisabled?: boolean;
};

/** How a duration may be negative: "offset" is before or after something, "signed" plus or minus. */
export type DurationSign = "offset" | "signed";

export type DurationKind = {
  /** The value may be negative, and how the editor asks for it. */
  sign?: DurationSign;
  /** With a field for days, where HA's editor has one (an offset to a calendar event). */
  hasDays?: boolean;
  /** With a field for milliseconds, where HA's editor has one ("Warten") or the value needs it. */
  hasMilliseconds?: boolean;
  /** A new one is written as text ("-00:05:00"), where HA's editor takes nothing else. */
  isText?: boolean;
};

/** How a value is edited; derived from HA's selector or, for classic blocks, from the field. */
export type ValueEditor =
  | {
      type: "entity";
      domains: string[];
      isMultiple: boolean;
      /** Action targets only: where an area goes instead ("all lights in the living room"). */
      areaPath?: ConfigPath;
      /** Of these domains only one device class, e.g. of all sensors only timestamps. */
      deviceClasses?: Record<string, string>;
    }
  | { type: "area"; isMultiple: boolean }
  | { type: "number"; min?: number; max?: number; step?: number; unit?: string }
  | { type: "boolean" }
  | { type: "choice"; options: ChoiceOption[]; isMultiple: boolean }
  | ({ type: "duration" } & DurationKind)
  | { type: "time" }
  | { type: "date" }
  | { type: "text"; isMultiline: boolean }
  | { type: "template" }
  /** One or several values, picked from suggestions or typed: states, the IDs of triggers. */
  | {
      type: "values";
      /** The values are states: suggested, and shown in HA's words. */
      stateOf?: StateSource;
      /** Never suggests these, though an entity may be in them ("unavailable"). */
      hiddenStates?: string[];
      /** Suggests only what the entities say they can be: an action with anything else fails. */
      isOwnOnly?: boolean;
      /** The value is an attribute of these entities, shown by HA's name; those they have are suggested. */
      attributeOf?: AttributeSource;
      /** Suggests these. */
      suggestions?: string[];
      /** Names of values that are IDs (tags); shown instead of them, and typing one is enough. */
      names?: Record<string, string>;
      /** Also offers HA's "any state": `null` in the config, and never together with others. */
      hasAny?: boolean;
      /** Exactly one value; another one takes its place. */
      isSingle?: boolean;
    }
  /** One or several values, typed one below the other: times, event types. */
  | {
      type: "rows";
      input: "text" | "time";
      /** Names of the values that are entities (a helper among the times); those are not typed. */
      names: Record<string, string>;
      /** Sentences for Assist: without punctuation, HA refuses it. */
      isSentence?: boolean;
    };

/**
 * One way to give a value, where HA has several: a number or the value of an entity, a time or a
 * helper's, a state or everything but that state.
 */
export type EditVariant = {
  key: string;
  label: string;
  editor: ValueEditor;
  /** Where the value goes; `not_to` instead of `to` for "everything but". */
  path: ConfigPath;
};

/** What clicking a chip edits: one value at one place in the config. */
export type ChipEdit = {
  path: ConfigPath;
  /** Shown above the editor, e.g. "Helligkeit". */
  title: string;
  editor: ValueEditor;
  /** The value now; undefined for a field that is not set yet. */
  value: unknown;
  /**
   * What HA takes while the field is not set. The editor starts with it, and leaves the field alone
   * when nothing was changed.
   */
  fallback?: unknown;
  /** Optional fields can be removed again; required ones only changed. */
  isRemovable: boolean;
  /**
   * Removing is refused before the click, and why (greyed out with the reason): the last limit of a
   * numeric state, HA saves none without one (R36-6, 0.17.0).
   */
  keepReason?: "lastLimit";
  /** All ways to give this value, and which one it is now; `editor` and `path` are those of that one. */
  variants?: EditVariant[];
  variant?: string;
  /** The value is only a part of what the config gets at `path` (an offset next to its helper). */
  wrap?: (value: unknown) => unknown;
};

/** One piece of a block sentence: an entity, a named value, or plain text. */
export type BlockChip = {
  kind: "entity" | "value" | "text";
  /** Field name for values, e.g. "Für mindestens"; absent for entities and text. */
  label?: string;
  text: string;
  /** The names of an entity list, so a long one can show the first few and fold the rest. */
  items?: string[];
  /** Set when the value can be edited; read-only chips have none. */
  edit?: ChipEdit;
  /** A required value is not set yet; the chip shows the field name and asks for it. */
  isMissing?: boolean;
  /** Names an entity HA no longer has (check-up); shown in red. */
  isGone?: boolean;
  /** A place of a blueprint ingredient (0.17): its key; the chip shows the ingredient. */
  input?: string;
  /** A formula of a blueprint: the ingredients it reads, by key. */
  formula?: string[];
  /** The value is a formula (a template, 0.17 #7): how the chip reads it. */
  formulaLook?: FormulaLook;
};

/**
 * How a formula chip reads (0.17 #7): one of the two simple patterns as words ("Wert von [X]",
 * "[X] ist an"), or the formula itself. Red when it names an entity HA does not have.
 */
export type FormulaLook = {
  kind: "value" | "on" | "off" | "formula";
  /** The entity's name, for the two patterns. */
  name?: string;
  /** Names an entity HA does not have (from the lookups, without asking HA). */
  hasUnknown: boolean;
};

/** Why a block is only shown (`DisplayBlock.readOnly`); each says so in a line of its own. */
export type ReadOnlyReason = "device" | "templateAction";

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
  /**
   * The user's own words for the block (0.17.0, Fund 17): HA's `alias`, which HA's editor calls
   * "Umbenennen". Shown in the head and in the folded line.
   */
  description?: string;
  /**
   * HA takes no `alias` here: a list of triggers (only its one key) and the short form of a
   * template condition (a plain string).
   */
  isWithoutDescription?: boolean;
  /** Optional fields that are not set yet, offered behind a "+" chip. */
  addable: ChipEdit[];
  /** HomeAce Studio does not know this kind of block; it is kept as it is. */
  isUnknown: boolean;
  /**
   * Shown, but its values cannot be changed here, and why: a device block (changed in HA), an action
   * named by a template (known only when it runs). Moving, deleting and the like still work.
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
};

export type BlockPosition = { listPath: ConfigPath; index: number; count: number };

/** A list new blocks can be added to, e.g. the "then" actions of an if. */
export type AddTarget = { section: BlockSection; listPath: ConfigPath };

export type DisplayBranch = {
  label: string;
  blocks: DisplayBlock[];
  /** Lists of this branch that take new blocks (a choose option has conditions and actions). */
  add: AddTarget[];
};

/** One change to a flow; the editor store applies it to the draft with `applyFlowChange`. */
export type FlowChange =
  | { type: "set"; path: ConfigPath; value: unknown }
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
  | { type: "remove"; listPath: ConfigPath; index: number }
  | { type: "toggle"; listPath: ConfigPath; index: number };

/** A block type offered when adding: a catalog key ("zone.entered") or a hand-made kind ("delay"). */
export type BlockType = { key: string; label: string; icon: string; isClassic: boolean };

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
};
