import { Inject, Injectable } from "@nestjs/common";

import type { AuthConfig } from "../auth/auth-config";
import { AUTH_CONFIG, NO_LOGIN_UNSAFE, REQUEST_GUARD } from "../auth/auth.constants";
import { DEMO_ADDON } from "../ha/ha.constants";
import type { RequestGuard } from "../ha/request-guard";
import { PLACE, placeOf, type ContainerFacts, type Surroundings } from "./surroundings";

/** Says once, for the whole UI, where HomeAce runs and what is there (`GET /api/preferences`). */
@Injectable()
export class SurroundingsService {
  constructor(
    @Inject(REQUEST_GUARD) private readonly guard: RequestGuard,
    @Inject(DEMO_ADDON) private readonly isDemoAddon: boolean,
    @Inject(NO_LOGIN_UNSAFE) private readonly isNoLoginUnsafe: boolean,
    @Inject(AUTH_CONFIG) private readonly authConfig: AuthConfig | null,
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
    return this.authConfig && { haUrl: this.authConfig.haPublicUrl };
  }
}
