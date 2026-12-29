import type { HelperValue, HelperValueCommand } from "@/core/helpers/helperValue";
import type { ThingRef } from "@/utils/entries/listChanges";

import { apiFetch, apiPost } from "./api";
import { sameEntryHeader } from "./registryIds";

const valuePath = (entityId: string): string => `/helpers/${encodeURIComponent(entityId)}/value`;

/** What HA has now ("Wert", 0.18). */
export function fetchHelperValue(entityId: string): Promise<HelperValue> {
  return apiFetch<HelperValue>({ path: valuePath(entityId) });
}

export type SetHelperValueOptions = ThingRef & {
  command: HelperValueCommand;
  value?: unknown;
};

/** Sets it, or does what the command says; @returns what HA has afterwards. */
export function setHelperValue({
  command,
  value,
  ...ref
}: SetHelperValueOptions): Promise<HelperValue> {
  return apiPost<HelperValue>({
    path: valuePath(ref.entityId),
    body: { command, value },
    headers: sameEntryHeader(ref),
  });
}
