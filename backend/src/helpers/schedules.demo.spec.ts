import { BadRequestException } from "@nestjs/common";

import { CategoriesService } from "../categories/categories.service";
import { HaCategoriesRepository } from "../categories/repositories/ha-categories.repository";
import { blocksOfWeek, weekOfBlocks } from "../core/schedules/scheduleBlocks";
import type { HaScheduleWeek } from "../core/schedules/scheduleFormat";
import { createDemoHome } from "../demo/demo-home";
import { DemoHaConnectionService } from "../demo/demo-ha.services";
import { FakeHa } from "../demo/fake-ha";
import { MemoryOverlayRepository } from "../demo/memory-overlay.repository";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaState } from "../ha/ha.types";
import type { GroupHelpersService } from "./groups/group-helpers.service";
import { HelpersService } from "./helpers.service";
import { HaHelpersRepository } from "./repositories/ha-helpers.repository";
import type { SwitchAsService } from "./switch-as/switch-as.service";
import type { TemplateHelpersService } from "./templates/template-helpers.service";

const LIVING_ROOM = "schedule.heating_living_room";
const EMPTY = {
  monday: [],
  tuesday: [],
  wednesday: [],
  thursday: [],
  friday: [],
  saturday: [],
  sunday: [],
};

/** The schedule helper through the real repository against the demo's fake HA. */
function setup() {
  const fake = new FakeHa(createDemoHome());
  const ha = new DemoHaConnectionService(fake);
  const overlay = new MemoryOverlayRepository({});
  const categories = new CategoriesService(new HaCategoriesRepository(ha), overlay);
  const service = new HelpersService(
    new HaHelpersRepository(ha),
    categories,
    overlay,
    () => Promise.resolve(),
    {} as GroupHelpersService,
    {} as SwitchAsService,
    {} as TemplateHelpersService,
  );
  const sent: { type: string; payload?: Record<string, unknown> }[] = [];
  const call = ha.call.bind(ha);
  ha.call = <T>(command: { type: string; payload?: Record<string, unknown> }) => {
    sent.push(command);
    return call<T>(command);
  };

  const stored = async (id: string) =>
    (await call<Record<string, unknown>[]>({ type: "schedule/list" })).find(
      (item) => item.id === id,
    );
  const state = async (entityId: string) =>
    (await call<HaState[]>({ type: HA_COMMAND.getStates })).find(
      (item) => item.entity_id === entityId,
    );
  const writes = () => sent.filter((command) => /^schedule\/(create|update)$/.test(command.type));

  return { service, stored, state, writes, call };
}

async function refusalOf(work: Promise<unknown>): Promise<{ message: string; params: unknown }> {
  try {
    await work;
  } catch (error) {
    if (error instanceof BadRequestException) {
      const response = error.getResponse() as { message: string; params?: unknown };
      return { message: response.message, params: response.params };
    }
    throw error;
  }
  throw new Error("Not refused");
}

