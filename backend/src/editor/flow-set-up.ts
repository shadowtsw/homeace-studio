import { Inject, Injectable, Logger } from "@nestjs/common";

import { ENTITY_LOOKUP_WAIT } from "src/common/utils/wait";
import { HaCommandError } from "src/ha/ha-command.error";
import { HA_ERROR_CODE } from "src/ha/ha.constants";
import { EDITOR_REPOSITORY, FLOW_KINDS } from "./editor.constants";
import { FLOW_KIND, FLOW_SET_UP, type FlowKind, type FlowSetUpResult } from "./editor.model";
import type { EditorRepository } from "./repositories/editor.repository";

/** How often HomeAce asks HA whether an enabled flow is set up: 20 × 250 ms. */
export const SET_UP_ATTEMPTS = 20;
export const SET_UP_DELAY_MS = 250;

/**
 * Fund 112: HA sets an automation or script that was enabled in its entity registry up only when
 * it reloads; until then the entity is "unavailable", it cannot run and HA does not hand out its
 * config. So HomeAce asks HA to reload right after enabling, by the narrowest way HA has (measured
 * on HA 2026.12.3, Session 149): `automation.reload` with the `id` of the one automation sets up
 * only that one; scripts know no such field, so `script.reload` loads them all. Neither ends a run
 * of another flow; a reload of everything also takes over what was changed in the files by hand.
 */
@Injectable()
export class FlowSetUp {
  private readonly logger = new Logger(FlowSetUp.name);

  constructor(
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    @Inject(ENTITY_LOOKUP_WAIT) private readonly pause: (milliseconds: number) => Promise<void>,
  ) {}

  /**
   * Call after `disabled_by` was taken away in HA's registry. Never throws: the entry is enabled by
   * then, and what HA did not do is in the answer (`pending`), for the user to read.
   *
   * @returns null when there was nothing to do: no automation or script, still disabled, or set up
   *   already.
   */
  async afterEnabled(entityId: string): Promise<FlowSetUpResult | null> {
    const kind = FLOW_KINDS.find((item) => entityId.startsWith(`${item}.`));
    if (!kind) return null;

    try {
      const entry = (await this.editor.loadRegistryEntries([entityId]))[entityId];
      if (!entry || entry.disabled_by) return null;

      const ref = { kind, entityId };
      if (await this.isSetUp(ref)) return null;

      const isWide = await this.reload({ kind, entityId, uniqueId: entry.unique_id });
      for (let attempt = 0; attempt < SET_UP_ATTEMPTS; attempt += 1) {
        if (await this.isSetUp(ref)) return isWide ? FLOW_SET_UP.doneAll : FLOW_SET_UP.done;
        await this.pause(SET_UP_DELAY_MS);
      }
      this.logger.warn(`${entityId} was enabled, but HA has not set it up after reloading`);
    } catch (error) {
      this.logger.warn(`${entityId} was enabled, but HA did not reload for it: ${String(error)}`);
    }

    return FLOW_SET_UP.pending;
  }

  /**
   * One automation by its `id`; all of them when HA refuses that, and always all scripts.
   *
   * @returns Whether every automation was reloaded where one was meant (the field `id` is not in
   *   HA's description of the service): that also takes over what was changed in the files by hand,
   *   so the answer says it (`doneAll`) and the log gets a warning.
   */
  private async reload({
    kind,
    entityId,
    uniqueId,
  }: {
    kind: FlowKind;
    entityId: string;
    uniqueId: string;
  }): Promise<boolean> {
    if (kind !== FLOW_KIND.automation) {
      await this.editor.reloadFlows({ kind });
      return false;
    }
    if (uniqueId) {
      try {
        await this.editor.reloadFlows({ kind, uniqueId });
        return false;
      } catch (error) {
        if (!(error instanceof HaCommandError)) throw error;
        this.logger.warn(
          `HA did not reload ${entityId} alone (${error.message}): reloading all automations`,
        );
      }
    }

    await this.editor.reloadFlows({ kind });
    return true;
  }

  private async isSetUp(ref: { kind: FlowKind; entityId: string }): Promise<boolean> {
    try {
      await this.editor.loadConfig(ref);
      return true;
    } catch (error) {
      if (error instanceof HaCommandError && error.code === HA_ERROR_CODE.notFound) return false;
      throw error;
    }
  }
}
