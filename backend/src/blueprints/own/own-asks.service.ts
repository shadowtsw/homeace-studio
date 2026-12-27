import { Inject, Injectable, Logger } from "@nestjs/common";

import { logError } from "../../common/utils/log-text";
import { EditorService } from "../../editor/editor.service";
import { blueprintPathInvalid } from "../blueprint-errors";
import { isOwnPath } from "../blueprint-paths";
import { BlueprintsService } from "../blueprints.service";
import type { BlueprintRef } from "../repositories/blueprint.repository";
import {
  OWN_HISTORY_REPOSITORY,
  type OwnHistoryRepository,
} from "../repositories/own-history.repository";
import { BlueprintStandStillService } from "../stand-still.service";
import { historyOfFile } from "./history-of-file";
import { asksOf, type FlowAsks } from "./own-asks";
import { latestVersion } from "./own-history";
import { usersOnFile } from "./own-in-use";

/** How many automations are read at a time, so a blueprint used a lot never floods HA. */
const AT_ONCE = 8;

/**
 * Which automations on the main file of an own blueprint ask for which trigger IDs in their places
 * (0.17.3, Session 140, `GET /blueprints/own/asks`): the editor names them before an ID is renamed
 * or its trigger deleted. Read from the stored values against the newest saved version; nothing is
 * written, no state of the home counts.
 */
@Injectable()
export class OwnAsksService {
  private readonly logger = new Logger(OwnAsksService.name);

  constructor(
    private readonly blueprints: BlueprintsService,
    private readonly standStill: BlueprintStandStillService,
    private readonly editor: EditorService,
    @Inject(OWN_HISTORY_REPOSITORY) private readonly histories: OwnHistoryRepository,
  ) {}

  /**
   * Only automations whose places ask; empty for a blueprint without a history yet. One that cannot
   * be read (deleted meanwhile) is left out.
   *
   * @throws BadRequestException `BLUEPRINT_PATH_INVALID` for a path outside `homeace/` or a copy.
   */
  async asks(ref: BlueprintRef): Promise<FlowAsks[]> {
    const history = isOwnPath(ref.path) ? await historyOfFile(this.histories, ref) : null;
    if (!isOwnPath(ref.path) || (history && history.path !== ref.path)) {
      throw blueprintPathInvalid(ref.path);
    }
    const recipe = history ? latestVersion(history)?.recipe : undefined;
    if (!recipe) return [];

    const users = await usersOnFile(
      { blueprints: this.blueprints, standStill: this.standStill },
      ref,
    );
    const read = async (entityId: string): Promise<FlowAsks | null> => {
      try {
        const { input, path } = await this.editor.getBlueprintUse(entityId);
        const places = path === ref.path ? asksOf(recipe, input) : [];
        return places.length > 0 ? { entityId, places } : null;
      } catch (error) {
        this.logger.warn(`Could not read the values of ${entityId}: ${logError(error)}`);
        return null;
      }
    };
    const found: FlowAsks[] = [];
    for (let start = 0; start < users.length; start += AT_ONCE) {
      const batch = await Promise.all(users.slice(start, start + AT_ONCE).map(read));
      found.push(...batch.filter((item) => item !== null));
    }
    return found;
  }
}
