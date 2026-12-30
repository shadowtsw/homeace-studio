import type { Logger } from "@nestjs/common";

import { HaTokenGate, HaTokenRejectedError } from "./ha-token-gate";

describe("HaTokenGate", () => {
  function setUp(isActive: boolean) {
    const error = jest.fn<void, [string]>();
    const gate = new HaTokenGate(isActive, { error } as unknown as Logger);

    return { gate, error };
  }

  it("is open until HA refuses the token", () => {
    const { gate } = setUp(true);

    expect(() => gate.assertOpen()).not.toThrow();
    expect(gate.isClosed).toBe(false);
  });

  it("stays closed after a refusal", async () => {
    const { gate } = setUp(true);
    const request = jest.fn(() => Promise.resolve("answer"));

    gate.refused("Invalid access token");

    expect(gate.isClosed).toBe(true);
    expect(() => gate.assertOpen()).toThrow(HaTokenRejectedError);
    await expect(gate.ask(request)).rejects.toThrow(HaTokenRejectedError);
    expect(request).not.toHaveBeenCalled();
  });

  it("says once in the log why and what to do, without the token", () => {
    const { gate, error } = setUp(true);

    gate.refused("Invalid access token");
    gate.refused("HTTP 401");

    expect(error).toHaveBeenCalledTimes(1);
    const line = String(error.mock.calls[0][0]);
    expect(line).toContain('refused HA_TOKEN ("Invalid access token")');
    expect(line).toContain("then restart HomeAce");
  });

  it("calls who listens once, when the gate is closed already", () => {
    const { gate } = setUp(true);
    const wasClosed: boolean[] = [];
    gate.onRefused(() => wasClosed.push(gate.isClosed));

    gate.refused("Invalid access token");
    gate.refused("HTTP 401");

    expect(wasClosed).toEqual([true]);
  });

  it("goes on with the next request when one before HA took the token fails", async () => {
    const { gate } = setUp(true);

    const failed = gate.ask(() => Promise.reject(new Error("HA is away")));
    const next = gate.ask(() => Promise.resolve("answer"));

    await expect(failed).rejects.toThrow("HA is away");
    await expect(next).resolves.toBe("answer");
  });

  it("does nothing when inactive (the app inside HA stays as it is)", () => {
    const { gate, error } = setUp(false);

    gate.refused("Invalid access token");

    expect(() => gate.assertOpen()).not.toThrow();
    expect(error).not.toHaveBeenCalled();
  });
});
