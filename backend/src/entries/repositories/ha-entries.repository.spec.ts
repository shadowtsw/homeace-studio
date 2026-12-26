import { createDemoHome } from "../../demo/demo-home";
import { DemoHaConnectionService } from "../../demo/demo-ha.services";
import { FakeHa } from "../../demo/fake-ha";
import { HaEntriesRepository } from "./ha-entries.repository";

/** The registry fields of the properties form, against the demo home. */
function setup() {
  return new HaEntriesRepository(new DemoHaConnectionService(new FakeHa(createDemoHome())));
}

describe("HaEntriesRepository", () => {
  it("writes aliases and reads them back from entity_registry/get", async () => {
    const repository = setup();

    await repository.update({
      entityId: "input_boolean.guest_mode",
      changes: { aliases: ["Visitors", "Party"] },
    });

    expect(await repository.findDetails("input_boolean.guest_mode")).toEqual({
      aliases: ["Visitors", "Party"],
    });
  });

  it("keeps HA's null for the entity's own name and never shows it", async () => {
    const ha = new DemoHaConnectionService(new FakeHa(createDemoHome()));
    const repository = new HaEntriesRepository(ha);

    expect(await repository.findDetails("input_boolean.guest_mode")).toEqual({ aliases: [] });

    await repository.update({
      entityId: "input_boolean.guest_mode",
      changes: { aliases: ["Visitors"] },
    });
    const raw = await ha.call<{ aliases: unknown[] }>({
      type: "config/entity_registry/get",
      payload: {
        entity_id: "input_boolean.guest_mode",
      },
    });
    expect(raw.aliases).toEqual([null, "Visitors"]);
  });

  it("reads the name the user gave an entry; none for HA's default name or an unknown entity", async () => {
    const repository = setup();
    const ownName = async (entityId: string) => (await repository.findNames(entityId)).ownName;

    expect(await ownName("input_boolean.guest_mode")).toBeNull();
    await repository.update({ entityId: "input_boolean.guest_mode", changes: { name: "Besuch" } });
    expect(await ownName("input_boolean.guest_mode")).toBe("Besuch");
    expect(await ownName("input_boolean.gibt_es_nicht")).toBeNull();
  });

  it("reads beside it the name HA loaded from the entry's file, which a rename leaves", async () => {
    const repository = setup();
    const before = await repository.findNames("input_boolean.guest_mode");

    await repository.update({ entityId: "input_boolean.guest_mode", changes: { name: "Besuch" } });
    const after = await repository.findNames("input_boolean.guest_mode");

    expect(typeof before.loadedName).toBe("string");
    expect(after).toEqual({ ownName: "Besuch", loadedName: before.loadedName });
    expect(await repository.findNames("input_boolean.gibt_es_nicht")).toEqual({
      ownName: null,
      loadedName: null,
    });
  });

  it("hides and disables as the user; a disabled entity loses its state until enabled", async () => {
    const repository = setup();

    await repository.update({
      entityId: "input_boolean.guest_mode",
      changes: { isHidden: true, isDisabled: true },
    });
    expect(await repository.findOne("input_boolean.guest_mode")).toMatchObject({
      isHidden: true,
      isDisabled: true,
      state: null,
    });

    await repository.update({
      entityId: "input_boolean.guest_mode",
      changes: { isDisabled: false },
    });
    expect(await repository.findOne("input_boolean.guest_mode")).toMatchObject({
      isHidden: true,
      isDisabled: false,
      state: "off",
    });
  });
});
