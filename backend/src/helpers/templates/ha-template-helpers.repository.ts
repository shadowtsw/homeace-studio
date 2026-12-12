import { Injectable } from "@nestjs/common";

import { HaConnectionService } from "../../ha/ha-connection.service";
import { HaRestService } from "../../ha/ha-rest.service";
import { HA_COMMAND } from "../../ha/ha.constants";
import type { HaDevice, HaEntityRegistryEntry, HaTranslations } from "../../ha/ha.types";
import {
  HaConfigFlows,
  type ConfigEntryOf,
  type FlowStep,
  type FlowStepOptions,
} from "../config-flow/ha-config-flows";
import type { TemplateHelpersRepository, TranslationsOptions } from "./template-helpers.repository";
import { TEMPLATE_INTEGRATION } from "./template-kinds";

@Injectable()
export class HaTemplateHelpersRepository implements TemplateHelpersRepository {
  private readonly flows: HaConfigFlows;

  constructor(
    private readonly ha: HaConnectionService,
    rest: HaRestService,
  ) {
    this.flows = new HaConfigFlows(ha, rest, TEMPLATE_INTEGRATION);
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

  templateEntries(): Promise<ConfigEntryOf[]> {
    return this.flows.entries();
  }

  registry(): Promise<HaEntityRegistryEntry[]> {
    return this.ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList });
  }

  registryEntry(entityId: string): Promise<HaEntityRegistryEntry> {
    return this.ha.call<HaEntityRegistryEntry>({
      type: HA_COMMAND.entityRegistryGet,
      payload: { entity_id: entityId },
    });
  }

  devices(): Promise<HaDevice[]> {
    return this.ha.call<HaDevice[]>({ type: HA_COMMAND.deviceRegistryList });
  }

  async translations({
    language,
    category,
    integrations,
  }: TranslationsOptions): Promise<HaTranslations> {
    const result = await this.ha.call<{ resources: HaTranslations }>({
      type: HA_COMMAND.getTranslations,
      payload: { language, category, integration: integrations },
    });

    return result.resources;
  }
}
