import { Injectable } from "@nestjs/common";

import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import {
  allGroupsOf,
  circleThroughRename,
  groupHelpersOf,
  groupsWithoutMembers,
  type GroupSources,
} from "./group-members";

/** The part of HA's answer to `search/related` that is used here. */
type RelatedItems = { group?: string[] };

export type ContainingOptions = {
  entityId: string;
  sources: GroupSources;
};

export type CircleThroughRenameOptions = ContainingOptions & {
  newEntityId: string;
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
    const silentOnes = await this.silentContaining({ entityId, silent });

    return [...known, ...silentOnes];
  }

  /**
   * The group that names the new ID already, if a group would contain itself after the rename.
   */
  async circleThroughRename({
    entityId,
    newEntityId,
    sources,
  }: CircleThroughRenameOptions): Promise<string | null> {
    const groups = allGroupsOf(sources);
    const silentGroups = new Set(groupsWithoutMembers(sources));
    // Anything but a group only takes the place of a missing member, which is fine
    if (!groups.has(entityId) && !silentGroups.has(entityId)) return null;

    const alsoNaming = await this.silentContaining({ entityId: newEntityId, silent: silentGroups });
    return circleThroughRename({ entityId, newEntityId, groups, silentGroups, alsoNaming });
  }

  /** Of the groups that show no members right now, those HA says the entity is in. */
  private async silentContaining({
    entityId,
    silent,
  }: {
    entityId: string;
    silent: ReadonlySet<string>;
  }): Promise<string[]> {
    if (silent.size === 0) return [];

    try {
      const related = await this.ha.call<RelatedItems>({
        type: HA_COMMAND.searchRelated,
        payload: { item_type: "entity", item_id: entityId },
      });
      return (related.group ?? []).filter((groupId) => silent.has(groupId));
    } catch {
      // Older versions refuse entities they do not know; what the states say still counts
      return [];
    }
  }
}
