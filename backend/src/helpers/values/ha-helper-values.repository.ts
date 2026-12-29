import { Injectable } from "@nestjs/common";

import { HaCommandError } from "../../ha/ha-command.error";
import { HaConnectionService } from "../../ha/ha-connection.service";
import { HA_COMMAND, HA_ERROR_CODE } from "../../ha/ha.constants";
import type { HaEntitiesEvent } from "../../ha/ha.types";
import type {
  HelperServiceCall,
  HelperState,
  HelperValuesRepository,
} from "./helper-values.repository";

@Injectable()
export class HaHelperValuesRepository implements HelperValuesRepository {
  constructor(private readonly ha: HaConnectionService) {}

  async findState(entityId: string): Promise<HelperState | null> {
    const { a: entities = {} } = await this.ha.snapshot<HaEntitiesEvent>({
      type: HA_COMMAND.subscribeEntities,
      payload: { entity_ids: [entityId] },
    });
    const found = entities[entityId];
    if (!found) return null;

    return { state: found.s, attributes: found.a ?? {}, lastChanged: found.lc ?? null };
  }

  async isRegistered(entityId: string): Promise<boolean> {
    try {
      await this.ha.call({
        type: HA_COMMAND.entityRegistryGet,
        payload: { entity_id: entityId },
      });
      return true;
    } catch (error) {
      if (error instanceof HaCommandError && error.code === HA_ERROR_CODE.notFound) return false;
      throw error;
    }
  }

  async callService({
    domain,
    service,
    data,
    entityId,
  }: HelperServiceCall & { entityId: string }): Promise<void> {
    await this.ha.call({
      type: HA_COMMAND.callService,
      payload: { domain, service, service_data: data, target: { entity_id: entityId } },
    });
  }
}
