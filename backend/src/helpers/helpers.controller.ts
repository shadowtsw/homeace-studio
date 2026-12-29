import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common";

import { HandedOn } from "src/common/api/handed-on.decorator";
import { ResponseMessage } from "src/common/api/response-message.decorator";
import { SavePlace } from "src/common/api/save-place.decorator";
import { EntityIdPipe } from "src/common/pipes/entity-id.pipe";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { HelperValue } from "../core/helpers/helperValue";
import { CreateHelperDto } from "./dto/create-helper.dto";
import { CreateGroupDto, UpdateGroupDto } from "./dto/group.dto";
import { HelperValueDto } from "./dto/helper-value.dto";
import { CreateSwitchAsDto } from "./dto/switch-as.dto";
import { CreateTemplateDto, templateSettingsFrom, UpdateTemplateDto } from "./dto/template.dto";
import { UpdateHelperSettingsDto } from "./dto/update-helper-settings.dto";
import { GroupHelpersService, type GroupView } from "./groups/group-helpers.service";
import type { GroupKind, SensorGroupType } from "./groups/group-kinds";
import { HelpersService, type HelperSettingsView } from "./helpers.service";
import { SwitchAsService } from "./switch-as/switch-as.service";
import { TemplateHelpersService, type TemplateView } from "./templates/template-helpers.service";
import type { TemplateWords } from "./templates/template-words";
import { HelperValueService } from "./values/helper-value.service";

@Controller("helpers")
export class HelpersController {
  constructor(
    private readonly helpersService: HelpersService,
    private readonly groupHelpers: GroupHelpersService,
    private readonly switchAs: SwitchAsService,
    private readonly templateHelpers: TemplateHelpersService,
    private readonly helperValues: HelperValueService,
  ) {}

  @Post()
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.helperCreated)
  create(@Body() dto: CreateHelperDto): Promise<{ entityId: string }> {
    return this.helpersService.create(dto);
  }

  /** The kinds of group helpers this HA offers. */
  @Get("groups/kinds")
  groupKinds(): Promise<GroupKind[]> {
    return this.groupHelpers.kinds();
  }

  /** The types of a sensor group this HA's form offers, in its order. */
  @Get("groups/sensor-types")
  groupSensorTypes(): Promise<SensorGroupType[]> {
    return this.groupHelpers.sensorTypes();
  }

  @Post("groups")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.helperCreated)
  createGroup(@Body() dto: CreateGroupDto): Promise<{ entityId: string }> {
    return this.groupHelpers.create({
      name: dto.name,
      kind: dto.kind,
      settings: { ...dto.settings },
      categoryPath: dto.categoryPath,
    });
  }

  /** Shows a switch as a light, cover … (HA's `switch_as_x`); HA hides the switch. */
  @Post("switch-as")
  @SavePlace()
  @HandedOn({ message: MESSAGE_ID.entryHandedOnCreate, idIn: "switchId" })
  @ResponseMessage(MESSAGE_ID.helperCreated)
  createSwitchAs(@Body() dto: CreateSwitchAsDto): Promise<{ entityId: string | null }> {
    return this.switchAs.create({
      switchId: dto.switchId,
      kind: dto.kind,
      invert: dto.invert,
      categoryPath: dto.categoryPath,
    });
  }

  /** HA's words for the form of a template helper, in one of the UI languages. */
  @Get("templates/words")
  templateWords(@Query("lang") language?: string): Promise<TemplateWords> {
    return this.templateHelpers.wordsIn(language);
  }

  @Post("templates")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.helperCreated)
  createTemplate(@Body() dto: CreateTemplateDto): Promise<{ entityId: string }> {
    return this.templateHelpers.create({
      name: dto.name,
      kind: dto.kind,
      settings: templateSettingsFrom(dto.settings),
      categoryPath: dto.categoryPath,
    });
  }

  @Get(":entityId/settings")
  settings(@Param("entityId", EntityIdPipe) entityId: string): Promise<HelperSettingsView> {
    return this.helpersService.settings(entityId);
  }

  @Put(":entityId/settings")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.helperSettingsSaved)
  updateSettings(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: UpdateHelperSettingsDto,
  ): Promise<HelperSettingsView> {
    return this.helpersService.updateSettings({
      entityId,
      settings: dto.settings,
      base: dto.base,
    });
  }

  /** "Wert": what one of the six kinds with a value has in HA right now. */
  @Get(":entityId/value")
  value(@Param("entityId", EntityIdPipe) entityId: string): Promise<HelperValue> {
    return this.helperValues.read(entityId);
  }

  /** Sets the value, counts, or starts and stops a timer; answers what HA has afterwards. */
  @Post(":entityId/value")
  @HttpCode(HttpStatus.OK)
  @ResponseMessage(MESSAGE_ID.helperValueSet)
  setValue(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: HelperValueDto,
  ): Promise<HelperValue> {
    return this.helperValues.set({ entityId, command: dto.command, value: dto.value });
  }

  /** A group helper's settings, with the members HA does not have. */
  @Get(":entityId/group")
  group(@Param("entityId", EntityIdPipe) entityId: string): Promise<GroupView> {
    return this.groupHelpers.settings(entityId);
  }

  @Put(":entityId/group")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.helperSettingsSaved)
  updateGroup(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: UpdateGroupDto,
  ): Promise<GroupView> {
    return this.groupHelpers.update({
      entityId,
      settings: { ...dto.settings },
      showAgain: dto.showAgain,
      base: dto.base,
    });
  }

  /** A template helper: its settings (sensor, binary sensor) and every template HA has stored. */
  @Get(":entityId/template")
  template(@Param("entityId", EntityIdPipe) entityId: string): Promise<TemplateView> {
    return this.templateHelpers.settings(entityId);
  }

  @Put(":entityId/template")
  @SavePlace()
  @ResponseMessage(MESSAGE_ID.helperSettingsSaved)
  updateTemplate(
    @Param("entityId", EntityIdPipe) entityId: string,
    @Body() dto: UpdateTemplateDto,
  ): Promise<TemplateView> {
    return this.templateHelpers.update({
      entityId,
      settings: templateSettingsFrom(dto.settings),
      base: dto.base,
    });
  }

  /** Any helper HomeAce Studio can delete, group, template and "Schalter als …" helpers too. */
  @Delete(":entityId")
  @HandedOn({ message: MESSAGE_ID.entryHandedOnDelete })
  @ResponseMessage(MESSAGE_ID.helperDeleted)
  async delete(@Param("entityId", EntityIdPipe) entityId: string): Promise<null> {
    await this.helpersService.delete(entityId);

    return null;
  }
}
