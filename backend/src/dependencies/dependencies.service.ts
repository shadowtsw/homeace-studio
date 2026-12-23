import { Injectable } from "@nestjs/common";

import { groupHelpersOf } from "../groups/group-members";
import { GroupsService } from "../groups/groups.service";
import { HomeSnapshotService, type HomeSnapshot } from "../snapshot/home-snapshot.service";
import { unreadFlowsOf, type UnreadFlow } from "../snapshot/unread-flows";
import {
  buildDependencyIndex,
  memberRefs,
  sortedRoles,
  type DependencyIndex,
  type DependencyRole,
} from "./dependency-analysis";

/** Someone that uses an entity: an automation, script, scene or group. */
export type DependencyUser = {
  entityId: string;
  name: string;
  /** What it does with the entity. */
  roles: DependencyRole[];
};

/** Something an entry uses. */
export type DependencyUse = {
  entityId: string;
  /** Friendly name; null when the entity no longer exists. */
  name: string | null;
  roles: DependencyRole[];
  /** False when HA no longer knows it. */
  exists: boolean;
  /** Who else uses it, besides this entry. */
  alsoUsedBy: DependencyUser[];
};

export type Dependencies = {
  entityId: string;
  uses: DependencyUse[];
  usedBy: DependencyUser[];
  /**
   * Automations and scripts HomeAce could not read: disabled in HA and in no file HA hands out
   * (`snapshot.disabledUnread`, Fund 116), or HA did not hand the file out this time (`isFailed`).
   * Whether they use the entity, nobody here knows; the tab says so. The same list for every
   * entity, without the entity itself.
   */
  unread: UnreadFlow[];
};

/** What an entry uses, and who uses it (docs/api.md). */
@Injectable()
export class DependenciesService {
  private indexed: { snapshot: HomeSnapshot; index: DependencyIndex } | null = null;

  constructor(
    private readonly snapshots: HomeSnapshotService,
    private readonly groups: GroupsService,
  ) {}

  async forEntity(entityId: string): Promise<Dependencies> {
    const snapshot = await this.snapshots.get();
    const index = await this.indexWithGroupHelpers({ snapshot, entityId });
    const names = new Map(
      snapshot.states.map((state) => [state.entity_id, state.attributes.friendly_name ?? null]),
    );
    const entryNames = new Map(snapshot.entries.map((entry) => [entry.entityId, entry.name]));
    const known = new Set([
      ...snapshot.states.map((state) => state.entity_id),
      ...snapshot.registry.map((entry) => entry.entity_id),
    ]);
    const nameOf = (id: string): string | null => entryNames.get(id) ?? names.get(id) ?? null;
    const usersOf = ({ id, except }: { id: string; except: string }): DependencyUser[] =>
      [...index]
        .filter(([userId, refs]) => userId !== except && refs.has(id))
        .map(([userId, refs]) => ({
          entityId: userId,
          name: nameOf(userId) ?? userId,
          roles: sortedRoles(refs.get(id) ?? []),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

    const uses = [...(index.get(entityId) ?? [])].map(([id, roles]): DependencyUse => ({
      entityId: id,
      name: nameOf(id),
      roles: sortedRoles(roles),
      exists: known.has(id),
      alsoUsedBy: usersOf({ id, except: entityId }),
    }));

    const unread = unreadFlowsOf(snapshot).filter((flow) => flow.entityId !== entityId);

    return { entityId, uses, usedBy: usersOf({ id: entityId, except: entityId }), unread };
  }

  /**
   * The index with the group helpers and the flows disabled in HA, for what one entity is asked
   * about. The area view and the sorting tool go without them ({@link indexOf}): a group helper
   * there would sort entries into folders and areas by its members.
   */
  private async indexWithGroupHelpers({
    snapshot,
    entityId,
  }: {
    snapshot: HomeSnapshot;
    entityId: string;
  }): Promise<DependencyIndex> {
    const index: DependencyIndex = new Map(this.indexOf(snapshot));

    // Flows disabled in HA still name what they use, and use it again once enabled (0.17.3, Fund
    // 111); the area view and the sorting tool go without them, as before
    const ofDisabled = buildDependencyIndex({ ...snapshot, configs: snapshot.disabledConfigs });
    for (const flowId of snapshot.disabledConfigs.keys()) {
      const refs = ofDisabled.get(flowId);
      if (refs) index.set(flowId, refs);
    }

    for (const helper of groupHelpersOf(snapshot)) {
      index.set(helper.entityId, memberRefs(helper.memberIds));
    }

    for (const groupId of await this.groups.containing({ entityId, sources: snapshot })) {
      if (!index.has(groupId)) index.set(groupId, memberRefs([entityId]));
    }

    return index;
  }

  /** The same snapshot gives the same index; built once (also used by the area view). */
  indexOf(snapshot: HomeSnapshot): DependencyIndex {
    if (this.indexed?.snapshot === snapshot) return this.indexed.index;

    const index = buildDependencyIndex(snapshot);
    this.indexed = { snapshot, index };
    return index;
  }
}
