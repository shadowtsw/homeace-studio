import { Body, Controller, Param, Post } from "@nestjs/common";

import { HandedOn } from "../common/api/handed-on.decorator";
import { ResponseMessage } from "../common/api/response-message.decorator";
import { EntityIdPipe } from "../common/pipes/entity-id.pipe";
import { MESSAGE_ID } from "../messages/message-ids";
import { DuplicateEntryDto } from "./dto/duplicate-entry.dto";
import type { CopyResult } from "../helpers/helpers.service";
import { DuplicateService } from "./duplicate.service";

/** Copies an automation, script, scene or helper with folder, labels and area (docs/api.md). */
@Controller("entries")
export class DuplicateController {
  constructor(private readonly duplicates: DuplicateService) {}

  @Post(":entityId/duplicate")
  @HandedOn({ message: MESSAGE_ID.entryHandedOnDuplicate })
  @ResponseMessage(MESSAGE_ID.entryDuplicated)
  duplicate(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: DuplicateEntryDto,
  ): Promise<CopyResult> {
    return this.duplicates.duplicate({ entityId, name: dto.name.trim() });
  }
}
