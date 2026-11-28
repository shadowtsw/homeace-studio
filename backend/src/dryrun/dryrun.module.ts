import { dirname, join } from "node:path";

import { Module, type Provider } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { DEMO_ENV, isDemoMode } from "../demo/demo.constants";
import { HaModule } from "../ha/ha.module";
import { DEFAULT_OVERLAY_FILE, OVERLAY_ENV } from "../overlay/overlay.constants";
import {
  DRYRUN_CHECK_SETUP,
  DryRunCheckRunner,
  REPORT_FOLDER,
  type DryRunCheckSetup,
} from "./dryrun-check.runner";
import { DryRunCheckService } from "./dryrun-check.service";
import { DRYRUN_CHECK } from "./dryrun-check.switch";
import { DryRunService } from "./dryrun.service";

/** Next to the overlay file: the app's own config folder (`addon_configs` share in HA). */
const CHECK_PROVIDERS: Provider[] = [
  DryRunCheckService,
  DryRunCheckRunner,
  {
    provide: DRYRUN_CHECK_SETUP,
    inject: [ConfigService],
    useFactory: (config: ConfigService): DryRunCheckSetup => {
      const overlay = config.get<string>(OVERLAY_ENV.file)?.trim() || DEFAULT_OVERLAY_FILE;
      return {
        folder: join(dirname(overlay), REPORT_FOLDER),
        isDemo: isDemoMode(config.get<string>(DEMO_ENV)),
      };
    },
  },
];

/**
 * The dry run ("Probelauf") with HA's read-only answers. Internal: no controller, no endpoint.
 * The trace counter-check (Paket 3) is only set up in test builds (`DRYRUN_CHECK`).
 */
@Module({
  imports: [HaModule],
  providers: [DryRunService, ...(DRYRUN_CHECK ? CHECK_PROVIDERS : [])],
  exports: [DryRunService],
})
export class DryRunModule {}
