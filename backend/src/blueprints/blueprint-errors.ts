import { BadRequestException, UnprocessableEntityException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import type { GateProblem } from "../core/blueprints/import/blueprintFormat";
import { MESSAGE_ID, type MessageId } from "../messages/message-ids";
import type { RunSetting, RunSettingProblem } from "./run-settings";
import type { UnknownName } from "./trigger-names";

/** The errors of the blueprint services, built once so each answers the same everywhere. */

/** `BLUEPRINT_PATH_INVALID`: a path that is not allowed for this kind of file or flow. */
export function blueprintPathInvalid(path: string): BadRequestException {
  return new BadRequestException(
    apiError({ message: MESSAGE_ID.blueprintPathInvalid, details: { params: { path } } }),
  );
}

/** `BLUEPRINT_VERSION_INVALID`: a version number that does not fit what was asked. */
export function blueprintVersionInvalid(number: number): BadRequestException {
  return new BadRequestException(
    apiError({ message: MESSAGE_ID.blueprintVersionInvalid, details: { params: { number } } }),
  );
}

/**
 * `BLUEPRINT_NEEDS_NEWER_HA`: HA refused a flow from a blueprint that names a newer Home Assistant
 * as its minimum (`min_version`) than the one running (0.17.0, Fund 27).
 */
export function blueprintNeedsNewerHa(params: {
  minVersion: string;
  haVersion: string;
}): UnprocessableEntityException {
  return new UnprocessableEntityException(
    apiError({ message: MESSAGE_ID.blueprintNeedsNewerHa, details: { params } }),
  );
}

/** Where a step stands, for `{step}` in a message: the browser says it as the block's title. */
export type StepParam = { section: string; kind: string };

/**
 * `BLUEPRINT_VERSION_UNFINISHED`: HA refused a flow because a step of the blueprint itself is not
 * filled in (0.17.2, Fund 74); HA only says "use_blueprint". `BLUEPRINT_FOREIGN_UNFINISHED` for
 * one that does not come from HomeAce, which cannot be filled in here (0.17.3, Fund 83).
 */
export function blueprintVersionUnfinished({
  name,
  step: { section, kind },
  isOwn,
}: {
  name: string;
  step: StepParam;
  isOwn: boolean;
}): UnprocessableEntityException {
  const message = isOwn
    ? MESSAGE_ID.blueprintVersionUnfinished
    : MESSAGE_ID.blueprintForeignUnfinished;
  return new UnprocessableEntityException(
    apiError({ message, details: { params: { name, step: kind, section } } }),
  );
}

/**
 * `BLUEPRINT_VALUE_FIXED_ONLY`: a trigger of the blueprint reads this ingredient, and HA cannot
 * compute a helper's formula there (0.17.2, Fund 77).
 */
export function blueprintValueFixedOnly(name: string): UnprocessableEntityException {
  return new UnprocessableEntityException(
    apiError({ message: MESSAGE_ID.blueprintValueFixedOnly, details: { params: { name } } }),
  );
}

/** The sentence for each run setting and other key beside the steps (0.17.3, Fund 79 and 93). */
const RUN_SETTING_MESSAGE: Record<RunSetting, MessageId> = {
  max: MESSAGE_ID.blueprintRunMaxInvalid,
  mode: MESSAGE_ID.blueprintRunModeInvalid,
  max_exceeded: MESSAGE_ID.blueprintRunMaxExceededInvalid,
  trace: MESSAGE_ID.blueprintTraceInvalid,
  initial_state: MESSAGE_ID.blueprintInitialStateInvalid,
  icon: MESSAGE_ID.blueprintIconInvalid,
  fields: MESSAGE_ID.blueprintFieldsInvalid,
};

/**
 * `BLUEPRINT_RUN_MAX_INVALID`, `BLUEPRINT_RUN_MODE_INVALID` and the like: what the blueprint makes of
 * `max`, `mode` or another key beside the steps here HA does not take; it would not set the flow up
 * (0.17.3, Fund 79 and 93).
 */
export function blueprintRunSettingInvalid({
  setting,
  value,
  name,
}: RunSettingProblem): UnprocessableEntityException {
  const message = RUN_SETTING_MESSAGE[setting];
  return new UnprocessableEntityException(
    apiError({ message, details: { params: { name, value } } }),
  );
}

/** `BLUEPRINT_TRIGGER_NAME_UNKNOWN`: a trigger's formula reads a name HA does not know there. */
export function blueprintTriggerNameUnknown({
  name,
  kind,
}: UnknownName): UnprocessableEntityException {
  return new UnprocessableEntityException(
    apiError({
      message: MESSAGE_ID.blueprintTriggerNameUnknown,
      details: { params: { name, step: kind, section: "trigger" } },
    }),
  );
}

/** HA's words when it refused to save a flow (`FLOW_INVALID`); null for any other error. */
export function flowInvalidReason(error: unknown): string | null {
  if (!(error instanceof BadRequestException)) return null;
  const answer = error.getResponse() as { message?: unknown; params?: { reason?: string } };
  return answer.message === MESSAGE_ID.flowInvalid ? (answer.params?.reason ?? "") : null;
}

/** `BLUEPRINT_REFUSED`: the gate's problems with a blueprint text. */
export function blueprintRefused(problems: GateProblem[]): UnprocessableEntityException {
  return new UnprocessableEntityException(
    apiError({ message: MESSAGE_ID.blueprintRefused, details: { problems } }),
  );
}
