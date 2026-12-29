import type { FactoryProvider } from "@nestjs/common";

import { DEMO_ENDPOINT } from "../../demo/demo.constants";
import type { HaEndpoint } from "../../ha/ha-endpoint";
import { requestGuard } from "../../ha/request-guard";
import { ADMIN_ONLY } from "./admin-only.constants";
import { isAdminOnlyOn } from "./admin-only.option";
import { ADMIN_ONLY_PROVIDERS } from "./admin-only.providers";

jest.mock("./admin-only.option", () => ({ isAdminOnlyOn: jest.fn() }));
const readSwitch = jest.mocked(isAdminOnlyOn);

const NOTHING = {
  isAddon: false,
  isDemo: false,
  isIngressOnly: false,
  hasSupervisorToken: false,
  hasLogin: false,
};

function isAdminOnly(start: Partial<typeof NOTHING>): boolean {
  const provider = ADMIN_ONLY_PROVIDERS.find(
    (item): item is FactoryProvider => typeof item === "object" && item.provide === ADMIN_ONLY,
  );
  const options = { ...NOTHING, ...start };
  const endpoint = options.isDemo ? DEMO_ENDPOINT : ({ isAddon: options.isAddon } as HaEndpoint);

  return provider?.useFactory(requestGuard(options), endpoint) as boolean;
}

describe("ADMIN_ONLY", () => {
  beforeEach(() => readSwitch.mockReset().mockReturnValue(true));

  it("is on for the app inside HA", () => {
    expect(isAdminOnly({ isAddon: true, hasSupervisorToken: true })).toBe(true);
  });

  it("is off for the app inside HA when its switch is off", () => {
    readSwitch.mockReturnValue(false);

    expect(isAdminOnly({ isAddon: true, hasSupervisorToken: true })).toBe(false);
  });

  it("changes nothing for the demo app", () => {
    expect(isAdminOnly({ isDemo: true, isIngressOnly: true })).toBe(false);
    expect(isAdminOnly({ isDemo: true, hasSupervisorToken: true })).toBe(false);
  });

  it("changes nothing for the local demo", () => {
    expect(isAdminOnly({ isDemo: true })).toBe(false);
  });

  it("changes nothing for development", () => {
    expect(isAdminOnly({})).toBe(false);
  });

  it("changes nothing for HomeAce's own container", () => {
    expect(isAdminOnly({ hasLogin: true })).toBe(false);
  });

  it("looks for the app's options in the app inside HA only", () => {
    isAdminOnly({ isDemo: true, isIngressOnly: true });
    isAdminOnly({ isDemo: true });
    isAdminOnly({});
    isAdminOnly({ hasLogin: true });
    expect(readSwitch).not.toHaveBeenCalled();

    isAdminOnly({ isAddon: true });
    expect(readSwitch).toHaveBeenCalledTimes(1);
  });
});
