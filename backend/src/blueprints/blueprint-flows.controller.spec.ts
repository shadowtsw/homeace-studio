import { BlueprintFlowsController } from "./blueprint-flows.controller";
import type { BlueprintFlowsService } from "./blueprint-flows.service";

function setup() {
  const service = {
    create: jest.fn(),
    running: jest.fn(),
    values: jest.fn(),
    changeValues: jest.fn(),
  };
  const controller = new BlueprintFlowsController(service as unknown as BlueprintFlowsService);
  return { service, controller };
}

describe("BlueprintFlowsController", () => {
  it("creates a flow from the request", async () => {
    const { service, controller } = setup();
    const dto = {
      domain: "automation",
      path: "x/y.yaml",
      name: "Flur",
      values: { light: "light.hall" },
    } as const;
    service.create.mockResolvedValue({ entityId: "automation.flur" });

    await expect(controller.create(dto)).resolves.toEqual({ entityId: "automation.flur" });
    expect(service.create).toHaveBeenCalledWith(dto);
  });

  it("asks which flows are in a run right now", async () => {
    const { service, controller } = setup();
    service.running.mockResolvedValue(["automation.a"]);

    await expect(
      controller.running({ entityIds: ["automation.a", "automation.b"] }),
    ).resolves.toEqual(["automation.a"]);
    expect(service.running).toHaveBeenCalledWith(["automation.a", "automation.b"]);
  });

  it("reads the values of a flow by its entity ID", async () => {
    const { service, controller } = setup();
    service.values.mockResolvedValue({ values: {} });

    await controller.values("automation.flur");

    expect(service.values).toHaveBeenCalledWith("automation.flur");
  });

  describe("changeValues", () => {
    it("names the person HA's ingress headers give", async () => {
      const { service, controller } = setup();
      service.changeValues.mockResolvedValue([]);

      await controller.changeValues(
        "automation.flur",
        { values: { a: 1 } },
        { "x-remote-user-id": "u1", "x-remote-user-name": "anna" },
      );

      expect(service.changeValues).toHaveBeenCalledWith({
        entityId: "automation.flur",
        values: { a: 1 },
        user: { id: "u1", name: "anna" },
      });
    });

    it("works without a person (local, demo)", async () => {
      const { service, controller } = setup();
      service.changeValues.mockResolvedValue([]);

      await controller.changeValues("automation.flur", { values: {} }, {});

      expect(service.changeValues).toHaveBeenCalledWith({
        entityId: "automation.flur",
        values: {},
        user: undefined,
      });
    });
  });
});
