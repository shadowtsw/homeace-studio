import { BadRequestException } from "@nestjs/common";
import { ArrayMaxSize } from "class-validator";

import { apiError } from "../common/api/api-response";
import { withOwnMessage } from "../common/pipes/validation-errors";
import { labelsFit } from "../core/labels/limits";
import { MESSAGE_ID } from "../messages/message-ids";
import { LABEL_LIST_REQUEST_MAX, LABELS_MAX } from "./labels.constants";

/**
 * The size of a list of label IDs in a request. A longer one is refused with words of its own,
 * "Höchstens 50 Labels pro Eintrag." (`TOO_MANY_LABELS`), not "Die Eingaben sind nicht gültig.".
 * Every list of label IDs in a request uses it (max-labels.spec.ts checks).
 *
 * - Something new (a flow from a blueprint): at most LABELS_MAX.
 * - `forExisting`: the list changes something that exists, which may hold more than LABELS_MAX
 *   from HA. Only the request's size is limited here (LABEL_LIST_REQUEST_MAX); the service checks
 *   the labels against HA's list with {@link requireLabelsFit}.
 */
export function MaxLabels({
  forExisting = false,
}: { forExisting?: boolean } = {}): PropertyDecorator {
  return ArrayMaxSize(
    forExisting ? LABEL_LIST_REQUEST_MAX : LABELS_MAX,
    withOwnMessage({ message: MESSAGE_ID.tooManyLabels, params: { max: LABELS_MAX } }),
  );
}

/**
 * Refuses a label list that would make an existing entry or entity grow past LABELS_MAX (core
 * `labelsFit`): up to 50, or not more than it has now, goes through, so one with 60 from HA can
 * still lose labels. Counts different IDs, as HA keeps them.
 *
 * @param next - The labels it would have.
 * @param current - The labels it has in HA now, read from HA, never from the request.
 * @throws BadRequestException `TOO_MANY_LABELS` with `params.max`.
 */
export function requireLabelsFit({
  next,
  current,
}: {
  next: readonly string[];
  current: readonly string[];
}): void {
  if (labelsFit({ next: new Set(next).size, current: new Set(current).size })) return;

  throw new BadRequestException(
    apiError({ message: MESSAGE_ID.tooManyLabels, details: { params: { max: LABELS_MAX } } }),
  );
}
