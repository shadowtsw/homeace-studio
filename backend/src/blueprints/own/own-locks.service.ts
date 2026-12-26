import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";

import { EditorService } from "../../editor/editor.service";
import { FlowWriteGate } from "../../editor/flow-write-gate";
import { isOwnPath } from "../blueprint-paths";
import type { BlueprintRef } from "../repositories/blueprint.repository";
import {
  OWN_HISTORY_REPOSITORY,
  type OwnHistoryRepository,
} from "../repositories/own-history.repository";
import { historyOfFile } from "./history-of-file";
import { versionOfPath } from "./own-history";
import { lockKey, OwnLock } from "./own-lock";

/**
 * One write at a time per own blueprint (review 16.12., finding 19), shared by every service that
 * writes on one: saving a version, "Rückgängig", deleting, moving an automation forward, and
 * changing the values of an automation on it (0.17.3, Fund 81: saved in a second tab in the same
 * quarter second as the next version, the move wrote back the values it had read before, and both
 * tabs said "gespeichert"), and renaming an automation on it (Fund 99, through {@link FlowWriteGate}:
 * the same, with the name in the config).
 */
@Injectable()
export class OwnLocksService implements OnModuleInit {
  private readonly lock = new OwnLock();

  constructor(
    @Inject(OWN_HISTORY_REPOSITORY) private readonly histories: OwnHistoryRepository,
    private readonly editor: EditorService,
    private readonly flowWrites: FlowWriteGate,
  ) {}

  onModuleInit(): void {
    this.flowWrites.use((entityId, task) => this.forFlowIfAny(entityId, task));
  }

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

  /** The number of the version of an own blueprint a file holds; null for any other file. */
  async versionOf(ref: BlueprintRef): Promise<number | null> {
    const history = isOwnPath(ref.path) ? await historyOfFile(this.histories, ref) : null;
    return history ? (versionOfPath(history, ref.path)?.number ?? null) : null;
  }

  /**
   * {@link forFlow} for a write that does not need a blueprint: a flow on none, or one HomeAce cannot
   * read, runs at once (the write says itself what is wrong).
   */
  async forFlowIfAny<T>(entityId: string, task: () => Promise<T>): Promise<T> {
    const use = await this.editor.getBlueprintUse(entityId).catch(() => null);
    return use ? this.forFile({ domain: use.kind, path: use.path }, task) : task();
  }
}
