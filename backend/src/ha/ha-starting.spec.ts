import { HaCommandError } from "./ha-command.error";
import { errorOfRefusal, HA_UNKNOWN_COMMAND_CODE } from "./ha-starting";
import { HaTimeoutError } from "./ha-timeout.error";
import { HaUnreachableError } from "./ha-unreachable.error";

const unknown = (): HaCommandError =>
  new HaCommandError(HA_UNKNOWN_COMMAND_CODE, "Unknown command.");
const TYPE = "automation/config";

describe("errorOfRefusal", () => {
  it("does not ask HA for any other refusal, nor about get_config itself", async () => {
    const askConfig = jest.fn();
    const notFound = new HaCommandError("not_found", "Entity not found");
    const error = unknown();

    expect(await errorOfRefusal({ error: notFound, type: TYPE, askConfig })).toBe(notFound);
    expect(await errorOfRefusal({ error, type: "get_config", askConfig })).toBe(error);
    expect(askConfig).not.toHaveBeenCalled();
  });

  it.each(["NOT_RUNNING", "STARTING", "STOPPING", "FINAL_WRITE", "STOPPED"])(
    'takes "Unknown command" in the state %s as HA not reachable',
    async (state) => {
      const error = unknown();
      const askConfig = jest.fn().mockResolvedValue({ state, version: "2026.12.3" });

      const result = await errorOfRefusal({ error, type: TYPE, askConfig });

      expect(result).toBeInstanceOf(HaUnreachableError);
      expect(result.cause).toBe(error);
      expect(askConfig).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["a started HA", { state: "RUNNING" }],
    ["an answer without a state", { version: "2026.12.3" }],
    ["a state that is no text", { state: 1 }],
    ["no answer at all", null],
  ])("keeps the command's own error for %s", async (_name, config) => {
    const error = unknown();

    const result = await errorOfRefusal({
      error,
      type: TYPE,
      askConfig: () => Promise.resolve(config),
    });

    expect(result).toBe(error);
  });

  it("says the drop when HA went away while asked; any other failure of the question changes nothing", async () => {
    const error = unknown();
    const gone = new HaUnreachableError("Home Assistant disconnected");
    const failing = (reason: Error) => () => Promise.reject(reason);

    expect(await errorOfRefusal({ error, type: TYPE, askConfig: failing(gone) })).toBe(gone);
    expect(
      await errorOfRefusal({ error, type: TYPE, askConfig: failing(new HaTimeoutError("x")) }),
    ).toBe(error);
    expect(
      await errorOfRefusal({
        error,
        type: TYPE,
        askConfig: failing(new HaCommandError("unauthorized", "Unauthorized")),
      }),
    ).toBe(error);
  });
});
