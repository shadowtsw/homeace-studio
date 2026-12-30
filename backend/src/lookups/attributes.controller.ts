import { Controller, Get, Logger, NotFoundException, Param } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import { EntityIdPipe } from "../common/pipes/entity-id.pipe";
import { logError } from "../common/utils/log-text";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaEntitiesEvent } from "../ha/ha.types";
import { MESSAGE_ID } from "../messages/message-ids";
import { attributeValuesOf, scheduleExtraNames, type EntityAttributes } from "./attribute-values";

const SCHEDULE_DOMAIN = "schedule";
const SCHEDULE_PREFIX = `${SCHEDULE_DOMAIN}.`;
const GET_SCHEDULE = "get_schedule";

/** What a formula can read of one entity besides its state (0.18, Fund 160). Read only. */
@Controller()
export class AttributesController {
  private readonly logger = new Logger(AttributesController.name);

  constructor(private readonly ha: HaConnectionService) {}

  /**
   * The attributes of an entity with their values right now, texts, numbers and yes/no only. A
   * schedule also names the extras of its other blocks, without a value. 404 when HA does not have
   * the entity.
   */
  @Get("entities/:entityId/attributes")
  async attributes(@Param("entityId", EntityIdPipe) entityId: string): Promise<EntityAttributes> {
    // Asks for this one entity only; HA answers without it when it has none
    const { a: entities = {} } = await this.ha.snapshot<HaEntitiesEvent>({
      type: HA_COMMAND.subscribeEntities,
      payload: { entity_ids: [entityId] },
    });
    if (!Object.hasOwn(entities, entityId)) {
      throw new NotFoundException(
        apiError({ message: MESSAGE_ID.entityNotFound, details: { params: { entityId } } }),
      );
    }

    const alsoNamed = entityId.startsWith(SCHEDULE_PREFIX) ? await this.extrasOf(entityId) : [];

    return {
      entityId,
      attributes: attributeValuesOf({ attributes: entities[entityId]?.a, alsoNamed }),
    };
  }

  /** Only a running block's extras are attributes; HA's own action names the week, also from YAML. */
  private async extrasOf(entityId: string): Promise<string[]> {
    try {
      const answer = await this.ha.call<unknown>({
        type: HA_COMMAND.callService,
        payload: {
          domain: SCHEDULE_DOMAIN,
          service: GET_SCHEDULE,
          target: { entity_id: [entityId] },
          return_response: true,
        },
      });
      return scheduleExtraNames({ answer, entityId });
    } catch (error) {
      this.logger.warn(`The blocks of ${entityId} could not be read: ${logError(error)}`);
      return [];
    }
  }
}
