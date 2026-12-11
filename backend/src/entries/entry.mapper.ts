import type { CategoryScope } from "../categories/categories.constants";
import type { HaArea, HaCategory, HaEntityRegistryEntry, HaLabel, HaState } from "../ha/ha.types";
import { statePlacesOf, type StatePlacesOptions } from "../ha/state-words";
import { ownEntryIdOf } from "../helpers/config-flow/own-entity";
import { switchAsLinkOf } from "../helpers/switch-as/switch-as-form";
import { isSwitchAsKind, SWITCH_AS_INTEGRATION } from "../helpers/switch-as/switch-as-kinds";
import { isTemplateKind, TEMPLATE_INTEGRATION } from "../helpers/templates/template-kinds";
import { CATEGORY_SCOPE_BY_KIND, HELPER_DOMAINS, KIND_BY_DOMAIN } from "./entries.constants";
import {
  ENTRY_KIND,
  type Entry,
  type EntryArea,
  type EntryKind,
  type EntryLabel,
} from "./entry.model";
import { HA_HELPERS_PAGE, haPageOf, SCENE_PLATFORM } from "./ha-page";

/** Everything the mapper needs, loaded from HA in one go. */
export type HaSnapshot = {
  registryEntries: HaEntityRegistryEntry[];
  states: HaState[];
  /** Ids of config entries of type "helper" (template, group, utility_meter, …). */
  helperConfigEntryIds: ReadonlySet<string>;
  /** Of these, the ids of the integration "group" (group helpers); none when left out. */
  groupConfigEntryIds?: ReadonlySet<string>;
  /** Of these, the ids of the integration "switch_as_x" ("Schalter als …"); none when left out. */
  switchAsConfigEntryIds?: ReadonlySet<string>;
  /** Of these, the ids of the integration "template" (template helpers); none when left out. */
  templateConfigEntryIds?: ReadonlySet<string>;
  categoriesByScope: Record<CategoryScope, HaCategory[]>;
  labels: HaLabel[];
  areas: HaArea[];
};

/** Lookups built once per snapshot, so each entry resolves its ids in constant time. */
type Lookups = {
  groupConfigEntryIds: ReadonlySet<string>;
  switchAsConfigEntryIds: ReadonlySet<string>;
  templateConfigEntryIds: ReadonlySet<string>;
  statesById: Map<string, HaState>;
  categoryNames: Map<CategoryScope, Map<string, string>>;
  labelsById: Map<string, EntryLabel>;
  areasById: Map<string, EntryArea>;
};

const DOMAIN_SEPARATOR = ".";
/** The registry platform of group helpers. */
const GROUP_PLATFORM = "group";
/** The registry platform of template helpers. */

/**
 * Turns raw HA data into the entries the UI lists: automations, scripts, scenes and helpers.
 *
 * Entities from the registry come with category, labels and area. Entities that exist only as
 * state (YAML without unique_id) are added too, so nothing is missing from the list.
 *
 * @param snapshot - Registry entries, states, helper config entries, categories, labels, areas.
 * @returns Entries in registry order, followed by state-only entries.
 */
export function mapToEntries(snapshot: HaSnapshot): Entry[] {
  const lookups = buildLookups(snapshot);
  const registeredIds = new Set<string>();
  const entries: Entry[] = [];

  for (const registryEntry of snapshot.registryEntries) {
    const { entity_id: entityId, config_entry_id: configEntryId } = registryEntry;
    const kind = detectKind({
      entityId,
      configEntryId,
      helperConfigEntryIds: snapshot.helperConfigEntryIds,
    });

    if (!kind) continue;

    registeredIds.add(entityId);
    entries.push(fromRegistry({ registryEntry, kind, lookups }));
  }

  for (const state of snapshot.states) {
    const kind = detectKind({
      entityId: state.entity_id,
      configEntryId: null,
      helperConfigEntryIds: snapshot.helperConfigEntryIds,
    });

    if (!kind || registeredIds.has(state.entity_id)) continue;

    entries.push(fromStateOnly({ state, kind }));
  }

  return entries;
}

