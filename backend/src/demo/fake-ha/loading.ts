import { catalogNeeds, type NeedsCatalog } from "../../core/blueprints/recipe/stepNeeds";
import { unfinishedInFlow } from "../../core/blueprints/recipe/unfinished";
import { setState, type FakeHaData } from "./data";
import type { FlowKind, Payload } from "./shared";

/**
 * What HA makes of a flow it has to load (0.17.2, Fund 73/74): a step that lacks what HA cannot do
 * without is refused, by `validate_config`, when the flow is saved, and when its blueprint changes;
 * the flow stands still then ("unavailable"). Nothing else is checked here.
 */

const UNAVAILABLE = "unavailable";
/** A step's place without the list it stands in: "conditions.0.if.1" → "0.if.1". */
const WITHOUT_LIST = /^[^.]+\./;
const INDEX = /(^|\.)(\d+)/g;

/** HA's reason it does not load this config, named from the list on; null when it does. */
export function loadError({ ha, config }: { ha: FakeHaData; config: Payload }): string | null {
  const described: NeedsCatalog = {
    triggers: ha.home.triggers,
    conditions: ha.home.conditions,
  };
  const [first] = unfinishedInFlow(config, { describedNeeds: catalogNeeds(described) });
  if (!first) return null;

  const place = first.path.replace(WITHOUT_LIST, "").replace(INDEX, "[$2]");
  return `required key not provided at '${place}.${first.fields[0] ?? ""}'`;
}

/** WS `validate_config`: whether HA takes each list that was sent. */
export function validateConfig({ ha, payload }: { ha: FakeHaData; payload: Payload }): Payload {
  const lists = ["triggers", "conditions", "actions"].filter((key) => key in payload);

  return Object.fromEntries(
    lists.map((key) => {
      const error = loadError({ ha, config: { [key]: payload[key] } });
      return [key, { valid: error === null, error }];
    }),
  );
}

/** Shows a flow HA could not load as unavailable, and as before once it can again. */
export function showLoaded({
  ha,
  kind,
  entityId,
  isLoaded,
  attributes = {},
}: {
  ha: FakeHaData;
  kind: FlowKind;
  entityId: string;
  isLoaded: boolean;
  attributes?: Payload;
}): void {
  const now = ha.states.get(entityId)?.state ?? UNAVAILABLE;
  if (!isLoaded) {
    if (now !== UNAVAILABLE) ha.stoodStill.set(entityId, now);
    setState({ ha, entityId, value: UNAVAILABLE, attributes });
    return;
  }

  const fresh = kind === "automation" ? "on" : "off";
  const value = now === UNAVAILABLE ? (ha.stoodStill.get(entityId) ?? fresh) : now;
  ha.stoodStill.delete(entityId);
  setState({ ha, entityId, value, attributes });
}
