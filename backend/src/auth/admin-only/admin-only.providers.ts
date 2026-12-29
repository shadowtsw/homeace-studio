import type { Provider } from "@nestjs/common";

import type { HaEndpoint } from "../../ha/ha-endpoint";
import { HA_ENDPOINT } from "../../ha/ha.constants";
import type { RequestGuard } from "../../ha/request-guard";
import { REQUEST_GUARD } from "../auth.constants";
import { AdminCheckService } from "./admin-check.service";
import { ADMIN_CLOCK, ADMIN_ONLY, type AdminClock } from "./admin-only.constants";
import { isAdminOnlyOn } from "./admin-only.option";

/**
 * Whether HomeAce opens for administrators only. Only the real app inside HA: the demo app and the
 * local demo have an invented home, development answers this computer only, and HomeAce's own
 * container has its login, which lets in administrators only as well. The option of the app's
 * configuration is read only there (admin-only.option.ts).
 */
export const ADMIN_ONLY_PROVIDERS: Provider[] = [
  {
    provide: ADMIN_ONLY,
    inject: [REQUEST_GUARD, HA_ENDPOINT],
    useFactory: (guard: RequestGuard, endpoint: HaEndpoint): boolean =>
      guard === "ingress" && endpoint.isAddon && isAdminOnlyOn(),
  },
  { provide: ADMIN_CLOCK, useValue: { now: () => performance.now() } satisfies AdminClock },
  AdminCheckService,
];
