import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { HaEntriesRepository } from "../entries/repositories/ha-entries.repository";
import { LookupsController } from "../lookups/lookups.controller";
import { HA_COMMAND } from "./ha.constants";
import { ENTITY_REGISTRY_EVENT, RecentRenames } from "./recent-renames";

describe("the lists after a new entity ID given in HA's own UI", () => {
  it("both say which ID became which", async () => {
    const ha = new DemoHaConnectionService(new FakeHa(createDemoHome()));
    const renames = new RecentRenames(ha);
    renames.onModuleInit();
    const entries = new HaEntriesRepository(ha, renames);
    const lookups = new LookupsController(ha, renames);
    const before = await entries.findList();
    expect(before.renamed).toEqual([]);

    const from = before.items.find((entry) => entry.kind === "automation")?.entityId ?? "";
    const to = "automation.in_ha_umbenannt";
    // The demo sends its events a moment after the change
    const isTold = new Promise((resolve) =>
      ha.subscribe({ eventType: ENTITY_REGISTRY_EVENT, handler: resolve }),
    );
    await ha.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: from, new_entity_id: to },
    });
    await isTold;

    const [list, entities] = await Promise.all([entries.findList(), lookups.entities("true")]);
    expect(list.renamed).toEqual([{ from, to }]);
    expect(entities.renamed).toEqual([{ from, to }]);
    expect(list.items.map((entry) => entry.entityId)).toContain(to);
  });
});
