import { BadRequestException, ConflictException, Logger } from "@nestjs/common";

import { CategoriesService } from "../../categories/categories.service";
import { HaCategoriesRepository } from "../../categories/repositories/ha-categories.repository";
import { createDemoHome } from "../../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../../demo/demo-ha.services";
import { FakeHa } from "../../demo/fake-ha";
import { MemoryOverlayRepository } from "../../demo/memory-overlay.repository";
import { HA_COMMAND } from "../../ha/ha.constants";
import type { HaEntityRegistryEntry, HaState } from "../../ha/ha.types";
import { GroupHelpersService } from "./group-helpers.service";
import { HaGroupsRepository } from "./ha-groups.repository";

/** Group helpers in the demo home, through the real repository and HA's dialogs as the demo has them. */
function setup() {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  const overlay = new MemoryOverlayRepository({});
  const categories = new CategoriesService(new HaCategoriesRepository(ha), overlay);
  const repository = new HaGroupsRepository(ha, new DemoHaRestService(fake));
  const service = new GroupHelpersService(repository, categories, overlay, () => Promise.resolve());

  const registryEntry = async (entityId: string) =>
    (await ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList })).find(
      (entry) => entry.entity_id === entityId,
    );
  const state = async (entityId: string) =>
    (await ha.call<HaState[]>({ type: HA_COMMAND.getStates })).find(
      (item) => item.entity_id === entityId,
    );
  const hide = (entityId: string, hiddenBy: "user" | null) =>
    ha.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: entityId, hidden_by: hiddenBy },
    });

  return { fake, ha, service, registryEntry, state, hide };
}

async function messageOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof BadRequestException) {
      return (error.getResponse() as { message: string }).message;
    }
    throw error;
  }
  throw new Error("not refused");
}

