import { ArrayMaxSize } from "class-validator";

import { withOwnMessage } from "../common/pipes/validation-errors";
import { MESSAGE_ID } from "../messages/message-ids";
import { LABELS_MAX } from "./labels.constants";

/**
 * At most LABELS_MAX label IDs in this list. A longer one is refused with words of its own,
 * "Höchstens 50 Labels auf einmal. …" (`TOO_MANY_LABELS`), not "Die Eingaben sind nicht gültig.".
 * Every list of label IDs in a request uses it (max-labels.spec.ts checks).
 */
export function MaxLabels(): PropertyDecorator {
  return ArrayMaxSize(
    LABELS_MAX,
    withOwnMessage({ message: MESSAGE_ID.tooManyLabels, params: { max: LABELS_MAX } }),
  );
}
