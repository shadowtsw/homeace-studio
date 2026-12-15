import type { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import { HomeFactsService } from "./home-facts.service";

const ANSWERS: Record<string, unknown> = {
  [HA_COMMAND.getStates]: [{ entity_id: "light.kitchen", state: "on", attributes: {} }],
  [HA_COMMAND.entityRegistryList]: [],
  [HA_COMMAND.deviceRegistryList]: [],
  [HA_COMMAND.areaRegistryList]: [],
  [HA_COMMAND.configEntriesGet]: [],
};

function setup() {
  const call = jest.fn(({ type }: { type: string }) => Promise.resolve(ANSWERS[type]));
  const service = new HomeFactsService({ call } as unknown as HaConnectionService);
  return { call, service };
}

describe("HomeFactsService", () => {
  it("reads the five lists of HA once for the facts", async () => {
    const { call, service } = setup();

    await service.facts();

    expect(call.mock.calls.map(([options]) => options.type).toSorted()).toEqual(
      Object.keys(ANSWERS).toSorted(),
    );
  });

  it("gives the facts and the devices from the same kind of read", async () => {
    const { service } = setup();

    await expect(service.facts()).resolves.toBeDefined();
    await expect(service.devices()).resolves.toEqual([]);
  });

  it("passes on a failed read instead of answering with half a home", async () => {
    const call = jest.fn().mockRejectedValue(new Error("HA is down"));
    const service = new HomeFactsService({ call } as unknown as HaConnectionService);

    await expect(service.facts()).rejects.toThrow("HA is down");
    await expect(service.devices()).rejects.toThrow("HA is down");
  });
});
