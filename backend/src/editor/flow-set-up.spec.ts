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
  let isSetUp = false;
  const reloadFlows = jest.fn(({ uniqueId }: { uniqueId?: string }) => {
    if (uniqueId && refusesId) return Promise.reject(new HaCommandError("invalid_format", "extra"));
    isSetUp = setsUp;
    return Promise.resolve();
  });
  const loadConfig = jest.fn(() => (isSetUp ? Promise.resolve({}) : Promise.reject(notFound())));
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

  return { service: new FlowSetUp(editor, pause), reloadFlows, loadConfig, pause };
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

    expect(pause).toHaveBeenCalledTimes(SET_UP_ATTEMPTS);
    // Once before the reload, then once per attempt
    expect(loadConfig).toHaveBeenCalledTimes(SET_UP_ATTEMPTS + 1);
  });

  it("says pending instead of throwing when HA fails: the entry is enabled by then", async () => {
    const { service, reloadFlows } = setup();
    reloadFlows.mockRejectedValue(new Error("socket closed"));

    await expect(service.afterEnabled(SCRIPT)).resolves.toBe(FLOW_SET_UP.pending);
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
