import { isRecord } from "../../common/utils/record";
import { HaConnectionService } from "../../ha/ha-connection.service";
import { HaRestError, HaRestService } from "../../ha/ha-rest.service";
import { HA_COMMAND, HA_REST_PATH } from "../../ha/ha.constants";
import type { HaConfigEntry } from "../../ha/ha.types";

/** HA's answer to a step of a dialog (`type` form, menu, create_entry …), as it came. */
export type FlowStep = Record<string, unknown>;

/** The ID of the config entry a finished dialog made (`create_entry`), or null when HA named none. */
export function createdEntryId(step: FlowStep): string | null {
  const result = step.result;
  const entryId = isRecord(result) ? result.entry_id : undefined;
  return typeof entryId === "string" ? entryId : null;
}

export type FlowStepOptions = {
  /** Only from HA's own answer, never from a request. */
  flowId: string;
  body: Record<string, unknown>;
};

/** A config entry of one integration. */
export type ConfigEntryOf = {
  entryId: string;
  title: string;
  /** When HA last changed it (seconds since 1970): another time, another content. */
  modifiedAt?: number;
};

/**
 * HA's flow IDs: ULIDs (26 characters, "01M8W68ZPA19HBZKB1644X8MEX"), in older code 32 hex characters.
 * Letters and digits only, so they are safe in a path.
 */
export const FLOW_ID_PATTERN = /^[0-9A-Za-z]{26,32}$/;
/** HA's config entry IDs (ULIDs, 26 characters today; 32 in older entries). */
export const ENTRY_ID_PATTERN = /^[0-9A-Za-z]{26,32}$/;
const HTTP_NOT_FOUND = 404;
const PATH_SEPARATOR = "/";

/** @throws Error before anything is sent, when the ID is none of HA's. */
function pathTo({ base, id, pattern }: { base: string; id: string; pattern: RegExp }): string {
  if (!pattern.test(id)) throw new Error("Not an ID of HA");

  return base + PATH_SEPARATOR + encodeURIComponent(id);
}

const flowPath = (base: string, flowId: string): string =>
  pathTo({ base, id: flowId, pattern: FLOW_ID_PATTERN });

/**
 * HA's dialogs for the config entries of one integration (REST below `/api/config/config_entries/`).
 * The integration is fixed when this is made, in code, never taken from a request; IDs go into a path
 * only after a check.
 */
export class HaConfigFlows {
  constructor(
    private readonly ha: HaConnectionService,
    private readonly rest: HaRestService,
    /** The integration, e.g. "group" or "template". */
    private readonly handler: string,
  ) {}

  /** Starts the dialog for a new entry; HA answers with its first step (a menu of kinds). */
  startCreate(): Promise<FlowStep> {
    return this.rest.post<FlowStep>({
      path: HA_REST_PATH.configEntryFlow,
      body: { handler: this.handler },
    });
  }

  async continueCreate({ flowId, body }: FlowStepOptions): Promise<FlowStep> {
    const path = flowPath(HA_REST_PATH.configEntryFlow, flowId);

    return this.rest.post<FlowStep>({ path, body });
  }

  /** Closes a dialog for a new entry; one HA has closed already counts as closed. */
  closeCreate(flowId: string): Promise<void> {
    return this.close(flowPath(HA_REST_PATH.configEntryFlow, flowId));
  }

  /** Opens the options dialog of a config entry; its form holds what HA has stored. */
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

  /** Deletes a config entry; HA removes its entities too. */
  async deleteEntry(entryId: string): Promise<void> {
    const path = pathTo({ base: HA_REST_PATH.configEntry, id: entryId, pattern: ENTRY_ID_PATTERN });

    await this.rest.delete(path);
  }

  /** The config entries of this integration. */
  async entries(): Promise<ConfigEntryOf[]> {
    const entries = await this.ha.call<HaConfigEntry[]>({
      type: HA_COMMAND.configEntriesGet,
      payload: { domain: this.handler },
    });

    // Asked for one integration only; checked again all the same
    return entries
      .filter((entry) => entry.domain === this.handler)
      .map((entry) => ({
        entryId: entry.entry_id,
        title: entry.title,
        modifiedAt: entry.modified_at,
      }));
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