describe("group helpers in the demo home", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("offers every kind and reads the demo's group", async () => {
    const { service } = setup();

    expect(await service.kinds()).toHaveLength(13);
    expect(await service.sensorTypes()).toEqual([
      "last",
      "first_available",
      "max",
      "mean",
      "median",
      "min",
      "product",
      "range",
      "stdev",
      "sum",
    ]);
    await expect(service.settings("light.outdoor_lights")).resolves.toEqual({
      kind: "light",
      settings: {
        members: ["light.terrace", "light.garden_paths"],
        hideMembers: false,
        all: false,
      },
      missing: [],
    });
  });

  it("creates a group that hides its members, in its folder", async () => {
    const { service, registryEntry, state, ha } = setup();

    const { entityId } = await service.create({
      name: "Indoor lights",
      kind: "light",
      settings: {
        members: ["light.living_room", "light.living_room_floor_lamp"],
        hideMembers: true,
      },
      categoryPath: "House",
    });

    expect(entityId).toBe("light.indoor_lights");
    expect((await state(entityId))?.attributes.entity_id).toEqual([
      "light.living_room",
      "light.living_room_floor_lamp",
    ]);
    expect((await registryEntry("light.living_room"))?.hidden_by).toBe("integration");
    expect((await registryEntry(entityId))?.categories.helpers).toBeDefined();
    const entries = await ha.call<{ domain: string }[]>({
      type: HA_COMMAND.configEntriesGet,
      payload: { domain: "group" },
    });
    expect(entries).toHaveLength(2);
  });

  it("changes a group and keeps what the user hid", async () => {
    const { service, registryEntry, hide } = setup();
    await hide("light.terrace", "user");

    const view = await service.update({
      entityId: "light.outdoor_lights",
      settings: {
        members: ["light.terrace", "light.garden_paths", "light.living_room"],
        all: true,
      },
    });

    expect(view.settings).toMatchObject({
      all: true,
      members: expect.arrayContaining(["light.living_room"]) as unknown,
    });
    expect((await registryEntry("light.terrace"))?.hidden_by).toBe("user");
    expect((await registryEntry("light.living_room"))?.hidden_by).toBeNull();
  });

  it("refuses a group in itself through another group and changes nothing", async () => {
    const { service, state } = setup();
    await service.create({
      name: "All lights",
      kind: "light",
      settings: { members: ["light.outdoor_lights", "light.living_room"] },
    });

    expect(
      await messageOf(
        service.update({
          entityId: "light.outdoor_lights",
          settings: { members: ["light.terrace", "light.all_lights"] },
        }),
      ),
    ).toBe("GROUP_CONTAINS_ITSELF");
    expect((await state("light.outdoor_lights"))?.attributes.entity_id).toEqual([
      "light.terrace",
      "light.garden_paths",
    ]);
  });

  it("writes the new ID into the group after a member was renamed", async () => {
    const { service, ha } = setup();
    await ha.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: "light.terrace", new_entity_id: "light.terrace_main" },
    });

    await expect(
      service.renameMember({
        entityId: "light.outdoor_lights",
        from: "light.terrace",
        to: "light.terrace_main",
      }),
    ).resolves.toBe(true);
    await expect(service.settings("light.outdoor_lights")).resolves.toMatchObject({
      settings: { members: ["light.terrace_main", "light.garden_paths"] },
      missing: [],
    });
  });

  it("deletes a group with its entity and entry and shows the members it hid again", async () => {
    const { service, registryEntry, ha } = setup();
    await service.update({ entityId: "light.outdoor_lights", settings: { hideMembers: true } });
    expect((await registryEntry("light.garden_paths"))?.hidden_by).toBe("integration");

    await service.delete("light.outdoor_lights");

    expect(await registryEntry("light.outdoor_lights")).toBeUndefined();
    expect((await registryEntry("light.garden_paths"))?.hidden_by).toBeNull();
    await expect(
      ha.call({ type: HA_COMMAND.configEntriesGet, payload: { domain: "group" } }),
    ).resolves.toEqual([]);
  });

  it("leaves no dialog open, also after a refusal", async () => {
    const { service, fake } = setup();

    await service.kinds();
    await service.settings("light.outdoor_lights");
    await messageOf(
      service.update({
        entityId: "light.outdoor_lights",
        settings: { members: ["switch.wallbox"] },
      }),
    );
    await messageOf(
      service.create({ name: "Broken", kind: "light", settings: { members: ["light.nowhere"] } }),
    );

    expect(fake.openGroupDialogs).toBe(0);
  });
});

describe("group helpers in the demo home: saving never overwrites a change in HA (0.17.0)", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  const GROUP = "light.outdoor_lights";

  it("saves when HA still has what the tab showed, and refuses after a change in HA", async () => {
    const { service } = setup();
    const shown = (await service.settings(GROUP)).settings;

    // The tab's base is HA's settings: saved
    const saved = await service.update({
      entityId: GROUP,
      settings: { all: true },
      base: { ...shown },
    });
    expect(saved.settings.all).toBe(true);

    // Someone else changes the group meanwhile; the tab still starts from `saved`
    await service.update({ entityId: GROUP, settings: { all: false } });
    const refused = service.update({
      entityId: GROUP,
      settings: { hideMembers: true },
      base: { ...saved.settings },
    });

    await expect(refused).rejects.toBeInstanceOf(ConflictException);
    await expect(refused).rejects.toMatchObject({
      response: { message: "FLOW_CHANGED_IN_HA", params: { entityId: GROUP } },
    });
    expect((await service.settings(GROUP)).settings).toMatchObject({
      all: false,
      hideMembers: shown.hideMembers,
    });
  });

  // Session 146, list point 1: the first save reached HA, only its answer was lost
  it("saves again when HA already holds exactly what is sent, with the old base", async () => {
    const { service } = setup();
    const shown = (await service.settings(GROUP)).settings;
    const wanted = !shown.all;
    await service.update({ entityId: GROUP, settings: { all: wanted } });

    const again = await service.update({
      entityId: GROUP,
      settings: { all: wanted },
      base: { ...shown },
    });

    expect(again.settings.all).toBe(wanted);
  });
});
