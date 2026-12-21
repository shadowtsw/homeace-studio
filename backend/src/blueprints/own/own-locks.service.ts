import { Inject, Injectable } from "@nestjs/common";

import { EditorService } from "../../editor/editor.service";
import { isOwnPath } from "../blueprint-paths";
import type { BlueprintRef } from "../repositories/blueprint.repository";
import {
  OWN_HISTORY_REPOSITORY,
  type OwnHistoryRepository,
} from "../repositories/own-history.repository";
import { historyOfFile } from "./history-of-file";
import { lockKey, OwnLock } from "./own-lock";

/**
 * One write at a time per own blueprint (review 16.12., finding 19), shared by every service that
 * writes on one: saving a version, "Rückgängig", deleting, moving an automation forward, and
 * changing the values of an automation on it (0.17.3, Fund 81: saved in a second tab in the same
 * quarter second as the next version, the move wrote back the values it had read before, and both
 * tabs said "gespeichert").
 */
@Injectable()
export class OwnLocksService {
  private readonly lock = new OwnLock();

  constructor(
    @Inject(OWN_HISTORY_REPOSITORY) private readonly histories: OwnHistoryRepository,
    private readonly editor: EditorService,
  ) {}

  /** Runs `task` once everything before it for this main file ended. */
  run<T>(main: BlueprintRef, task: () => Promise<T>): Promise<T> {
    return this.lock.run(lockKey(main), task);
  }

  /** The same for any file of an own blueprint: a frozen copy locks its main file. */
  async forFile<T>(ref: BlueprintRef, task: () => Promise<T>): Promise<T> {
    const history = isOwnPath(ref.path) ? await historyOfFile(this.histories, ref) : null;
    return this.run({ domain: ref.domain, path: history?.path ?? ref.path }, task);
  }

  /**
   * The same for the blueprint a flow runs on. Moving between the main file and its copies keeps the
   * key; a blueprint not own has no other writer, so its key is never taken.
   */
  async forFlow<T>(entityId: string, task: () => Promise<T>): Promise<T> {
    const use = await this.editor.getBlueprintUse(entityId);
    return this.forFile({ domain: use.kind, path: use.path }, task);
  }
}
