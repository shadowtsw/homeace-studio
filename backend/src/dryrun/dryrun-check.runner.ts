import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import { logError } from "../common/utils/log-text";
import { DryRunCheckService, type DryRunCheckReport } from "./dryrun-check.service";

/** When the check runs: a while after the start (HA and the app settle first), then once a day. */
export const CHECK_SCHEDULE = { firstAfterMs: 2 * 60_000, everyMs: 24 * 3_600_000 } as const;
/** Reports kept; older ones are deleted. */
export const MAX_REPORTS = 30;
/** Next to the overlay file, in the app's own config folder (`addon_configs` share in HA). */
export const REPORT_FOLDER = "dryrun-check";
export const LATEST_REPORT = "latest.json";

/** Where the reports go and whether the app runs as demo; set up in dryrun.module.ts. */
export const DRYRUN_CHECK_SETUP = Symbol("DRYRUN_CHECK_SETUP");
export type DryRunCheckSetup = { folder: string; isDemo: boolean };

/**
 * Runs the trace counter-check on its own in a test build and writes the report as a file. There is
 * no endpoint: the script in Werkzeuge reads the file. Only set up when `DRYRUN_CHECK` is on (see
 * dryrun.module.ts); never in demo mode.
 */
@Injectable()
export class DryRunCheckRunner implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DryRunCheckRunner.name);
  private timers: NodeJS.Timeout[] = [];
  private isRunning = false;

  constructor(
    private readonly check: DryRunCheckService,
    @Inject(DRYRUN_CHECK_SETUP) private readonly setup: DryRunCheckSetup,
  ) {}

  onApplicationBootstrap(): void {
    if (this.setup.isDemo) return;

    this.logger.warn("Test build: the dry run's trace counter-check runs on its own (read only)");
    this.timers.push(setTimeout(() => void this.runOnce(), CHECK_SCHEDULE.firstAfterMs));
    this.timers.push(setInterval(() => void this.runOnce(), CHECK_SCHEDULE.everyMs));
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }

  /** One check; a second one never starts while the first still runs. */
  async runOnce(): Promise<DryRunCheckReport | null> {
    if (this.isRunning) return null;
    this.isRunning = true;

    try {
      const report = await this.check.check();
      await this.write(report);
      this.logger.log(
        `Counter-check: runs ${report.runsHit}/${report.runs}, blocks ${report.blocksHit}/${report.blocks}`,
      );
      return report;
    } catch (error) {
      this.logger.warn(`Counter-check failed: ${logError(error)}`);
      return null;
    } finally {
      this.isRunning = false;
    }
  }

  private async write(report: DryRunCheckReport): Promise<void> {
    const folder = this.setup.folder;
    await mkdir(folder, { recursive: true });

    const text = JSON.stringify(report, null, 2);
    const name = `${report.checkedAt.replace(/[:.]/g, "-")}.json`;
    // Written to a temporary name first, so a reader never sees half a file.
    for (const target of [name, LATEST_REPORT]) {
      const temporary = join(folder, `.${target}.tmp`);
      await writeFile(temporary, text, "utf8");
      await rename(temporary, join(folder, target));
    }

    const old = (await readdir(folder))
      .filter((file) => file.endsWith(".json") && file !== LATEST_REPORT)
      .sort()
      .slice(0, -MAX_REPORTS);
    await Promise.all(old.map((file) => rm(join(folder, file), { force: true })));
  }
}
