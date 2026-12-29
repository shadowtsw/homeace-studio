import { HttpException, Logger } from "@nestjs/common";

import type { ValueHelperKind } from "../../core/helpers/helperValue";
import { createDemoHome } from "../../demo/demo-home";
import { DemoHaConnectionService } from "../../demo/demo-ha.services";
import { FakeHa } from "../../demo/fake-ha";
import { HaHelperValuesRepository } from "./ha-helper-values.repository";
import { HelperValueService } from "./helper-value.service";

const SEEDED: Record<ValueHelperKind, string> = {
  input_number: "input_number.terrace_brightness",
  input_text: "input_text.welcome_message",
  input_select: "input_select.washing_machine_status",
  input_datetime: "input_datetime.wake_up_time",
  counter: "counter.solar_surplus_days",
  timer: "timer.terrace_light_delay",
};

/** The demo home through the real repository: what the click case and the demo itself do. */
function setup() {
  const fake = new FakeHa(createDemoHome());
  const service = new HelperValueService(
    new HaHelperValuesRepository(new DemoHaConnectionService(fake)),
  );
  const create = (type: string, payload: Record<string, unknown>) =>
    fake.call({ type: `${type}/create`, payload });

  return { fake, service, create };
}

async function messageOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (!(error instanceof HttpException)) throw error;
    return (error.getResponse() as { message: string }).message;
  }
  throw new Error("not refused");
}

describe("the value of a helper in the demo home", () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it("reads all six kinds", async () => {
    const { service } = setup();

    for (const [kind, entityId] of Object.entries(SEEDED)) {
      expect(await service.read(entityId)).toMatchObject({ kind, isAvailable: true });
    }
  });

  it("sets a number, a text, an option and a time", async () => {
    const { service } = setup();
    const set = (entityId: string, value: unknown) =>
      service.set({ entityId, command: "set", value });

    expect(await set(SEEDED.input_number, 42)).toMatchObject({ now: 42 });
    expect(await set(SEEDED.input_text, "Hello")).toMatchObject({ now: "Hello" });
    expect(await set(SEEDED.input_select, "Done")).toMatchObject({ now: "Done" });
    expect(await set(SEEDED.input_datetime, { time: "07:15" })).toMatchObject({
      time: "07:15:00",
      date: null,
    });
  });

  it("counts, resets and starts, pauses, goes on with and ends a timer", async () => {
    const { service } = setup();
    const count = (command: "increment" | "decrement" | "reset") =>
      service.set({ entityId: SEEDED.counter, command });
    const time = (command: "start" | "pause" | "cancel" | "finish", value?: string) =>
      service.set({ entityId: SEEDED.timer, command, value });

    expect(await count("increment")).toMatchObject({ now: 24 });
    expect(await count("decrement")).toMatchObject({ now: 23 });
    expect(await count("reset")).toMatchObject({ now: 0 });
    expect(await count("reset")).toMatchObject({ now: 0 });

    expect(await time("start", "00:10:00")).toMatchObject({ now: "active", duration: "0:10:00" });
    expect(await time("pause")).toMatchObject({ now: "paused" });
    expect(await time("start")).toMatchObject({ now: "active", duration: "0:10:00" });
    expect(await time("cancel")).toMatchObject({ now: "idle", duration: "0:05:00" });
    expect(await messageOf(time("pause"))).toBe("HELPER_VALUE_NOT_NOW");
  });

  it("sets helpers that were just created", async () => {
    const { service, create } = setup();
    create("input_number", { name: "Fan", min: 5, max: 10, step: 1, mode: "box" });
    create("input_text", { name: "Note", min: 0, max: 20 });
    create("input_select", { name: "Mood", options: ["calm", "loud"] });
    create("input_datetime", { name: "Trip", has_date: true, has_time: true });
    create("counter", { name: "Laps", initial: 2, step: 1, maximum: 3 });
    create("timer", { name: "Tea", duration: "00:03:00" });

    expect(await service.read("input_number.fan")).toMatchObject({ now: 5, min: 5, max: 10 });
    expect(await service.read("input_text.note")).toMatchObject({ now: null });
    expect(await service.read("input_select.mood")).toMatchObject({ now: "calm" });
    expect(await service.read("timer.tea")).toMatchObject({ now: "idle", duration: "0:03:00" });

    const trip = { date: "2027-02-28", time: "08:00:00" };
    expect(
      await service.set({ entityId: "input_datetime.trip", command: "set", value: trip }),
    ).toMatchObject(trip);
    expect(await service.set({ entityId: "counter.laps", command: "increment" })).toMatchObject({
      now: 3,
    });
    expect(await messageOf(service.set({ entityId: "counter.laps", command: "increment" }))).toBe(
      "HELPER_VALUE_NOT_NOW",
    );
  });

  it("says that a disabled helper has no value and that a missing one is not there", async () => {
    const { fake, service } = setup();
    fake.call({
      type: "config/entity_registry/update",
      payload: { entity_id: SEEDED.counter, disabled_by: "user" },
    });

    expect(await service.read(SEEDED.counter)).toEqual({ kind: "counter", isAvailable: false });
    expect(await messageOf(service.set({ entityId: SEEDED.counter, command: "increment" }))).toBe(
      "HELPER_VALUE_UNAVAILABLE",
    );
    expect(await messageOf(service.read("counter.nothing"))).toBe("ENTRY_NOT_FOUND");
  });
});
