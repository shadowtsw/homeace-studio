import { dirname, resolve } from "node:path";

import { Inject, Injectable } from "@nestjs/common";

import type { AuthConfig } from "../auth/auth-config";
import { AUTH_CONFIG, NO_LOGIN_UNSAFE, REQUEST_GUARD } from "../auth/auth.constants";
import { DEMO_ADDON } from "../ha/ha.constants";
import type { RequestGuard } from "../ha/request-guard";
import { OVERLAY_FILE_PATH } from "../overlay/overlay.constants";
import { HaVersionService } from "./ha-version.service";
import { PLACE, placeOf, type ContainerFacts, type Surroundings } from "./surroundings";

/** Says once, for the whole UI, where HomeAce runs and what is there (`GET /api/preferences`). */
@Injectable()
export class SurroundingsService {
  constructor(
    @Inject(REQUEST_GUARD) private readonly guard: RequestGuard,
    @Inject(DEMO_ADDON) private readonly isDemoAddon: boolean,
    @Inject(NO_LOGIN_UNSAFE) private readonly isNoLoginUnsafe: boolean,
    @Inject(AUTH_CONFIG) private readonly authConfig: AuthConfig | null,
    @Inject(OVERLAY_FILE_PATH) private readonly overlayFile: string,
    private readonly haVersion: HaVersionService,
  ) {}

  read(): Surroundings {
    const place = placeOf({ guard: this.guard, isDemoAddon: this.isDemoAddon });

    return {
      place,
      noLoginUnsafe: this.isNoLoginUnsafe,
      container: place === PLACE.container ? this.containerFacts() : null,
    };
  }

  private containerFacts(): ContainerFacts | null {
    if (!this.authConfig) return null;

    // Versions, themes and the rest lie next to the overlay file
    return {
      haUrl: this.authConfig.haPublicUrl,
      dataFolder: dirname(resolve(this.overlayFile)),
      outdatedHa: this.haVersion.outdated(),
    };
  }
}
