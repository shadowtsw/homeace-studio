import { Injectable, Logger } from "@nestjs/common";

import { logError } from "../common/utils/log-text";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaState } from "../ha/ha.types";
import {
  hiddenInRecordsOf,
  hiddenInRunsOf,
  namesTextHelper,
  type HiddenInRecords,
  type HiddenInRuns,
} from "./hidden-text";

/** Tells what stays hidden in values kept earlier (versions, traces), where no states are at hand. */
@Injectable()
export class HiddenTextsService {
  private readonly logger = new Logger(HiddenTextsService.name);

  constructor(private readonly ha: HaConnectionService) {}

  /**
   * What to hide in `content` (hiddenInRecordsOf). HA's states are read only when it names a text helper. Without an
   * answer from HA every text helper counts as a password.
   */
  async inRecords(content: unknown): Promise<HiddenInRecords> {
    return hiddenInRecordsOf(namesTextHelper(content) ? await this.states() : []);
  }

  /** What to leave out of runs (hiddenInRunsOf). */
  async inRuns(): Promise<HiddenInRuns> {
    return hiddenInRunsOf(await this.states());
  }

  /** HA's states; none when it does not answer. */
  private async states(): Promise<HaState[]> {
    try {
      return await this.ha.call<HaState[]>({ type: HA_COMMAND.getStates });
    } catch (error) {
      this.logger.warn(`Modes of the text helpers not read, hiding them all: ${logError(error)}`);
      return [];
    }
  }
}
