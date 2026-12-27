import { Inject, Injectable, Logger } from "@nestjs/common";

import { logError } from "../common/utils/log-text";
import { countEntityId, replaceEntityId } from "../core/entityIdRefs";
import { EDITOR_REPOSITORY } from "../editor/editor.constants";
import { EditorService } from "../editor/editor.service";
import { FlowWriteGate } from "../editor/flow-write-gate";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import { HaUnreachableError } from "../ha/ha-unreachable.error";
import { keepVersionBefore } from "../versions/version-before";
import { VersionsService } from "../versions/versions.service";

export type RewriteOptions = {
  /** The automation or script whose file is rewritten. */
  flowId: string;
  /** The entity ID to replace, and the new one. */
  from: string;
  to: string;
};

/**
 * Writes a new entity ID into the file of one automation or script that names the old one
 * ("Verweise anpassen"). The one way such a write goes, also for a flow disabled in HA, which HA
 * does not set up but whose file still names the old ID (0.17.3, Fund 111):
 *
 * - through the flow's write lock ({@link FlowWriteGate}, Fund 99): the file is read inside it, so
 *   a version of its blueprint saved at the same moment is not overwritten with the config from
 *   before;
 * - HA checks the config again when it takes it (`saveConfig`);
 * - the state before is kept as its own version first (`keepVersionBefore`, only when something
 *   is written), and the result as a version of HomeAce, so "Versionen" has both;
 * - what could not be written is told, never silent: the caller names it as `skipped`.
 */
@Injectable()
export class FlowReferenceWriter {
  private readonly logger = new Logger(FlowReferenceWriter.name);

  constructor(
    private readonly flows: EditorService,
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    private readonly flowWrites: FlowWriteGate,
    private readonly versions: VersionsService,
  ) {}

  /**
   * @returns Whether the file was written. False when the flow is not (or no longer) in
   *   automations.yaml / scripts.yaml, its file does not name the ID or HA refused the config; it
   *   still names the old ID then.
   * @throws HaUnreachableError when HA is gone: the rename as a whole says so (Fund 85 c).
   */
  async rewrite({ flowId, from, to }: RewriteOptions): Promise<boolean> {
    try {
      const isWritten = await this.flowWrites.run(flowId, async () => {
        const { kind, key } = await this.flows.requireStoredFlow(flowId);
        const stored = await this.editor.loadStoredConfig({ kind, key });
        // Nothing of the file names the ID (it stands in a blueprint file): nothing is written,
        // and nobody is told "angepasst" (counter-review of Session 149, Fund 1)
        if (!stored || countEntityId({ value: stored, entityId: from }) === 0) return false;

        const next = replaceEntityId({ value: stored, from, to }) as Record<string, unknown>;
        // The state before as its own version, so "Version davor" leads back to it: a rename right
        // after a save would else join that save's version (0.17.3, the pattern of Session 152)
        await keepVersionBefore({ versions: this.versions, entityId: flowId, logger: this.logger });
        await this.editor.saveConfig({ kind, key, config: next });
        return true;
      });
      // HomeAce changed the flow, not someone outside HomeAce: its version says so (never throws)
      if (isWritten) await this.versions.recordSaved({ entityId: flowId });
      return isWritten;
    } catch (error) {
      if (error instanceof HaUnreachableError) throw error;
      this.logger.warn(`${flowId} still names ${from}: ${logError(error)}`);
      return false;
    }
  }
}
