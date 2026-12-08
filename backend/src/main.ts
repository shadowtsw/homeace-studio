import { Logger, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";

import { API_PREFIX, APP_ENV, DEFAULT_PORT } from "./app.constants";
import { AppModule } from "./app.module";
import { VALIDATION_PIPE_OPTIONS } from "./common/pipes/validation-pipe.options";
import { DEMO_DELAY_ENV, demoDelayMs } from "./demo/demo-delay";
import { isEnvFlagOn } from "./common/utils/env-flag";
import { DEMO_ENV, INGRESS_ONLY_ENV, isDemoMode } from "./demo/demo.constants";
import { HA_ENDPOINT, LISTEN_HOST } from "./ha/ha.constants";
import type { HaEndpoint } from "./ha/ha-endpoint";
import { createIngressOnly } from "./ha/ingress-only";
import { localOnly } from "./ha/local-only";
import { REQUEST_GUARD_LOG, requestGuard } from "./ha/request-guard";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);
  const staticDir = config.get<string>(APP_ENV.staticDir)?.trim();

  // First of all, so it stands before the UI's files and the API (ha/request-guard.ts)
  const guard = requestGuard({
    isAddon: app.get<HaEndpoint>(HA_ENDPOINT).isAddon,
    isDemo: isDemoMode(config.get<string>(DEMO_ENV)),
    isIngressOnly: isEnvFlagOn(config.get<string>(INGRESS_ONLY_ENV)),
  });
  if (guard === "ingress") {
    app.use(createIngressOnly());
  } else if (guard === "local") {
    app.use(localOnly);
  }
  new Logger("Bootstrap").log(REQUEST_GUARD_LOG[guard]);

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

void bootstrap();
