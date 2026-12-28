import type { HaConnectionService } from "./ha-connection.service";
import { isHaStarting } from "./ha-starting";
import { HA_COMMAND } from "./ha.constants";
import type { HaEntityRegistryEntry, HaState } from "./ha.types";

/** What HA itself says of a registered entity whose integration is not loaded yet. */
const STATE_UNAVAILABLE = "unavailable";

type StatesNow = {
  registry: HaEntityRegistryEntry[];
  states: HaState[];
  /** What this server never saw may still be missing: the lists hand this on (`HaList`). */
  isHaStarting: boolean;
};

/** What a registered entity keeps over a restart: of these HA too tells while it is "unavailable". */
const KEPT_ATTRIBUTES = ["friendly_name", "device_class", "unit_of_measurement"] as const;

type RestartProofOptions = {
  /**
   * Also a state for the registered entities HA has none for yet. For a list made from the states:
   * they are missing in it otherwise. A list made from the registry has them anyway.
   */
  withRegistered?: boolean;
};

/**
 * The states and the entity registry for a list, without the gap of a restart (0.18). Whatever loads
 * late in HA has no state until then: the browser took that for "deleted in HA", closed its tab and
 * dropped its unsaved edits. So while HA says it is starting, these are "unavailable":
 *
 * - An entity without a registry entry (YAML without `id` or `unique_id`) is only a state. Those
 *   known from the last read stay.
 * - A registered one is in the registry from HA's first moment, but HA writes its state
 *   ("unavailable" as well) only at the end of the start (`withRegistered`). A disabled one never has
 *   a state and gets none here.
 *
 * Once HA runs its answer counts as it is; the live updates read again then
 * (`homeassistant_started`).
 */
export class RestartProofStates {
  /** The states without a registry entry, from the last read. */
  private stateOnly: HaState[] = [];
  /** What the registered ones were called, so no name changes for the seconds of a restart. */
  private readonly registered = new Map<string, HaState["attributes"]>();

  constructor(
    private readonly ha: HaConnectionService,
    private readonly options: RestartProofOptions = {},
  ) {}

  async read(): Promise<StatesNow> {
    // HA answers in order: asked first, "running" is older than the states and holds for them
    const [isStarting, registry, states] = await Promise.all([
      isHaStarting(() => this.ha.call({ type: HA_COMMAND.getConfig })),
      this.ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList }),
      this.ha.call<HaState[]>({ type: HA_COMMAND.getStates }),
    ]);
    const kept = isStarting ? this.missingIn({ registry, states }) : [];
    const all = [...states, ...kept];

    const registered = new Set(registry.map((entry) => entry.entity_id));
    this.stateOnly = all.filter((state) => !registered.has(state.entity_id));
    if (!isStarting) this.remember({ registered, states });
    return { registry, states: all, isHaStarting: isStarting };
  }

  private missingIn({
    registry,
    states,
  }: {
    registry: HaEntityRegistryEntry[];
    states: HaState[];
  }): HaState[] {
    const known = new Set([...registry, ...states].map((item) => item.entity_id));
    const stateOnly = this.stateOnly
      .filter((state) => !known.has(state.entity_id))
      .map((state) => ({ ...state, state: STATE_UNAVAILABLE }));
    if (!this.options.withRegistered) return stateOnly;

    const withState = new Set(states.map((state) => state.entity_id));
    const registered = registry
      .filter((entry) => !entry.disabled_by && !withState.has(entry.entity_id))
      .map(({ entity_id }) => ({
        entity_id,
        state: STATE_UNAVAILABLE,
        attributes: this.registered.get(entity_id) ?? {},
      }));
    return [...stateOnly, ...registered];
  }

  private remember({
    registered,
    states,
  }: {
    registered: ReadonlySet<string>;
    states: HaState[];
  }): void {
    if (!this.options.withRegistered) return;

    this.registered.clear();
    for (const { entity_id, attributes } of states) {
      if (!registered.has(entity_id)) continue;

      const kept = KEPT_ATTRIBUTES.filter((key) => attributes[key] !== undefined);
      this.registered.set(entity_id, Object.fromEntries(kept.map((key) => [key, attributes[key]])));
    }
  }
}
