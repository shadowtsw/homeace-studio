import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID, type MessageId } from "src/messages/message-ids";
import {
  readHelperValue,
  valueHelperKindOf,
  type AvailableHelperValue,
  type HelperValue,
  type HelperValueCommand,
  type ValueHelperKind,
} from "../../core/helpers/helperValue";
import {
  canHelperValueCommand,
  checkHelperValue,
  isStateProblem,
  type CheckedHelperInput,
  type HelperValueProblem,
} from "../../core/helpers/helperValueCheck";
import { HaCommandError } from "../../ha/ha-command.error";
import { helperCallOf } from "./helper-value-call";
import { isHelperValueTaken } from "./helper-value-taken";
import {
  HELPER_VALUES_REPOSITORY,
  type HelperState,
  type HelperValuesRepository,
} from "./helper-values.repository";

/** The name of the problem's place in the body, for the form. */
const VALUE_FIELD = "value";

export type SetHelperValueOptions = {
  entityId: string;
  command: HelperValueCommand;
  /** What came from outside, unchecked. */
  value?: unknown;
};

type Target = { entityId: string; kind: ValueHelperKind };

/**
 * "Wert": reads and sets the value of six kinds of helpers (core `VALUE_HELPER_KINDS`), nothing else.
 * The kind comes from the entity ID, the service from a fixed table, the value is checked against
 * what HA has at that moment. A value never goes into the log or into an error text: a text helper
 * may hold a password. HA's own refusals quote it, so they stop here, too.
 */
@Injectable()
export class HelperValueService {
  private readonly logger = new Logger(HelperValueService.name);

  constructor(@Inject(HELPER_VALUES_REPOSITORY) private readonly helpers: HelperValuesRepository) {}

  /**
   * @throws BadRequestException `ENTRY_ACTION_UNSUPPORTED` for any other kind of entity.
   * @throws NotFoundException `ENTRY_NOT_FOUND`.
   */
  async read(entityId: string): Promise<HelperValue> {
    const kind = valueHelperKindOf(entityId);
    if (kind === null) throw unsupported({ entityId, action: VALUE_FIELD });

    return readHelperValue({ kind, state: await this.stateOf(entityId) });
  }

  /**
   * Sets the value, or does what the command says, and reads it again.
   *
   * @returns The value HA has afterwards.
   * @throws BadRequestException `ENTRY_ACTION_UNSUPPORTED` (HA is not asked), `HELPER_VALUE_INVALID`.
   * @throws ConflictException `HELPER_VALUE_UNAVAILABLE`, `HELPER_VALUE_NOT_NOW`,
   *   `HELPER_VALUE_NOT_TAKEN` (a text with a pattern), `HELPER_VALUE_REFUSED`.
   * @throws NotFoundException `ENTRY_NOT_FOUND`.
   */
  async set({ entityId, command, value }: SetHelperValueOptions): Promise<HelperValue> {
    const kind = valueHelperKindOf(entityId);
    if (kind === null || !canHelperValueCommand({ kind, command })) {
      throw unsupported({ entityId, action: command });
    }

    const before = await this.stateOf(entityId);
    const current = readHelperValue({ kind, state: before });
    if (before === null || !current.isAvailable) {
      throw conflict({ entityId, message: MESSAGE_ID.helperValueUnavailable });
    }

    const checked = checkHelperValue({ current, command, value });
    if (!checked.isOk) throw refusedValue({ entityId, problem: checked.problem });

    const target = { entityId, kind };
    await this.callHa({ target, command, input: checked.input });
    const after = await this.helpers.findState(entityId);
    if (!isHelperValueTaken({ ...target, command, input: checked.input, before, after })) {
      this.logger.warn(`HA did not take "${command}" for ${entityId}`);
      throw notTaken({ entityId, current });
    }
    this.logger.log(`Did "${command}" for ${entityId}`);

    return readHelperValue({ kind, state: after });
  }

  /** The state, null when HA has none of an entity it knows. */
  private async stateOf(entityId: string): Promise<HelperState | null> {
    const state = await this.helpers.findState(entityId);
    if (state || (await this.helpers.isRegistered(entityId))) return state;

    throw new NotFoundException(
      apiError({ message: MESSAGE_ID.entryNotFound, details: { params: { entityId } } }),
    );
  }

  private async callHa({
    target: { entityId, kind },
    command,
    input,
  }: {
    target: Target;
    command: HelperValueCommand;
    input: CheckedHelperInput;
  }): Promise<void> {
    try {
      await this.helpers.callService({ ...helperCallOf({ kind, command, input }), entityId });
    } catch (error) {
      if (!(error instanceof HaCommandError)) throw error;
      // Only the code: HA's text repeats the value
      this.logger.warn(`HA refused "${command}" for ${entityId} (${error.code})`);
      throw conflict({ entityId, message: MESSAGE_ID.helperValueRefused });
    }
  }
}

const unsupported = (params: { entityId: string; action: string }): BadRequestException =>
  new BadRequestException(
    apiError({ message: MESSAGE_ID.entryActionUnsupported, details: { params } }),
  );

const conflict = ({
  entityId,
  message,
}: {
  entityId: string;
  message: MessageId;
}): ConflictException =>
  new ConflictException(apiError({ message, details: { params: { entityId } } }));

/** HA said "ok" and did nothing: with a pattern, which is not run here, that is the likely reason. */
function notTaken({
  entityId,
  current,
}: {
  entityId: string;
  current: AvailableHelperValue;
}): ConflictException {
  const hasPattern = current.kind === "input_text" && current.pattern !== null;

  return conflict({
    entityId,
    message: hasPattern ? MESSAGE_ID.helperValueNotTaken : MESSAGE_ID.helperValueRefused,
  });
}

/** 400 for what was typed, 409 for what the helper cannot do as it stands now. */
function refusedValue({
  entityId,
  problem,
}: {
  entityId: string;
  problem: HelperValueProblem;
}): BadRequestException | ConflictException {
  const { code, limit } = problem;
  const details = {
    params: { entityId },
    problems: [{ code, path: VALUE_FIELD, ...(limit === undefined ? {} : { params: { limit } }) }],
  };
  if (isStateProblem(problem)) {
    return new ConflictException(apiError({ message: MESSAGE_ID.helperValueNotNow, details }));
  }

  return new BadRequestException(apiError({ message: MESSAGE_ID.helperValueInvalid, details }));
}
