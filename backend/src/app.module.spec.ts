import { Logger, type DynamicModule } from "@nestjs/common";
import { Test } from "@nestjs/testing";

import { McpHttpServer } from "./ai/mcp-http.server";
import { AppModule } from "./app.module";
import { DEMO_ENV } from "./demo/demo.constants";
import { FAKE_HA } from "./ha/ha.constants";

/**
 * `@nestjs/config` is an ES module, which Jest cannot load here, and the app uses only these two
 * names of it. The stand-in reads the environment as it is and no .env file: a local one must never
 * choose a real Home Assistant for this test.
 */
jest.mock("@nestjs/config", () => {
  const { Global, Injectable, Module } =
    jest.requireActual<typeof import("@nestjs/common")>("@nestjs/common");

  @Injectable()
  class ConfigService {
    get(key: string): string | undefined {
      return process.env[key];
    }
  }

  @Global()
  @Module({ providers: [ConfigService], exports: [ConfigService] })
  class ConfigModule {
    static forRoot(): DynamicModule {
      return { module: ConfigModule };
    }
  }

  return { ConfigModule, ConfigService };
});

/**
 * The only test that lets Nest build the whole app. What Nest cannot inject (a constructor parameter
 * typed with `Pick<>` and no `@Inject`, a provider a module does not import or export) is invisible
 * to lint, the type check, every unit test and the build: only the start fails, as a test build of
 * 0.17.3 did.
 */
describe("AppModule", () => {
  const demoBefore = process.env[DEMO_ENV];

  beforeAll(() => {
    // The invented home of the demo: no Home Assistant, nothing written
    process.env[DEMO_ENV] = "true";
    Logger.overrideLogger(false);
  });

  afterAll(() => {
    jest.restoreAllMocks();
    if (demoBefore === undefined) delete process.env[DEMO_ENV];
    else process.env[DEMO_ENV] = demoBefore;
  });

  it("starts with the demo's home: Nest finds every provider and every module starts", async () => {
    // The AI access (MCP) would open its own port on every address of this computer, as the demo
    // does: the start runs up to that call, the port stays closed
    const openMcpPort = jest.spyOn(McpHttpServer.prototype, "start").mockResolvedValue(0);
    const built = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = built.createNestApplication();

    // Before anything starts: the home is the invented one, whatever HA the environment names
    expect(built.get<unknown>(FAKE_HA, { strict: false })).not.toBeNull();

    // Runs every onModuleInit and onApplicationBootstrap, like the real start, without a port
    await expect(app.init()).resolves.toBe(app);
    expect(openMcpPort).toHaveBeenCalledTimes(1);

    await app.close();
  });
});
