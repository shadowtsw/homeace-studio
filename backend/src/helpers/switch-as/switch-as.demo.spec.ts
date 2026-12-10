import { BadRequestException, Logger } from "@nestjs/common";

import { CategoriesService } from "../../categories/categories.service";
import { HaCategoriesRepository } from "../../categories/repositories/ha-categories.repository";
import { createDemoHome } from "../../demo/demo-home";
import { DemoHaConnectionService, DemoHaRestService } from "../../demo/demo-ha.services";
import { FakeHa } from "../../demo/fake-ha";
import { MemoryOverlayRepository } from "../../demo/memory-overlay.repository";
import { HaEntriesRepository } from "../../entries/repositories/ha-entries.repository";
import { HA_COMMAND } from "../../ha/ha.constants";
import type { HaEntityRegistryEntry, HaState } from "../../ha/ha.types";
import { HaSwitchAsRepository } from "./ha-switch-as.repository";
import { SwitchAsService } from "./switch-as.service";

const OUTLET = "switch.power_strip_outlet_1";

/** "Schalter als …" in the demo home, through the real repository and the demo's dialog. */
function setup() {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  const rest = new DemoHaRestService(fake);
  const overlay = new MemoryOverlayRepository({});
  const categories = new CategoriesService(new HaCategoriesRepository(ha), overlay);
  const service = new SwitchAsService(new HaSwitchAsRepository(ha, rest), categories, overlay, () =>
    Promise.resolve(),
  );
  const entries = new HaEntriesRepository(ha);

  const registryEntry = async (entityId: string) =>
    (await ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList })).find(
      (entry) => entry.entity_id === entityId,
    );
  const state = async (entityId: string) =>
    (await ha.call<HaState[]>({ type: HA_COMMAND.getStates })).find(
      (item) => item.entity_id === entityId,
    )?.state;
  const update = (payload: Record<string, unknown>) =>
    ha.call({ type: HA_COMMAND.entityRegistryUpdate, payload });

  return { fake, ha, rest, service, entries, registryEntry, state, update };
}

/** The new entity ID; the demo HA always shows it in time (null only when HA is too slow). */
function idOf(created: { entityId: string | null }): string {
  if (created.entityId === null) throw new Error("no entity ID");
  return created.entityId;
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

describe("Schalter als … in the demo home", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("creates the light, hides the switch and lists the helper with its switch", async () => {
    const { fake, service, entries, registryEntry, state } = setup();

    const entityId = idOf(
      await service.create({
        switchId: OUTLET,
        kind: "light",
        invert: false,
        categoryPath: "House/Living room",
      }),
    );

    expect(entityId).toBe("light.outlet_1");
    expect((await registryEntry(OUTLET))?.hidden_by).toBe("integration");
    expect(await state(entityId)).toBe(await state(OUTLET));
    const entry = (await entries.findAll()).find((item) => item.entityId === entityId);
    expect(entry).toMatchObject({
      kind: "helper",
      categoryPath: "House/Living room",
      switchAs: { switchId: OUTLET, invert: false },
    });
    expect(fake.openGroupDialogs).toBe(0);
  });

  it("inverts a cover only when asked, and the cover switches its switch", async () => {
    const { fake, service, state } = setup();
    const entityId = idOf(await service.create({ switchId: OUTLET, kind: "cover", invert: true }));

    // Outlet 1 is on; inverted that means closed
    expect(await state(OUTLET)).toBe("on");
    expect(await state(entityId)).toBe("closed");

    fake.call({
      type: HA_COMMAND.callService,
      payload: { domain: "cover", service: "open_cover", target: { entity_id: entityId } },
    });

    expect(await state(OUTLET)).toBe("off");
    expect(await state(entityId)).toBe("open");
  });

  it("answers without an ID when HA is too slow to show the entity, never a guessed one (R2-F3)", async () => {
    const fake = new FakeHa(createDemoHome());
    const ha = new DemoHaConnectionService(fake);
    const repository = new HaSwitchAsRepository(ha, new DemoHaRestService(fake));
    const registry = repository.registry.bind(repository);
    // HA has made the helper, but its entity is not in the registry yet
    repository.registry = async () =>
      (await registry()).filter((entry) => entry.platform !== "switch_as_x");
    const overlay = new MemoryOverlayRepository({});
    const categories = new CategoriesService(new HaCategoriesRepository(ha), overlay);
    const service = new SwitchAsService(repository, categories, overlay, () => Promise.resolve());

    const created = await service.create({
      switchId: OUTLET,
      kind: "light",
      invert: false,
      categoryPath: "Garden",
    });

    expect(created).toEqual({ entityId: null });
  });

  it("refuses what is no enabled switch, a second helper, an unknown kind and invert on a light", async () => {
    const { service, update } = setup();

    expect(
      await messageOf(service.create({ switchId: "light.terrace", kind: "light", invert: false })),
    ).toBe("SWITCH_AS_NOT_A_SWITCH");
    expect(
      await messageOf(service.create({ switchId: "switch.nothing", kind: "light", invert: false })),
    ).toBe("SWITCH_AS_NOT_A_SWITCH");
    expect(
      await messageOf(service.create({ switchId: OUTLET, kind: "climate", invert: false })),
    ).toBe("SWITCH_AS_KIND_UNKNOWN");
    expect(await messageOf(service.create({ switchId: OUTLET, kind: "light", invert: true }))).toBe(
      "SWITCH_AS_NO_INVERT",
    );

    await service.create({ switchId: OUTLET, kind: "fan", invert: false });
    expect(
      await messageOf(service.create({ switchId: OUTLET, kind: "light", invert: false })),
    ).toBe("SWITCH_AS_ALREADY");

    await update({ entity_id: "switch.power_strip_outlet_2", disabled_by: "user" });
    expect(
      await messageOf(
        service.create({ switchId: "switch.power_strip_outlet_2", kind: "light", invert: false }),
      ),
    ).toBe("SWITCH_AS_NOT_A_SWITCH");
  });

  it("deletes the helper and HA shows the switch again; one hidden by the user stays hidden", async () => {
    const { service, registryEntry, update } = setup();
    const first = {
      entityId: idOf(await service.create({ switchId: OUTLET, kind: "light", invert: false })),
    };

    await service.delete(first.entityId);

    expect(await registryEntry(first.entityId)).toBeUndefined();
    expect((await registryEntry(OUTLET))?.hidden_by).toBeNull();

    await update({ entity_id: OUTLET, hidden_by: "user" });
    const second = {
      entityId: idOf(await service.create({ switchId: OUTLET, kind: "lock", invert: false })),
    };
    await service.delete(second.entityId);

    expect((await registryEntry(OUTLET))?.hidden_by).toBe("user");
  });

  it("deletes nothing but its own helpers", async () => {
    const { service } = setup();

    expect(await messageOf(service.delete("switch.wallbox"))).toBe("HELPER_NOT_DELETABLE");
    expect(await service.isSwitchAs("switch.wallbox")).toBe(false);
  });
});
