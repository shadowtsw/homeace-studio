import type { Provider } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { isEnvFlagOn } from "../common/utils/env-flag";
import { DEMO_ENV, INGRESS_ONLY_ENV, isDemoMode } from "../demo/demo.constants";
import type { HaEndpoint } from "../ha/ha-endpoint";
import { HA_ENDPOINT, HA_ENV, LISTEN_HOST } from "../ha/ha.constants";
import { NO_LOGIN_UNSAFE_ENV, openWithoutLogin } from "../ha/open-without-login";
import { isSupervisorTokenSet, requestGuard, type RequestGuard } from "../ha/request-guard";
import type { AuthConfig } from "./auth-config";
import { AUTH_CONFIG, NO_LOGIN_UNSAFE, REQUEST_GUARD } from "./auth.constants";

/**
 * Who may reach HomeAce, worked out once at start: `main.ts` puts the guard in front, and the UI
 * learns from `GET /api/preferences` whether it runs open on HOMEACE_NO_LOGIN_UNSAFE (a strip).
 */
export const REQUEST_GUARD_PROVIDERS: Provider[] = [
  {
    provide: REQUEST_GUARD,
    inject: [ConfigService, HA_ENDPOINT, AUTH_CONFIG],
    useFactory: (
      config: ConfigService,
      endpoint: HaEndpoint,
      authConfig: AuthConfig | null,
    ): RequestGuard =>
      requestGuard({
        isAddon: endpoint.isAddon,
        isDemo: isDemoMode(config.get<string>(DEMO_ENV)),
        isIngressOnly: isEnvFlagOn(config.get<string>(INGRESS_ONLY_ENV)),
        hasSupervisorToken: isSupervisorTokenSet(config.get<string>(HA_ENV.supervisorToken)),
        hasLogin: authConfig !== null,
      }),
  },
  {
    // Never throws: whether the start is refused, main.ts decides with the same check
    provide: NO_LOGIN_UNSAFE,
    inject: [ConfigService, REQUEST_GUARD, LISTEN_HOST],
    useFactory: (config: ConfigService, guard: RequestGuard, listenHost: string | null): boolean =>
      openWithoutLogin({
        guard,
        listenHost,
        isNoLoginConfirmed: isEnvFlagOn(config.get<string>(NO_LOGIN_UNSAFE_ENV)),
      }) === "confirmed",
  },
];