function buildLookups(snapshot: HaSnapshot): Lookups {
  const labels = snapshot.labels.map((label): [string, EntryLabel] => [
    label.label_id,
    { labelId: label.label_id, name: label.name, color: label.color },
  ]);
  const areas = snapshot.areas.map((area): [string, EntryArea] => [
    area.area_id,
    { areaId: area.area_id, name: area.name },
  ]);

  return {
    groupConfigEntryIds: snapshot.groupConfigEntryIds ?? new Set(),
    switchAsConfigEntryIds: snapshot.switchAsConfigEntryIds ?? new Set(),
    templateConfigEntryIds: snapshot.templateConfigEntryIds ?? new Set(),
    statesById: new Map(snapshot.states.map((state) => [state.entity_id, state])),
    categoryNames: indexCategoryNames(snapshot.categoriesByScope),
    labelsById: new Map(labels),
    areasById: new Map(areas),
  };
}

function detectKind({
  entityId,
  configEntryId,
  helperConfigEntryIds,
}: {
  entityId: string;
  configEntryId: string | null;
  helperConfigEntryIds: ReadonlySet<string>;
}): EntryKind | null {
  const domain = domainOf(entityId);
  const kindByDomain = KIND_BY_DOMAIN[domain];

  if (kindByDomain) return kindByDomain;
  if (HELPER_DOMAINS.has(domain)) return ENTRY_KIND.helper;

  // Config-entry helpers have an ordinary domain like "sensor"; only their config entry tells.
  const isConfigEntryHelper = configEntryId !== null && helperConfigEntryIds.has(configEntryId);

  return isConfigEntryHelper ? ENTRY_KIND.helper : null;
}

function fromRegistry({
  registryEntry,
  kind,
  lookups,
}: {
  registryEntry: HaEntityRegistryEntry;
  kind: EntryKind;
  lookups: Lookups;
}): Entry {
  const state = lookups.statesById.get(registryEntry.entity_id);
  const scope = CATEGORY_SCOPE_BY_KIND[kind];
  const categoryId = registryEntry.categories[scope] ?? null;
  const categoryPath = categoryId
    ? (lookups.categoryNames.get(scope)?.get(categoryId) ?? null)
    : null;
  const labels = registryEntry.labels.map((labelId) => lookups.labelsById.get(labelId));
  const templateFlag = templateHelperFlag({ registryEntry, lookups });
  const area = registryEntry.area_id ? lookups.areasById.get(registryEntry.area_id) : undefined;

  return {
    entityId: registryEntry.entity_id,
    kind,
    domain: domainOf(registryEntry.entity_id),
    name: displayName({ registryEntry, state }),
    // The user's icon wins; otherwise the icon the entity reports in its state.
    icon: registryEntry.icon ?? state?.attributes.icon ?? null,
    categoryId,
    categoryPath,
    // A label deleted in HA can linger in the entity for a moment; skip unknown ids.
    labels: labels.filter((label): label is EntryLabel => label !== undefined),
    area: area ?? null,
    state: state?.state ?? null,
    ...placesIn({
      entityId: registryEntry.entity_id,
      attributes: state?.attributes,
      registryEntry,
    }),
    isDisabled: registryEntry.disabled_by !== null,
    isHidden: registryEntry.hidden_by !== null,
    isInRegistry: true,
    // Template helpers are changed in HA's list of helpers: kinds HomeAce Studio shows read-only.
    haPage: templateFlag.isTemplateHelper
      ? HA_HELPERS_PAGE
      : haPageOf({ entityId: registryEntry.entity_id, kind, registryEntry }),
    ...groupHelperFlag({ registryEntry, lookups }),
    ...switchAsFlag({ registryEntry, lookups }),
    ...templateFlag,
    ...(kind === ENTRY_KIND.scene && registryEntry.platform !== SCENE_PLATFORM
      ? { isIntegrationScene: true as const }
      : {}),
    isFavorite: false,
    note: null,
  };
}

