import type { FakeHaData } from "./data";
import { text, type Payload } from "./shared";

/** One row of HA's compressed history: state, attributes, last updated (seconds). */
type HistoryRow = { s: string; a: Record<string, unknown>; lu: number };

const MINUTE_MS = 60_000;

/** Attributes every state of an event entity carries, whatever came. */
const OWN: ReadonlySet<string> = new Set(["event_types", "device_class", "friendly_name", "icon"]);

/**
 * `history/history_during_period` as HA answers with `minimal_response: false` and
 * `no_attributes: false`: per entity its states in the time span, oldest first, each with its
 * attributes. Only the demo's event entities have a history (Fund 18); every other entity has none.
 */
export function historyDuringPeriod({
  ha,
  payload,
  now = Date.now(),
}: {
  ha: FakeHaData;
  payload: Payload;
  now?: number;
}): Record<string, HistoryRow[]> {
  const ids = Array.isArray(payload.entity_ids) ? payload.entity_ids.map(String) : [];
  const start = Date.parse(text(payload.start_time)) || 0;
  const end = Date.parse(text(payload.end_time)) || now;

  const answer: Record<string, HistoryRow[]> = {};
  for (const entityId of ids) {
    const entity = ha.home.entities.find((item) => item.entityId === entityId);
    const current = ha.states.get(entityId);
    if (!entity?.eventHistory || !current) continue;

    // The entity's own attributes stay; each event brings its kind and values
    const own = Object.fromEntries(
      Object.entries(current.attributes).filter(([key]) => OWN.has(key)),
    );
    const rows = entity.eventHistory
      .map(({ minutesAgo, eventType, values }) => {
        const at = now - minutesAgo * MINUTE_MS;
        return {
          s: new Date(at).toISOString(),
          a: { ...own, event_type: eventType, ...values },
          lu: at / 1000,
        };
      })
      .filter((row) => row.lu * 1000 >= start && row.lu * 1000 <= end)
      .sort((first, second) => first.lu - second.lu);
    answer[entityId] = rows;
  }

  return answer;
}
