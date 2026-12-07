import { HttpException, HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import { MAX_PARALLEL_CHECKS } from "../blueprints.constants";
import type { BlueprintCheck, BlueprintCheckRequest } from "./blueprint-check";
import { runCheckInWorker, type WorkerFailure } from "./run-in-worker";

/** Injection token for the function that runs one check; tests replace the worker with it. */
export const RUN_BLUEPRINT_CHECK = Symbol("RUN_BLUEPRINT_CHECK");
export type RunBlueprintCheck = typeof runCheckInWorker;

/**
 * Checks blueprints from outside, each in its own worker (time and memory limits, see
 * run-in-worker.ts). At most a few at once, so nobody can tie up the app with many large files.
 */
@Injectable()
export class BlueprintCheckerService {
  private readonly logger = new Logger(BlueprintCheckerService.name);
  private running = 0;

  constructor(@Inject(RUN_BLUEPRINT_CHECK) private readonly run: RunBlueprintCheck) {}

  /**
   * @throws HttpException 429 `BLUEPRINT_BUSY` while `MAX_PARALLEL_CHECKS` checks run.
   */
  async check(request: BlueprintCheckRequest): Promise<BlueprintCheck> {
    if (this.running >= MAX_PARALLEL_CHECKS) {
      throw new HttpException(
        apiError({ message: MESSAGE_ID.blueprintBusy }),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.running += 1;
    try {
      return await this.run({ request, onFailure: (failure, error) => this.log(failure, error) });
    } finally {
      this.running -= 1;
    }
  }

  private log(failure: WorkerFailure, error: unknown): void {
    // Never the text itself: it is foreign
    if (failure === "crash") this.logger.error(`Blueprint check failed: ${String(error)}`);
    else this.logger.warn(`Blueprint check refused a file: ${failure} limit reached`);
  }
}
