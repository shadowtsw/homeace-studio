import { NotFoundException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import type { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaLabel } from "../ha/ha.types";
import { MESSAGE_ID } from "../messages/message-ids";

/**
 * HA leaves unknown labels out without a word; here they are refused before anything is written.
 *
 * @throws NotFoundException `LABEL_NOT_FOUND`.
 */
export async function requireKnownLabels({
  ha,
  labelIds,
}: {
  ha: HaConnectionService;
  labelIds: readonly string[];
}): Promise<void> {
  if (labelIds.length === 0) return;

  const labels = await ha.call<HaLabel[]>({ type: HA_COMMAND.labelRegistryList });
  const known = new Set(labels.map((label) => label.label_id));

  if (labelIds.some((labelId) => !known.has(labelId))) {
    throw new NotFoundException(apiError({ message: MESSAGE_ID.labelNotFound }));
  }
}
