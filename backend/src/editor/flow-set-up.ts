import { Inject, Injectable, Logger } from "@nestjs/common";

import { logError } from "src/common/utils/log-text";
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
/** An enabled automation or script HA has not set up yet. */
type OpenFlow = {
  kind: FlowKind;
  entityId: string;
  uniqueId: string;
  /** All automations were reloaded for it, not only this one. */
  isWide: boolean;
};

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
   *   already. When HA fails before it said so, it is `pending`: nobody knows then.
   */
  async afterEnabled(entityId: string): Promise<FlowSetUpResult | null> {
    return (await this.afterEnabledMany([entityId])).get(entityId) ?? null;
  }

  /**
   * The same for several entities enabled in one go (Fund 5 of the counter-review of Session 149:
   * 15 scripts were 15 times `script.reload`, each loading all scripts, and up to 5 s of waiting
   * each). Scripts are reloaded once for all; automations one by one with their `id` (only those
   * are set up; all at once when HA refuses the field), then HomeAce asks for all of them together,
   * {@link SET_UP_ATTEMPTS} times in total and not per entry.
   *
   * @returns What came of each automation or script that had to be set up, by entity ID; one that
   *   had nothing to do (see {@link afterEnabled}) is not in it.
   */
  async afterEnabledMany(entityIds: readonly string[]): Promise<Map<string, FlowSetUpResult>> {
    const results = new Map<string, FlowSetUpResult>();
    const flows = entityIds.flatMap((entityId) => {
      const kind = FLOW_KINDS.find((item) => entityId.startsWith(`${item}.`));
      return kind ? [{ kind, entityId }] : [];
    });
    if (flows.length === 0) return results;

    let isKnown = false;
    try {
      const open = await this.notSetUp(flows);
      isKnown = true;
      // Whatever goes wrong from here on: these are enabled and HA has not set them up
      for (const flow of open) results.set(flow.entityId, FLOW_SET_UP.pending);

      const reloaded = (
        await Promise.all(FLOW_KINDS.map((kind) => this.reloadKind({ kind, open })))
      ).flat();
      await this.waitFor({ flows: reloaded, results });
    } catch (error) {
      this.logger.warn(`Enabled, but HA did not answer while setting up: ${logError(error)}`);
      // HA failed before it said which ones it has not set up: any of them may be open, and
      // "nothing to do" would be a toast less for an entry that cannot run yet
      if (!isKnown) for (const flow of flows) results.set(flow.entityId, FLOW_SET_UP.pending);
    }

    const left = flows.filter((flow) => results.get(flow.entityId) === FLOW_SET_UP.pending);
    if (left.length > 0) {
      const names = left.map((flow) => flow.entityId).join(", ");
      this.logger.warn(`Enabled, but HA has not set up: ${names}`);
    }
    return results;
  }

  /** Those of `flows` that are enabled in the registry and that HA does not hand out yet. */
  private async notSetUp(flows: { kind: FlowKind; entityId: string }[]): Promise<OpenFlow[]> {
    const entries = await this.editor.loadRegistryEntries(flows.map((flow) => flow.entityId));
    const open: OpenFlow[] = [];

    for (const flow of flows) {
      const entry = entries[flow.entityId];
      if (!entry || entry.disabled_by || (await this.isSetUp(flow))) continue;
      open.push({ ...flow, uniqueId: entry.unique_id, isWide: false });
    }
    return open;
  }

  /**
   * Lets HA load the open flows of one kind: all scripts at once (HA knows no narrower way), each
   * automation by its `id`. When HA refuses that, all automations are reloaded once: that also
   * takes over what was changed in the files by hand, so the answer says it (`doneAll`) and the
   * log gets a warning. A reload HA refuses altogether (a broken file) leaves the kind `pending`.
   *
   * @returns The flows HA was asked to load, for the wait that follows.
   */
  private async reloadKind({
    kind,
    open,
  }: {
    kind: FlowKind;
    open: OpenFlow[];
  }): Promise<OpenFlow[]> {
    const flows = open.filter((flow) => flow.kind === kind);
    if (flows.length === 0) return [];

    try {
      if (kind !== FLOW_KIND.automation) {
        await this.editor.reloadFlows({ kind });
        return flows;
      }
      for (const flow of flows) {
        if (!(await this.reloadsAlone(flow))) {
          await this.editor.reloadFlows({ kind });
          return flows.map((item) => ({ ...item, isWide: true }));
        }
      }
      return flows;
    } catch (error) {
      if (!(error instanceof HaCommandError)) throw error;
      this.logger.warn(`Enabled, but HA did not reload its ${kind}s: ${logError(error)}`);
      return [];
    }
  }

  /** @returns false when HA did not reload the one automation by its `id`. */
  private async reloadsAlone({ kind, entityId, uniqueId }: OpenFlow): Promise<boolean> {
    if (!uniqueId) return false;

    try {
      await this.editor.reloadFlows({ kind, uniqueId });
      return true;
    } catch (error) {
      if (!(error instanceof HaCommandError)) throw error;
      this.logger.warn(
        `HA did not reload ${entityId} alone (${logError(error)}): reloading all automations`,
      );
      return false;
    }
  }

  /** Asks until HA hands out every flow, for all of them together and no longer than for one. */
  private async waitFor({
    flows,
    results,
  }: {
    flows: OpenFlow[];
    results: Map<string, FlowSetUpResult>;
  }): Promise<void> {
    let waiting = flows;

    for (let attempt = 0; attempt < SET_UP_ATTEMPTS && waiting.length > 0; attempt += 1) {
      if (attempt > 0) await this.pause(SET_UP_DELAY_MS);
      const still: OpenFlow[] = [];
      for (const flow of waiting) {
        if (await this.isSetUp(flow)) {
          results.set(flow.entityId, flow.isWide ? FLOW_SET_UP.doneAll : FLOW_SET_UP.done);
        } else still.push(flow);
      }
      waiting = still;
    }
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
