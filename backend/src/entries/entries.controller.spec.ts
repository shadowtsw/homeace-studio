import { EntriesController } from "./entries.controller";
import type { EntriesService } from "./entries.service";
import type { AlignNamesService } from "./names/align-names.service";

describe("EntriesController", () => {
  it("returns the entries from the service", async () => {
    const entries = { items: [{ entityId: "scene.kino" }], isHaStarting: false };
    const service = { findList: jest.fn().mockResolvedValue(entries) } as unknown as EntriesService;
    const controller = new EntriesController(service, {} as AlignNamesService);

    await expect(controller.findAll()).resolves.toBe(entries);
  });

  it("hands the align service a fresh row of each item, nothing else (question 4b)", async () => {
    const align = jest.fn().mockResolvedValue([]);
    const controller = new EntriesController(
      {} as EntriesService,
      { align } as unknown as AlignNamesService,
    );
    const row = { entityId: "script.a", name: "A", alias: "B", extra: "x" };

    await controller.alignNames({ items: [row] });

    expect(align).toHaveBeenCalledWith([{ entityId: "script.a", name: "A", alias: "B" }]);
  });
});
