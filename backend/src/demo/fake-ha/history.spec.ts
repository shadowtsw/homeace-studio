import type { HaState } from "../../ha/ha.types";
import type { DemoHome } from "../demo-home";
import type { FakeHaData } from "./data";
import { historyDuringPeriod } from "./history";

const NOW = Date.UTC(2026, 11, 15, 12, 0, 0);
const MINUTE_MS = 60_000;
const ID = "event.remote_action";

function dataWith(rows: { minutesAgo: number; eventType: string; values: object }[]): FakeHaData {
  const state = {
    entity_id: ID,
    state: "x",
    attributes: {
      device_class: "button",
      event_types: ["press"],
      friendly_name: "Remote",
      secret: "never in the history",
    },
  } as unknown as HaState;
  return {
    home: {
      entities: [{ entityId: ID, eventHistory: rows }, { entityId: "light.a" }],
    } as unknown as DemoHome,
    states: new Map([
      [ID, state],
      ["light.a", { entity_id: "light.a", state: "on", attributes: {} }],
    ]),
  } as unknown as FakeHaData;
}

const rows = [
  { minutesAgo: 30, eventType: "press", values: { button: "on" } },
  { minutesAgo: 10, eventType: "press", values: { button: "off" } },
  { minutesAgo: 20, eventType: "hold", values: { button: "up" } },
];

describe("historyDuringPeriod (demo)", () => {
  it("gives the events of an event entity, oldest first, each with its kind and values", () => {
    const answer = historyDuringPeriod({
      ha: dataWith(rows),
      payload: { entity_ids: [ID], start_time: new Date(NOW - 60 * MINUTE_MS).toISOString() },
      now: NOW,
    });

    expect(answer[ID]?.map((row) => [row.a.event_type, row.a.button])).toEqual([
      ["press", "on"],
      ["hold", "up"],
      ["press", "off"],
    ]);
    expect(answer[ID]?.[0]?.lu).toBe((NOW - 30 * MINUTE_MS) / 1000);
    expect(answer[ID]?.[0]?.s).toBe(new Date(NOW - 30 * MINUTE_MS).toISOString());
  });

  it("keeps only the attributes every event entity carries", () => {
    const answer = historyDuringPeriod({
      ha: dataWith(rows),
      payload: { entity_ids: [ID] },
      now: NOW,
    });

    const attributes = answer[ID]?.[0]?.a ?? {};
    expect(attributes.device_class).toBe("button");
    expect(attributes.friendly_name).toBe("Remote");
    expect(attributes).not.toHaveProperty("secret");
  });

  it("cuts the span: start and end are both inside", () => {
    const answer = historyDuringPeriod({
      ha: dataWith(rows),
      payload: {
        entity_ids: [ID],
        start_time: new Date(NOW - 25 * MINUTE_MS).toISOString(),
        end_time: new Date(NOW - 15 * MINUTE_MS).toISOString(),
      },
      now: NOW,
    });

    expect(answer[ID]).toHaveLength(1);
    expect(answer[ID]?.[0]?.a.event_type).toBe("hold");
  });

  it("reads a missing or unreadable start as the beginning and a missing end as now", () => {
    const all = historyDuringPeriod({
      ha: dataWith(rows),
      payload: { entity_ids: [ID], start_time: "not a date", end_time: 7 },
      now: NOW,
    });
    expect(all[ID]).toHaveLength(3);

    const future = historyDuringPeriod({
      ha: dataWith([{ minutesAgo: -5, eventType: "press", values: {} }]),
      payload: { entity_ids: [ID] },
      now: NOW,
    });
    expect(future[ID]).toEqual([]);
  });

  it("gives nothing for an entity without a history or one that does not exist", () => {
    const answer = historyDuringPeriod({
      ha: dataWith(rows),
      payload: { entity_ids: ["light.a", "light.gone"] },
      now: NOW,
    });

    expect(answer).toEqual({});
  });

  it("gives nothing for entity_ids that are no list", () => {
    expect(
      historyDuringPeriod({ ha: dataWith(rows), payload: { entity_ids: ID }, now: NOW }),
    ).toEqual({});
    expect(historyDuringPeriod({ ha: dataWith(rows), payload: {}, now: NOW })).toEqual({});
  });
});
