import { Logger, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { authConfigFromEnv, type AuthConfig } from "./auth-config";
import { AuthController } from "./auth.controller";
import { AUTH_CLOCK, AUTH_CONFIG, HA_LOGIN_REPOSITORY } from "./auth.constants";
import { AuthService, type AuthClock } from "./auth.service";
import {
  HaLoginUnreachableError,
  type HaLoginRepository,
} from "./repositories/ha-login.repository";
import { HttpHaLoginRepository } from "./repositories/http-ha-login.repository";

/** Stands in while the login is off; never asked then, since every route answers 404. */
const NO_LOGIN: HaLoginRepository = {
  exchangeCode: () => Promise.reject(new HaLoginUnreachableError("login is off")),
  refreshAccess: () => Promise.reject(new HaLoginUnreachableError("login is off")),
  currentUser: () => Promise.reject(new HaLoginUnreachableError("login is off")),
  revoke: () => Promise.resolve(),
};

@Module({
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
      inject: [AUTH_CONFIG],
      useFactory: (config: AuthConfig | null): HaLoginRepository =>
        config ? new HttpHaLoginRepository(config) : NO_LOGIN,
    },
    { provide: AUTH_CLOCK, useValue: { now: () => Date.now() } satisfies AuthClock },
    AuthService,
  ],
  exports: [AuthService, AUTH_CONFIG],
})
export class AuthModule {}
