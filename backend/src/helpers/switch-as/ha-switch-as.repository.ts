import { Injectable } from "@nestjs/common";

import { HaConnectionService } from "../../ha/ha-connection.service";
import { HaRestService } from "../../ha/ha-rest.service";
import { HA_COMMAND } from "../../ha/ha.constants";
import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import { HaConfigFlows, type FlowStep, type FlowStepOptions } from "../config-flow/ha-config-flows";
import { SWITCH_AS_INTEGRATION } from "./switch-as-kinds";
import type { SwitchAsRepository } from "./switch-as.repository";

/** Opens only the dialogs of `switch_as_x`; the integration is fixed here, never from a request. */
@Injectable()
export class HaSwitchAsRepository implements SwitchAsRepository {
  private readonly flows: HaConfigFlows;

  constructor(
    private readonly ha: HaConnectionService,
    rest: HaRestService,
  ) {
    this.flows = new HaConfigFlows(ha, rest, SWITCH_AS_INTEGRATION);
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

  deleteEntry(entryId: string): Promise<void> {
    return this.flows.deleteEntry(entryId);
  }

  async entryIds(): Promise<string[]> {
    const entries = await this.flows.entries();

    return entries.map((entry) => entry.entryId);
  }

  registry(): Promise<HaEntityRegistryEntry[]> {
    return this.ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList });
  }
}
