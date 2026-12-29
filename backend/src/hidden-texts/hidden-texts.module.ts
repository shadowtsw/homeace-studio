import { Module } from "@nestjs/common";

import { HaModule } from "../ha/ha.module";
import { HiddenTextsService } from "./hidden-texts.service";

/** Values of password helpers stay out of the answers (docs/features/helpers.md). */
@Module({
  imports: [HaModule],
  providers: [HiddenTextsService],
  exports: [HiddenTextsService],
})
export class HiddenTextsModule {}
