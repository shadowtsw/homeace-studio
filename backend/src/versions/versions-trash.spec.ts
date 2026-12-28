import { NotFoundException } from "@nestjs/common";

import type { HaConnectionService } from "../ha/ha-connection.service";
import { MemoryVersionsRepository } from "./repositories/memory-versions.repository";
import type { VersionTargetRepository } from "./repositories/version-target.repository";
import { DAY_MS, TRASH_DAYS } from "./versions.constants";
import { VERSION_SOURCE, type VersionRef } from "./versions.model";
import { VersionRestoreGuard } from "./restore-guard";
import { VersionsService } from "./versions.service";

const T0 = Date.UTC(2026, 10, 27, 20, 0);
const COFFEE: VersionRef = { kind: "automation", key: "1800", entityId: "automation.coffee" };

/** HA's stored configs and registry; deleting removes both, saving registers again. */
class FakeHa implements VersionTargetRepository {
  readonly configs = new Map<string, Record<string, unknown>>();
  refs: VersionRef[] = [COFFEE];

  resolveRef(entityId: string): Promise<VersionRef | null> {
    return Promise.resolve(this.refs.find((ref) => ref.entityId === entityId) ?? null);
  }

  listRefs(): Promise<VersionRef[]> {
    return Promise.resolve(this.refs);
  }

  waitForEntityId(ref: Pick<VersionRef, "kind" | "key">): Promise<string | null> {
    const found = this.refs.find((item) => item.kind === ref.kind && item.key === ref.key);
    return Promise.resolve(found?.entityId ?? null);
  }

  loadStoredConfig(ref: VersionRef): Promise<Record<string, unknown> | null> {
    return Promise.resolve(this.configs.get(ref.key) ?? null);
  }

  saveStoredConfig({
    ref,
    config,
  }: {
    ref: VersionRef;
    config: Record<string, unknown>;
  }): Promise<void> {
    this.configs.set(ref.key, config);
    this.refs = [...this.refs, ref];
    return Promise.resolve();
  }

  remove(ref: VersionRef): void {
    this.configs.delete(ref.key);
    this.refs = this.refs.filter((item) => item.key !== ref.key);
  }
}

function setup() {
  const clock = { now: T0 };
  const ha = new FakeHa();
  ha.configs.set(COFFEE.key, { id: "1800", alias: "Kaffeemaschine morgens", actions: [] });
  const repository = new MemoryVersionsRepository();
  const connection = {
    subscribe: () => undefined,
    onRestored: () => undefined,
  } as unknown as HaConnectionService;
  const guard = new VersionRestoreGuard();
  const live = { notify: jest.fn<void, []>() };
  const service = new VersionsService(repository, ha, () => clock.now, connection, guard, live);

  return { service, ha, repository, clock, guard, live };
}

