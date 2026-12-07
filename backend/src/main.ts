import { Logger, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { json } from "express";

import { API_PREFIX, APP_ENV, DEFAULT_PORT } from "./app.constants";
import { AppModule } from "./app.module";
import { BLUEPRINT_BODY_LIMIT, BLUEPRINTS_ROUTE } from "./blueprints/blueprints.constants";
import { VALIDATION_PIPE_OPTIONS } from "./common/pipes/validation-pipe.options";
import { DEMO_DELAY_ENV, demoDelayMs } from "./demo/demo-delay";
import { DEMO_ENV, isDemoMode } from "./demo/demo.constants";
import { HA_ENDPOINT, LISTEN_HOST } from "./ha/ha.constants";
import type { HaEndpoint } from "./ha/ha-endpoint";
import { createIngressOnly } from "./ha/ingress-only";
import { localOnly } from "./ha/local-only";

async function bootstrap(): Promise<void> {
  // Body parsers come below, after the guard: only the blueprint routes take large bodies
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  const config = app.get(ConfigService);
  const staticDir = config.get<string>(APP_ENV.staticDir)?.trim();

  // First of all, so it stands before the UI's files and the API. The demo's home is invented, it
  // needs no guard.
  if (app.get<HaEndpoint>(HA_ENDPOINT).isAddon) {
    app.use(createIngressOnly());
  } else if (!isDemoMode(config.get<string>(DEMO_ENV))) {
    app.use(localOnly);
  }

  // A blueprint text may have 1 MB (more as JSON); everything else keeps Express's 100 KB
  app.use(`/${API_PREFIX}/${BLUEPRINTS_ROUTE}`, json({ limit: BLUEPRINT_BODY_LIMIT }));
  app.useBodyParser("json");
  app.useBodyParser("urlencoded", { extended: true });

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
