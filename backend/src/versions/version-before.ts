import type { Logger } from "@nestjs/common";

import type { VersionsService } from "./versions.service";

type KeepBeforeOptions = {
  versions: Pick<VersionsService, "recordSaved" | "closeOpen">;
  entityId: string;
  logger: Pick<Logger, "warn">;
};

/**
 * The current state as a closed version, so the write that follows starts a new one: the way back
 * from it ("Version davor"). Needed wherever HomeAce writes without the user having edited the
 * entry: saves within OPEN_VERSION_MS join one version, so a write right after a save would replace
 * the state before it instead of standing beside it (0.17.3, Session 151 Fund 1). Adds nothing when
 * the newest version already holds this state. Never throws.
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
}: KeepBeforeOptions): Promise<boolean> {
  const isRecorded = await versions.recordSaved({ entityId });
  try {
    await versions.closeOpen(entityId);
    return isRecorded;
  } catch (error) {
    logger.warn(`Version of ${entityId} before the write not closed: ${String(error)}`);
    return false;
  }
}
