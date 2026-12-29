import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { Logger } from "@nestjs/common";

import { MIN_HA_VERSION } from "../ha/ha.constants";
import type { HaConnectionService } from "../ha/ha-connection.service";
import type { RequestGuard } from "../ha/request-guard";
import { HaVersionService } from "./ha-version.service";

/** The app's own rule; not there while the image is built, which holds only the backend. */
const APP_CONFIG = resolve(__dirname, "../../../homeace-studio/config.yaml");

/** Starts HomeAce next to a HA that names this version; an Error is a HA that does not answer. */
async function startNextTo(answer: unknown, guard: RequestGuard = "login") {
  const call = jest.fn<Promise<unknown>, []>();
  const restored: (() => void)[] = [];
  const ha = { call, onRestored: (handler: () => void) => restored.push(handler) };
  const answers = (next: unknown): void => {
    if (next instanceof Error) call.mockRejectedValue(next);
    else call.mockResolvedValue({ version: next });
  };
  answers(answer);
  const service = new HaVersionService(guard, ha as unknown as HaConnectionService);
  service.onApplicationBootstrap();
  await Promise.resolve();
  await Promise.resolve();

  return {
    service,
    call,
    /** HA is back, maybe with another version. */
    restart: async (next: unknown) => {
      answers(next);
      for (const handler of restored) handler();
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

describe("HaVersionService", () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("says in the log and to the UI that HA is too old", async () => {
    const { service } = await startNextTo("2025.7.4");

    expect(service.outdated()).toEqual({ version: "2025.7.4", minVersion: MIN_HA_VERSION });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      "Home Assistant 2025.7.4 is too old: HomeAce Studio needs at least 2025.8.0. " +
        "Some things will not work until it is updated.",
    );
  });

  it.each([MIN_HA_VERSION, "2026.12.3", "2027.1.0b2", "nightly", undefined, 7])(
    "says nothing about %s",
    async (version) => {
      const { service } = await startNextTo(version);

      expect(service.outdated()).toBeNull();
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it("asks again when HA is back: an update clears it, the same version warns once", async () => {
    const { service, restart } = await startNextTo("2025.7.4");
    await restart("2025.7.4");
    expect(warn).toHaveBeenCalledTimes(1);

    await restart("2025.8.0");
    expect(service.outdated()).toBeNull();
  });

  it("learns it later when HA does not answer at start", async () => {
    const { service, restart } = await startNextTo(new Error("not reachable"));
    expect(service.outdated()).toBeNull();

    await restart("2025.1.0");
    expect(service.outdated()).toMatchObject({ version: "2025.1.0" });
  });

  it.each<RequestGuard>(["ingress", "open", "local"])(
    "asks HA nothing behind the guard %s: HA checks the app itself, a demo has no HA",
    async (guard) => {
      const { service, call } = await startNextTo("2025.7.4", guard);

      expect(call).not.toHaveBeenCalled();
      expect(service.outdated()).toBeNull();
    },
  );

  (existsSync(APP_CONFIG) ? it : it.skip)("needs the same version as the app", () => {
    const minimum = /^homeassistant: "(.+)"$/m.exec(readFileSync(APP_CONFIG, "utf8"))?.[1];

    expect(MIN_HA_VERSION).toBe(minimum);
  });
});
