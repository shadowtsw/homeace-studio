import { Test } from "@nestjs/testing";

import { HaConnectionService } from "src/ha/ha-connection.service";
import { SameEntriesService } from "./same-entries.service";

/** The ticked rows of one request: which entity IDs are still the entries the page means? */
describe("SameEntriesService", () => {
  const call = jest.fn();
  let service: SameEntriesService;

  beforeEach(async () => {
    call.mockReset();
    call.mockResolvedValue([
      { entity_id: "light.a", id: "one" },
      { entity_id: "light.b", id: "foreign" },
    ]);
    const module = await Test.createTestingModule({
      providers: [SameEntriesService, { provide: HaConnectionService, useValue: { call } }],
    }).compile();
    service = module.get(SameEntriesService);
  });

  it("keeps the same ones and names those handed on", async () => {
    expect(
      await service.split({ entityIds: ["light.a", "light.b"], registryIds: ["one", "two"] }),
    ).toEqual({ same: ["light.a"], handedOn: new Set(["light.b"]) });
  });

  it("leaves one without an ID, and one HA no longer has, to the action itself", async () => {
    expect(
      await service.split({
        entityIds: ["light.b", "light.gone", "light.a"],
        registryIds: ["", "three"],
      }),
    ).toEqual({ same: ["light.b", "light.gone", "light.a"], handedOn: new Set() });
  });

  it("asks HA nothing when the page sent no IDs", async () => {
    expect(await service.split({ entityIds: ["light.a"] })).toEqual({
      same: ["light.a"],
      handedOn: new Set(),
    });
    expect(call).not.toHaveBeenCalled();
  });

  it("puts the answers back into the order asked for", () => {
    expect(
      service.inOrder({
        entityIds: ["light.b", "light.a"],
        results: [{ entityId: "light.a", isOk: true }],
        handedOn: new Set(["light.b"]),
        refused: (entityId) => ({ entityId, isOk: false }),
      }),
    ).toEqual([
      { entityId: "light.b", isOk: false },
      { entityId: "light.a", isOk: true },
    ]);
  });
});
