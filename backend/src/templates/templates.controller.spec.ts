import { TemplatesController } from "./templates.controller";
import type { TemplatesService } from "./templates.service";

describe("TemplatesController", () => {
  function setup() {
    const reply = { isOk: true, result: "21" };
    const service = { render: jest.fn().mockResolvedValue(reply) };
    const controller = new TemplatesController(service as unknown as TemplatesService);
    return { reply, service, controller };
  }

  it("renders the template for the person HA's ingress headers name", async () => {
    const { reply, service, controller } = setup();

    const answer = await controller.render(
      { "x-remote-user-id": "u1", "x-remote-user-name": "anna" },
      { template: "{{ 1 + 1 }}" },
    );

    expect(answer).toBe(reply);
    expect(service.render).toHaveBeenCalledWith({
      user: { id: "u1", name: "anna" },
      template: "{{ 1 + 1 }}",
    });
  });

  it("renders for nobody in particular without ingress headers (local, demo)", async () => {
    const { service, controller } = setup();

    await controller.render({}, { template: "{{ 1 }}" });

    expect(service.render).toHaveBeenCalledWith({ user: null, template: "{{ 1 }}" });
  });
});
