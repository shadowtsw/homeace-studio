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

/**
 * The states and the entity registry for a list, without the gap of a restart (0.18). An entity in
 * the registry is there from HA's first moment. One without an entry there (YAML without `id` or
 * `unique_id`) is only a state, and missing until its integration has loaded: the browser took that
 * for "deleted in HA", closed its tab and dropped its unsaved edits.
 *
 * So while HA says it is starting, those known from the last read stay, as "unavailable" (HA does
 * the same with the registered ones). Once HA runs its answer counts as it is; the live updates read
 * again then (`homeassistant_started`).
 */
export class RestartProofStates {
  /** The states without a registry entry, from the last read. */
  private stateOnly: HaState[] = [];

  constructor(private readonly ha: HaConnectionService) {}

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

    return this.stateOnly
      .filter((state) => !known.has(state.entity_id))
      .map((state) => ({ ...state, state: STATE_UNAVAILABLE }));
  }
}
