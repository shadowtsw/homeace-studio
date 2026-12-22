import { BadRequestException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import type { FlowSetUpResult } from "../editor/editor.model";
import type { FlowSetUp } from "../editor/flow-set-up";
import type { HaEntityRegistryEntry, HaEntityRegistryUpdateResult } from "../ha/ha.types";
import { MESSAGE_ID } from "../messages/message-ids";

export type AfterEnableOptions = {
  flowSetUp: FlowSetUp;
  /** The registry entry as it was before the write. */
  entry: HaEntityRegistryEntry;
  wanted: { isDisabled?: boolean };
  result: HaEntityRegistryUpdateResult | null;
};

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
  entry,
  wanted,
  result,
}: AfterEnableOptions): Promise<FlowSetUpResult | null> {
  if (wanted.isDisabled !== false || !result) return null;
  if (result.entity_entry?.disabled_by) {
    throw new BadRequestException(apiError({ message: MESSAGE_ID.entityEnableNoEffect }));
  }

  return entry.disabled_by ? flowSetUp.afterEnabled(entry.entity_id) : null;
}
