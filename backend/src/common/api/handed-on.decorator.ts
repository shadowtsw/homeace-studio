import { SetMetadata } from "@nestjs/common";

import type { MessageId } from "src/messages/message-ids";

export const HANDED_ON_KEY = "handedOn";

export type HandedOnRule = {
  /** What the answer says did not happen ("… Nichts gelöscht."). */
  message: MessageId;
  /** The field of the body with the entity ID, for a route that has none in its path. */
  idIn?: string;
};

/**
 * What a route answers when the entity ID it is about is another entry's by now
 * (`SameEntryInterceptor`). Without it a save place says "Nichts gespeichert.", every other route
 * "Nichts geändert.".
 */
export const HandedOn = (rule: HandedOnRule) => SetMetadata(HANDED_ON_KEY, rule);
