import { HttpException, HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { logError } from "src/common/utils/log-text";
import { MESSAGE_ID } from "src/messages/message-ids";
import { MAX_PARALLEL_CHECKS } from "../blueprints.constants";
import type {
  BlueprintCheck,
  BlueprintCheckRequest,
  WorkerAnswer,
  WorkerRequest,
  YamlValueCheck,
} from "./blueprint-check";
import { runCheckInWorker, type WorkerFailure } from "./run-in-worker";

/** Injection token for the function that runs one check; tests replace the worker with it. */
export const RUN_BLUEPRINT_CHECK = Symbol("RUN_BLUEPRINT_CHECK");
export type RunBlueprintCheck = typeof runCheckInWorker;

/**
 * Who a check's places belong to: texts from outside (file, link, pasted), recipes the frontend
 * sends (own blueprints) and installed blueprints read through HA. Each has its own places, so
 * neither texts nor recipes from a client can keep the installed blueprints from opening.
 */
export type CheckLane = "outside" | "recipe" | "installed";

/**
 * Checks blueprints, each in its own worker (time and memory limits, see run-in-worker.ts). At most
 * a few at once per lane, so nobody can tie up the app with many large files.
 */
@Injectable()
export class BlueprintCheckerService {
  private readonly logger = new Logger(BlueprintCheckerService.name);
  private readonly running: Record<CheckLane, number> = { outside: 0, recipe: 0, installed: 0 };

  constructor(@Inject(RUN_BLUEPRINT_CHECK) private readonly run: RunBlueprintCheck) {}

  /**
   * @throws HttpException 429 `BLUEPRINT_BUSY` while `MAX_PARALLEL_CHECKS` checks of the same lane
   * run.
   */
  async check(request: BlueprintCheckRequest): Promise<BlueprintCheck> {
    // The worker answers a blueprint request with a blueprint check (`runCheck`)
    const answer = await this.inLane(request);
    return answer as BlueprintCheck;
  }

  /**
   * A value typed as YAML (selector `object`), read in the worker like a text from outside.
   *
   * @throws HttpException 429 `BLUEPRINT_BUSY` like {@link check}.
   */
  async checkYamlValue(text: string): Promise<YamlValueCheck> {
    const answer = await this.inLane({ yamlValue: text });
    return answer as YamlValueCheck;
  }

  private async inLane(request: WorkerRequest): Promise<WorkerAnswer> {
    const lane = laneOf(request);
    if (this.running[lane] >= MAX_PARALLEL_CHECKS) {
      throw new HttpException(
        apiError({ message: MESSAGE_ID.blueprintBusy }),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.running[lane] += 1;
    try {
      return await this.run({ request, onFailure: (failure, error) => this.log(failure, error) });
    } finally {
      this.running[lane] -= 1;
    }
  }

  private log(failure: WorkerFailure, error: unknown): void {
    // Never the text itself: it is foreign
    if (failure === "crash") this.logger.error(`Blueprint check failed: ${logError(error)}`);
    else this.logger.warn(`Blueprint check refused a file: ${failure} limit reached`);
  }
}

/** Texts typed or brought in (a blueprint, a YAML value) are from outside. */
export function laneOf(request: WorkerRequest): CheckLane {
  if ("text" in request || "yamlValue" in request) return "outside";
  return "recipe" in request ? "recipe" : "installed";
}
