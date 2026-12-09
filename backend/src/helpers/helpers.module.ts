import { Module } from "@nestjs/common";

import { CategoriesModule } from "../categories/categories.module";
import { wait } from "../common/utils/wait";
import { HaModule } from "../ha/ha.module";
import { OverlayModule } from "../overlay/overlay.module";
import { GroupHelpersService } from "./groups/group-helpers.service";
import { GROUPS_REPOSITORY } from "./groups/groups.repository";
import { HaGroupsRepository } from "./groups/ha-groups.repository";
import { HelpersController } from "./helpers.controller";
import { ENTITY_LOOKUP_WAIT, HELPER_REPOSITORY } from "./helpers.constants";
import { HelpersService } from "./helpers.service";
import { HaHelpersRepository } from "./repositories/ha-helpers.repository";
import { HaSwitchAsRepository } from "./switch-as/ha-switch-as.repository";
import { SWITCH_AS_REPOSITORY } from "./switch-as/switch-as.repository";
import { SwitchAsService } from "./switch-as/switch-as.service";
import { HaTemplateHelpersRepository } from "./templates/ha-template-helpers.repository";
import { TEMPLATE_HELPERS_REPOSITORY } from "./templates/template-helpers.repository";
import { TemplateHelpersService } from "./templates/template-helpers.service";

@Module({
  imports: [HaModule, OverlayModule, CategoriesModule],
  controllers: [HelpersController],
  providers: [
    HelpersService,
    GroupHelpersService,
    SwitchAsService,
    { provide: HELPER_REPOSITORY, useClass: HaHelpersRepository },
    { provide: GROUPS_REPOSITORY, useClass: HaGroupsRepository },
    { provide: SWITCH_AS_REPOSITORY, useClass: HaSwitchAsRepository },
    TemplateHelpersService,
    { provide: HELPER_REPOSITORY, useClass: HaHelpersRepository },
    { provide: GROUPS_REPOSITORY, useClass: HaGroupsRepository },
    { provide: TEMPLATE_HELPERS_REPOSITORY, useClass: HaTemplateHelpersRepository },
    { provide: ENTITY_LOOKUP_WAIT, useValue: wait },
  ],
  exports: [HelpersService, GroupHelpersService, TemplateHelpersService],
})
export class HelpersModule {}
