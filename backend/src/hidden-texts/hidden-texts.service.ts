import { Injectable, Logger } from "@nestjs/common";

import { logError } from "../common/utils/log-text";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaState } from "../ha/ha.types";
import { hidesRecordOf, namesTextHelper, type HidesRecord } from "./hidden-text";

/** Tells what stays hidden in values kept earlier (versions, traces), where no states are at hand. */
@Injectable()
export class HiddenTextsService {
  private readonly logger = new Logger(HiddenTextsService.name);

  constructor(private readonly ha: HaConnectionService) {}

  /**
   * What to hide in `content`. HA's states are read only when it names a text helper. Without an
   * answer from HA every text helper counts as a password.
   */
  async hidesIn(content: unknown): Promise<HidesRecord> {
    if (!namesTextHelper(content)) return hidesRecordOf([]);

    try {
      const states = await this.ha.call<HaState[]>({ type: HA_COMMAND.getStates });
      return hidesRecordOf(states);
    } catch (error) {
      this.logger.warn(`Modes of the text helpers not read, hiding them all: ${logError(error)}`);
      return hidesRecordOf([]);
    }
  }
}
