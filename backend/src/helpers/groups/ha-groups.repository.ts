import { Injectable } from "@nestjs/common";

import { HaConnectionService } from "../../ha/ha-connection.service";
import { HaRestService } from "../../ha/ha-rest.service";
import { HA_COMMAND } from "../../ha/ha.constants";
import type { HaEntityRegistryEntry, HaState } from "../../ha/ha.types";
import { HaConfigFlows } from "../config-flow/ha-config-flows";
import type {
  FlowStep,
  FlowStepOptions,
  GroupEntry,
  GroupsRepository,
  SetHiddenByOptions,
} from "./groups.repository";

export { FLOW_ID_PATTERN } from "../config-flow/ha-config-flows";

/** The one integration whose dialogs this repository opens; never taken from a request. */
export const GROUP_HANDLER = "group";

@Injectable()
export class HaGroupsRepository implements GroupsRepository {
  private readonly flows: HaConfigFlows;

  constructor(
    private readonly ha: HaConnectionService,
    rest: HaRestService,
  ) {
    this.flows = new HaConfigFlows(ha, rest, GROUP_HANDLER);
  }

  startCreate(): Promise<FlowStep> {
    return this.flows.startCreate();
  }

  continueCreate(options: FlowStepOptions): Promise<FlowStep> {
    return this.flows.continueCreate(options);
  }

  closeCreate(flowId: string): Promise<void> {
    return this.flows.closeCreate(flowId);
  }

  openOptions(entryId: string): Promise<FlowStep> {
    return this.flows.openOptions(entryId);
  }

  submitOptions(options: FlowStepOptions): Promise<FlowStep> {
    return this.flows.submitOptions(options);
  }

  closeOptions(flowId: string): Promise<void> {
    return this.flows.closeOptions(flowId);
  }

  deleteEntry(entryId: string): Promise<void> {
    return this.flows.deleteEntry(entryId);
  }

  groupEntries(): Promise<GroupEntry[]> {
    return this.flows.entries();
  }

  registry(): Promise<HaEntityRegistryEntry[]> {
    return this.ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList });
  }

  states(): Promise<HaState[]> {
    return this.ha.call<HaState[]>({ type: HA_COMMAND.getStates });
  }

  async setHiddenBy({ entityId, hiddenBy }: SetHiddenByOptions): Promise<void> {
    await this.ha.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: entityId, hidden_by: hiddenBy },
    });
  }

  async haVersion(): Promise<string> {
    const config = await this.ha.call<{ version?: string }>({ type: HA_COMMAND.getConfig });

    return config.version ?? "";
  }
}
