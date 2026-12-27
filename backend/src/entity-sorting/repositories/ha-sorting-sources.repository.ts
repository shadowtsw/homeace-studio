import { Injectable, Logger } from "@nestjs/common";

import { CATEGORY_SCOPE } from "../../categories/categories.constants";
import { logError } from "../../common/utils/log-text";
import { HaConnectionService } from "../../ha/ha-connection.service";
import { HA_COMMAND } from "../../ha/ha.constants";
import type { HaCategory, HaFloor, HaLabel, HaManifest } from "../../ha/ha.types";
import type { SortingSourcesRepository } from "./sorting-sources.repository";

@Injectable()
export class HaSortingSourcesRepository implements SortingSourcesRepository {
  private readonly logger = new Logger(HaSortingSourcesRepository.name);

  constructor(private readonly ha: HaConnectionService) {}

  floors(): Promise<HaFloor[]> {
    return this.ha.call<HaFloor[]>({ type: HA_COMMAND.floorRegistryList });
  }

  labels(): Promise<HaLabel[]> {
    return this.ha.call<HaLabel[]>({ type: HA_COMMAND.labelRegistryList });
  }

  entityCategories(): Promise<HaCategory[]> {
    return this.ha.call<HaCategory[]>({
      type: HA_COMMAND.categoryRegistryList,
      payload: {
        scope: CATEGORY_SCOPE.entities,
      },
    });
  }

  /** Names only make proposals nicer; without them the tool still works with the domains. */
  async integrationNames(): Promise<Record<string, string>> {
    try {
      const manifests = await this.ha.call<HaManifest[]>({ type: HA_COMMAND.manifestList });

      return Object.fromEntries(manifests.map((manifest) => [manifest.domain, manifest.name]));
    } catch (error) {
      this.logger.warn(`Integration names not available: ${logError(error)}`);
      return {};
    }
  }
}
