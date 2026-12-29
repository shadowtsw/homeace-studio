import { Logger, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { isEnvFlagOn } from "../common/utils/env-flag";
import { DEMO_ENDPOINT, DEMO_ENV, INGRESS_ONLY_ENV, isDemoMode } from "../demo/demo.constants";
import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { HaBanNotice } from "./ha-ban-notice";
import { HaConnectionService } from "./ha-connection.service";
import { HaRestService } from "./ha-rest.service";
import { resolveHaEndpoint, type HaEndpoint } from "./ha-endpoint";
import { readHaToken } from "./ha-token-file";
import { HaTokenGate } from "./ha-token-gate";
import {
  DEMO_ADDON,
  FAKE_HA,
  HA_ENDPOINT,
  HA_ENV,
  LOCAL_REST_PATH,
  LISTEN_HOST,
  LISTEN_HOST_ENV,
} from "./ha.constants";
import { listenHost } from "./listen-host";
import { isDemoAddon, isSupervisorTokenSet } from "./request-guard";

@Module({
  providers: [
    {
      // The invented home of demo mode (HOMEACE_DEMO=true); null when talking to a real HA.
      provide: FAKE_HA,
      inject: [ConfigService],
      useFactory: (config: ConfigService): FakeHa | null => {
        if (!isDemoMode(config.get<string>(DEMO_ENV))) return null;

        new Logger("HaModule").warn("Demo mode: using an invented home, nothing is saved");

        return new FakeHa(createDemoHome());
      },
    },
    {
      // Resolved once at startup, so a missing configuration fails immediately with a clear message.
      provide: HA_ENDPOINT,
      inject: [ConfigService, FAKE_HA],
      useFactory: (config: ConfigService, fake: FakeHa | null): HaEndpoint =>
        fake
          ? { ...DEMO_ENDPOINT }
          : resolveHaEndpoint({
              haUrl: config.get<string>(HA_ENV.url),
              haToken: readHaToken({
                token: config.get<string>(HA_ENV.token),
                tokenFile: config.get<string>(HA_ENV.tokenFile),
              }),
              supervisorToken: config.get<string>(HA_ENV.supervisorToken),
            }),
    },
    {
      provide: DEMO_ADDON,
      inject: [ConfigService, FAKE_HA],
      useFactory: (config: ConfigService, fake: FakeHa | null): boolean =>
        isDemoAddon({
          isDemo: fake !== null,
          isIngressOnly: isEnvFlagOn(config.get<string>(INGRESS_ONLY_ENV)),
          hasSupervisorToken: isSupervisorTokenSet(config.get<string>(HA_ENV.supervisorToken)),
        }),
    },
    {
      provide: LISTEN_HOST,
      inject: [ConfigService, HA_ENDPOINT, FAKE_HA],
      useFactory: (
        config: ConfigService,
        endpoint: HaEndpoint,
        fake: FakeHa | null,
      ): string | null =>
        listenHost({
          isAddon: endpoint.isAddon,
          isDemo: fake !== null,
          host: config.get<string>(LISTEN_HOST_ENV),
        }),
    },
    {
      // One for both sides: a token HA refused stops the WebSocket and REST alike. Outside HA only,
      // the app inside HA stays exactly as it is (ha-token-gate.ts)
      provide: HaTokenGate,
      inject: [HA_ENDPOINT],
      useFactory: (endpoint: HaEndpoint): HaTokenGate => new HaTokenGate(!endpoint.isAddon),
    },
    {
      // One for everything that asks HA, so its ban of this address is in the log once
      provide: HaBanNotice,
      inject: [HA_ENDPOINT, FAKE_HA],
      useFactory: ({ isAddon, restUrl }: HaEndpoint, fake: FakeHa | null): HaBanNotice =>
        new HaBanNotice(isAddon || fake ? null : restUrl.slice(0, -LOCAL_REST_PATH.length)),
    },
    {
      provide: HaConnectionService,
      inject: [HA_ENDPOINT, FAKE_HA, HaTokenGate, HaBanNotice],
      useFactory: (
        endpoint: HaEndpoint,
        fake: FakeHa | null,
        gate: HaTokenGate,
        banNotice: HaBanNotice,
      ): HaConnectionService =>
        fake
          ? new DemoHaConnectionService(fake)
          : new HaConnectionService(endpoint, gate, banNotice),
    },
    {
      provide: HaRestService,
      inject: [HA_ENDPOINT, FAKE_HA, HaTokenGate, HaBanNotice],
      useFactory: (
        endpoint: HaEndpoint,
        fake: FakeHa | null,
        gate: HaTokenGate,
        banNotice: HaBanNotice,
      ): HaRestService =>
        fake ? new DemoHaRestService(fake) : new HaRestService(endpoint, gate, banNotice),
    },
  ],
  exports: [
    HaConnectionService,
    HaRestService,
    HaTokenGate,
    HaBanNotice,
    FAKE_HA,
    HA_ENDPOINT,
    LISTEN_HOST,
    DEMO_ADDON,
  ],
})
export class HaModule {}
