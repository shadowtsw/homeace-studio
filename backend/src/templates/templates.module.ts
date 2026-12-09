import { Module } from "@nestjs/common";

import { HaModule } from "../ha/ha.module";
import { HaTemplatesRepository } from "./ha-templates.repository";
import { TEMPLATES_REPOSITORY } from "./templates.constants";
import { TemplatesController } from "./templates.controller";
import { TemplatesService } from "./templates.service";

/** "Ergebnis jetzt" for formulas in flows and template helpers (docs/features/templates.md). */
@Module({
  imports: [HaModule],
  controllers: [TemplatesController],
  providers: [TemplatesService, { provide: TEMPLATES_REPOSITORY, useClass: HaTemplatesRepository }],
})
export class TemplatesModule {}
