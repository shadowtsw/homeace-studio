import { Module } from "@nestjs/common";

import { AuthModule } from "../auth/auth.module";
import { HaModule } from "../ha/ha.module";
import { OverlayModule } from "../overlay/overlay.module";
import { HaVersionService } from "./ha-version.service";
import { SurroundingsService } from "./surroundings.service";

/** Where HomeAce runs (app, demo app, own container, demo, local) and what is there. */
@Module({
  imports: [AuthModule, HaModule, OverlayModule],
  providers: [HaVersionService, SurroundingsService],
  exports: [SurroundingsService],
})
export class SurroundingsModule {}
