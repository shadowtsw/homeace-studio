import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";

import { apiError } from "../../common/api/api-response";
import { HaCommandError } from "../../ha/ha-command.error";
import { MESSAGE_ID } from "../../messages/message-ids";
import type { Entry } from "../entry.model";
import { refused } from "../registry-changes";
import type { RunChange, RunService, RunState } from "./flow-run.model";
import { FLOW_RUN_REPOSITORY, type FlowRunRepository } from "./flow-run.repository";
import { hasOwnStart, isNotStarted, isRefused } from "./run-refusal";

/** What HA said to our call: its ID, or why it failed. */
type CallAnswer = { callId: string | null } | { error: unknown };

/** The call to HA, which may go on long after the user was told. */
type RunCall = {
  /** Null while HA has not answered. */
  answer: CallAnswer | null;
  /** Never fails: a late answer, or none, must not end the app. */
  settled: Promise<void>;
};

/** What was seen of a start HA has answered. */
type AnsweredStart = {
  entityId: string;
  name: string;
  answer: CallAnswer;
  before: RunState | null;
  changes: RunChange[];
};

/**
 * "Ausführen" on an automation or script: says what HA did with it.
 *
 * HA answers the call only when the run is over, and answers a refused start like a finished run. So
 * the start itself counts: HA reports it on the same connection, before the answer, as a new
 * `last_triggered` (docs/api.md, POST …/run).
 */
@Injectable()
export class FlowRunsService {
  constructor(@Inject(FLOW_RUN_REPOSITORY) private readonly runs: FlowRunRepository) {}

  /**
   * Starts the automation or script. Answers once its run has begun, however long it takes.
   *
   * @throws ConflictException `ENTRY_ALREADY_RUNNING` when HA refused: it runs and its mode takes no
   *   other run. `ENTRY_NOT_STARTED` when HA started nothing for another reason, which only its log
   *   names. Both only when certain; otherwise the start counts as done.
   * @throws BadRequestException `ENTRY_UPDATE_REFUSED` with HA's reason when it failed before it began.
   * @throws NotFoundException `ENTRY_NOT_FOUND` when it was deleted in the meantime.
   * @throws HaTimeoutError when HA reported neither an answer nor a start in time.
   */
  async start({ entityId, name }: Pick<Entry, "entityId" | "name">): Promise<void> {
    const service = await this.runs.findService(entityId);
    const before = await this.runs.findState(entityId);
    const changes: RunChange[] = [];
    let onStart: () => void = () => undefined;
    const started = new Promise<void>((resolve) => (onStart = resolve));
    const stopWatching = this.runs.watch({
      entityId,
      onChange: (change) => {
        changes.push(change);
        if (change.isStart) onStart();
      },
    });

    try {
      const call = this.call(service);
      await Promise.race([call.settled, started]);
      // The start can be somebody else's. HA works through our messages in order, so its refusal of
      // ours, if any, is here before the answer to this question.
      if (!call.answer) await this.stateNow(entityId);
      // Still no answer: the run is going on
      if (!call.answer) return;

      await this.requireStarted({ entityId, name, answer: call.answer, before, changes });
    } finally {
      stopWatching();
    }
  }

  private call(service: RunService): RunCall {
    const call: RunCall = { answer: null, settled: Promise.resolve() };
    call.settled = this.runs.start(service).then(
      (callId) => void (call.answer = { callId }),
      (error: unknown) => void (call.answer = { error }),
    );
    return call;
  }

  /** Throws unless HA started the run, or may have. */
  private async requireStarted(options: AnsweredStart): Promise<void> {
    const { entityId, name, answer, before, changes } = options;
    if ("error" in answer) {
      // A step that failed right after the start: the run history tells that, not this answer
      if (changes.some((change) => change.isStart)) return;
      throw answer.error instanceof HaCommandError ? refused(answer.error) : answer.error;
    }

    const { callId } = answer;
    if (callId === null || hasOwnStart({ callId, changes })) return;

    const lastChange = changes.at(-1);
    if (lastChange && !lastChange.state) {
      throw new NotFoundException(
        apiError({ message: MESSAGE_ID.entryNotFound, details: { params: { entityId } } }),
      );
    }
    const latest = lastChange?.state ?? before;
    const after = await this.stateNow(entityId);
    if (latest && after && isRefused({ latest, after })) {
      throw new ConflictException(
        apiError({ message: MESSAGE_ID.entryAlreadyRunning, details: { params: { name } } }),
      );
    }
    if (before && after && isNotStarted({ before, after, changes })) {
      throw new ConflictException(
        apiError({ message: MESSAGE_ID.entryNotStarted, details: { params: { name } } }),
      );
    }
  }

  /** Null too when HA does not say: then nothing is certain, and nothing is claimed. */
  private async stateNow(entityId: string): Promise<RunState | null> {
    return this.runs.findState(entityId).catch(() => null);
  }
}
