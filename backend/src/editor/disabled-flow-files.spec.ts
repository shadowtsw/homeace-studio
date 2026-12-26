import { Logger } from "@nestjs/common";
import { Subject } from "rxjs";

import type { HaConnectionService } from "../ha/ha-connection.service";
import type { HaEntityRegistryEntry, HaEvent } from "../ha/ha.types";
import { DisabledFlowFiles, reloadedBy } from "./disabled-flow-files";
import type { StoredRef } from "./repositories/editor.repository";

const entry = (entityId: string, uniqueId: string, disabledBy: string | null = "user") =>
  ({
    entity_id: entityId,
    platform: entityId.split(".")[0],
    unique_id: uniqueId,
    disabled_by: disabledBy,
  }) as HaEntityRegistryEntry;

const REGISTRY = [
  entry("automation.a", "1"),
  entry("automation.b", "2"),
  entry("script.c", "c"),
  entry("automation.on", "3", null),
  entry("light.off", "4"),
  // A YAML automation without `id`: no file hands it out
  entry("automation.yaml_only", ""),
];

function setup() {
  /** Reads of one file running at the same moment, at most. */
  const busy = { now: 0, most: 0 };
  const answers: { fails: boolean } = { fails: false };
  const loadStoredConfig = jest.fn(async ({ kind, key }: StoredRef) => {
    busy.now += 1;
    busy.most = Math.max(busy.most, busy.now);
    await Promise.resolve();
    busy.now -= 1;
    if (answers.fails) throw new Error("Home Assistant does not answer");
    // "2" is in no file HA hands out (a package)
    return key === "2" ? null : { alias: `${kind} ${key}` };
  });
  const storedWritten$ = new Subject<StoredRef>();
  const handlers: {
    event?: (event: HaEvent) => void;
    restored?: () => void;
    dropped?: () => void;
  } = {};
  const ha = {
    subscribe: ({ handler }: { handler: (event: HaEvent) => void }) => (handlers.event = handler),
    onRestored: (handler: () => void) => (handlers.restored = handler),
    onEventDropped: (handler: () => void) => (handlers.dropped = handler),
  } as unknown as HaConnectionService;
  const files = new DisabledFlowFiles({ loadStoredConfig, storedWritten$ }, ha);
  files.onModuleInit();
  let changes = 0;
  files.changed$.subscribe(() => (changes += 1));
  const read = () => loadStoredConfig.mock.calls.map(([ref]) => `${ref.kind}:${ref.key}`);
  const call = (data: Record<string, unknown>) =>
    handlers.event?.({ event_type: "call_service", data });

  return {
    files,
    loadStoredConfig,
    storedWritten$,
    handlers,
    busy,
    answers,
    read,
    call,
    changes: () => changes,
  };
}

