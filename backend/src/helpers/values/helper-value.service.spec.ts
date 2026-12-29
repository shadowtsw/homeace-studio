import { HttpException, Logger } from "@nestjs/common";

import type { HelperValueCommand } from "../../core/helpers/helperValue";
import { HaCommandError } from "../../ha/ha-command.error";
import { HelperValueService } from "./helper-value.service";
import type { HelperState, HelperValuesRepository } from "./helper-values.repository";

const SECRET = "hunter2-secret";

const NUMBER = { min: 0, max: 100, step: 5 };
const TEXT = { min: 0, max: 100, mode: "password", pattern: "[a-z]+" };

const stateOf = (state: string, attributes: Record<string, unknown>): HelperState => ({
  state,
  attributes,
  lastChanged: 1,
});

/** HA with one helper; `after` is what it has once a service was called. */
function setup({ before, after }: { before: HelperState | null; after?: HelperState | null }) {
  const helpers = {
    findState: jest.fn<Promise<HelperState | null>, [string]>().mockResolvedValue(before),
    isRegistered: jest.fn<Promise<boolean>, [string]>().mockResolvedValue(true),
    callService: jest.fn<Promise<void>, Parameters<HelperValuesRepository["callService"]>>(() => {
      if (after !== undefined) helpers.findState.mockResolvedValue(after);
      return Promise.resolve();
    }),
  };

  return { helpers, service: new HelperValueService(helpers) };
}

type Refusal = { status: number; body: Record<string, unknown> };

async function refusalOf(work: Promise<unknown>): Promise<Refusal> {
  try {
    await work;
  } catch (error) {
    if (!(error instanceof HttpException)) throw error;
    return { status: error.getStatus(), body: error.getResponse() as Record<string, unknown> };
  }
  throw new Error("not refused");
}

