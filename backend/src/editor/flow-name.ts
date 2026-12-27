import { BadRequestException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import { isPlainName } from "../core/entries/plainName";

/**
 * Checks the name (`alias`) of an automation or script saved in the editor (0.18.0, Gegenprüfung
 * 265 F6): a new one must have no control character and no half of a character pair (core
 * `isPlainName`). One HA already has stays as it is, so an old name with a tab never blocks a save.
 * "Already has" is compared here with HA's configs, never with the `base` the request sends.
 *
 * @param before - HA's configs of the flow now: the stored one and the one it runs.
 * @throws BadRequestException `ENTRY_NAME_CHARACTERS`.
 */
export function requireNewFlowNamePlain({
  config,
  before,
}: {
  config: Record<string, unknown>;
  before: readonly Record<string, unknown>[];
}): void {
  const { alias } = config;
  // Not text: HA's own check answers (FLOW_INVALID); kept: allowed as it is
  if (typeof alias !== "string" || isPlainName(alias)) return;
  if (before.some((flow) => flow.alias === alias)) return;

  throw new BadRequestException(apiError({ message: MESSAGE_ID.entryNameCharacters }));
}
