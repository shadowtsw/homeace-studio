import { Injectable } from "@nestjs/common";

import { HaConnectionService } from "../../ha/ha-connection.service";
import { HaRestError, HaRestService } from "../../ha/ha-rest.service";
import { HA_COMMAND, HA_REST_PATH } from "../../ha/ha.constants";
import type { HaEntityRegistryEntry, HaState } from "../../ha/ha.types";
import type {
  FlowStep,
  FlowStepOptions,
  GroupEntry,
  GroupsRepository,
  SetHiddenByOptions,
} from "./groups.repository";

/** The one integration whose dialogs HomeAce Studio opens; never taken from a request. */
export const GROUP_HANDLER = "group";
/**
 * HA's flow IDs: ULIDs (26 characters, "01M8W68ZPA19HBZKB1644X8MEX"), in older code 32 hex characters.
 * Letters and digits only, so they are safe in a path.
 */
export const FLOW_ID_PATTERN = /^[0-9A-Za-z]{26,32}$/;
/** HA's config entry IDs (ULIDs, 26 characters today; 32 in older entries). */
const ENTRY_ID_PATTERN = /^[0-9A-Za-z]{26,32}$/;
const HTTP_NOT_FOUND = 404;
const PATH_SEPARATOR = "/";

/** @throws Error before anything is sent, when the ID is none of HA's. */
function pathTo({ base, id, pattern }: { base: string; id: string; pattern: RegExp }): string {
  if (!pattern.test(id)) throw new Error("Not an ID of HA");

  return base + PATH_SEPARATOR + encodeURIComponent(id);
}

const flowPath = (base: string, flowId: string): string =>
  pathTo({ base, id: flowId, pattern: FLOW_ID_PATTERN });

@Injectable()
export class HaGroupsRepository implements GroupsRepository {
  constructor(
    private readonly ha: HaConnectionService,
    private readonly rest: HaRestService,
  ) {}

  startCreate(): Promise<FlowStep> {
    return this.rest.post<FlowStep>({
      path: HA_REST_PATH.configEntryFlow,
      body: { handler: GROUP_HANDLER },
    });
  }

  async continueCreate({ flowId, body }: FlowStepOptions): Promise<FlowStep> {
    const path = flowPath(HA_REST_PATH.configEntryFlow, flowId);

    return this.rest.post<FlowStep>({ path, body });
  }

  closeCreate(flowId: string): Promise<void> {
    return this.close(flowPath(HA_REST_PATH.configEntryFlow, flowId));
  }

  async openOptions(entryId: string): Promise<FlowStep> {
    if (!ENTRY_ID_PATTERN.test(entryId)) throw new Error("Not an ID of HA");

    return this.rest.post<FlowStep>({
      path: HA_REST_PATH.configEntryOptionsFlow,
      body: { handler: entryId },
    });
  }

  async submitOptions({ flowId, body }: FlowStepOptions): Promise<FlowStep> {
    const path = flowPath(HA_REST_PATH.configEntryOptionsFlow, flowId);

    return this.rest.post<FlowStep>({ path, body });
  }

  async closeOptions(flowId: string): Promise<void> {
    return this.close(flowPath(HA_REST_PATH.configEntryOptionsFlow, flowId));
  }

  async deleteEntry(entryId: string): Promise<void> {
    const path = pathTo({ base: HA_REST_PATH.configEntry, id: entryId, pattern: ENTRY_ID_PATTERN });

    await this.rest.delete(path);
  }

  async groupEntries(): Promise<GroupEntry[]> {
    const entries = await this.ha.call<{ entry_id: string; domain: string; title: string }[]>({
      type: HA_COMMAND.configEntriesGet,
      payload: { domain: GROUP_HANDLER },
    });

    // Asked for one integration only; checked again all the same
    return entries
      .filter((entry) => entry.domain === GROUP_HANDLER)
      .map((entry) => ({ entryId: entry.entry_id, title: entry.title }));
  }

  registry(): Promise<HaEntityRegistryEntry[]> {
    return this.ha.call<HaEntityRegistryEntry[]>({ type: HA_COMMAND.entityRegistryList });
  }

  states(): Promise<HaState[]> {
    return this.ha.call<HaState[]>({ type: HA_COMMAND.getStates });
  }

  async setHiddenBy({ entityId, hiddenBy }: SetHiddenByOptions): Promise<void> {
    await this.ha.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: entityId, hidden_by: hiddenBy },
    });
  }

  async haVersion(): Promise<string> {
    const config = await this.ha.call<{ version?: string }>({ type: HA_COMMAND.getConfig });

    return config.version ?? "";
  }

  /** A dialog HA has closed already (or forgotten after a restart) is closed: fine. */
  private async close(path: string): Promise<void> {
    try {
      await this.rest.delete(path);
    } catch (error) {
      if (error instanceof HaRestError && error.status === HTTP_NOT_FOUND) return;
      throw error;
    }
  }
}
