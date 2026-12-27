import type { Logger } from "@nestjs/common";

import { logError } from "../common/utils/log-text";
import { isHaAway } from "../ha/ha-away";
import type { RecordSavedOptions } from "./versions.model";
import type { VersionsService } from "./versions.service";

type KeepBeforeOptions = {
  versions: Pick<VersionsService, "keepCurrent" | "closeOpen">;
  entityId: string;
  logger: Pick<Logger, "warn">;
  /** `throw`: for the write nobody waits for, which names its reason (see `RecordSavedOptions`). */
  whenHaAway?: RecordSavedOptions["whenHaAway"];
};

/**
 * The current state as a closed version, so the write that follows starts a new one: the way back
 * from it ("Version davor"). Needed wherever HomeAce writes without the user having edited the
 * entry: saves within OPEN_VERSION_MS join one version, so a write right after a save would replace
 * the state before it instead of standing beside it (0.17.3, Session 151 Fund 1). Adds nothing when
 * the newest version already holds this state. Never throws, except with `whenHaAway: "throw"`: HA
 * being away or too slow is no version that failed ("Die Version davor ließ sich nicht sichern"),
 * so that caller passes it on and its run stops like at any lost HA (Session 158, Fund 5).
 *
 * Kept with `keepCurrent`, not as a save of HomeAce: the write that follows may be refused by HA,
 * and the grace of an own save would then hide the next change from outside (Session 217); a
 * state no compare has seen yet stays `outside` instead of replacing the open version.
 *
 * @returns Whether the state before is kept as a closed version now. A write nobody waits for
 *   ("Angleichen", "Alle angleichen") does not happen without it (Session 152, question 4); what
 *   the user asked for by name or by click (a rename, "Die letzten 20 merken", moving onto a
 *   version) goes on, there a failure only costs the version.
 */
export async function keepVersionBefore({
  versions,
  entityId,
  logger,
  whenHaAway,
}: KeepBeforeOptions): Promise<boolean> {
  const isRecorded = await versions.keepCurrent({ entityId, whenHaAway });
  try {
    await versions.closeOpen(entityId);
    return isRecorded;
  } catch (error) {
    if (whenHaAway === "throw" && isHaAway(error)) throw error;
    logger.warn(`Version of ${entityId} before the write not closed: ${logError(error)}`);
    return false;
  }
}
