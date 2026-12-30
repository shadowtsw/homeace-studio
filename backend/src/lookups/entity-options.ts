import { CATEGORY_SCOPE } from "../categories/categories.constants";
import { groupClassesOf } from "../groups/group-classes";
import { createDeviceContext } from "../ha/device-context";
import { registryName } from "../ha/registry-name";
import { statePlacesOf } from "../ha/state-words";
import { shownState } from "../hidden-texts/hidden-text";
import { eventValuesOf } from "./event-values";
import { valueLimitsOf, type ValueLimits } from "./value-limits";
import { possibleAttributeValues, possibleStates } from "./value-lists";
import type {
  HaArea,
  HaCategory,
  HaDevice,
  HaEntityRegistryEntry,
  HaLabel,
  HaState,
} from "../ha/ha.types";

/** One entity as the picker of the flow editor shows it. */
export type EntityOption = {
  entityId: string;
  /** Full friendly name, e.g. "Terrace motion sensor Battery". */
  name: string;
  /** Name within its device, e.g. "Battery"; the full name for entities without a device. */
  shortName: string;
  domain: string;
  /** Current state, offered as a suggestion when a block asks for a state. */
  state: string;
  /** Set when the value of a password helper stays out of `state`; else left out. */
  isStateHidden?: true;
  unit: string | null;
  /** HA's device class ("motion", "door" …); tells a motion sensor from a door contact. */
  deviceClass: string | null;
  /**
   * A group only, for blueprint filters: the device classes of the members HA runs, through groups
   * inside it (one without a class of its own); an entry is null for a member without a class.
   * Null: HA shows no members right now. Left out for everything that is no group.
   */
  memberClasses?: (string | null)[] | null;
  /**
   * Event entities only: what the last event was (`event_type`, "2_short_release"); the state is
   * when it came. Left out before the first event and for every other entity (finding 11).
   */
  eventType?: string;
  /**
   * Event entities only: what the last event brought besides its kind ({ button: "up" }; 0.17.0,
   * Fund 18), short texts only, never HA's own attributes. Left out when it brought nothing.
   */
  eventValues?: Record<string, string>;
  /** The integration that provides it (the registry's `platform`); null without a registry entry. */
  integration: string | null;
  /**
   * The possible states of select-like entities (input_select, select, enum sensors), climate devices
   * and water heaters.
   */
  options: string[] | null;
  /** What its attributes can be ("fan_mode" → ["auto", "high"]); left out when it lists nothing. */
  attributeValues?: Record<string, string[]>;
  /** What a `number` or `input_number` takes; left out for every other entity (Fund 88). */
  limits?: ValueLimits;
  /**
   * Where HA's words for its states are (see `statePlacesOf`); left out when only its domain has some.
   */
  statePlaces?: string[];
  deviceId: string | null;
  deviceName: string | null;
  /** The entity's own area, else its device's (a child device's parent counts). */
  areaId: string | null;
  areaName: string | null;
  labels: string[];
  /** HA's label IDs, for adding and taking away several at once. */
  labelIds: string[];
  /** Hidden in dashboards HA builds itself (by the user or the integration). */
  isHidden: boolean;
  /**
   * Disabled: HA does not load it, so it has no state (`state` is ""). Only in the list when asked
   * for (`?withDisabled=true`); never offered in the flow editor.
   */
  isDisabled: boolean;
  /** Its folder ("Haus/Terrasse"), a category in HomeAce Studio's own scope; null when none. */
  categoryPath: string | null;
  /**
   * Only entities with a registry entry can be put into a folder (YAML without unique_id cannot).
   */
  isInRegistry: boolean;
  /**
   * HA's own ID of the registry entry (32 hex characters); left out without one. Newer device blocks
   * name their entity by it, so a recipe's flow can name them like an automation's (0.17 demo
   * finding 5).
   */
  registryId?: string;
  /**
   * Scripts only: the key in scripts.yaml. `action: script.<key>` runs the script and waits for it;
   * the key stays when the entity ID is renamed.
   */
  scriptKey?: string;
};

const EVENT_DOMAIN = "event";

/** Longest event kind passed on, like the live updates do; HA sends short words, the rest is cut. */
const EVENT_TYPE_MAX_LENGTH = 100;

/**
 * The kind of an event entity's last event and what it brought besides (Fund 18), as their own
 * fields; nothing for other entities.
 */
function eventTypeOf(
  domain: string,
  attributes: HaState["attributes"],
): { eventType?: string; eventValues?: Record<string, string> } {
  if (domain !== EVENT_DOMAIN) return {};
  const eventType: unknown = attributes.event_type;
  const values = eventValuesOf(attributes) ?? {};

  return {
    ...(typeof eventType === "string" && eventType !== ""
      ? { eventType: eventType.slice(0, EVENT_TYPE_MAX_LENGTH) }
      : {}),
    ...(Object.keys(values).length > 0 ? { eventValues: values } : {}),
  };
}

