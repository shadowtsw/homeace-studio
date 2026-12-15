import { DevicesController } from "./devices.controller";
import type { DeviceOption } from "./home-facts";
import type { HomeFactsService } from "./home-facts.service";

describe("DevicesController", () => {
  it("returns the devices from the home facts", async () => {
    const devices = [{ id: "outlet", name: "Outlet" }] as unknown as DeviceOption[];
    const homeFacts = { devices: jest.fn().mockResolvedValue(devices) };
    const controller = new DevicesController(homeFacts as unknown as HomeFactsService);

    await expect(controller.devices()).resolves.toBe(devices);
    expect(homeFacts.devices).toHaveBeenCalledTimes(1);
  });
});
