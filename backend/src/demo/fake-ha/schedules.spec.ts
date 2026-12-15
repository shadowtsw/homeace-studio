import { HaCommandError } from "../../ha/ha-command.error";
import type { HaState } from "../../ha/ha.types";
import { createDemoHome } from "../demo-home";
import { createData } from "./data";
import { applyScheduleState, checkedScheduleItem, scheduleStateOf } from "./schedules";

/** Monday 14.12.2026 at the given local time: no wall clock. */
const monday = (hours: number, minutes = 0) => new Date(2026, 11, 14, hours, minutes, 0);

const week = {
  name: "Heizung",
  icon: "mdi:radiator",
  monday: [{ from: "06:00:00", to: "08:00:00", data: { mode: "comfort" } }],
  tuesday: [{ from: "22:00:00", to: "24:00:00" }],
};

describe("checkedScheduleItem (demo)", () => {
  it("keeps the name and icon and writes the times as HH:MM:SS", () => {
    const item = checkedScheduleItem({
      name: "Heizung",
      icon: "mdi:radiator",
      monday: [{ from: "06:00", to: "08:00" }],
    });

    expect(item.name).toBe("Heizung");
    expect(item.icon).toBe("mdi:radiator");
    expect(item.monday).toEqual([{ from: "06:00:00", to: "08:00:00" }]);
  });

  it("leaves out an icon that is no text", () => {
    expect(checkedScheduleItem({ name: "x", icon: 5 })).not.toHaveProperty("icon");
  });

  it("refuses overlapping blocks like HA, with HA's code for a body its schema refuses", () => {
    let error: unknown;
    try {
      checkedScheduleItem({
        name: "x",
        monday: [
          { from: "06:00:00", to: "08:00:00" },
          { from: "07:00:00", to: "09:00:00" },
        ],
      });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(HaCommandError);
    expect((error as HaCommandError).code).toBe("invalid_format");
  });

  it("refuses a block that ends before it starts", () => {
    expect(() =>
      checkedScheduleItem({ name: "x", monday: [{ from: "09:00:00", to: "08:00:00" }] }),
    ).toThrow(HaCommandError);
  });
});

describe("scheduleStateOf (demo)", () => {
  it("is on inside a block, with the extras of the block and its end as the next event", () => {
    const { state, attributes } = scheduleStateOf(week, monday(7, 0));

    expect(state).toBe("on");
    expect(attributes).toMatchObject({ editable: true, mode: "comfort" });
    expect(attributes.next_event).toBe(monday(8, 0).toISOString());
  });

  it("is off outside every block and names the next start", () => {
    const { state, attributes } = scheduleStateOf(week, monday(9, 0));

    expect(state).toBe("off");
    expect(attributes.editable).toBe(true);
    expect(attributes).not.toHaveProperty("mode");
    expect(attributes.next_event).toBe(new Date(2026, 11, 15, 22, 0, 0).toISOString());
  });

  it("stops at midnight at the latest, like HA, which stores a block over midnight as two", () => {
    const night = { name: "Nacht", monday: [{ from: "22:00:00", to: "24:00:00" }] };
    const { state, attributes } = scheduleStateOf(
      { ...night, tuesday: [{ from: "00:00:00", to: "02:00:00" }] },
      monday(23, 0),
    );

    expect(state).toBe("on");
    expect(attributes.next_event).toBe(new Date(2026, 11, 15, 0, 0, 0).toISOString());
  });

  it("is off without next event when the schedule has no block", () => {
    const { state, attributes } = scheduleStateOf({ name: "Leer" }, monday(9, 0));

    expect(state).toBe("off");
    expect(attributes).toEqual({ editable: true });
  });
});

describe("applyScheduleState (demo)", () => {
  const ID = "schedule.heizung";

  function setup() {
    const ha = createData(createDemoHome());
    ha.states.set(ID, {
      entity_id: ID,
      state: "off",
      attributes: { friendly_name: "Heizung", icon: "mdi:radiator", stale: "gone" },
    } as unknown as HaState);
    return ha;
  }

  it("does nothing for an entity without a state", () => {
    const ha = setup();

    applyScheduleState({ ha, entityId: "schedule.none", item: week });

    expect(ha.states.has("schedule.none")).toBe(false);
  });

  it("keeps the name and icon HA sets itself and drops the old extras", () => {
    const ha = setup();

    applyScheduleState({ ha, entityId: ID, item: { name: "Heizung" } });

    const state = ha.states.get(ID);
    expect(state?.attributes.friendly_name).toBe("Heizung");
    expect(state?.attributes.icon).toBe("mdi:radiator");
    expect(state?.attributes).not.toHaveProperty("stale");
    expect(state?.attributes).toHaveProperty("editable", true);
  });
});
