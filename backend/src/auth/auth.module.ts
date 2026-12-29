import { Logger, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { HaBanNotice } from "../ha/ha-ban-notice";
import type { HaEndpoint } from "../ha/ha-endpoint";
import { HaTokenGate } from "../ha/ha-token-gate";
import { HA_ENDPOINT } from "../ha/ha.constants";
import { HaModule } from "../ha/ha.module";
import { ScenesModule } from "../scenes/scenes.module";
import { AdminCheckService } from "./admin-only/admin-check.service";
import { ADMIN_ONLY } from "./admin-only/admin-only.constants";
import { ADMIN_ONLY_PROVIDERS } from "./admin-only/admin-only.providers";
import { authConfigFromEnv, type AuthConfig } from "./auth-config";
import { AuthController } from "./auth.controller";
import {
  AUTH_CLOCK,
  AUTH_CONFIG,
  HA_LOGIN_REPOSITORY,
  NO_LOGIN_UNSAFE,
  REQUEST_GUARD,
} from "./auth.constants";
import { AuthService, type AuthClock } from "./auth.service";
import { HaLoginUnreachableError, type HaLoginRepository } from "./repositories/login.repository";
import { HttpHaLoginRepository } from "./repositories/ha-login.repository";
import { REQUEST_GUARD_PROVIDERS } from "./request-guard.providers";

/** Stands in while the login is off; never asked then, since every route answers 404. */
const NO_LOGIN: HaLoginRepository = {
  exchangeCode: () => Promise.reject(new HaLoginUnreachableError("login is off")),
  refreshAccess: () => Promise.reject(new HaLoginUnreachableError("login is off")),
  currentUser: () => Promise.reject(new HaLoginUnreachableError("login is off")),
  revoke: () => Promise.resolve(),
  clearFailedLogins: () => Promise.resolve(),
};

@Module({
  // Logging out puts back what a scene trial of this login switched
  imports: [HaModule, ScenesModule],
  controllers: [AuthController],
  providers: [
    {
      // Checked once at start: a wrong address stops the start with a clear message. Inside HA
      // (Supervisor token) and in the demo there is no login, whatever HOMEACE_URL says.
      provide: AUTH_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService): AuthConfig | null => {
        const authConfig = authConfigFromEnv((name) => config.get<string>(name));
        if (authConfig) {
          new Logger("AuthModule").log(`Login with Home Assistant for ${authConfig.clientId}`);
        }

        return authConfig;
      },
    },
    {
      provide: HA_LOGIN_REPOSITORY,
      inject: [AUTH_CONFIG, HA_ENDPOINT, HaTokenGate, HaBanNotice],
      useFactory: (
        config: AuthConfig | null,
        { token }: HaEndpoint,
        tokenGate: HaTokenGate,
        banNotice: HaBanNotice,
      ): HaLoginRepository =>
        config
          ? new HttpHaLoginRepository({ config, ownToken: token, tokenGate, banNotice })
          : NO_LOGIN,
    },
    { provide: AUTH_CLOCK, useValue: { now: () => Date.now() } satisfies AuthClock },
    ...REQUEST_GUARD_PROVIDERS,
    ...ADMIN_ONLY_PROVIDERS,
    AuthService,
  ],
  exports: [
    AuthService,
    AUTH_CONFIG,
    REQUEST_GUARD,
    NO_LOGIN_UNSAFE,
    ADMIN_ONLY,
    AdminCheckService,
  ],
})
export class AuthModule {}
