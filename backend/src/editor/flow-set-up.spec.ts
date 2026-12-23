import { Logger } from "@nestjs/common";

import { HaCommandError } from "../ha/ha-command.error";
import { HA_ERROR_CODE } from "../ha/ha.constants";
import type { HaEntityRegistryEntry } from "../ha/ha.types";
import { FLOW_SET_UP } from "./editor.model";
import { FlowSetUp, SET_UP_ATTEMPTS } from "./flow-set-up";
import type { EditorRepository } from "./repositories/editor.repository";

const AUTOMATION = "automation.flur";
const SCRIPT = "script.flur";
const notFound = () => new HaCommandError(HA_ERROR_CODE.notFound, "Entity not found");

/** A HA that sets a flow up only once it reloads, like the real one (Fund 112). */
function setup({
  disabledBy = null,
  refusesId = false,
  setsUp = true,
}: { disabledBy?: string | null; refusesId?: boolean; setsUp?: boolean } = {}) {
  /** The kinds HA has loaded again since the entries were enabled. */
  const loaded = new Set<string>();
  const reloadFlows = jest.fn(({ kind, uniqueId }: { kind: string; uniqueId?: string }) => {
    if (uniqueId && refusesId) return Promise.reject(new HaCommandError("invalid_format", "extra"));
    if (setsUp) loaded.add(kind);
    return Promise.resolve();
  });
  const loadConfig = jest.fn(({ kind }: { kind: string }) =>
    loaded.has(kind) ? Promise.resolve({}) : Promise.reject(notFound()),
  );
  const loadRegistryEntries = jest.fn((ids: string[]) =>
    Promise.resolve(
      Object.fromEntries(
        ids.map((id) => [
          id,
          { entity_id: id, unique_id: "1700", disabled_by: disabledBy } as HaEntityRegistryEntry,
        ]),
      ),
    ),
  );
  const pause = jest.fn(() => Promise.resolve());
  const editor = { reloadFlows, loadConfig, loadRegistryEntries } as unknown as EditorRepository;

  return {
    service: new FlowSetUp(editor, pause),
    reloadFlows,
    loadConfig,
    loadRegistryEntries,
    pause,
  };
}

describe("FlowSetUp.afterEnabled", () => {
  it("lets HA set up only the enabled automation, by its id", async () => {
    const { service, reloadFlows } = setup();

    await expect(service.afterEnabled(AUTOMATION)).resolves.toBe(FLOW_SET_UP.done);

    expect(reloadFlows.mock.calls).toEqual([[{ kind: "automation", uniqueId: "1700" }]]);
  });

  it("reloads all scripts: HA knows no narrower way for them", async () => {
    const { service, reloadFlows } = setup();

    await expect(service.afterEnabled(SCRIPT)).resolves.toBe(FLOW_SET_UP.done);

    expect(reloadFlows.mock.calls).toEqual([[{ kind: "script" }]]);
  });

  // H2 of the counter-review: the answer said "done" like for the one automation, and nothing was logged
  it("reloads all automations when HA refuses the id, and says so: in the answer and the log", async () => {
    const { service, reloadFlows } = setup({ refusesId: true });
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    await expect(service.afterEnabled(AUTOMATION)).resolves.toBe(FLOW_SET_UP.doneAll);

    expect(warn).toHaveBeenCalledWith(expect.stringContaining("reloading all automations"));
    warn.mockRestore();

    expect(reloadFlows.mock.calls).toEqual([
      [{ kind: "automation", uniqueId: "1700" }],
      [{ kind: "automation" }],
    ]);
  });

  it("says pending when HA has not set it up after reloading, and stops asking", async () => {
    const { service, loadConfig, pause } = setup({ setsUp: false });

    await expect(service.afterEnabled(AUTOMATION)).resolves.toBe(FLOW_SET_UP.pending);

    expect(pause).toHaveBeenCalledTimes(SET_UP_ATTEMPTS - 1);
    // Once before the reload, then once per attempt
    expect(loadConfig).toHaveBeenCalledTimes(SET_UP_ATTEMPTS + 1);
  });

  it("says pending instead of throwing when HA fails: the entry is enabled by then", async () => {
    const { service, reloadFlows } = setup();
    reloadFlows.mockRejectedValue(new Error("socket closed"));

    await expect(service.afterEnabled(SCRIPT)).resolves.toBe(FLOW_SET_UP.pending);
  });

  // Fund 1 of the counter-review of Session 154: a first question HA did not answer was "nothing
  // to do", so no toast at all for an entry that is enabled and cannot run
  it("says pending when HA fails at the first question: nobody knows whether it is set up", async () => {
    const registryDown = setup();
    registryDown.loadRegistryEntries.mockRejectedValue(new Error("socket closed"));
    const configDown = setup();
    configDown.loadConfig.mockRejectedValue(new Error("timeout"));
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    await expect(registryDown.service.afterEnabled(AUTOMATION)).resolves.toBe(FLOW_SET_UP.pending);
    await expect(configDown.service.afterEnabled(SCRIPT)).resolves.toBe(FLOW_SET_UP.pending);

    expect(registryDown.reloadFlows).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(AUTOMATION));
    warn.mockRestore();
  });

  it("reloads nothing for a flow that is set up already", async () => {
    const { service, reloadFlows, loadConfig } = setup();
    loadConfig.mockResolvedValue({});

    await expect(service.afterEnabled(AUTOMATION)).resolves.toBeNull();

    expect(reloadFlows).not.toHaveBeenCalled();
  });

  it("reloads nothing while the entry is still disabled, nor for other kinds", async () => {
    const { service, reloadFlows } = setup({ disabledBy: "user" });

    await expect(service.afterEnabled(AUTOMATION)).resolves.toBeNull();
    await expect(service.afterEnabled("light.flur")).resolves.toBeNull();

    expect(reloadFlows).not.toHaveBeenCalled();
  });
});

