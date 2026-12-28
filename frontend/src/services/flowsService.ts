import type { FlowKind } from "@/types/editor";
import type { ThingRef } from "@/utils/entries/listChanges";

import { apiFetch, apiPost } from "./api";
import { sameEntryHeader } from "./registryIds";

/** What the name dialog creates: an automation, a script or a scene. */
export type NamedKind = FlowKind | "scene";

export type NewFlow = {
  kind: NamedKind;
  name: string;
  /** Folder to sort the new flow into right away; null for none. */
  categoryPath: string | null;
};

/** Creates an empty automation, script or scene in HA. @returns Its entity ID. */
export async function createFlow(flow: NewFlow): Promise<string> {
  const { kind, name, categoryPath } = flow;

  // Scenes have their own endpoint; automations and scripts share one
  if (kind === "scene") {
    const scene = await apiPost<{ entityId: string }>({
      path: "/scenes",
      body: { name, categoryPath },
    });
    return scene.entityId;
  }

  const created = await apiPost<{ entityId: string }>({ path: "/flows", body: flow });
  return created.entityId;
}

/** Deletes an automation or script from automations.yaml / scripts.yaml. */
export async function deleteFlow(ref: ThingRef): Promise<void> {
  await apiFetch<null>({
    path: `/flows/${encodeURIComponent(ref.entityId)}`,
    options: { method: "DELETE", headers: sameEntryHeader(ref) },
  });
}
