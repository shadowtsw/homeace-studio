import type { FactoryProvider } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";

import type { HaEndpoint } from "../ha/ha-endpoint";
import type { RequestGuard } from "../ha/request-guard";
import type { AuthConfig } from "./auth-config";
import { NO_LOGIN_UNSAFE, REQUEST_GUARD } from "./auth.constants";
import { REQUEST_GUARD_PROVIDERS } from "./request-guard.providers";

// `@nestjs/config` is an ES module Jest cannot load here; the providers only name its class
jest.mock("@nestjs/config", () => ({ ConfigService: class ConfigService {} }));

type Env = Record<string, string>;

function factoryOf(token: symbol): FactoryProvider["useFactory"] {
  const provider = REQUEST_GUARD_PROVIDERS.find(
    (item): item is FactoryProvider => typeof item === "object" && item.provide === token,
  );
  if (!provider) throw new Error(`no provider for ${String(token)}`);

  return provider.useFactory;
}

function configOf(env: Env): ConfigService {
  return { get: (name: string) => env[name] } as unknown as ConfigService;
}

const OUTSIDE: HaEndpoint = { isAddon: false } as HaEndpoint;
const LOGIN = { clientId: "http://homeace.lan:8099/" } as AuthConfig;

function guardOf(env: Env, authConfig: AuthConfig | null = null): RequestGuard {
  return factoryOf(REQUEST_GUARD)(configOf(env), OUTSIDE, authConfig) as RequestGuard;
}

function noLoginUnsafe(env: Env, listenHost: string | null = null): boolean {
  return factoryOf(NO_LOGIN_UNSAFE)(configOf(env), guardOf(env), listenHost) as boolean;
}

describe("REQUEST_GUARD_PROVIDERS", () => {
  it("works out the guard like the start always did", () => {
    expect(guardOf({})).toBe("local");
    expect(guardOf({}, LOGIN)).toBe("login");
    expect(guardOf({ HOMEACE_DEMO: "true" })).toBe("open");
    expect(guardOf({ SUPERVISOR_TOKEN: "abc" }, LOGIN)).toBe("ingress");
  });

  it("says yes only when HOMEACE_NO_LOGIN_UNSAFE opened it without a login", () => {
    expect(noLoginUnsafe({ HOMEACE_NO_LOGIN_UNSAFE: "true" })).toBe(true);
    expect(noLoginUnsafe({})).toBe(false);
    // Listening on this computer only needs no word, so there is nothing to show
    expect(noLoginUnsafe({ HOMEACE_NO_LOGIN_UNSAFE: "true" }, "127.0.0.1")).toBe(false);
    // Inside HA and in the demo the switch does nothing
    expect(noLoginUnsafe({ HOMEACE_NO_LOGIN_UNSAFE: "true", SUPERVISOR_TOKEN: "abc" })).toBe(false);
    expect(noLoginUnsafe({ HOMEACE_NO_LOGIN_UNSAFE: "true", HOMEACE_DEMO: "true" })).toBe(false);
  });

  it("does not take the old name, which was never published", () => {
    expect(noLoginUnsafe({ HOMEACE_LOCAL_ONLY: "true" })).toBe(false);
  });
});