describe("schedule helper (demo)", () => {
  it("reads the week as HA stores it; a block over midnight comes back whole", async () => {
    const { service } = setup();

    const view = await service.settings(LIVING_ROOM);
    const week = view.settings.week as HaScheduleWeek;

    expect(view.type).toBe("schedule");
    expect(week.friday).toContainEqual({
      from: "16:30:00",
      to: "24:00:00",
      data: { mode: "Comfort", temperature: 21.5 },
    });
    expect(weekOfBlocks(blocksOfWeek(week))).toEqual(week);
  });

  it("names HA's time zone with a schedule, not with other helpers", async () => {
    const { service } = setup();
    const schedule = await service.settings(LIVING_ROOM);
    const timer = await service.settings("timer.terrace_light_delay");

    expect(schedule.timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(timer).not.toHaveProperty("timeZone");
  });

  it("creates a schedule: blocks sorted, HH:MM:SS, the extras as attributes while it runs", async () => {
    const { service, stored, state } = setup();
    const allDay = { from: "00:00", to: "24:00", data: { mode: "Away", eco: true } };

    const { entityId } = await service.create({
      type: "schedule",
      name: "Away plan",
      settings: {
        week: {
          monday: [
            { from: "18:00", to: "19:00" },
            { from: "06:00", to: "07:30:15" },
          ],
          ...Object.fromEntries(
            ["tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
              day,
              [allDay],
            ]),
          ),
        },
      },
    });

    expect(entityId).toBe("schedule.away_plan");
    const item = await stored("away_plan");
    expect(item?.monday).toEqual([
      { from: "06:00:00", to: "07:30:15" },
      { from: "18:00:00", to: "19:00:00" },
    ]);
    expect(item?.sunday).toEqual([
      { from: "00:00:00", to: "24:00:00", data: { mode: "Away", eco: true } },
    ]);
    const now = await state(entityId);
    expect(["on", "off"]).toContain(now?.state);
    if (now?.state === "on" && new Date().getDay() !== 1) {
      expect(now.attributes).toMatchObject({ mode: "Away", eco: true });
    }
  });

  it("creates an empty schedule (HA keeps it off)", async () => {
    const { service, stored, state } = setup();

    await service.create({ type: "schedule", name: "Empty plan", settings: { week: {} } });

    expect(await stored("empty_plan")).toEqual({ id: "empty_plan", name: "Empty plan", ...EMPTY });
    expect((await state("schedule.empty_plan"))?.state).toBe("off");
  });

  it("saves the whole week with the name, so no day gets lost", async () => {
    const { service, stored, writes } = setup();

    await service.updateSettings({
      entityId: LIVING_ROOM,
      settings: { week: { sunday: [{ from: "09:00", to: "10:00" }] } },
    });

    const update = writes().at(-1);
    expect(update?.type).toBe("schedule/update");
    expect(update?.payload).toMatchObject({
      schedule_id: "heating_living_room",
      name: "Heating plan living room",
      ...EMPTY,
      sunday: [{ from: "09:00:00", to: "10:00:00" }],
    });
    expect((await stored("heating_living_room"))?.friday).toEqual([]);
  });

  const refused: [string, Record<string, unknown>, string, Record<string, unknown>][] = [
    [
      "an overlap",
      {
        monday: [
          { from: "06:00", to: "08:00" },
          { from: "07:00", to: "09:00" },
        ],
      },
      "SCHEDULE_OVERLAP",
      { code: "overlap", day: "monday", index: 1 },
    ],
    [
      "From after To",
      { monday: [{ from: "08:00", to: "06:00" }] },
      "SCHEDULE_TIME",
      { code: "order" },
    ],
    [
      "24:00 as a start",
      { monday: [{ from: "24:00", to: "24:00" }] },
      "SCHEDULE_TIME",
      { code: "time" },
    ],
    [
      "a name HA gives the entity",
      { monday: [{ from: "06:00", to: "08:00", data: { icon: "mdi:skull" } }] },
      "SCHEDULE_EXTRA_INVALID",
      { code: "dataKeyReserved", key: "icon" },
    ],
    [
      "a list value",
      { monday: [{ from: "06:00", to: "08:00", data: { a: [1] } }] },
      "SCHEDULE_EXTRA_INVALID",
      { code: "dataValue", key: "a" },
    ],
    ["an unknown day", { montag: [] }, "SCHEDULE_SHAPE", { code: "shape" }],
    [
      "an unknown field in a block",
      { monday: [{ from: "06:00", to: "08:00", id: "x" }] },
      "SCHEDULE_SHAPE",
      { code: "shape" },
    ],
  ];

  for (const [what, week, message, params] of refused) {
    it(`refuses ${what} before anything goes to HA`, async () => {
      const { service, writes } = setup();
      const before = writes().length;

      const refusal = await refusalOf(
        service.updateSettings({ entityId: LIVING_ROOM, settings: { week } }),
      );

      expect(refusal).toMatchObject({ message, params });
      expect(writes()).toHaveLength(before);
    });
  }

  it("refuses a create with a bad week; no schedule is made", async () => {
    const { service, stored } = setup();

    const refusal = await refusalOf(
      service.create({
        type: "schedule",
        name: "Bad plan",
        settings: { week: { monday: [{ from: "06:00", to: "06:00" }] } },
      }),
    );

    expect(refusal.message).toBe("SCHEDULE_TIME");
    expect(await stored("bad_plan")).toBeUndefined();
  });

  it("keeps extras HA has whose names break the rules, but takes no new ones", async () => {
    const { service, stored, call } = setup();
    const odd = { from: "06:00:00", to: "07:00:00", data: { "Mode X": "a", icon: "mdi:fire" } };
    await service.create({ type: "schedule", name: "Odd", settings: { week: {} } });
    // as if set in HA: HA takes any name
    await call({
      type: "schedule/update",
      payload: { schedule_id: "odd", name: "Odd", monday: [odd] },
    });

    await service.updateSettings({
      entityId: "schedule.odd",
      settings: { week: { monday: [odd], tuesday: [{ ...odd }] } },
    });
    expect((await stored("odd"))?.tuesday).toEqual([odd]);

    const refusal = await refusalOf(
      service.updateSettings({
        entityId: "schedule.odd",
        settings: { week: { monday: [{ ...odd, data: { "Mode Y": "b" } }] } },
      }),
    );
    expect(refusal).toMatchObject({ message: "SCHEDULE_EXTRA_INVALID", params: { key: "Mode Y" } });
  });

  it("copies a schedule with its week and deletes it again", async () => {
    const { service, stored, state } = setup();

    const copy = await service.copy({
      entityId: LIVING_ROOM,
      name: "Living room copy",
      categoryPath: null,
    });
    expect(copy.entityId).toBe("schedule.living_room_copy");
    const original = await stored("heating_living_room");
    const week = Object.fromEntries(
      Object.entries(original ?? {}).filter(([key]) => key !== "id" && key !== "name"),
    );
    expect(await stored("living_room_copy")).toMatchObject(week);

    await service.delete(copy.entityId);
    expect(await stored("living_room_copy")).toBeUndefined();
    expect(await state(copy.entityId)).toBeUndefined();
  });
});
