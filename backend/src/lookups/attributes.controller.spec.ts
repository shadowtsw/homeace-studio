import { Logger } from "@nestjs/common";

import { createDemoHome } from "../demo/demo-home";
import { FakeHa } from "../demo/fake-ha";
import type { HaCallOptions, HaConnectionService } from "../ha/ha-connection.service";
import { AttributesController } from "./attributes.controller";

const ID = "schedule.light_plan";
const WEEK = {
  monday: [{ from: "03:00:00", to: "03:15:00", data: { modus: "nacht" } }],
};

function setup({ call }: { call: (options: HaCallOptions) => Promise<unknown> }) {
  const snapshot = jest.fn(({ payload }: HaCallOptions) => {
    const [entityId = ""] = (payload as { entity_ids: string[] }).entity_ids;
    const known = [ID, "sun.sun"].includes(entityId);
    return Promise.resolve(known ? { a: { [entityId]: { s: "off", a: { elevation: 5 } } } } : {});
  });
  const spy = jest.fn(call);
  const ha = { call: spy, snapshot } as unknown as HaConnectionService;
  return { controller: new AttributesController(ha), call: spy, snapshot };
}

describe("AttributesController", () => {
  it("asks for this entity alone, and for the blocks only of a schedule", async () => {
    const { controller, call, snapshot } = setup({
      call: () => Promise.resolve({ context: {}, response: { [ID]: WEEK } }),
    });

    await expect(controller.attributes("sun.sun")).resolves.toEqual({
      entityId: "sun.sun",
      attributes: [{ name: "elevation", value: 5 }],
    });
    expect(call).not.toHaveBeenCalled();
    expect(snapshot).toHaveBeenCalledWith({
      type: "subscribe_entities",
      payload: { entity_ids: ["sun.sun"] },
    });

    await expect(controller.attributes(ID)).resolves.toEqual({
      entityId: ID,
      attributes: [
        { name: "elevation", value: 5 },
        { name: "modus", value: null },
      ],
    });
    expect(call).toHaveBeenCalledWith({
      type: "call_service",
      payload: {
        domain: "schedule",
        service: "get_schedule",
        target: { entity_id: [ID] },
        return_response: true,
      },
    });
  });

  it("still names what is there now when the blocks cannot be read", async () => {
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const { controller } = setup({ call: () => Promise.reject(new Error("no such action")) });

    await expect(controller.attributes(ID)).resolves.toMatchObject({
      attributes: [{ name: "elevation", value: 5 }],
    });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("answers 404 for an entity HA does not have", async () => {
    const { controller, call } = setup({ call: () => Promise.resolve(null) });

    await expect(controller.attributes("schedule.gone")).rejects.toMatchObject({ status: 404 });
    expect(call).not.toHaveBeenCalled();
  });

  it("works in the demo, where a schedule answers its week like HA", () => {
    const fake = new FakeHa(createDemoHome());
    const created = fake.call({
      type: "schedule/create",
      payload: { name: "Light plan", ...WEEK },
    }) as { id: string };
    const answer = fake.call({
      type: "call_service",
      payload: {
        domain: "schedule",
        service: "get_schedule",
        target: { entity_id: [ID] },
        return_response: true,
      },
    });

    expect(created.id).toBe("light_plan");
    expect(answer).toMatchObject({ response: { [ID]: WEEK } });
  });
});
