import { Module } from "@nestjs/common";

import { HaModule } from "../ha/ha.module";
import { DryRunService } from "./dryrun.service";

/** The dry run ("Probelauf") with HA's read-only answers. Internal: no controller, no endpoint. */
@Module({
  imports: [HaModule],
  providers: [DryRunService],
  exports: [DryRunService],
})
export class DryRunModule {}