export type EntitySources = {
  states: HaState[];
  registry: HaEntityRegistryEntry[];
  devices: HaDevice[];
  areas: HaArea[];
  labels: HaLabel[];
  /** The categories of the scope `homeace_entities`, for the folder names. */
  entityCategories: HaCategory[];
  /** Also the disabled entities of the registry, which have no state. */
  withDisabled?: boolean;
};

const DOMAIN_SEPARATOR = ".";
const SCRIPT_PLATFORM = "script";

export type NameWithinDeviceOptions = {
  name: string;
  deviceName: string | null;
};

/** "Terrace motion sensor Battery" in device "Terrace motion sensor" → "Battery". */
export function nameWithinDevice({ name, deviceName }: NameWithinDeviceOptions): string {
  if (!deviceName) return name;

  const prefix = `${deviceName} `;
  const rest = name.startsWith(prefix) ? name.slice(prefix.length).trim() : "";

  return rest || name;
}

/** Every entity with a state, with what makes it recognizable: device, area, labels, unit. */
export function toEntityOptions(sources: EntitySources): EntityOption[] {
  const registry = new Map(sources.registry.map((entry) => [entry.entity_id, entry]));
  const devices = new Map(sources.devices.map((device) => [device.id, device]));
  const deviceContext = createDeviceContext(sources.devices);
  const areaNames = new Map(sources.areas.map((area) => [area.area_id, area.name]));
  const labelNames = new Map(sources.labels.map((label) => [label.label_id, label.name]));
  const folderNames = new Map(
    sources.entityCategories.map((category) => [category.category_id, category.name]),
  );

  const groupClasses = groupClassesOf({ states: sources.states, registry: sources.registry });

  const withState = new Set(sources.states.map((state) => state.entity_id));
  // A disabled entity has no state; for the list it gets an empty one
  const disabled: HaState[] = sources.withDisabled
    ? sources.registry
        .filter((entry) => entry.disabled_by && !withState.has(entry.entity_id))
        .map((entry) => ({
          entity_id: entry.entity_id,
          state: "",
          attributes: { friendly_name: entry.name ?? entry.original_name ?? entry.entity_id },
        }))
    : [];

  const options = [...sources.states, ...disabled].map((state): EntityOption => {
    const entry = registry.get(state.entity_id);
    const device = entry?.device_id ? devices.get(entry.device_id) : undefined;
    const deviceName = device ? deviceContext.nameOf(device) : null;
    const areaId = entry?.area_id ?? (device ? deviceContext.areaIdOf(device) : null);
    // While HA starts a registered one may come without a name (`RestartProofStates`)
    const name =
      state.attributes.friendly_name ??
      (entry ? registryName({ entry, deviceName }) : state.entity_id);
    const unit = state.attributes.unit_of_measurement;
    const categoryId = entry?.categories[CATEGORY_SCOPE.entities];
    const domain = state.entity_id.split(DOMAIN_SEPARATOR)[0] ?? "";
    const { attributes } = state;
    const attributeValues = possibleAttributeValues({ domain, attributes });
    const limits = valueLimitsOf({ domain, attributes });
    const statePlaces = statePlacesOf({
      entityId: state.entity_id,
      attributes,
      registryEntry: entry,
    });
    const memberClasses = groupClasses.get(state.entity_id);

    return {
      entityId: state.entity_id,
      name,
      shortName: nameWithinDevice({ name, deviceName }),
      domain,
      // A disabled one has no state, so nothing of it is hidden
      ...(withState.has(state.entity_id)
        ? shownState({ entityId: state.entity_id, now: state })
        : { state: state.state }),
      unit: typeof unit === "string" ? unit : null,
      deviceClass:
        typeof state.attributes.device_class === "string" ? state.attributes.device_class : null,
      ...(memberClasses !== undefined ? { memberClasses } : {}),
      ...eventTypeOf(domain, attributes),
      integration: entry?.platform ?? null,
      options: possibleStates({ domain, attributes }),
      ...(Object.keys(attributeValues).length > 0 ? { attributeValues } : {}),
      ...(limits ? { limits } : {}),
      ...(statePlaces.length > 0 ? { statePlaces } : {}),
      deviceId: device?.id ?? null,
      deviceName,
      areaId,
      areaName: areaId ? (areaNames.get(areaId) ?? null) : null,
      labels: (entry?.labels ?? []).map((id) => labelNames.get(id) ?? id),
      labelIds: entry?.labels ?? [],
      isHidden: Boolean(entry?.hidden_by),
      isDisabled: Boolean(entry?.disabled_by),
      categoryPath: categoryId ? (folderNames.get(categoryId) ?? null) : null,
      isInRegistry: entry !== undefined,
      ...(entry?.id ? { registryId: entry.id } : {}),
      ...(entry?.platform === SCRIPT_PLATFORM ? { scriptKey: entry.unique_id } : {}),
    };
  });

  return options.sort((first, second) =>
    first.name.localeCompare(second.name, undefined, { sensitivity: "base" }),
  );
}
