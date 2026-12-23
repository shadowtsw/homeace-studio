import type { BlueprintDomain } from "../core/blueprints/import/blueprintFormat";
import { BLUEPRINT_DOMAINS } from "./blueprints.constants";
import { blueprintPathOf, type DisabledFlow } from "./stand-still";

/**
 * Automations and scripts disabled in HA that run on a blueprint (0.17.3, Fund 85 b). HA never sets
 * them up, so `search/related` leaves them out of a blueprint's users; their stored config
 * (automations.yaml / scripts.yaml) still names the file. `stored` is what the home snapshot read
 * of them (`disabledStored`, by entity ID; `editor/disabled-flow-files.ts`): only the registry says
 * which ones, whether a flow is on or off plays no part, and one whose config cannot be read (a
 * YAML flow without unique ID, a package) is not among them.
 */
export function disabledFlowsOf(stored: ReadonlyMap<string, unknown>): DisabledFlow[] {
  return [...stored].flatMap(([entityId, config]): DisabledFlow[] => {
    const domain = flowDomainOf(entityId);
    const path = blueprintPathOf(config);
    return domain && path ? [{ entityId, domain, path, reason: "disabled" }] : [];
  });
}

/** "automation.x" → "automation"; null for anything that cannot run on a blueprint. */
export function flowDomainOf(entityId: string): BlueprintDomain | null {
  const domain = entityId.split(".")[0];
  return (BLUEPRINT_DOMAINS as readonly string[]).includes(domain)
    ? (domain as BlueprintDomain)
    : null;
}
