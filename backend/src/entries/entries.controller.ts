import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from "@nestjs/common";

import type { HaList } from "src/common/api/ha-list";
import { HandedOn } from "src/common/api/handed-on.decorator";
import { ResponseMessage } from "src/common/api/response-message.decorator";
import { SavePlace } from "src/common/api/save-place.decorator";
import { EntityIdPipe } from "src/common/pipes/entity-id.pipe";
import { MESSAGE_ID } from "src/messages/message-ids";
import { AlignNamesDto } from "./dto/align-names.dto";
import { MoveEntryDto } from "./dto/move-entry.dto";
import { UpdateEntryDto } from "./dto/update-entry.dto";
import { UpdateExtrasDto } from "./dto/update-extras.dto";
import { EntriesService } from "./entries.service";
import { ENTRY_ACTION, type Entry, type EntryAction, type EntryDetails } from "./entry.model";
import type { NameInFileState } from "./names/name-in-file";
import { AlignNamesService, type AlignResult } from "./names/align-names.service";

@Controller("entries")
export class EntriesController {
  constructor(
    private readonly entriesService: EntriesService,
    private readonly alignNamesService: AlignNamesService,
  ) {}

  @Get()
  findAll(): Promise<HaList<Entry>> {
    return this.entriesService.findList();
  }

  /** Registry fields the list does not carry (aliases). */
  @Get(":entityId/details")
  details(@Param("entityId", EntityIdPipe) entityId: string): Promise<EntryDetails> {
    return this.entriesService.details(entityId);
  }

  /**
   * "Angleichen" / "Alle angleichen": writes each entry's name into its own file while the file
   * still says what the page showed (docs/api.md).
   */
  @Post("align-names")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.entryNamesAligned)
  alignNames(@Body() dto: AlignNamesDto): Promise<AlignResult[]> {
    return this.alignNamesService.align(
      dto.items.map(({ entityId, name, alias }) => ({ entityId, name, alias })),
    );
  }

  /** Whether the name in the entry's own file differs and HomeAce may write it ("Angleichen"). */
  @Get(":entityId/name-in-file")
  nameInFile(@Param("entityId", EntityIdPipe) entityId: string): Promise<NameInFileState> {
    return this.entriesService.nameInFile(entityId);
  }

  /**
   * Name, icon, area, labels, aliases, hidden, disabled (HA's entity registry). The form under
   * "Eigenschaften" and the name fields send a name or an icon: they are a save place. "Deaktivieren",
   * "Bereich zuweisen" and "Label zuweisen" send only their own field: after an outage they say
   * "versuchen", not "speichern" (0.17.3, Session 209).
   */
  @Patch(":entityId")
  @SavePlace({ onlyWith: ["name", "icon"] })
  @ResponseMessage(MESSAGE_ID.entryUpdated)
  update(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: UpdateEntryDto,
  ): Promise<Entry> {
    return this.entriesService.update({ entityId, changes: dto });
  }

  /** Favorite and note (overlay only). */
  @Patch(":entityId/extras")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.entryExtrasSaved)
  async updateExtras(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: UpdateExtrasDto,
  ): Promise<null> {
    await this.entriesService.updateExtras({ entityId, extras: dto });

    return null;
  }

  /** Moving is an action on the entry (it may create and delete HA categories on the way). */
  @Post(":entityId/move")
  @HandedOn({ message: MESSAGE_ID.entryHandedOnMove })
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.entryMoved)
  async move(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: MoveEntryDto,
  ): Promise<null> {
    await this.entriesService.moveToCategory({ entityId, categoryPath: dto.categoryPath });

    return null;
  }

  @Post(":entityId/run")
  @HandedOn({ message: MESSAGE_ID.entryHandedOnRun })
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.entryActionDone)
  run(@Param("entityId", EntityIdPipe) entityId: string): Promise<null> {
    return this.act({ entityId, action: ENTRY_ACTION.run });
  }

  @Post(":entityId/turn-on")
  @HandedOn({ message: MESSAGE_ID.entryHandedOnSwitch })
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.entryActionDone)
  turnOn(@Param("entityId", EntityIdPipe) entityId: string): Promise<null> {
    return this.act({ entityId, action: ENTRY_ACTION.turnOn });
  }

  @Post(":entityId/turn-off")
  @HandedOn({ message: MESSAGE_ID.entryHandedOnSwitch })
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.entryActionDone)
  turnOff(@Param("entityId", EntityIdPipe) entityId: string): Promise<null> {
    return this.act({ entityId, action: ENTRY_ACTION.turnOff });
  }

  private async act({
    entityId,
    action,
  }: {
    entityId: string;
    action: EntryAction;
  }): Promise<null> {
    await this.entriesService.runAction({ entityId, action });

    return null;
  }
}
