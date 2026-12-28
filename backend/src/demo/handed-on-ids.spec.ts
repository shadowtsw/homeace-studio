import { HaEntriesRepository } from "../entries/repositories/ha-entries.repository";
import { HA_COMMAND } from "../ha/ha.constants";
import { LookupsController } from "../lookups/lookups.controller";
import { createDemoHome } from "./demo-home";
import { DemoHaConnectionService } from "./demo-ha.services";
import { FakeHa } from "./fake-ha";

type WithIds = { entityId: string; registryId?: string };

describe("HA's own ID in the lists tells who an entity is (Fund 132)", () => {
  const ha = new DemoHaConnectionService(new FakeHa(createDemoHome()));
  const entries = new HaEntriesRepository(ha);
  const lookups = new LookupsController(ha);

  /** The entity IDs by HA's own ID, as each of the two lists has them. */
  async function lists(): Promise<Map<string, string>[]> {
    const all: { items: WithIds[] }[] = [await entries.findList(), await lookups.entities("true")];
    return all.map(
      ({ items }) =>
        new Map(
          items.flatMap((item) => (item.registryId ? [[item.registryId, item.entityId]] : [])),
        ),
    );
  }
  const rename = (from: string, to: string) =>
    ha.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: from, new_entity_id: to },
    });

  it("an entity ID handed on and given to a new helper: every one keeps its own", async () => {
    const [before] = await lists();
    const [first, second] = [...(before ?? [])].filter(([, id]) => id.startsWith("input_number."));
    const [firstId = "", firstEntity = ""] = first ?? [];
    const [secondId = "", secondEntity = ""] = second ?? [];

    await rename(firstEntity, "input_number.old_one");
    await rename(secondEntity, firstEntity);
    await ha.call({
      type: "input_number/create",
      payload: {
        name: secondEntity.replace("input_number.", "").replaceAll("_", " "),
        min: 0,
        max: 9,
      },
    });

    for (const list of await lists()) {
      expect(list.get(firstId)).toBe("input_number.old_one");
      expect(list.get(secondId)).toBe(firstEntity);
      const [created] = [...list].filter(([, entityId]) => entityId === secondEntity);
      expect(created?.[0]).toMatch(/^[0-9a-f]{32}$/);
      expect([firstId, secondId]).not.toContain(created?.[0]);
    }
  });
});