describe("HelperValueService", () => {
  const logged: string[] = [];

  beforeAll(() => {
    const keep = (...parts: unknown[]) => void logged.push(parts.map(String).join(" "));
    Logger.overrideLogger({ log: keep, warn: keep, error: keep, debug: keep, verbose: keep });
  });
  beforeEach(() => {
    logged.length = 0;
  });
  afterAll(() => {
    Logger.overrideLogger(false);
  });

  it.each([
    "light.kitchen",
    "input_boolean.guest",
    "input_button.go",
    "schedule.week",
    "lock.door",
  ])("refuses %s without asking HA", async (entityId) => {
    const { helpers, service } = setup({ before: stateOf("on", {}) });

    const set = await refusalOf(service.set({ entityId, command: "set", value: "off" }));
    const read = await refusalOf(service.read(entityId));

    expect(set).toMatchObject({ status: 400, body: { message: "ENTRY_ACTION_UNSUPPORTED" } });
    expect(read).toMatchObject({ status: 400, body: { message: "ENTRY_ACTION_UNSUPPORTED" } });
    expect(helpers.findState).not.toHaveBeenCalled();
    expect(helpers.callService).not.toHaveBeenCalled();
  });

  it.each<[string, HelperValueCommand]>([
    ["input_number.level", "increment"],
    ["input_text.note", "reset"],
    ["counter.laps", "start"],
    ["timer.tea", "set"],
  ])(
    "refuses for %s a command of another kind (%s) without asking HA",
    async (entityId, command) => {
      const { helpers, service } = setup({ before: stateOf("1", NUMBER) });

      const refusal = await refusalOf(service.set({ entityId, command }));

      expect(refusal.body).toMatchObject({
        message: "ENTRY_ACTION_UNSUPPORTED",
        params: { entityId, action: command },
      });
      expect(helpers.findState).not.toHaveBeenCalled();
    },
  );

  it.each<[string, HelperValueCommand, unknown, HelperState, string, Record<string, unknown>]>([
    ["input_number.a", "set", 7, stateOf("5", NUMBER), "set_value", { value: 7 }],
    ["input_text.a", "set", "abc", stateOf("x", TEXT), "set_value", { value: "abc" }],
    [
      "input_select.a",
      "set",
      "b",
      stateOf("a", { options: ["a", "b"] }),
      "select_option",
      { option: "b" },
    ],
    [
      "input_datetime.a",
      "set",
      { date: "2026-12-30", time: "07:30" },
      stateOf("2026-12-29 00:00:00", { has_date: true, has_time: true }),
      "set_datetime",
      { date: "2026-12-30", time: "07:30:00" },
    ],
    ["counter.a", "set", 4, stateOf("1", { step: 1 }), "set_value", { value: 4 }],
    ["counter.a", "increment", undefined, stateOf("1", { step: 1 }), "increment", {}],
    [
      "timer.a",
      "start",
      "00:10:00",
      stateOf("idle", { duration: "0:05:00" }),
      "start",
      { duration: "00:10:00" },
    ],
    ["timer.a", "pause", undefined, stateOf("active", { duration: "0:05:00" }), "pause", {}],
  ])("calls the one service for %s %s", async (entityId, command, value, before, service, data) => {
    const { helpers, service: values } = setup({ before, after: { ...before, lastChanged: 2 } });

    await values.set({ entityId, command, value });

    expect(helpers.callService.mock.calls).toEqual([
      [{ domain: entityId.split(".")[0], service, data, entityId }],
    ]);
  });

  it("refuses a value outside the limits HA has now, with the limit for the form", async () => {
    const { helpers, service } = setup({ before: stateOf("5", NUMBER) });

    const refusal = await refusalOf(
      service.set({ entityId: "input_number.level", command: "set", value: 101 }),
    );

    expect(refusal).toEqual({
      status: 400,
      body: {
        message: "HELPER_VALUE_INVALID",
        params: { entityId: "input_number.level" },
        problems: [{ code: "aboveMax", path: "value", params: { limit: 100 } }],
      },
    });
    expect(helpers.callService).not.toHaveBeenCalled();
  });

  it("says what the helper cannot do as it stands now", async () => {
    const { helpers, service } = setup({ before: stateOf("3", { step: 1, maximum: 3 }) });

    const refusal = await refusalOf(
      service.set({ entityId: "counter.laps", command: "increment" }),
    );

    expect(refusal).toMatchObject({ status: 409, body: { message: "HELPER_VALUE_NOT_NOW" } });
    expect(helpers.callService).not.toHaveBeenCalled();
  });

  it("notices when HA says nothing and keeps the old value, and asks about a pattern", async () => {
    const kept = async (entityId: string, before: HelperState, value: unknown) =>
      refusalOf(setup({ before }).service.set({ entityId, command: "set", value }));
    const noPattern = { ...TEXT, pattern: null };

    expect(await kept("input_text.note", stateOf("old", TEXT), "new")).toMatchObject({
      status: 409,
      body: { message: "HELPER_VALUE_NOT_TAKEN" },
    });
    expect(await kept("input_text.note", stateOf("old", noPattern), "new")).toMatchObject({
      status: 409,
      body: { message: "HELPER_VALUE_REFUSED" },
    });
    expect(await kept("input_number.level", stateOf("5", NUMBER), 6)).toMatchObject({
      body: { message: "HELPER_VALUE_REFUSED" },
    });
  });

  it("takes setting the value it already has, and one an automation changed again", async () => {
    const before = stateOf("5.0", NUMBER);
    const same = setup({ before });
    const moved = setup({ before, after: { ...before, lastChanged: 2 } });
    const set = (service: HelperValueService, value: number) =>
      service.set({ entityId: "input_number.level", command: "set", value });

    expect(await set(same.service, 5)).toMatchObject({ now: 5 });
    expect(await set(moved.service, 60)).toMatchObject({ now: 5 });
  });

  it("takes the word 'unknown' as a text", async () => {
    const { service } = setup({ before: stateOf("unknown", TEXT) });

    const value = await service.set({
      entityId: "input_text.note",
      command: "set",
      value: "unknown",
    });

    expect(value).toMatchObject({ isAvailable: true, now: null });
  });

  it("does not set a helper without a value, and tells a missing one apart", async () => {
    const { helpers, service } = setup({ before: null });
    const set = () => service.set({ entityId: "counter.laps", command: "increment" });

    expect(await refusalOf(set())).toMatchObject({
      status: 409,
      body: { message: "HELPER_VALUE_UNAVAILABLE" },
    });
    expect(await service.read("counter.laps")).toEqual({ kind: "counter", isAvailable: false });

    helpers.isRegistered.mockResolvedValue(false);
    expect(await refusalOf(set())).toMatchObject({
      status: 404,
      body: { message: "ENTRY_NOT_FOUND" },
    });
    expect(helpers.callService).not.toHaveBeenCalled();
  });

  it("keeps the value out of the log and out of every answer", async () => {
    const entityId = "input_text.note";
    const set = (service: HelperValueService, value: unknown = SECRET) =>
      service.set({ entityId, command: "set", value });
    const before = stateOf("old", TEXT);

    await set(setup({ before, after: stateOf(SECRET, TEXT) }).service);
    const ignored = await refusalOf(set(setup({ before }).service));
    const tooLong = await refusalOf(set(setup({ before }).service, SECRET.repeat(20)));
    const refusing = setup({ before });
    refusing.helpers.callService.mockRejectedValue(
      new HaCommandError("invalid_format", `Invalid value: ${SECRET}`),
    );
    const refused = await refusalOf(set(refusing.service));

    expect(refused).toMatchObject({ status: 409, body: { message: "HELPER_VALUE_REFUSED" } });
    expect(logged).toHaveLength(3);
    expect(JSON.stringify([logged, ignored, tooLong, refused])).not.toContain(SECRET);
  });

  it("passes on that HA cannot be reached", async () => {
    const { helpers, service } = setup({ before: stateOf("5", NUMBER) });
    helpers.callService.mockRejectedValue(new Error("gone"));

    await expect(
      service.set({ entityId: "input_number.level", command: "set", value: 10 }),
    ).rejects.toThrow("gone");
  });
});
