import { BadRequestException, NotFoundException } from "@nestjs/common";

import type { HaConnectionService, HaSubscribeOptions } from "../ha/ha-connection.service";
import { HaUnreachableError } from "../ha/ha-unreachable.error";
import { MemoryVersionsRepository } from "./repositories/memory-versions.repository";
import type { VersionTargetRepository } from "./repositories/version-target.repository";
import { MAX_NAMED_VERSIONS, RELOAD_SETTLE_MS } from "./versions.constants";
import { VERSION_SOURCE, type VersionRef } from "./versions.model";
import { VersionRestoreGuard } from "./restore-guard";
import { VersionsService } from "./versions.service";

const T0 = Date.UTC(2026, 10, 27, 20, 0);
const MINUTE = 60_000;
const FLUR: VersionRef = { kind: "automation", key: "1700", entityId: "automation.flur" };

/** HA's stored configs, as the config API returns them. */
class FakeTarget implements VersionTargetRepository {
  readonly configs = new Map<string, Record<string, unknown>>();
  readonly saved: Record<string, unknown>[] = [];
  refs: VersionRef[] = [FLUR];

  resolveRef(entityId: string): Promise<VersionRef | null> {
    return Promise.resolve(this.refs.find((ref) => ref.entityId === entityId) ?? null);
  }

  waitForEntityId(ref: Pick<VersionRef, "kind" | "key">): Promise<string | null> {
    const found = this.refs.find((item) => item.kind === ref.kind && item.key === ref.key);
    return Promise.resolve(found?.entityId ?? null);
  }

  listRefs(): Promise<VersionRef[]> {
    return Promise.resolve(this.refs);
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
    this.saved.push(config);
    this.configs.set(ref.key, config);
    return Promise.resolve();
  }
}

function setup() {
  const clock = { now: T0 };
  const target = new FakeTarget();
  const repository = new MemoryVersionsRepository();
  const subscriptions: HaSubscribeOptions[] = [];
  const restored: (() => void)[] = [];
  const ha = {
    subscribe: (options: HaSubscribeOptions) => subscriptions.push(options),
    onRestored: (handler: () => void) => restored.push(handler),
  } as unknown as HaConnectionService;
  const guard = new VersionRestoreGuard();
  const service = new VersionsService(repository, target, () => clock.now, ha, guard, {
    notify: () => undefined,
  });
  service.onModuleInit();
  target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 80 });

  return { service, target, repository, clock, subscriptions, restored, guard };
}

