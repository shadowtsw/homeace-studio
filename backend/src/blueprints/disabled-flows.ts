import type { EditorRepository } from "../editor/repositories/editor.repository";
import type { HaEntityRegistryEntry } from "../ha/ha.types";
import type { BlueprintDomain } from "../core/blueprints/import/blueprintFormat";
import { BLUEPRINT_DOMAINS } from "./blueprints.constants";
import { blueprintPathOf, type DisabledFlow } from "./stand-still";

/**
 * Automations and scripts disabled in HA that run on a blueprint (0.17.3, Fund 85 b). HA never sets
 * them up, so `search/related` leaves them out of a blueprint's users; their stored config
 * (automations.yaml / scripts.yaml, read by the registry's unique ID) still names the file. Only
 * the registry says which ones: whether a flow is on or off plays no part. One whose config cannot
 * be read (a YAML flow without unique ID, a package) is left out.
 */
export async function disabledFlowsOf(
  registry: readonly HaEntityRegistryEntry[],
  editor: Pick<EditorRepository, "loadStoredConfig">,
): Promise<DisabledFlow[]> {
  const flows = await Promise.all(
    registry.map(async (entry): Promise<DisabledFlow | null> => {
      const domain = flowDomainOf(entry.entity_id);
      if (!entry.disabled_by || !domain || !entry.unique_id) return null;
      const key = entry.unique_id;
      const stored = await editor.loadStoredConfig({ kind: domain, key }).catch(() => null);
      const path = blueprintPathOf(stored);
      return path ? { entityId: entry.entity_id, domain, path, reason: "disabled" } : null;
    }),
  );
  return flows.filter((flow) => flow !== null);
}

/** "automation.x" → "automation"; null for anything that cannot run on a blueprint. */
export function flowDomainOf(entityId: string): BlueprintDomain | null {
  const domain = entityId.split(".")[0];
  return (BLUEPRINT_DOMAINS as readonly string[]).includes(domain)
    ? (domain as BlueprintDomain)
    : null;
}
