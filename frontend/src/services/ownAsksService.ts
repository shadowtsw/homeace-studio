import type { FlowAsks } from "@/types/ownPlan";

import { apiFetch } from "./api";
import type { BlueprintRef } from "./blueprintsService";

/**
 * Which automations on the main file of an own blueprint ask for which trigger IDs in their places
 * (0.17.3, Session 140): the editor names them before an ID is renamed or its trigger deleted.
 */
export function fetchOwnAsks({ domain, path }: BlueprintRef): Promise<FlowAsks[]> {
  const query = new URLSearchParams({ domain, path }).toString();
  return apiFetch<FlowAsks[]>({ path: `/blueprints/own/asks?${query}` });
}