describe("VersionsService", () => {
  it("gives an entry it has not seen its first version when listed", async () => {
    const { service } = setup();

    const view = await service.list(FLUR.entityId);

    expect(view.versions).toHaveLength(1);
    expect(view.versions[0]).toMatchObject({
      source: VERSION_SOURCE.base,
      config: { brightness: 80 },
    });
    expect(view.openVersionId).toBeNull();
  });

  it("refuses entries that keep no versions", async () => {
    const { service } = setup();

    await expect(service.list("input_boolean.gast")).rejects.toBeInstanceOf(NotFoundException);
  });

  it("keeps a save in HomeAce Studio with its user, as HA stored it", async () => {
    const { service, target, clock } = setup();
    await service.list(FLUR.entityId);

    clock.now = T0 + MINUTE;
    target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 60 });
    await service.recordSaved({ entityId: FLUR.entityId, user: { id: "u1", name: "Tim" } });

    const view = await service.list(FLUR.entityId);
    expect(view.versions.at(-1)).toMatchObject({
      source: VERSION_SOURCE.homeace,
      user: { id: "u1", name: "Tim" },
      config: { brightness: 60 },
    });
    expect(view.openVersionId).toBe(view.versions.at(-1)?.id);
  });

  it("a lost Home Assistant only costs the version, and is passed on where the caller asks for it", async () => {
    const { service, target } = setup();
    const gone = new HaUnreachableError("Home Assistant is not connected");
    jest.spyOn(target, "loadStoredConfig").mockRejectedValue(gone);

    expect(await service.recordSaved({ entityId: FLUR.entityId })).toBe(false);
    await expect(
      service.recordSaved({ entityId: FLUR.entityId, whenHaAway: "throw" }),
    ).rejects.toBe(gone);

    // Anything else is a version that failed, also for that caller
    jest.spyOn(target, "loadStoredConfig").mockRejectedValue(new Error("not the answer expected"));
    expect(await service.recordSaved({ entityId: FLUR.entityId, whenHaAway: "throw" })).toBe(false);
  });

  it("does not call HomeAce Studio's own save a change from outside", async () => {
    const { service, target, clock } = setup();
    await service.list(FLUR.entityId);
    target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 60 });
    await service.recordSaved({ entityId: FLUR.entityId });

    clock.now = T0 + 5_000;
    await service.compareAll(VERSION_SOURCE.outside);

    const view = await service.list(FLUR.entityId);
    expect(view.versions.map((version) => version.source)).toEqual([
      VERSION_SOURCE.base,
      VERSION_SOURCE.homeace,
    ]);
  });

  it("keeps a change from outside as its own version", async () => {
    const { service, target, clock } = setup();
    await service.list(FLUR.entityId);

    clock.now = T0 + 10 * MINUTE;
    target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 30 });
    await service.compareAll(VERSION_SOURCE.outside);

    const view = await service.list(FLUR.entityId);
    expect(view.versions.at(-1)).toMatchObject({
      source: VERSION_SOURCE.outside,
      config: { brightness: 30 },
    });
  });

  it("dates a change while it was not running between the last compare and now", async () => {
    const { service, target, clock } = setup();
    await service.compareAll(VERSION_SOURCE.offline);
    const lastSeen = new Date(T0).toISOString();

    clock.now = T0 + 60 * MINUTE;
    target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 10 });
    await service.compareAll(VERSION_SOURCE.offline);

    const view = await service.list(FLUR.entityId);
    expect(view.versions.map((version) => version.source)).toEqual([
      VERSION_SOURCE.base,
      VERSION_SOURCE.offline,
    ]);
    expect(view.versions[1].since).toBe(lastSeen);
  });

  it("compares after an automation, script or scene leaves the registry (deleted in HA)", async () => {
    jest.useFakeTimers();
    try {
      const { service, subscriptions } = setup();
      const compare = jest.spyOn(service, "compareAll").mockResolvedValue(undefined);
      const registry = subscriptions.find((item) => item.eventType === "entity_registry_updated");
      const send = (data: Record<string, unknown>) =>
        registry?.handler({ event_type: "entity_registry_updated", data });

      // HA sends no reload when deleting; only this event says the entry is gone
      send({ action: "update", entity_id: "automation.flur" });
      send({ action: "remove", entity_id: "light.flur" });
      await jest.advanceTimersByTimeAsync(RELOAD_SETTLE_MS);
      expect(compare).not.toHaveBeenCalled();

      send({ action: "remove", entity_id: "automation.flur" });
      await jest.advanceTimersByTimeAsync(RELOAD_SETTLE_MS);
      expect(compare).toHaveBeenCalledWith(VERSION_SOURCE.outside);
    } finally {
      jest.useRealTimers();
    }
  });

  it("compares when HA is back after a drop: offline until a compare got through, outside after", async () => {
    jest.useFakeTimers();
    try {
      const { service, restored } = setup();
      const compare = jest.spyOn(service, "compareAll");
      const reconnect = async () => {
        restored.forEach((handler) => handler());
        await jest.advanceTimersByTimeAsync(RELOAD_SETTLE_MS);
      };

      // HA was not up at the start: the start compare never got through (review A1-05)
      await reconnect();
      expect(compare).toHaveBeenLastCalledWith(VERSION_SOURCE.offline);

      // HA restarted later: what changed meanwhile happened outside HomeAce
      await reconnect();
      expect(compare).toHaveBeenLastCalledWith(VERSION_SOURCE.outside);
    } finally {
      jest.useRealTimers();
    }
  });

  it("compares once HA has finished starting", async () => {
    jest.useFakeTimers();
    try {
      const { service, subscriptions } = setup();
      const compare = jest.spyOn(service, "compareAll").mockResolvedValue(undefined);
      const started = subscriptions.find((item) => item.eventType === "homeassistant_started");

      started?.handler({ event_type: "homeassistant_started", data: {} });
      await jest.advanceTimersByTimeAsync(RELOAD_SETTLE_MS);

      expect(compare).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("compares again after HA reports a reload", async () => {
    jest.useFakeTimers();
    try {
      const { service, target, clock, subscriptions } = setup();
      await service.list(FLUR.entityId);
      clock.now = T0 + 10 * MINUTE;
      target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 5 });

      const callService = subscriptions.find((item) => item.eventType === "call_service");
      callService?.handler({
        event_type: "call_service",
        data: { domain: "automation", service: "reload" },
      });
      await jest.advanceTimersByTimeAsync(RELOAD_SETTLE_MS);
      await service.compareAll(VERSION_SOURCE.outside);

      const view = await service.list(FLUR.entityId);
      expect(view.versions.at(-1)).toMatchObject({
        source: VERSION_SOURCE.outside,
        config: { brightness: 5 },
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it("brings a version back with the id kept and renamed entities replaced", async () => {
    const { service, target, repository, clock } = setup();
    target.configs.set(FLUR.key, {
      id: "1700",
      alias: "Flur",
      action: [{ target: { entity_id: "light.flur" } }],
    });
    const first = await service.list(FLUR.entityId);

    clock.now = T0 + MINUTE;
    await repository.addRename({
      from: "light.flur",
      to: "light.flur_decke",
      at: new Date(clock.now).toISOString(),
    });
    target.configs.set(FLUR.key, { id: "1700", alias: "Flur neu", action: [] });
    clock.now = T0 + 20 * MINUTE;
    await service.compareAll(VERSION_SOURCE.outside);

    clock.now = T0 + 30 * MINUTE;
    const result = await service.restore({
      entityId: FLUR.entityId,
      versionId: first.versions[0].id,
    });

    expect(target.saved.at(-1)).toEqual({
      id: "1700",
      alias: "Flur",
      action: [{ target: { entity_id: "light.flur_decke" } }],
    });
    expect(result.renamed.map((rename) => rename.to)).toEqual(["light.flur_decke"]);
    expect(result.versions.map((version) => version.source)).toEqual([
      VERSION_SOURCE.base,
      VERSION_SOURCE.outside,
      VERSION_SOURCE.restore,
    ]);
    expect(result.versions.at(-1)?.restoredFrom?.id).toBe(first.versions[0].id);
  });

  it("keeps what HA has now before bringing a version back, even when no compare saw it", async () => {
    const { service, target, clock } = setup();
    const first = await service.list(FLUR.entityId);

    clock.now = T0 + MINUTE;
    target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 60 });
    await service.recordSaved({ entityId: FLUR.entityId });
    // Changed in HA's editor right after; the compare after its reload has not run yet
    clock.now = T0 + MINUTE + 5_000;
    target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 20 });

    const result = await service.restore({
      entityId: FLUR.entityId,
      versionId: first.versions[0].id,
    });

    expect(result.versions.map((version) => version.config.brightness)).toEqual([80, 60, 20, 80]);
    expect(result.versions.map((version) => version.source)).toEqual([
      VERSION_SOURCE.base,
      VERSION_SOURCE.homeace,
      VERSION_SOURCE.outside,
      VERSION_SOURCE.restore,
    ]);
  });

  it("writes nothing back when the restore guard holds the version back (0.17.3, Fund 80)", async () => {
    const { service, target, guard, clock } = setup();
    const first = await service.list(FLUR.entityId);
    clock.now = T0 + MINUTE;
    target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 60 });
    await service.compareAll(VERSION_SOURCE.outside);
    const seen: unknown[] = [];
    guard.use((restored) => {
      seen.push(restored);
      const error = new BadRequestException("BLUEPRINT_VALUE_FIXED_ONLY");
      return Promise.resolve({ error, why: { kind: "fixedOnly" }, isRefusedByHa: false });
    });

    await expect(
      service.restore({ entityId: FLUR.entityId, versionId: first.versions[0].id }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(seen).toEqual([
      { kind: "automation", config: { id: "1700", alias: "Flur", brightness: 80 } },
    ]);
    expect(target.saved).toEqual([]);
    expect(target.configs.get(FLUR.key)).toMatchObject({ brightness: 60 });
  });

  it("a version HA refuses to take back hides no change from outside after it (Session 217)", async () => {
    const { service, target, clock } = setup();
    const first = await service.list(FLUR.entityId);
    jest.spyOn(target, "saveStoredConfig").mockRejectedValue(new Error("NUMBER_NOT_EXACT"));

    clock.now = T0 + MINUTE;
    await expect(
      service.restore({ entityId: FLUR.entityId, versionId: first.versions[0].id }),
    ).rejects.toThrow("NUMBER_NOT_EXACT");
    clock.now += 5_000;
    target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 40 });
    await service.compareAll(VERSION_SOURCE.outside);

    const view = await service.list(FLUR.entityId);
    expect(view.versions.at(-1)).toMatchObject({
      source: VERSION_SOURCE.outside,
      config: { brightness: 40 },
    });
  });

  it("a version kept before a write of HomeAce starts no grace (Session 217)", async () => {
    const { service, target, clock } = setup();
    await service.list(FLUR.entityId);

    clock.now = T0 + MINUTE;
    expect(await service.keepCurrent({ entityId: FLUR.entityId })).toBe(true);
    clock.now += 5_000;
    target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 40 });
    await service.compareAll(VERSION_SOURCE.outside);

    const view = await service.list(FLUR.entityId);
    expect(view.versions.map((version) => version.source)).toEqual([
      VERSION_SOURCE.base,
      VERSION_SOURCE.outside,
    ]);
  });

  describe("grace of an own save (Session 218 Fund 4 and 5)", () => {
    const flur = (brightness: number) => ({ id: "1700", alias: "Flur", brightness });

    it("a change in HA's editor right after a save is outside and never goes into the next save", async () => {
      const { service, target, clock } = setup();
      await service.list(FLUR.entityId);

      clock.now = T0 + MINUTE;
      target.configs.set(FLUR.key, flur(60));
      await service.recordSaved({ entityId: FLUR.entityId });
      clock.now += 5_000;
      target.configs.set(FLUR.key, flur(20));
      await service.compareAll(VERSION_SOURCE.outside);
      clock.now += 5_000;
      target.configs.set(FLUR.key, flur(70));
      await service.recordSaved({ entityId: FLUR.entityId });

      const view = await service.list(FLUR.entityId);
      expect(view.versions.map((version) => [version.source, version.config.brightness])).toEqual([
        [VERSION_SOURCE.base, 80],
        [VERSION_SOURCE.homeace, 60],
        [VERSION_SOURCE.outside, 20],
        [VERSION_SOURCE.homeace, 70],
      ]);
    });

    it("the reload of an own save stays HomeAce's while its version is being written", async () => {
      const { service, target, repository, clock } = setup();
      await service.list(FLUR.entityId);
      const update = repository.update.bind(repository);
      jest.spyOn(repository, "update").mockImplementationOnce(async (options) => {
        await service.compareAll(VERSION_SOURCE.outside);
        return update(options);
      });

      clock.now = T0 + MINUTE;
      target.configs.set(FLUR.key, flur(60));
      await service.recordSaved({ entityId: FLUR.entityId });

      const view = await service.list(FLUR.entityId);
      expect(view.versions.map((version) => version.source)).toEqual([
        VERSION_SOURCE.base,
        VERSION_SOURCE.homeace,
      ]);
    });

    it("after bringing a version back, a change in HA's editor is outside", async () => {
      const { service, target, clock } = setup();
      const first = await service.list(FLUR.entityId);
      clock.now = T0 + MINUTE;
      target.configs.set(FLUR.key, flur(60));
      await service.recordSaved({ entityId: FLUR.entityId });

      clock.now = T0 + 2 * MINUTE;
      await service.restore({ entityId: FLUR.entityId, versionId: first.versions[0].id });
      clock.now += 5_000;
      target.configs.set(FLUR.key, flur(20));
      await service.compareAll(VERSION_SOURCE.outside);

      const view = await service.list(FLUR.entityId);
      expect(view.versions.at(-1)).toMatchObject({
        source: VERSION_SOURCE.outside,
        config: { brightness: 20 },
      });
    });

    it("a compare that read HA before an own save never puts the old state after it", async () => {
      const { service, target, clock } = setup();
      await service.list(FLUR.entityId);
      const load = target.loadStoredConfig.bind(target);
      const saving = { started: false };
      // The compare reads 80, then HomeAce saves 60 before the compare keeps what it read
      jest.spyOn(target, "loadStoredConfig").mockImplementation(async (ref) => {
        const config = await load(ref);
        if (!saving.started) {
          saving.started = true;
          target.configs.set(FLUR.key, flur(60));
          await service.recordSaved({ entityId: FLUR.entityId });
        }
        return config;
      });

      clock.now = T0 + MINUTE;
      await service.compareAll(VERSION_SOURCE.outside);
      clock.now += MINUTE;
      await service.compareAll(VERSION_SOURCE.outside);

      const view = await service.list(FLUR.entityId);
      expect(view.versions.map((version) => [version.source, version.config.brightness])).toEqual([
        [VERSION_SOURCE.base, 80],
        [VERSION_SOURCE.homeace, 60],
      ]);
    });

    // Session 247 Fund 1: a writer without a version before (the battery notification) overwrote it
    it("an unseen change from outside that a compare read is never lost to an own save", async () => {
      const { service, target, clock } = setup();
      await service.list(FLUR.entityId);
      clock.now = T0 + MINUTE;
      target.configs.set(FLUR.key, flur(20));
      const load = target.loadStoredConfig.bind(target);
      const saving = { started: false };
      jest.spyOn(target, "loadStoredConfig").mockImplementation(async (ref) => {
        const config = await load(ref);
        if (!saving.started) {
          saving.started = true;
          target.configs.set(FLUR.key, flur(60));
          await service.recordSaved({ entityId: FLUR.entityId });
        }
        return config;
      });

      await service.compareAll(VERSION_SOURCE.outside);
      clock.now += MINUTE;
      await service.compareAll(VERSION_SOURCE.outside);

      const view = await service.list(FLUR.entityId);
      expect(view.versions.map((version) => [version.source, version.config.brightness])).toEqual([
        [VERSION_SOURCE.base, 80],
        [VERSION_SOURCE.homeace, 60],
        [VERSION_SOURCE.outside, 20],
        [VERSION_SOURCE.outside, 60],
      ]);
    });
  });

  it("compares the other entries when one history cannot be read", async () => {
    const { service, target, repository } = setup();
    const kueche: VersionRef = { kind: "automation", key: "1701", entityId: "automation.kueche" };
    target.refs = [FLUR, kueche];
    target.configs.set(kueche.key, { id: "1701", alias: "Küche" });
    const read = repository.read.bind(repository);
    jest
      .spyOn(repository, "read")
      .mockImplementation((key) =>
        key.key === FLUR.key ? Promise.reject(new Error("broken file")) : read(key),
      );

    await service.compareAll(VERSION_SOURCE.offline);

    expect((await read(kueche))?.versions).toHaveLength(1);
    expect(await repository.readLastSeen()).toBe(new Date(T0).toISOString());
  });

  it("names versions up to the limit and refuses unknown ones", async () => {
    const { service, target, clock } = setup();
    await service.list(FLUR.entityId);
    for (let step = 1; step <= MAX_NAMED_VERSIONS; step++) {
      clock.now = T0 + step * MINUTE;
      target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: step });
      await service.compareAll(VERSION_SOURCE.outside);
    }
    const view = await service.list(FLUR.entityId);
    for (const version of view.versions.slice(0, MAX_NAMED_VERSIONS)) {
      await service.name({
        entityId: FLUR.entityId,
        versionId: version.id,
        name: `Stand ${version.id}`,
      });
    }

    const lastId = view.versions.at(-1)?.id ?? "";
    await expect(
      service.name({ entityId: FLUR.entityId, versionId: lastId, name: "einer zu viel" }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.name({ entityId: FLUR.entityId, versionId: "gibt-es-nicht", name: "x" }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("closes the open version on request", async () => {
    const { service, target } = setup();
    await service.list(FLUR.entityId);
    target.configs.set(FLUR.key, { id: "1700", alias: "Flur", brightness: 70 });
    await service.recordSaved({ entityId: FLUR.entityId });

    const view = await service.closeOpen(FLUR.entityId);

    expect(view.openVersionId).toBeNull();
  });
});
