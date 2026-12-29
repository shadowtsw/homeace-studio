import { Inject, Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";

import { REQUEST_GUARD } from "../auth/auth.constants";
import { needsNewerHa } from "../core/blueprints/import/haVersion";
import { HA_COMMAND, MIN_HA_VERSION } from "../ha/ha.constants";
import { HaConnectionService } from "../ha/ha-connection.service";
import type { RequestGuard } from "../ha/request-guard";
import type { OutdatedHa } from "./surroundings";

/**
 * Whether HA is too old for HomeAce. Only asked in HomeAce's own container: for the app, HA itself
 * keeps to `homeassistant` in config.yaml and does not install it. HA is asked at start and each
 * time it is back after a restart, as an update of HA is one.
 */
@Injectable()
export class HaVersionService implements OnApplicationBootstrap {
  private readonly logger = new Logger(HaVersionService.name);
  private version: string | null = null;

  constructor(
    @Inject(REQUEST_GUARD) private readonly guard: RequestGuard,
    private readonly ha: HaConnectionService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.guard !== "login") return;

    this.ha.onRestored(() => void this.check());
    void this.check();
  }

  /** Null while HA is new enough, has not answered yet, or names a version nobody can read. */
  outdated(): OutdatedHa | null {
    if (!needsNewerHa({ minVersion: MIN_HA_VERSION, haVersion: this.version })) return null;

    return this.version ? { version: this.version, minVersion: MIN_HA_VERSION } : null;
  }

  private async check(): Promise<void> {
    const before = this.version;
    try {
      const config = await this.ha.call<{ version?: unknown }>({ type: HA_COMMAND.getConfig });
      if (typeof config.version === "string") this.version = config.version;
    } catch {
      // Not reachable: the connection says so itself, and `onRestored` asks again
      return;
    }

    const outdated = this.outdated();
    if (outdated && outdated.version !== before) {
      this.logger.warn(
        `Home Assistant ${outdated.version} is too old: HomeAce Studio needs at least ` +
          `${outdated.minVersion}. Some things will not work until it is updated.`,
      );
    }
  }
}
