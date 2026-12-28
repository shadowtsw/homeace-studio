import { Injectable } from "@nestjs/common";

import { HaConnectionService } from "src/ha/ha-connection.service";
import { HA_COMMAND } from "src/ha/ha.constants";
import type { HaEntityRegistryEntry } from "src/ha/ha.types";

/**
 * What `SameEntryInterceptor` is for one entry, for the requests about several plain entities at
 * once: those whose entity ID is another one's by now are left out and named, the rest goes on.
 */
@Injectable()
export class SameEntriesService {
  constructor(private readonly ha: HaConnectionService) {}

  /**
   * @param registryIds HA's own IDs of the entities the page means, in the order of `entityIds`;
   *   "" where it knows none. Only compared, never used.
   */
  async split({
    entityIds,
    registryIds,
  }: {
    entityIds: string[];
    registryIds?: string[];
  }): Promise<{ same: string[]; handedOn: Set<string> }> {
    if (!registryIds?.some(Boolean)) return { same: entityIds, handedOn: new Set() };

    const registry = await this.ha.call<HaEntityRegistryEntry[]>({
      type: HA_COMMAND.entityRegistryList,
    });
    const now = new Map(registry.map((entry) => [entry.entity_id, entry.id]));
    const handedOn = new Set(
      entityIds.filter((entityId, index) => {
        const holder = now.get(entityId);
        return Boolean(registryIds[index]) && holder !== undefined && holder !== registryIds[index];
      }),
    );
    return { same: entityIds.filter((entityId) => !handedOn.has(entityId)), handedOn };
  }

  /** The results of the rest and the refused ones, in the order the page asked for. */
  inOrder<T extends { entityId: string }>({
    entityIds,
    results,
    handedOn,
    refused,
  }: {
    entityIds: string[];
    results: T[];
    handedOn: ReadonlySet<string>;
    refused: (entityId: string) => T;
  }): T[] {
    if (handedOn.size === 0) return results;
    const byId = new Map(results.map((result) => [result.entityId, result]));
    return entityIds.flatMap((entityId) => {
      const result = handedOn.has(entityId) ? refused(entityId) : byId.get(entityId);
      return result ? [result] : [];
    });
  }
}
