import { listedNeeds, missingIn } from "@/core/blueprints/recipe/stepNeeds";
import type {
  BlockChip,
  BlockSection,
  CatalogEntry,
  ConfigPath,
  DisplayBlock,
  EditorCatalog,
} from "@/types/editor";
import { asRecord } from "@/utils/record";

import { CLASSIC_ICON, iconForKey, iconForSection } from "../blockIcons";
import { parsePath } from "../configPath";
import { ADDABLE_CLASSIC_FIELDS, type BlockStates } from "../valueEditors";
import { addableClassic, classicDefaults } from "./classicChips";
import { classicValues } from "./classicValues";
import { COMMON_KEYS } from "./commonKeys";
import { baseBlock, KEY_SEPARATOR, type Context, type Raw } from "./context";
import { addableFields, defaultChips } from "./fieldChips";
import { formulaTake, SCRIPT_CALL_PREFIX } from "./formulaWay";
import { ACTION_PARTS, withWholeParts } from "./keptParts";
import { setAndMissingFields } from "./mediaField";
import { OPTIONS_KEY, type FieldPlace } from "./optionsPlace";
import { stateSourceOf } from "./stateTexts";
import { withTargetNumber } from "./targetNumber";
import { canHaveSeveralTargets, entityChip, missingTarget, targetChips } from "./targetChips";

/** Classic kinds that cannot do without an entity; a missing one shows as a chip asking for it. */

const ENTITY_KINDS: Record<BlockSection, Set<string>> = {
  trigger: new Set(["state", "numeric_state", "zone", "calendar"]),
  condition: new Set(["state", "numeric_state", "zone"]),
  action: new Set(),
};

/** Further fields a classic block needs, per section and kind. */
const REQUIRED_FIELDS: Record<BlockSection, Record<string, string[]>> = {
  trigger: {
    time: ["at"],
    sun: ["event"],
    template: ["value_template"],
    event: ["event_type"],
    homeassistant: ["event"],
    tag: ["tag_id"],
    conversation: ["command"],
    zone: ["zone"],
    geo_location: ["source", "zone"],
  },
  condition: {
    state: ["state"],
    template: ["value_template"],
    zone: ["zone"],
    trigger: ["id"],
  },
  action: {},
};

/** Classic kinds whose `entity_id` may list several entities. */
const MULTI_ENTITY_KINDS: Record<BlockSection, Set<string>> = {
  trigger: new Set(["state", "numeric_state", "zone"]),
  condition: new Set(["state", "numeric_state"]),
  action: new Set(),
};

/** The kinds of entities a classic trigger is about; the others take any. */
const TRIGGER_DOMAINS: Record<string, string[]> = {
  zone: ["person", "device_tracker"],
  calendar: ["calendar"],
};

/** The parts of a trigger or condition that can be one formula. */
const KIND_PARTS = [
  { key: "target", part: "target" },
  { key: OPTIONS_KEY, part: "options" },
] as const;

function catalogFor({
  section,
  catalog,
}: {
  section: BlockSection;
  catalog: EditorCatalog | null;
}): Record<string, CatalogEntry> {
  if (!catalog) return {};
  if (section === "trigger") return catalog.triggers;
  if (section === "condition") return catalog.conditions;

  return catalog.actions;
}

export type GenericBlockOptions = {
  section: BlockSection;
  key: string;
  raw: Raw;
  /**
   * Where the block keeps its fields: "options" (triggers, conditions) or "data" /
   * "data_template" (actions).
   */
  valuesKey: string;
  id: string;
  context: Context;
  /** The kind's description, where it is not simply the one of the catalog. */
  description?: CatalogEntry;
};

/**
 * A block of a type HA describes (catalog): title from HA, target entities, then set fields.
 */
export function genericBlock({
  section,
  key,
  raw,
  valuesKey,
  id,
  context,
  description,
}: GenericBlockOptions): DisplayBlock {
  // Known to HA? Actions with a dot ("light.turn_on") still show without a catalog entry.
  const entry = description ?? catalogFor({ section, catalog: context.catalog })[key];

  if (!entry && !key.includes(KEY_SEPARATOR)) return unknownBlock({ section, raw, id, context });

  // Title: each script is its own action ("script.gute_nacht"). HA names it by its alias, which is
  // not the name a script renamed in HomeAce has (Fund 104): the script's name now wins.
  const scriptName = key.startsWith(SCRIPT_CALL_PREFIX) ? context.names[key] : undefined;
  const hasOwnName = entry !== undefined && entry.name !== key;
  const title =
    scriptName ?? (hasOwnName ? entry.name : (context.names[key] ?? entry?.name ?? key));
  const block = baseBlock({ section, icon: iconForKey({ key, section }), title, id, raw });
  // Chips: the target, then the set fields; missing ones ask for a value
  const path = parsePath(id);
  const { values, valuesPath } = placeOfValues({ raw, key, valuesKey, path });
  const hasSeveralTargets = canHaveSeveralTargets(raw);
  const takesFormula = formulaTake({ section, key });
  const states: BlockStates = {
    of: stateSourceOf({ raw, values, entry, take: takesFormula }),
    isOwnOnly: section === "action",
  };
  const described = withTargetNumber({ key, raw, values, entry });
  const common = { states, context, takesFormula };
  const fields = { values, valuesPath, entry: described, ...common };

  block.chips = [
    ...targetChips({ raw, path, entry, context }),
    ...missingTarget({ raw, values, path, entry, context }),
    ...setAndMissingFields({ key, ...fields }),
  ];
  block.defaults = defaultChips({ ...fields, hasSeveralTargets });
  block.addable = addableFields(fields);

  // A formula for the whole target or all fields is only shown, so no click replaces it
  const keys = section === "action" ? ACTION_PARTS : KIND_PARTS;
  return withWholeParts({ block, raw, keys, path, context });
}

