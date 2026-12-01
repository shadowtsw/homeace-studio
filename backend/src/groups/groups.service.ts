import { Injectable } from "@nestjs/common";

import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import { groupHelpersOf, groupsWithoutMembers, type GroupSources } from "./group-members";

/** The part of HA's answer to `search/related` that is used here. */
type RelatedItems = { group?: string[] };

export type ContainingOptions = {
  entityId: string;
  sources: GroupSources;
};

/** Which group helpers (and groups from YAML) an entity is in. */
@Injectable()
export class GroupsService {
  constructor(private readonly ha: HaConnectionService) {}

  /**
   * The groups that contain the entity. Of those HA shows no members of right now, HA is asked; it
   * can tell from 2026.11 on, before that they are not found.
   */
  async containing({ entityId, sources }: ContainingOptions): Promise<string[]> {
    const known = groupHelpersOf(sources)
      .filter((helper) => helper.memberIds.includes(entityId))
      .map((helper) => helper.entityId);

    const silent = new Set(groupsWithoutMembers(sources));
    if (silent.size === 0) return known;

    const groups = await this.askHa(entityId);
    return [...known, ...groups.filter((groupId) => silent.has(groupId))];
  }

  private async askHa(entityId: string): Promise<string[]> {
    try {
      const related = await this.ha.call<RelatedItems>({
        type: HA_COMMAND.searchRelated,
        payload: { item_type: "entity", item_id: entityId },
      });
      return related.group ?? [];
    } catch {
      // Older versions refuse entities they do not know; what the states say still counts
      return [];
    }
  }
}