// Fund 5 of the counter-review of Session 149: several enabled in one go were one reload each
// (15 scripts: 15 times all scripts) and up to 5 s of waiting each
describe("FlowSetUp.afterEnabledMany", () => {
  const SCRIPTS = ["script.a", "script.b", "script.c"];
  const AUTOMATIONS = ["automation.a", "automation.b"];

  it("reloads the scripts once for all of them, and each automation by its id", async () => {
    const { service, reloadFlows } = setup();

    const results = await service.afterEnabledMany([...SCRIPTS, ...AUTOMATIONS, "light.a"]);

    expect(Object.fromEntries(results)).toEqual(
      Object.fromEntries([...SCRIPTS, ...AUTOMATIONS].map((id) => [id, FLOW_SET_UP.done])),
    );
    expect(reloadFlows.mock.calls.map(([options]) => options)).toEqual([
      { kind: "automation", uniqueId: "1700" },
      { kind: "script" },
      { kind: "automation", uniqueId: "1700" },
    ]);
  });

  it("reloads all automations once when HA refuses the id, and says so for each", async () => {
    const { service, reloadFlows } = setup({ refusesId: true });
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const results = await service.afterEnabledMany(AUTOMATIONS);

    warn.mockRestore();
    expect([...results.values()]).toEqual([FLOW_SET_UP.doneAll, FLOW_SET_UP.doneAll]);
    expect(reloadFlows.mock.calls.map(([options]) => options)).toEqual([
      { kind: "automation", uniqueId: "1700" },
      { kind: "automation" },
    ]);
  });

  it("waits once for all of them, not once per entry", async () => {
    const { service, pause, reloadFlows } = setup({ setsUp: false });
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const results = await service.afterEnabledMany(SCRIPTS);

    expect([...results.values()]).toEqual(SCRIPTS.map(() => FLOW_SET_UP.pending));
    expect(reloadFlows).toHaveBeenCalledTimes(1);
    expect(pause).toHaveBeenCalledTimes(SET_UP_ATTEMPTS - 1);
    // The log names which ones are not there
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(SCRIPTS.join(", ")));
    warn.mockRestore();
  });

  it("says which kind is not there when HA refuses one reload: the other one is done", async () => {
    const { service, reloadFlows, pause } = setup();
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const reload = reloadFlows.getMockImplementation();
    reloadFlows.mockImplementation((options: { kind: string; uniqueId?: string }) =>
      options.kind === "script"
        ? Promise.reject(new HaCommandError("home_assistant_error", "Cannot quick reload"))
        : (reload?.(options) ?? Promise.resolve()),
    );

    const results = await service.afterEnabledMany(["script.a", "automation.a"]);

    warn.mockRestore();
    expect(Object.fromEntries(results)).toEqual({
      "script.a": FLOW_SET_UP.pending,
      "automation.a": FLOW_SET_UP.done,
    });
    // Nobody waits for a kind HA refused to load
    expect(pause).not.toHaveBeenCalled();
  });

  it("says pending for each when HA fails at the first question, and not for other kinds", async () => {
    const { service, loadRegistryEntries } = setup();
    loadRegistryEntries.mockRejectedValue(new Error("socket closed"));
    const warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);

    const results = await service.afterEnabledMany([...SCRIPTS, "light.a"]);

    warn.mockRestore();
    expect(Object.fromEntries(results)).toEqual(
      Object.fromEntries(SCRIPTS.map((id) => [id, FLOW_SET_UP.pending])),
    );
  });

  it("leaves out what had nothing to do, and asks the registry once", async () => {
    const { service, reloadFlows } = setup({ disabledBy: "user" });

    await expect(service.afterEnabledMany([...SCRIPTS, "light.a"])).resolves.toEqual(new Map());
    await expect(service.afterEnabledMany([])).resolves.toEqual(new Map());

    expect(reloadFlows).not.toHaveBeenCalled();
  });
});
