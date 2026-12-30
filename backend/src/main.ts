import { Logger, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { json } from "express";
import { dirname } from "node:path";
import { getHeapStatistics } from "node:v8";

import { API_BODY_LIMIT, API_PREFIX, APP_ENV, DEFAULT_PORT } from "./app.constants";
import { AppModule } from "./app.module";
import { createAdminOnly } from "./auth/admin-only/admin-only";
import { AdminCheckService } from "./auth/admin-only/admin-check.service";
import { ADMIN_ONLY } from "./auth/admin-only/admin-only.constants";
import type { AuthConfig } from "./auth/auth-config";
import { AUTH_CONFIG, NO_LOGIN_UNSAFE, REQUEST_GUARD } from "./auth/auth.constants";
import { AuthService } from "./auth/auth.service";
import { createOwnAddressGuard } from "./auth/own-address-guard";
import { plainHttpWarning } from "./auth/plain-http-warning";
import { securityHeaders } from "./auth/security-headers";
import { createSessionGuard } from "./auth/session-guard";
import { refuseBodyOverShape } from "./blueprints/blueprint-body-shape";
import { BLUEPRINT_BODY_LIMIT, BLUEPRINTS_ROUTE } from "./blueprints/blueprints.constants";
import { VALIDATION_PIPE_OPTIONS } from "./common/pipes/validation-pipe.options";
import { endStart } from "./common/start-problem";
import { DEMO_DELAY_ENV, demoDelayMs } from "./demo/demo-delay";
import { demoStartLog } from "./demo/demo-start-log";
import { isEnvFlagOn } from "./common/utils/env-flag";
import { DEMO_ENV, isDemoMode } from "./demo/demo.constants";
import { HA_ENV, LISTEN_HOST } from "./ha/ha.constants";
import { createIngressOnly } from "./ha/ingress-only";
import { localOnly } from "./ha/local-only";
import {
  checkOpenWithoutLogin,
  NO_LOGIN_UNSAFE_ENV,
  OPEN_WITHOUT_LOGIN_TEXT,
} from "./ha/open-without-login";
import { isSupervisorTokenSet, REQUEST_GUARD_LOG, type RequestGuard } from "./ha/request-guard";
import { checkDataFolder, notMountedWarning } from "./overlay/data-folder-check";
import { checkDataFormat, newerDataWarning } from "./overlay/data-format-check";
import { OVERLAY_FILE_PATH } from "./overlay/overlay.constants";

async function bootstrap(): Promise<void> {
  // Body parsers come below, after the guard, with their limits set here and not left to Express:
  // only the blueprint routes take large bodies
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  const config = app.get(ConfigService);
  const staticDir = config.get<string>(APP_ENV.staticDir)?.trim();

  // First of all, so it stands before the UI's files and the API (ha/request-guard.ts)
  const isDemo = isDemoMode(config.get<string>(DEMO_ENV));
  const hasSupervisorToken = isSupervisorTokenSet(config.get<string>(HA_ENV.supervisorToken));
  const authConfig = app.get<AuthConfig | null>(AUTH_CONFIG);
  const guard = app.get<RequestGuard>(REQUEST_GUARD);
  // Never open to the network without a login (protection a); throws before anything listens
  checkOpenWithoutLogin({
    guard,
    listenHost: app.get<string | null>(LISTEN_HOST),
    isNoLoginConfirmed: isEnvFlagOn(config.get<string>(NO_LOGIN_UNSAFE_ENV)),
  });
  // The same answer, worked out once for the UI's strip (auth/request-guard.providers.ts)
  if (app.get<boolean>(NO_LOGIN_UNSAFE)) {
    new Logger("Bootstrap").warn(OPEN_WITHOUT_LOGIN_TEXT.confirmed);
  }

  const overlayFile = app.get<string>(OVERLAY_FILE_PATH);
  if (guard === "ingress") {
    const formatWarning = isDemo ? null : newerDataWarning(overlayFile);
    if (formatWarning) new Logger("Bootstrap").warn(formatWarning);
    app.use(createIngressOnly());
    if (app.get<boolean>(ADMIN_ONLY)) app.use(createAdminOnly(app.get(AdminCheckService)));
  } else if (guard === "login" && authConfig) {
    // Only here: inside HA the Supervisor hands the folder over
    checkDataFolder({ overlayFile });
    checkDataFormat(overlayFile);
    const volumeWarning = notMountedWarning({ folder: dirname(overlayFile) });
    if (volumeWarning) new Logger("Bootstrap").warn(volumeWarning);
    // Own address first (protections c, d), then the browser rules (e), then the session
    app.use(createOwnAddressGuard(authConfig.clientId));
    app.use(securityHeaders);
    app.use(createSessionGuard({ auth: app.get(AuthService), config: authConfig }));
    const httpWarning = plainHttpWarning(authConfig.clientId);
    if (httpWarning) new Logger("Bootstrap").warn(httpWarning);
  } else if (guard === "local") {
    app.use(localOnly);
  }
  // Open is meant for the demo outside HA only; said loudly, in case it ever starts like this in HA
  if (guard === "open") {
    new Logger("Bootstrap").warn(REQUEST_GUARD_LOG[guard]);
  } else {
    new Logger("Bootstrap").log(REQUEST_GUARD_LOG[guard]);
  }
  // Shows in the demo app's log that its heap limit and the Supervisor's token arrived
  if (isDemo) {
    const heapLimitBytes = getHeapStatistics().heap_size_limit;
    new Logger("Bootstrap").log(demoStartLog({ heapLimitBytes, hasSupervisorToken }));
  }

  // A blueprint text may have 1 MB (more as JSON); everything else gets API_BODY_LIMIT. Its shape is
  // counted before parsing: many keys would stall the ValidationPipe (BLUEPRINT_BODY_SHAPE)
  app.use(
    `/${API_PREFIX}/${BLUEPRINTS_ROUTE}`,
    json({ limit: BLUEPRINT_BODY_LIMIT, verify: refuseBodyOverShape }),
  );
  app.useBodyParser("json", { limit: API_BODY_LIMIT });
  app.useBodyParser("urlencoded", { extended: true, limit: API_BODY_LIMIT });

  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(new ValidationPipe(VALIDATION_PIPE_OPTIONS));

  // Demo only: every API answer waits, so the loading indicators can be checked (docs/recipes.md)
  const delayMs = demoDelayMs({
    demo: config.get<string>(DEMO_ENV),
    delay: config.get<string>(DEMO_DELAY_ENV),
  });
  if (delayMs > 0) {
    app.use(`/${API_PREFIX}`, (_request: unknown, _response: unknown, next: () => void) => {
      setTimeout(next, delayMs);
    });
    new Logger("Bootstrap").warn(`Demo: every API answer waits ${delayMs} ms`);
  }

  // In the add-on one container serves both: the UI from / and the API from /api.
  // The frontend uses hash routes, so no fallback to index.html is needed.
  if (staticDir) {
    app.useStaticAssets(staticDir);
    new Logger("Bootstrap").log(`Serving the UI from ${staticDir}`);
  }

  const port = config.get<number>(APP_ENV.port) ?? DEFAULT_PORT;
  const host = app.get<string | null>(LISTEN_HOST);

  if (host === null) {
    await app.listen(port);
  } else {
    await app.listen(port, host);
  }
}

bootstrap().catch(endStart);