/** Left out unless it is a group helper: platform "group" and a config entry of "group". */
function groupHelperFlag({
  registryEntry,
  lookups,
}: {
  registryEntry: HaEntityRegistryEntry;
  lookups: Lookups;
}): Pick<Entry, "isGroupHelper"> {
  const configEntryId = registryEntry.config_entry_id;
  const isGroupHelper =
    registryEntry.platform === GROUP_PLATFORM &&
    configEntryId !== null &&
    lookups.groupConfigEntryIds.has(configEntryId);

  return isGroupHelper ? { isGroupHelper: true } : {};
}

/** Left out unless it is a template helper (`ownEntryIdOf`, as strict as the service). */
function templateHelperFlag({
  registryEntry,
  lookups,
}: {
  registryEntry: HaEntityRegistryEntry;
  lookups: Lookups;
}): Pick<Entry, "isTemplateHelper"> {
  const entryId = ownEntryIdOf({
    registryEntry,
    platform: TEMPLATE_INTEGRATION,
    entryIds: lookups.templateConfigEntryIds,
    isKind: isTemplateKind,
  });

  return entryId !== null ? { isTemplateHelper: true } : {};
}

/**
 * Left out unless it is a "Schalter als …" helper (`ownEntryIdOf`, as strict as the service) with
 * HA's link to the switch in its registry options (only the switch and "invert" are read from there).
 */
function switchAsFlag({
  registryEntry,
  lookups,
}: {
  registryEntry: HaEntityRegistryEntry;
  lookups: Lookups;
}): Pick<Entry, "switchAs"> {
  const entryId = ownEntryIdOf({
    registryEntry,
    platform: SWITCH_AS_INTEGRATION,
    entryIds: lookups.switchAsConfigEntryIds,
    isKind: isSwitchAsKind,
  });
  if (entryId === null) return {};

  const link = switchAsLinkOf(registryEntry);
  return link ? { switchAs: link } : {};
}

function fromStateOnly({ state, kind }: { state: HaState; kind: EntryKind }): Entry {
  return {
    entityId: state.entity_id,
    kind,
    domain: domainOf(state.entity_id),
    name: state.attributes.friendly_name ?? state.entity_id,
    icon: state.attributes.icon ?? null,
    categoryId: null,
    categoryPath: null,
    labels: [],
    area: null,
    state: state.state,
    ...placesIn({
      entityId: state.entity_id,
      attributes: state.attributes,
      registryEntry: null,
    }),
    isDisabled: false,
    isHidden: false,
    isInRegistry: false,
    haPage: haPageOf({ entityId: state.entity_id, kind, registryEntry: null }),
    isFavorite: false,
    note: null,
  };
}

/** Left out when it has none, as for most: there can be hundreds of entries. */
function placesIn(options: StatePlacesOptions): Pick<Entry, "statePlaces"> {
  const statePlaces = statePlacesOf(options);

  return statePlaces.length > 0 ? { statePlaces } : {};
}

/** Same order as HA: the user's name, then the live friendly name, then the integration's name. */
function displayName({
  registryEntry,
  state,
}: {
  registryEntry: HaEntityRegistryEntry;
  state: HaState | undefined;
}): string {
  const userName = registryEntry.name;
  const friendlyName = state?.attributes.friendly_name;
  const integrationName = registryEntry.original_name;

  return userName ?? friendlyName ?? integrationName ?? registryEntry.entity_id;
}

function indexCategoryNames(
  categoriesByScope: Record<CategoryScope, HaCategory[]>,
): Map<CategoryScope, Map<string, string>> {
  const index = new Map<CategoryScope, Map<string, string>>();
  const scopes = Object.keys(categoriesByScope) as CategoryScope[];

  for (const scope of scopes) {
    const namesById = categoriesByScope[scope].map((category): [string, string] => [
      category.category_id,
      category.name,
    ]);
    index.set(scope, new Map(namesById));
  }

  return index;
}

function domainOf(entityId: string): string {
  return entityId.split(DOMAIN_SEPARATOR)[0];
}
