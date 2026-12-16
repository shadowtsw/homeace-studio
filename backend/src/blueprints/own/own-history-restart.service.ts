import { Inject, Injectable, Logger } from "@nestjs/common";

import { HomeSnapshotService } from "../../snapshot/home-snapshot.service";
import { blueprintPathInvalid } from "../blueprint-errors";
import { isWritablePath } from "../blueprint-paths";
import type { BlueprintRef } from "../repositories/blueprint.repository";
import {
  OWN_HISTORY_REPOSITORY,
  type OwnHistoryRepository,
} from "../repositories/own-history.repository";

/**
 * "Versionsgeschichte neu beginnen" (review 16.12., finding 6 v2): the way out when the version file
 * of an own blueprint cannot be read. The file is never deleted: the repository keeps it aside as
 * `<name>.broken-<day>`; the next look at the versions or the next save starts a new history from
 * the main file as it is. Only a path HomeAce may write in `homeace/` names a history (the same
 * allow-list as saving); the file name comes from the repository, never from the request.
 */
@Injectable()
export class OwnHistoryRestartService {
  private readonly logger = new Logger(OwnHistoryRestartService.name);

  constructor(
    @Inject(OWN_HISTORY_REPOSITORY) private readonly histories: OwnHistoryRepository,
    private readonly snapshots: HomeSnapshotService,
  ) {}

  /**
   * @returns The name the broken file is kept under; null when the history could be read or was
   *   not there (nothing changed, so a second click does no harm; the demo never has a broken one).
   * @throws BadRequestException `BLUEPRINT_PATH_INVALID` for a path outside `homeace/`.
   */
  async restart({ domain, path }: BlueprintRef): Promise<{ keptAs: string | null }> {
    if (!isWritablePath({ path, isOwn: true })) {
      throw blueprintPathInvalid(path);
    }

    const keptAs = await this.histories.restart({ domain, path });
    if (keptAs) {
      this.logger.log(`Version history of ${domain} ${path} starts anew`);
      this.snapshots.invalidate();
    }
    return { keptAs };
  }
}