/**
 * Where the block has its fields. A kind without a dot in its key (mqtt) may have them beside the
 * key as well, as old configs do; HA takes both, but not mixed, so they stay where they are.
 */
function placeOfValues({
  raw,
  key,
  valuesKey,
  path,
}: {
  raw: Raw;
  key: string;
  valuesKey: string;
  path: ConfigPath;
}): { values: Raw; valuesPath: ConfigPath } {
  const own = Object.entries(raw).filter(([name]) => !COMMON_KEYS.has(name));
  const isBesideKey =
    !key.includes(KEY_SEPARATOR) && raw[valuesKey] === undefined && own.length > 0;

  if (isBesideKey) return { values: Object.fromEntries(own), valuesPath: path };

  return { values: asRecord(raw[valuesKey]), valuesPath: [...path, valuesKey] };
}

export type ClassicBlockOptions = {
  section: BlockSection;
  kind: string;
  raw: Raw;
  fields: string[];
  id: string;
  context: Context;
  /** Where the fields are when they do not stand beside the kind. */
  place?: FieldPlace;
};

/** Hand-made block: the kind's title, the entities of `entity_id`, then the listed fields. */
export function classicBlock({
  section,
  kind,
  raw,
  fields,
  id,
  context,
  place = { values: raw, id },
}: ClassicBlockOptions): DisplayBlock {
  // Title: some kinds read differently as a condition ("Zustand ist", not "Zustand ändert sich")
  const { titles } = context.texts;
  const title = titles[`${kind}_${section}`] ?? titles[kind] ?? kind;
  const block = baseBlock({
    section,
    icon: CLASSIC_ICON[kind] ?? iconForSection(section),
    title,
    id,
    raw,
  });
  // The entity chip, or one asking for it when the kind cannot do without
  const { values } = place;
  const entityIdPath = [...parsePath(place.id), "entity_id"];
  const entity = entityChip({
    value: values.entity_id,
    path: entityIdPath,
    domains: section === "trigger" ? (TRIGGER_DOMAINS[kind] ?? []) : [],
    isMultiple: MULTI_ENTITY_KINDS[section].has(kind),
    isRemovable: false,
    context,
  });
  const entityChips = entityChipsOf({
    entity,
    hasEntity: Boolean(values.entity_id),
    needsEntity: ENTITY_KINDS[section].has(kind),
    context,
  });

  // Fields: the set ones, the required empty ones, and what can be added
  const asked = askedOneOf({ section, kind, values });
  const offered = section === "action" ? [] : (ADDABLE_CLASSIC_FIELDS[section][kind] ?? []);
  const addable = offered.filter((field) => !asked.includes(field));
  const required = [...(REQUIRED_FIELDS[section][kind] ?? []), ...asked];

  const classic = { raw: values, kind, id: place.id, context };

  block.chips = [...entityChips, ...classicValues({ ...classic, fields, required })];
  block.defaults = section === "trigger" ? classicDefaults({ ...classic, fields }) : [];
  block.addable = addableClassic({ ...classic, fields: addable });

  if (place.id === id) return block;
  return withWholeParts({ block, raw, keys: KIND_PARTS, path: parsePath(id), context });
}

/**
 * The first of the fields HA needs one of ("über" or "unter", "nach", "vor" or a weekday), while the
 * block has none: HA refuses it like that. The others stay under "+ Option" and answer it as well.
 */
function askedOneOf({
  section,
  kind,
  values,
}: {
  section: BlockSection;
  kind: string;
  values: Raw;
}): string[] {
  const needs = listedNeeds(section, kind);
  const given = Object.entries(values).filter(([, value]) => value !== "");

  return needs?.oneOf ? missingIn(Object.fromEntries(given), { ...needs, fields: [] }) : [];
}

/** The entity chip when the block has an entity; else one asking for it, if the kind needs one. */
function entityChipsOf({
  entity,
  hasEntity,
  needsEntity,
  context,
}: {
  entity: BlockChip;
  hasEntity: boolean;
  needsEntity: boolean;
  context: Context;
}): BlockChip[] {
  if (hasEntity) return [entity];
  if (!needsEntity) return [];

  return [{ ...entity, text: context.texts.entity, isMissing: true }];
}

export type UnknownBlockOptions = {
  section: BlockSection;
  raw: Raw;
  id: string;
  context: Context;
};

export function unknownBlock({ section, raw, id, context }: UnknownBlockOptions): DisplayBlock {
  const block = baseBlock({
    section,
    icon: "mdi-help-circle-outline",
    title: context.texts.titles.unknown ?? "?",
    id,
    raw,
  });
  block.isUnknown = true;

  return block;
}
