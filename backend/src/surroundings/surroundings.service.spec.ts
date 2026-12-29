import { resolve } from "node:path";

import type { AuthConfig } from "../auth/auth-config";
import type { RequestGuard } from "../ha/request-guard";
import type { HaVersionService } from "./ha-version.service";
import { SurroundingsService } from "./surroundings.service";

const LOGIN: AuthConfig = {
  clientId: "http://nas:8099/",
  redirectUri: "http://nas:8099/api/auth/callback",
  haPublicUrl: "http://nas:8123",
  haUrl: "http://homeassistant:8123",
  isSecure: false,
};

const TOO_OLD = { version: "2025.7.4", minVersion: "2025.8.0" };

type Setup = { guard: RequestGuard; isDemoAddon?: boolean; isNoLoginUnsafe?: boolean };

function readAt({ guard, isDemoAddon = false, isNoLoginUnsafe = false }: Setup) {
  const config = guard === "login" ? LOGIN : null;

  return new SurroundingsService(
    guard,
    isDemoAddon,
    isNoLoginUnsafe,
    config,
    "/config/overlay.json",
    { outdated: () => TOO_OLD } as unknown as HaVersionService,
  ).read();
}

describe("SurroundingsService", () => {
  it.each<{ name: string; setup: Setup; place: string }>([
    { name: "the app inside HA", setup: { guard: "ingress" }, place: "app" },
    { name: "the demo app", setup: { guard: "ingress", isDemoAddon: true }, place: "demoApp" },
    { name: "the demo outside HA", setup: { guard: "open" }, place: "demo" },
    { name: "a local run", setup: { guard: "local" }, place: "local" },
  ])("names $name and knows nothing about a container there", ({ setup, place }) => {
    expect(readAt(setup)).toEqual({ place, noLoginUnsafe: false, container: null });
  });

  it("gives the own container HA's address for the browser, never the server's own one", () => {
    const answer = readAt({ guard: "login" });

    expect(answer).toMatchObject({ place: "container", container: { haUrl: "http://nas:8123" } });
    expect(JSON.stringify(answer)).not.toContain("homeassistant");
  });

  it("names the folder the container's owner has to back up, and a HA that is too old", () => {
    expect(readAt({ guard: "login" }).container).toMatchObject({
      dataFolder: resolve("/config"),
      outdatedHa: TOO_OLD,
    });
  });

  it("says yes or no when started open without a login (HOMEACE_NO_LOGIN_UNSAFE), nothing more", () => {
    expect(readAt({ guard: "local", isNoLoginUnsafe: true })).toEqual({
      place: "local",
      noLoginUnsafe: true,
      container: null,
    });
  });
});