describe("VersionsService trash", () => {
  it("keeps an entry deleted in HomeAce Studio and brings it back with its id", async () => {
    const { service, ha, clock } = setup();
    await service.list(COFFEE.entityId);

    const ref = await service.prepareDelete(COFFEE.entityId);
    ha.remove(COFFEE);
    if (ref) await service.markDeleted({ ref, where: "homeace" });

    clock.now = T0 + 3 * DAY_MS;
    const trash = await service.trash();
    expect(trash).toEqual([
      expect.objectContaining({
        key: "1800",
        name: "Kaffeemaschine morgens",
        where: "homeace",
        daysLeft: TRASH_DAYS - 3,
      }),
    ]);

    const back = await service.restoreFromTrash({ kind: "automation", key: "1800" });

    expect(back).toEqual({
      entityId: "automation.coffee",
      name: "Kaffeemaschine morgens",
      still: null,
    });
    expect(ha.configs.get("1800")).toMatchObject({ id: "1800", alias: "Kaffeemaschine morgens" });
    expect(await service.trash()).toEqual([]);
    const view = await service.list(COFFEE.entityId);
    expect(view.versions.at(-1)).toMatchObject({ source: VERSION_SOURCE.restore, fromTrash: true });
  });

  // Session 247 Fund 2: the grace after bringing back covers only what HA stores (Session 218 Fund 4)
  it("a change in HA's editor right after bringing an entry back is outside", async () => {
    const { service, ha, clock } = setup();
    await service.list(COFFEE.entityId);
    const ref = await service.prepareDelete(COFFEE.entityId);
    ha.remove(COFFEE);
    if (ref) await service.markDeleted({ ref, where: "homeace" });

    clock.now = T0 + DAY_MS;
    await service.restoreFromTrash({ kind: "automation", key: "1800" });
    clock.now += 5_000;
    ha.configs.set(COFFEE.key, { id: "1800", alias: "Kaffeemaschine früh", actions: [] });
    await service.compareAll(VERSION_SOURCE.outside);

    const view = await service.list(COFFEE.entityId);
    expect(view.versions.map((version) => version.source)).toEqual([
      VERSION_SOURCE.base,
      VERSION_SOURCE.restore,
      VERSION_SOURCE.outside,
    ]);
    expect(view.versions.at(-1)?.config.alias).toBe("Kaffeemaschine früh");
  });

  it("brings an entry back even when the restore guard would hold it back, with why (Fund 80)", async () => {
    const { service, ha, guard } = setup();
    await service.list(COFFEE.entityId);
    const ref = await service.prepareDelete(COFFEE.entityId);
    ha.remove(COFFEE);
    if (ref) await service.markDeleted({ ref, where: "homeace" });
    const seen: unknown[] = [];
    const why = { kind: "fixedOnly", name: "Grenze", reason: "x" };
    guard.use((restored) => {
      seen.push(restored);
      return Promise.resolve({
        error: new Error("BLUEPRINT_VALUE_FIXED_ONLY"),
        why,
        isRefusedByHa: false,
      });
    });

    const back = await service.restoreFromTrash({ kind: "automation", key: "1800" });

    expect(back).toMatchObject({ entityId: COFFEE.entityId, still: why });
    expect(seen).toEqual([
      {
        kind: "automation",
        config: { id: "1800", alias: "Kaffeemaschine morgens", actions: [] },
      },
    ]);
    expect(ha.configs.has("1800")).toBe(true);
    expect(await service.trash()).toEqual([]);
  });

  it("keeps an entry in the trash that HA would not even save, with the guard's answer", async () => {
    const { service, ha, guard } = setup();
    await service.list(COFFEE.entityId);
    const ref = await service.prepareDelete(COFFEE.entityId);
    ha.remove(COFFEE);
    if (ref) await service.markDeleted({ ref, where: "homeace" });
    const error = new Error("BLUEPRINT_RUN_MAX_INVALID");
    guard.use(() => Promise.resolve({ error, why: { kind: "runSetting" }, isRefusedByHa: true }));

    await expect(service.restoreFromTrash({ kind: "automation", key: "1800" })).rejects.toBe(error);
    expect(ha.configs.has("1800")).toBe(false);
    expect(await service.trash()).toEqual([expect.objectContaining({ key: "1800" })]);
  });

  it("puts an entry deleted outside HomeAce Studio into the trash on the next compare", async () => {
    const { service, ha } = setup();
    await service.list(COFFEE.entityId);

    ha.remove(COFFEE);
    await service.compareAll(VERSION_SOURCE.outside);

    expect(await service.trash()).toEqual([
      expect.objectContaining({ key: "1800", where: "outside" }),
    ]);
  });

  // Counter-review 292: the page read the trash before the compare had put the entry in
  it("tells the open pages once something came into the trash, and only then", async () => {
    const { service, ha, live } = setup();
    await service.list(COFFEE.entityId);
    await service.compareAll(VERSION_SOURCE.outside);
    expect(live.notify).not.toHaveBeenCalled();

    ha.remove(COFFEE);
    let trashWhenTold = Promise.resolve<unknown[]>([]);
    live.notify.mockImplementation(() => void (trashWhenTold = service.trash()));
    await service.compareAll(VERSION_SOURCE.outside);
    expect(live.notify).toHaveBeenCalledTimes(1);
    expect(await trashWhenTold).toHaveLength(1);

    // In the trash already: what the pages do about it must not start this again
    await service.compareAll(VERSION_SOURCE.outside);
    expect(live.notify).toHaveBeenCalledTimes(1);
  });

  it("tells them about the first of two also when HA fails at the second", async () => {
    const { service, ha, live } = setup();
    const TEA: VersionRef = { kind: "automation", key: "1801", entityId: "automation.tea" };
    ha.refs = [COFFEE, TEA];
    ha.configs.set(TEA.key, { id: TEA.key, alias: "Tee", actions: [] });
    await service.list(COFFEE.entityId);
    await service.list(TEA.entityId);

    ha.remove(COFFEE);
    ha.remove(TEA);
    const load = ha.loadStoredConfig.bind(ha);
    jest
      .spyOn(ha, "loadStoredConfig")
      .mockImplementation((ref) =>
        ref.key === TEA.key ? Promise.reject(new Error("HA is away")) : load(ref),
      );
    await service.compareAll(VERSION_SOURCE.outside).catch(() => undefined);

    expect(await service.trash()).toEqual([expect.objectContaining({ key: COFFEE.key })]);
    expect(live.notify).toHaveBeenCalledTimes(1);
  });

  it("deleted in HomeAce itself: nothing to tell, the page reads the trash after its own click", async () => {
    const { service, ha, live } = setup();
    await service.list(COFFEE.entityId);
    const ref = await service.prepareDelete(COFFEE.entityId);
    ha.remove(COFFEE);
    if (ref) await service.markDeleted({ ref, where: "homeace" });
    await service.compareAll(VERSION_SOURCE.outside);
    expect(live.notify).not.toHaveBeenCalled();
  });

  it("forgets the deleted mark once HA has the key again, so a later deletion counts anew", async () => {
    const { service, ha, clock } = setup();
    const config = { id: "1800", alias: "Kaffeemaschine morgens", actions: [] };
    await service.list(COFFEE.entityId);
    ha.remove(COFFEE);
    await service.compareAll(VERSION_SOURCE.outside);

    // Made again with the same key and content (review A1-06), then deleted again later
    clock.now = T0 + 10 * DAY_MS;
    await ha.saveStoredConfig({ ref: COFFEE, config });
    await service.compareAll(VERSION_SOURCE.outside);
    expect(await service.trash()).toEqual([]);

    clock.now = T0 + 25 * DAY_MS;
    ha.remove(COFFEE);
    await service.compareAll(VERSION_SOURCE.outside);

    expect(await service.trash()).toEqual([
      expect.objectContaining({ key: "1800", deletedAt: new Date(T0 + 25 * DAY_MS).toISOString() }),
    ]);
  });

  it("does not call an entry deleted while HA still has its config", async () => {
    const { service, ha } = setup();
    await service.list(COFFEE.entityId);

    // Missing from the registry for a moment (HA starting), but the config is still there.
    ha.refs = [];
    await service.compareAll(VERSION_SOURCE.offline);

    expect(await service.trash()).toEqual([]);
  });

  it("forgets entries after the trash days", async () => {
    const { service, ha, clock } = setup();
    await service.list(COFFEE.entityId);
    ha.remove(COFFEE);
    await service.compareAll(VERSION_SOURCE.outside);

    clock.now = T0 + (TRASH_DAYS + 1) * DAY_MS;
    await service.compareAll(VERSION_SOURCE.outside);

    expect(await service.trash()).toEqual([]);
    await expect(
      service.restoreFromTrash({ kind: "automation", key: "1800" }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("lists the rest of the trash when one deleted entry's file is broken", async () => {
    const { service, ha, repository } = setup();
    const tea: VersionRef = { kind: "automation", key: "1801", entityId: "automation.tea" };
    ha.refs = [COFFEE, tea];
    ha.configs.set(tea.key, { id: "1801", alias: "Tee", actions: [] });
    await service.list(COFFEE.entityId);
    await service.list(tea.entityId);
    ha.remove(COFFEE);
    ha.remove(tea);
    await service.compareAll(VERSION_SOURCE.outside);
    const read = repository.read.bind(repository);
    jest
      .spyOn(repository, "read")
      .mockImplementation((key) =>
        key.key === COFFEE.key ? Promise.reject(new Error("broken file")) : read(key),
      );

    expect(await service.trash()).toEqual([expect.objectContaining({ key: "1801", name: "Tee" })]);
  });

  it("refuses to prepare a deletion without a backup, so nothing is deleted", async () => {
    const { service, ha, repository } = setup();
    ha.configs.set(COFFEE.key, { id: COFFEE.key, alias: "Kaffee" });

    // no place for versions
    ha.refs = [];
    await expect(service.prepareDelete(COFFEE.entityId)).rejects.toMatchObject({
      response: { message: "TRASH_NOT_KEPT" },
    });

    // a write error while keeping the last config
    ha.refs = [COFFEE];
    jest.spyOn(repository, "update").mockRejectedValueOnce(new Error("disk full"));
    await expect(service.prepareDelete(COFFEE.entityId)).rejects.toMatchObject({
      response: { message: "TRASH_NOT_KEPT" },
    });
  });
});
