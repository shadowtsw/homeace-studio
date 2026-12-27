import type { Logger } from "@nestjs/common";

import { HA_TOKEN_RETRY_MS, HaTokenGate, HaTokenRejectedError } from "./ha-token-gate";

describe("HaTokenGate", () => {
  function setUp(isActive: boolean) {
    let now = 1_000_000;
    const error = jest.fn<void, [string]>();
    const gate = new HaTokenGate(isActive, { error } as unknown as Logger, () => now);

    return { gate, error, advance: (ms: number) => (now += ms) };
  }

  it("is open until HA refuses the token", () => {
    const { gate } = setUp(true);

    expect(() => gate.assertOpen()).not.toThrow();
    expect(gate.waitMs()).toBe(0);
  });

  it("stays closed for the whole wait after a refusal, then opens again", () => {
    const { gate, advance } = setUp(true);

    gate.refused("Invalid access token");
    expect(() => gate.assertOpen()).toThrow(HaTokenRejectedError);
    expect(gate.waitMs()).toBe(HA_TOKEN_RETRY_MS);

    advance(HA_TOKEN_RETRY_MS - 1);
    expect(() => gate.assertOpen()).toThrow(HaTokenRejectedError);

    advance(1);
    expect(() => gate.assertOpen()).not.toThrow();
  });

  it("says in the log why, how long and how to try at once, without the token", () => {
    const { gate, error } = setUp(true);

    gate.refused("Invalid access token");

    expect(error).toHaveBeenCalledTimes(1);
    const line = String(error.mock.calls[0][0]);
    expect(line).toContain('refused HA_TOKEN ("Invalid access token")');
    expect(line).toContain("5 minutes");
    expect(line).toContain("restart HomeAce");
  });

  it("does nothing when inactive (the app inside HA stays as it is)", () => {
    const { gate, error } = setUp(false);

    gate.refused("Invalid access token");

    expect(() => gate.assertOpen()).not.toThrow();
    expect(error).not.toHaveBeenCalled();
  });

  it("names the seconds left in its error", () => {
    expect(new HaTokenRejectedError(90_500).message).toContain("91 s");
  });
});
