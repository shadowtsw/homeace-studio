import { CATEGORY_SCOPE, type CategoryScope } from "../../categories/categories.constants";
import type {
  HaArea,
  HaCategory,
  HaConfigEntry,
  HaContext,
  HaDevice,
  HaEntityRegistryEntry,
  HaLabel,
  HaState,
} from "../../ha/ha.types";
import { DEMO_EVENT_DELAY_MS, DEMO_LIMITS } from "../demo.constants";
import type { DemoEntity, DemoHome } from "../demo-home";
import { seedBlueprints } from "./blueprint-seed";
import type { GroupEntry, GroupFlow } from "./groups";
import type { DemoRun } from "./runs";
import type { TemplateEntry } from "./template-helpers";
import type { EventHandler, FlowKind, Payload } from "./shared";

/** Everything the fake HA keeps. `FakeHa` owns it; the topic modules read and change it. */
export type FakeHaData = {
  readonly home: DemoHome;
  readonly registry: Map<string, HaEntityRegistryEntry>;
  readonly states: Map<string, HaState>;
  /** States of disabled entities wait here until they are enabled again. */
  readonly unloaded: Map<string, HaState>;
  /** Stored helpers by "<type>.<id>", once created or updated; others come from their state. */
  readonly helperItems: Map<string, Payload>;
  readonly categories: Map<CategoryScope, HaCategory[]>;
  /** scenes.yaml by scene id. */
  readonly sceneConfigs: Map<string, Payload>;
  readonly flowConfigs: Map<FlowKind, Map<string, Payload>>;
  /** Runs in progress and waiting ones by "<kind>.<key>", in the order they were started. */
  readonly runs: Map<string, DemoRun[]>;
  /** Blueprint files below `blueprints/<domain>/` by path, as parsed trees. */
  readonly blueprints: Map<FlowKind, Map<string, Payload>>;
  readonly handlers: Map<string, EventHandler[]>;
  readonly devices: Map<string, HaDevice>;
  readonly areas: HaArea[];
  readonly labels: HaLabel[];
  /** Config entries of helpers (template, group …); group helpers come and go. */
  readonly configEntries: HaConfigEntry[];
  /** Kind and options of each group helper, by config entry ID. */
  readonly groupEntries: Map<string, GroupEntry>;
  /** Kind and options of each template helper, by config entry ID. */
  readonly templateEntries: Map<string, TemplateEntry>;
  /** Open dialogs of group and template helpers, by flow ID. */
  readonly groupFlows: Map<string, GroupFlow>;
  /** Counts up for the ids of new devices and categories. */
  nextId: number;
  /** The demo home's own entities count as old, like a home in use; later ones are new. */
  isSeeded: boolean;
  /** Like HA before 2026.5: a template binary sensor's options dialog has no device class. */
  binaryDeviceClassOnlyOnCreate: boolean;
  /**
   * Like HA: the names users gave deleted entities, by HA's key of the entity (domain, platform,
   * unique ID), until a new entity with that key takes its name back. HA keeps more of a deleted
   * entity (icon, area, labels, folder, hidden …); the demo keeps the name only.
   */
  readonly deletedNames: Map<string, string>;
  /** The state a flow had before HA could not load it any more, by entity ID (loading.ts). */
  readonly stoodStill: Map<string, string>;
  /** Automations and scripts enabled since HA last loaded them: not set up yet (set-up.ts). */
  readonly notSetUp: Set<string>;
  /** The duration each started timer is set up with; a start can name another for once. */
  readonly timerDurations: Map<string, string>;
};

