import { Injectable, type OnModuleInit } from "@nestjs/common";

import { asRecord, isRecord } from "../../common/utils/record";
import { HaCommandError } from "../../ha/ha-command.error";
import { HaConnectionService } from "../../ha/ha-connection.service";
import { HA_COMMAND, HA_ERROR_CODE } from "../../ha/ha.constants";
import type {
  HaEntitiesEvent,
  HaEntityRegistryEntry,
  HaEvent,
  HaServiceAnswer,
} from "../../ha/ha.types";
import { STATE_CHANGED_EVENT } from "../../live/live-events";
import { ENTRY_KIND } from "../entry.model";
import type { RunChange, RunService, RunState } from "./flow-run.model";
import type { FlowRunRepository, WatchRunsOptions } from "./flow-run.repository";

/** `automation.trigger`: runs it whatever its conditions say, like HA's "Run actions". */
const TRIGGER_SERVICE = "trigger";
const DOMAIN_SEPARATOR = ".";

/** Reads and starts runs over HA's WebSocket connection. */
@Injectable()
export class HaFlowRunRepository implements FlowRunRepository, OnModuleInit {
  /** Who waits for changes right now; usually nobody. */
  private readonly watches = new Set<WatchRunsOptions>();

  constructor(private readonly ha: HaConnectionService) {}

  /** For good and not per run: it shares the subscription of the live updates. */
  onModuleInit(): void {
    this.ha.subscribe({
      eventType: STATE_CHANGED_EVENT,
      handler: (event) => this.forward(event),
    });
  }

  async findState(entityId: string): Promise<RunState | null> {
    const { a: entities = {} } = await this.ha.snapshot<HaEntitiesEvent>({
      type: HA_COMMAND.subscribeEntities,
      payload: { entity_ids: [entityId] },
    });
    const found = entities[entityId];

    return found ? runStateOf(asRecord(found.a)) : null;
  }

  async findService(entityId: string): Promise<RunService> {
    if (entityId.startsWith(ENTRY_KIND.script + DOMAIN_SEPARATOR)) {
      return { domain: ENTRY_KIND.script, service: await this.scriptKey(entityId) };
    }
    return {
      domain: ENTRY_KIND.automation,
      service: TRIGGER_SERVICE,
      target: { entity_id: entityId },
    };
  }

  async start(service: RunService): Promise<string | null> {
    const answer = await this.ha.call<HaServiceAnswer | null>({
      type: HA_COMMAND.callService,
      payload: service,
    });

    return answer?.context?.id ?? null;
  }

  watch(options: WatchRunsOptions): () => void {
    this.watches.add(options);
    return () => void this.watches.delete(options);
  }

  /**
   * The name of a script's own service `script.<key>`, as HA's editor runs it. Not `script.turn_on`:
   * HA before 2026.12.3 never answers that one when the mode refuses the run. The key stays when the
   * entity is renamed; without a registry entry it is the end of the entity ID.
   */
  private async scriptKey(entityId: string): Promise<string> {
    try {
      const entry = await this.ha.call<HaEntityRegistryEntry>({
        type: HA_COMMAND.entityRegistryGet,
        payload: { entity_id: entityId },
      });
      return entry.unique_id;
    } catch (error) {
      if (!(error instanceof HaCommandError) || error.code !== HA_ERROR_CODE.notFound) throw error;
      return entityId.slice(entityId.indexOf(DOMAIN_SEPARATOR) + 1);
    }
  }

  private forward({ data }: HaEvent): void {
    for (const { entityId, onChange } of this.watches) {
      if (data.entity_id === entityId) onChange(runChangeOf(data));
    }
  }
}

/** The run fields of HA's state attributes; anything unexpected counts as not said. */
function runStateOf(attributes: Record<string, unknown>): RunState {
  const { mode, current, max, last_triggered: lastTriggered } = attributes;

  return {
    mode: typeof mode === "string" ? mode : null,
    running: typeof current === "number" ? current : 0,
    max: typeof max === "number" ? max : null,
    lastTriggered: typeof lastTriggered === "string" ? lastTriggered : null,
  };
}

function runStateIn(state: unknown): RunState | null {
  return isRecord(state) ? runStateOf(asRecord(state.attributes)) : null;
}

/** A `state_changed` event of an automation or script. */
function runChangeOf({ old_state: oldState, new_state: newState }: HaEvent["data"]): RunChange {
  const before = runStateIn(oldState);
  const state = runStateIn(newState);
  // A script's run carries the context of the call itself, an automation's has it as its parent
  const { id, parent_id: parentId } = asRecord(asRecord(newState).context);

  return {
    state,
    // Not when HA loads it again (no old state): it then has the start from before
    isStart: before !== null && state !== null && before.lastTriggered !== state.lastTriggered,
    causedBy: [id, parentId].filter((item) => typeof item === "string"),
  };
}
