import type { BlockSection, BlockType, CatalogEntry, EditorCatalog } from "@/types/editor";
import { plainCopy } from "@/utils/plainCopy";

import { CLASSIC_ICON, iconForKey, iconForSection } from "./blockIcons";
import { needsThreshold } from "./threshold";

type Raw = Record<string, unknown>;

/** Hand-made block kinds offered when adding, per section, in this order (before HA's catalog). */
export const CLASSIC_KINDS: Record<BlockSection, string[]> = {
  trigger: [
    "state",
    "numeric_state",
    "time",
    "time_pattern",
    "sun",
    "template",
    "event",
    "homeassistant",
    "tag",
    "conversation",
    "persistent_notification",
    "zone",
    "calendar",
    "geo_location",
  ],
  condition: [
    "state",
    "numeric_state",
    "time",
    "sun",
    "template",
    "zone",
    "trigger",
    "and",
    "or",
    "not",
  ],
  action: [
    "delay",
    "if",
    "choose",
    "repeat",
    "wait",
    "parallel",
    "set_conversation_response",
    "stop",
  ],
};

/** Kinds HA's own menu no longer offers once it has triggers of its own for them. */
const SUCCESSORS: Record<string, string> = { zone: "zone.", calendar: "calendar." };

/** A one-minute delay: a new "Warten" is useful right away and easy to change. */
const DEFAULT_DELAY = { hours: 0, minutes: 1, seconds: 0 };
const DEFAULT_REPEAT_COUNT = 2;

/**
 * New hand-made blocks. Values that have an obvious default get it (sun → sunset); values the
 * user must choose (entity, time, template) stay empty and show as missing chips.
 */
const CLASSIC_TEMPLATES: Record<BlockSection, Record<string, () => Raw>> = {
  trigger: {
    state: () => ({ trigger: "state" }),
    numeric_state: () => ({ trigger: "numeric_state" }),
    time: () => ({ trigger: "time" }),
    time_pattern: () => ({ trigger: "time_pattern", minutes: "/5" }),
    sun: () => ({ trigger: "sun", event: "sunset" }),
    template: () => ({ trigger: "template" }),
    event: () => ({ trigger: "event" }),
    homeassistant: () => ({ trigger: "homeassistant", event: "start" }),
    tag: () => ({ trigger: "tag" }),
    conversation: () => ({ trigger: "conversation" }),
    persistent_notification: () => ({
      trigger: "persistent_notification",
      update_type: ["added", "removed"],
    }),
    zone: () => ({ trigger: "zone", event: "enter" }),
    calendar: () => ({ trigger: "calendar", event: "start" }),
    geo_location: () => ({ trigger: "geo_location", event: "enter" }),
  },
  condition: {
    state: () => ({ condition: "state" }),
    numeric_state: () => ({ condition: "numeric_state" }),
    time: () => ({ condition: "time" }),
    sun: () => ({ condition: "sun", after: "sunset" }),
    template: () => ({ condition: "template" }),
    zone: () => ({ condition: "zone" }),
    trigger: () => ({ condition: "trigger" }),
    and: () => ({ condition: "and", conditions: [] }),
    or: () => ({ condition: "or", conditions: [] }),
    not: () => ({ condition: "not", conditions: [] }),
  },
  action: {
    delay: () => ({ delay: { ...DEFAULT_DELAY } }),
    // HA itself names the branch of an if block "then"; this is real HA config.
    // oxlint-disable-next-line unicorn/no-thenable
    if: () => ({ if: [], then: [] }),
    choose: () => ({ choose: [{ conditions: [], sequence: [] }] }),
    repeat: () => ({ repeat: { count: DEFAULT_REPEAT_COUNT, sequence: [] } }),
    wait: () => ({ wait_for_trigger: [] }),
    parallel: () => ({ parallel: [] }),
    set_conversation_response: () => ({ set_conversation_response: "" }),
    stop: () => ({ stop: "" }),
  },
};

/** The key a catalog block is stored under: `trigger: "zone.entered"`, `action: "light.turn_on"`. */
const KIND_KEY: Record<BlockSection, string> = {
  trigger: "trigger",
  condition: "condition",
  action: "action",
};

/** Where a catalog block keeps its fields. */
const VALUES_KEY: Record<BlockSection, string> = {
  trigger: "options",
  condition: "options",
  action: "data",
};

function catalogFor({
  section,
  catalog,
}: {
  section: BlockSection;
  catalog: EditorCatalog | null;
}) {
  if (!catalog) return {};
  if (section === "trigger") return catalog.triggers;
  if (section === "condition") return catalog.conditions;

  return catalog.actions;
}

export type BlockTypesOptions = {
  section: BlockSection;
  catalog: EditorCatalog | null;
  /** Titles of the hand-made kinds in the UI language (`flow.titles`). */
  titles: Record<string, string>;
};

/**
 * Every block type that can be added to a section: the hand-made ones first, then all types HA
 * describes, sorted by name. Those HomeAce cannot set up yet are among them, with `lock`.
 */
export function blockTypes({ section, catalog, titles }: BlockTypesOptions): BlockType[] {
  const triggers = section === "trigger" ? Object.keys(catalog?.triggers ?? {}) : [];
  const isReplaced = (kind: string): boolean => {
    const prefix = SUCCESSORS[kind];
    return prefix !== undefined && triggers.some((key) => key.startsWith(prefix));
  };
  const kinds = CLASSIC_KINDS[section].filter((kind) => !isReplaced(kind));
  const classic = kinds.map((kind): BlockType => ({
    key: kind,
    label: titles[`${kind}_${section}`] ?? titles[kind] ?? kind,
    icon: CLASSIC_ICON[kind] ?? CLASSIC_ICON.group ?? iconForSection(section),
    isClassic: true,
  }));
  const described = Object.entries(catalogFor({ section, catalog }))
    .map(([key, entry]): BlockType => ({
      key,
      // Without a translation HA's name is the key itself
      label: entry.name === key ? (titles[key] ?? key) : entry.name,
      icon: iconForKey({ key, section }),
      isClassic: false,
      ...(needsThreshold(entry) ? { lock: "threshold" } : {}),
    }))
    .sort((first, second) => first.label.localeCompare(second.label));

  return [...classic, ...described];
}

export type NewBlockOptions = {
  section: BlockSection;
  type: BlockType;
  catalog: EditorCatalog | null;
};

/**
 * The config of a new block. Catalog blocks get their required fields that have a default, like
 * HA's own editor does; everything else is left for the user.
 */
export function newBlock({ section, type, catalog }: NewBlockOptions): Raw {
  if (type.isClassic) return CLASSIC_TEMPLATES[section][type.key]?.() ?? {};

  const entry: CatalogEntry | undefined = catalogFor({ section, catalog })[type.key];
  const defaults = Object.fromEntries(
    Object.entries(entry?.fields ?? {})
      .filter(([, field]) => field.required && field.default !== undefined)
      .map(([name, field]) => [name, plainCopy(field.default)]),
  );
  const block: Raw = { [KIND_KEY[section]]: type.key };

  if (Object.keys(defaults).length > 0) block[VALUES_KEY[section]] = defaults;

  return block;
}
