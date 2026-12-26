import { BadRequestException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import type { FlowSetUpResult } from "../editor/editor.model";
import type { FlowSetUp } from "../editor/flow-set-up";
import type { HaEntityRegistryEntry, HaEntityRegistryUpdateResult } from "../ha/ha.types";
import { MESSAGE_ID } from "../messages/message-ids";

/** One registry write that may have enabled an entity. */
export type Enabling = {
  /** The registry entry as it was before the write. */
  entry: HaEntityRegistryEntry;
  wanted: { isDisabled?: boolean };
  result: HaEntityRegistryUpdateResult | null;
};

export type AfterEnableOptions = Enabling & { flowSetUp: FlowSetUp };

/**
 * After the registry write of an enable. "ok" does not mean it worked: HA 2026.11+ answers yes when
 * the device is off and does nothing. An automation or script that was disabled is set up at once
 * (Fund 112: HA does that only when it reloads, see {@link FlowSetUp}).
 *
 * @returns What HA's reload for an enabled automation or script came to; null for everything else.
 * @throws BadRequestException `ENTITY_ENABLE_NO_EFFECT`.
 */
export async function afterEnable({
  flowSetUp,
  ...written
}: AfterEnableOptions): Promise<FlowSetUpResult | null> {
  return wasEnabled(written) ? flowSetUp.afterEnabled(written.entry.entity_id) : null;
}

/**
 * Whether this registry write enabled an entity that was disabled. For several in one go: they are
 * set up together afterwards (`FlowSetUp.afterEnabledMany`), not one reload each.
 *
 * @throws BadRequestException `ENTITY_ENABLE_NO_EFFECT`.
 */
export function wasEnabled({ entry, wanted, result }: Enabling): boolean {
  if (wanted.isDisabled !== false || !result) return false;
  if (result.entity_entry?.disabled_by) {
    throw new BadRequestException(apiError({ message: MESSAGE_ID.entityEnableNoEffect }));
  }

  return Boolean(entry.disabled_by);
}

/**
 * The results of a change for several entities, with what came of setting up the automations and
 * scripts it enabled (`enabled`, collected while writing): one reload and one wait for all of them
 * at the end, not one each (0.17.3, Fund 5 of the counter-review; `FlowSetUp.afterEnabledMany`).
 */
export async function withFlowSetUps<T extends { entityId: string }>({
  flowSetUp,
  enabled,
  results,
}: {
  flowSetUp: FlowSetUp;
  enabled: ReadonlySet<string>;
  results: T[];
}): Promise<(T & { flowSetUp?: FlowSetUpResult })[]> {
  const setUps = await flowSetUp.afterEnabledMany([...enabled]);

  return results.map((result) => {
    const found = setUps.get(result.entityId);
    return found ? { ...result, flowSetUp: found } : result;
  });
}