/** Empty registries on the demo home's areas and labels; `FakeHa` then adds the home's entities. */
export function createData(home: DemoHome): FakeHaData {
  const categories = new Map<CategoryScope, HaCategory[]>();

  for (const scope of Object.values(CATEGORY_SCOPE)) categories.set(scope, []);

  return {
    home,
    registry: new Map<string, HaEntityRegistryEntry>(),
    states: new Map<string, HaState>(),
    unloaded: new Map<string, HaState>(),
    helperItems: new Map<string, Payload>(),
    categories,
    sceneConfigs: new Map<string, Payload>(),
    flowConfigs: new Map<FlowKind, Map<string, Payload>>([
      ["automation", new Map()],
      ["script", new Map()],
    ]),
    runs: new Map<string, DemoRun[]>(),
    blueprints: seedBlueprints(),
    handlers: new Map<string, EventHandler[]>(),
    devices: new Map<string, HaDevice>(),
    areas: home.areas,
    labels: home.labels,
    configEntries: structuredClone(home.helperConfigEntries),
    groupEntries: new Map<string, GroupEntry>(),
    templateEntries: new Map<string, TemplateEntry>(),
    groupFlows: new Map<string, GroupFlow>(),
    nextId: 1,
    isSeeded: false,
    binaryDeviceClassOnlyOnCreate: false,
    deletedNames: new Map<string, string>(),
    stoodStill: new Map<string, string>(),
    notSetUp: new Set<string>(),
    timerDurations: new Map<string, string>(),
  };
}

// #region Deleted entities
type RegistryKey = { entityId: string; platform: string; uniqueId: string };

/** HA's key of a registry entry: its domain, platform and unique ID. */
function registryKey({ entityId, platform, uniqueId }: RegistryKey): string {
  return [entityId.split(".")[0], platform, uniqueId].join(" ");
}

/**
 * Removes a registry entry. Like HA, which keeps a deleted entity's settings (30 days for YAML and
 * stored entities), a name the user gave it stays behind for the next entity with the same key: a
 * script made again under the same name, a copy named like an earlier one. The demo keeps the latest
 * of them, as many as it has room for entries.
 */
export function removeRegistryEntry({ ha, entityId }: { ha: FakeHaData; entityId: string }): void {
  const entry = ha.registry.get(entityId);
  ha.registry.delete(entityId);
  if (!entry?.name) return;

  const key = registryKey({ entityId, platform: entry.platform, uniqueId: entry.unique_id });
  ha.deletedNames.delete(key);
  ha.deletedNames.set(key, entry.name);
  const [oldest] = ha.deletedNames.keys();
  if (ha.deletedNames.size > DEMO_LIMITS.entries && oldest) ha.deletedNames.delete(oldest);
}

/** The name a deleted entity with this one's key was given; like HA, it is handed over only once. */
export function takeDeletedName({
  ha,
  entity,
}: {
  ha: FakeHaData;
  entity: Pick<DemoEntity, "entityId" | "platform" | "uniqueId">;
}): string | null {
  const key = registryKey({ ...entity, uniqueId: entity.uniqueId ?? entity.entityId });
  const name = ha.deletedNames.get(key) ?? null;
  ha.deletedNames.delete(key);

  return name;
}
// #endregion Deleted entities

/** Fires an HA event for its subscribers, a moment later like HA. */
export function emit({
  ha,
  eventType,
  data,
}: {
  ha: FakeHaData;
  eventType: string;
  data: Payload;
}): void {
  const handlers = ha.handlers.get(eventType) ?? [];

  if (handlers.length === 0) return;

  setTimeout(() => {
    for (const handler of handlers) handler({ event_type: eventType, data });
  }, DEMO_EVENT_DELAY_MS);
}

/** Changes a state and fires `state_changed`; an entity without a state is left alone. */
export function setState({
  ha,
  entityId,
  value,
  attributes = {},
  context,
}: {
  ha: FakeHaData;
  entityId: string;
  value: string;
  attributes?: Payload;
  /** What changed it, where somebody asks (runs). */
  context?: HaContext;
}): void {
  const oldState = ha.states.get(entityId);

  if (!oldState) return;

  const newState = {
    ...oldState,
    state: value,
    attributes: { ...oldState.attributes, ...attributes },
    context,
  };
  ha.states.set(entityId, newState);
  emit({
    ha,
    eventType: "state_changed",
    data: { entity_id: entityId, old_state: oldState, new_state: newState },
  });
}