// Fund 4 of the counter-review of Session 149: HA parses the whole file for every flow it hands out
describe("DisabledFlowFiles", () => {
  it("reads the flows the registry has as disabled, one after the other per file", async () => {
    const { files, busy, read } = setup();

    const stored = await files.storedOf(REGISTRY);

    expect(Object.fromEntries(stored)).toEqual({
      "automation.a": { alias: "automation 1" },
      "script.c": { alias: "script c" },
    });
    expect(read().sort()).toEqual(["automation:1", "automation:2", "script:c"]);
    // Two files, so two at most; never two of the same file
    expect(busy.most).toBeLessThanOrEqual(2);
  });

  it("keeps what it read, also that a file does not have a flow", async () => {
    const { files, loadStoredConfig } = setup();
    await files.storedOf(REGISTRY);

    const again = await files.storedOf(REGISTRY);

    expect(loadStoredConfig).toHaveBeenCalledTimes(3);
    expect([...again.keys()]).toEqual(["automation.a", "script.c"]);
  });

  it("shares a read in progress", async () => {
    const { files, loadStoredConfig } = setup();

    await Promise.all([files.storedOf(REGISTRY), files.storedOf(REGISTRY)]);

    expect(loadStoredConfig).toHaveBeenCalledTimes(3);
  });

  // Fund 2 of the counter-review of Session 154: a read that failed looked like "in no file"
  it("tells a read HA did not answer apart from a file that does not have the flow", async () => {
    const { files, answers } = setup();
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    expect((await files.filesOf(REGISTRY)).failed).toEqual([]);
    files.forget();
    answers.fails = true;
    const { stored, failed } = await files.filesOf(REGISTRY);

    expect(stored.size).toBe(0);
    expect(failed.sort()).toEqual(["automation.a", "automation.b", "script.c"]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("automation.a"));
    warn.mockRestore();
  });

  it("does not keep a read HA did not answer", async () => {
    const { files, answers, loadStoredConfig } = setup();
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    answers.fails = true;
    expect((await files.storedOf(REGISTRY)).size).toBe(0);
    warn.mockRestore();

    answers.fails = false;

    expect((await files.storedOf(REGISTRY)).size).toBe(2);
    expect(loadStoredConfig).toHaveBeenCalledTimes(6);
  });

  it("reads one automation again after HA reloaded it by its id", async () => {
    const { files, read, call, changes } = setup();
    await files.storedOf(REGISTRY);

    call({ domain: "automation", service: "reload", service_data: { id: "1" } });
    await files.storedOf(REGISTRY);

    expect(read().slice(3)).toEqual(["automation:1"]);
    expect(changes()).toBe(1);
  });

  it("reads every script again after HA reloaded its scripts, and no automation", async () => {
    const { files, read, call } = setup();
    await files.storedOf(REGISTRY);

    call({ domain: "script", service: "reload", service_data: {} });
    await files.storedOf(REGISTRY);

    expect(read().slice(3)).toEqual(["script:c"]);
  });

  it("keeps everything through any other service call", async () => {
    const { files, loadStoredConfig, call, changes } = setup();
    await files.storedOf(REGISTRY);

    call({ domain: "light", service: "turn_on", service_data: { entity_id: "light.a" } });
    call({ domain: "automation", service: "trigger", service_data: { entity_id: "automation.a" } });
    call({ domain: "scene", service: "reload", service_data: {} });
    await files.storedOf(REGISTRY);

    expect(loadStoredConfig).toHaveBeenCalledTimes(3);
    expect(changes()).toBe(0);
  });

  it("reads a flow again at once after HomeAce wrote it", async () => {
    const { files, read, storedWritten$ } = setup();
    await files.storedOf(REGISTRY);

    storedWritten$.next({ kind: "script", key: "c" });
    await files.storedOf(REGISTRY);

    expect(read().slice(3)).toEqual(["script:c"]);
  });

  it.each(["restored", "dropped"] as const)(
    "reads everything again after the connection was %s: a reload may have been missed",
    async (sign) => {
      const { files, loadStoredConfig, handlers } = setup();
      await files.storedOf(REGISTRY);

      handlers[sign]?.();
      await files.storedOf(REGISTRY);

      expect(loadStoredConfig).toHaveBeenCalledTimes(6);
    },
  );

  it("drops a flow that is enabled again: disabled later, its file is read anew", async () => {
    const { files, read } = setup();
    await files.storedOf(REGISTRY);

    await files.storedOf(REGISTRY.filter((item) => item.entity_id !== "script.c"));
    await files.storedOf(REGISTRY);

    expect(read().slice(3)).toEqual(["script:c"]);
  });
});

describe("reloadedBy", () => {
  it("names the kind, and the id when HA reloads one automation", () => {
    const of = (data: Record<string, unknown>) => reloadedBy({ data });

    expect(of({ domain: "automation", service: "reload", service_data: { id: "7" } })).toEqual({
      kind: "automation",
      key: "7",
    });
    expect(of({ domain: "automation", service: "reload" })).toEqual({ kind: "automation" });
    expect(of({ domain: "script", service: "reload", service_data: {} })).toEqual({
      kind: "script",
    });
    expect(of({ domain: "script", service: "turn_on" })).toBeNull();
    expect(of({ domain: "homeassistant", service: "reload_all" })).toBeNull();
  });
});
