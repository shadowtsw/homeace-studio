import { BadRequestException, ConflictException, Inject, Injectable, Logger } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import { logError } from "../common/utils/log-text";
import { EntriesService } from "../entries/entries.service";
import { renameSortingEntity } from "../entity-sorting/sorting-memory";
import { GroupsService } from "../groups/groups.service";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HaUnreachableError } from "../ha/ha-unreachable.error";
import { GroupHelpersService } from "../helpers/groups/group-helpers.service";
import { HA_COMMAND } from "../ha/ha.constants";
import { MESSAGE_ID } from "../messages/message-ids";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { Overlay } from "../overlay/overlay.model";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import { HomeSnapshotService } from "../snapshot/home-snapshot.service";
import { VersionsService } from "../versions/versions.service";
import { ENTITY_ID } from "../core/entityId";
import { replaceEntityId } from "../core/entityIdRefs";
import { EntityReferences, GROUP_KIND, namesIn, type EntityReference } from "./entity-references";
import { FlowReferenceWriter } from "./flow-reference-writer";

export type { EntityReference } from "./entity-references";

/** Why a place still names the old ID after a rename. */
export const SKIP_REASON = {
  /** HomeAce does not write it: a scene, a group from YAML, a flow outside the two main files. */
  manual: "manual",
  /** "Verweise" was unticked. */
  unticked: "unticked",
  /** The ID stands in the blueprint file the flow runs on (`blueprint` names it). */
  blueprint: "blueprint",
  /** The write did not work: HA refused the config, or the flow left its file meanwhile. */
  failed: "failed",
  /** HA dropped away during the rename: this one was not written or not tried any more. */
  unreachable: "unreachable",
} as const;
export type SkipReason = (typeof SKIP_REASON)[keyof typeof SKIP_REASON];

export type SkippedReference = EntityReference & { reason: SkipReason };

export type RenameResult = {
  entityId: string;
  /** Flows and group helpers rewritten with the new ID, with the places really replaced. */
  updated: EntityReference[];
  /**
   * Places that still name the old ID, each with why. Never silent. A flow made from a blueprint
   * can be in both lists: its own values are written, the places in the blueprint file are not.
   */
  skipped: SkippedReference[];
};

export type RenameOptions = {
  entityId: string;
  newEntityId: string;
  withReferences: boolean;
};

/** Changes an entity ID in HA and, if wanted, in every flow that names it (docs/api.md). */
@Injectable()
export class RenameService {
  private readonly logger = new Logger(RenameService.name);

  constructor(
    private readonly ha: HaConnectionService,
    private readonly entries: EntriesService,
    private readonly snapshots: HomeSnapshotService,
    private readonly found: EntityReferences,
    private readonly flowReferences: FlowReferenceWriter,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    private readonly versions: VersionsService,
    private readonly groups: GroupsService,
    private readonly groupHelpers: GroupHelpersService,
  ) {}

  /** Where the entity ID appears ({@link EntityReferences}). */
  references(entityId: string): Promise<EntityReference[]> {
    return this.found.of(entityId);
  }

  /**
   * Renames the entity in HA's registry (HA moves history and statistics along), carries favorite,
   * note and ignored findings over, and rewrites the flows and group helpers that name it when wanted.
   *
   * @throws BadRequestException `ENTRY_ID_INVALID` for another domain or a malformed ID.
   * @throws ConflictException `ENTRY_ID_TAKEN` when HA already has the new ID, `ENTRY_ID_CIRCLE` when
   *   a group would contain itself with it.
   */
  async rename({ entityId, newEntityId, withReferences }: RenameOptions): Promise<RenameResult> {
    const domain = entityId.split(".")[0];
    if (!ENTITY_ID.test(newEntityId) || newEntityId.split(".")[0] !== domain) {
      throw new BadRequestException(
        apiError({
          message: MESSAGE_ID.entryIdInvalid,
          details: { params: { entityId: newEntityId } },
        }),
      );
    }
    if (newEntityId === entityId) return { entityId, updated: [], skipped: [] };

    // Name, icon and so on need a registry entry; the same check guards the rename.
    await this.entries.details(entityId);
    const snapshot = await this.snapshots.get();
    const taken =
      snapshot.states.some((state) => state.entity_id === newEntityId) ||
      snapshot.registry.some((entry) => entry.entity_id === newEntityId);
    if (taken) {
      throw new ConflictException(
        apiError({
          message: MESSAGE_ID.entryIdTaken,
          details: { params: { entityId: newEntityId } },
        }),
      );
    }

    const circle = await this.groups.circleThroughRename({
      entityId,
      newEntityId,
      sources: snapshot,
    });
    if (circle !== null) {
      throw new ConflictException(
        apiError({
          message: MESSAGE_ID.entryIdCircle,
          details: { params: { entityId: newEntityId, name: namesIn(snapshot)(circle) } },
        }),
      );
    }

    const references = await this.found.of(entityId);

    // Up to here nothing was changed. The page relies on that for the three refusals above
    // (ENTRY_ID_INVALID, ENTRY_ID_TAKEN, ENTRY_ID_CIRCLE): it takes them as "the old ID is what it
    // was"; after any other failure it reads the lists to see whether HA renamed. A new refusal
    // goes above this line, or the page does not learn its name.
    await this.ha.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: {
        entity_id: entityId,
        new_entity_id: newEntityId,
      },
    });
    await this.overlay.update((current) =>
      carryOver({ overlay: current, from: entityId, to: newEntityId }),
    );
    // Older versions still name the old ID; bringing one back uses the new ID (never throws).
    await this.versions.recordRename({ from: entityId, to: newEntityId });

    const written = await this.rewriteAll({ references, entityId, newEntityId, withReferences });

    this.snapshots.invalidate();
    return { entityId: newEntityId, ...written };
  }

  /**
   * Writes the new ID into every reference HomeAce can write, one after the other. What stays on the
   * old ID is told with why, never silent. When HA drops away on the way the rest is not tried and
   * the answer still comes (0.17.3, H1 of the counter-review): the registry has the new ID by then,
   * and only the answer tells which flows got it.
   */
  private async rewriteAll({
    references,
    entityId,
    newEntityId,
    withReferences,
  }: RenameOptions & { references: EntityReference[] }): Promise<
    Pick<RenameResult, "updated" | "skipped">
  > {
    const updated: EntityReference[] = [];
    const skipped: SkippedReference[] = [];
    let isHaGone = false;

    for (const found of references) {
      // Not read, so nothing is known of it: the dialog said so, the result names only what is known
      if (found.isUnread) continue;
      // The entry's own flow, when it names itself, has the new ID by now
      const reference = found.entityId === entityId ? { ...found, entityId: newEntityId } : found;
      const { blueprint, ...own } = reference;
      // The places in the blueprint file stay, whatever happens to the flow's own values
      if (blueprint) {
        const inFile = { ...reference, count: blueprint.count, isEditable: false };
        skipped.push({ ...inFile, reason: SKIP_REASON.blueprint });
      }
      if (!own.isEditable) {
        if (!blueprint) skipped.push({ ...own, reason: SKIP_REASON.manual });
        continue;
      }
      if (!withReferences || isHaGone) {
        const reason = withReferences ? SKIP_REASON.unreachable : SKIP_REASON.unticked;
        skipped.push({ ...own, reason });
        continue;
      }

      const failure = await this.rewriteOne({ reference: own, entityId, newEntityId });
      if (failure === null) updated.push(own);
      else skipped.push({ ...own, reason: failure });
      isHaGone = failure === SKIP_REASON.unreachable;
    }

    return { updated, skipped };
  }

  /** @returns Null when it was written, else why not. */
  private async rewriteOne({
    reference,
    entityId,
    newEntityId,
  }: {
    reference: EntityReference;
    entityId: string;
    newEntityId: string;
  }): Promise<SkipReason | null> {
    try {
      const isWritten =
        reference.kind === GROUP_KIND
          ? await this.renameInGroup({ group: reference.entityId, entityId, newEntityId })
          : await this.flowReferences.rewrite({
              flowId: reference.entityId,
              from: entityId,
              to: newEntityId,
            });
      return isWritten ? null : SKIP_REASON.failed;
    } catch (error) {
      if (!(error instanceof HaUnreachableError)) throw error;
      this.logger.warn(`${reference.entityId} still names ${entityId}: HA is gone`);
      return SKIP_REASON.unreachable;
    }
  }

  /**
   * The new ID in a group helper; a group that cannot be saved now is left for the user.
   *
   * @throws HaUnreachableError when HA is gone: that is no refusal, and the rest is not tried.
   */
  private async renameInGroup({
    group,
    entityId,
    newEntityId,
  }: {
    group: string;
    entityId: string;
    newEntityId: string;
  }): Promise<boolean> {
    try {
      return await this.groupHelpers.renameMember({
        entityId: group,
        from: entityId,
        to: newEntityId,
      });
    } catch (error) {
      if (error instanceof HaUnreachableError) throw error;
      this.logger.warn(`${group} still names ${entityId}: ${logError(error)}`);
      return false;
    }
  }
}

/** Favorite, note and hidden findings belong to the entity, so they move to the new ID. */
function carryOver({ overlay, from, to }: { overlay: Overlay; from: string; to: string }): Overlay {
  const notes = { ...overlay.notes };
  const note = notes[from];
  delete notes[from];
  if (note !== undefined) notes[to] = note;

  return {
    ...overlay,
    favorites: overlay.favorites.map((id) => (id === from ? to : id)),
    notes,
    checkupIgnored: overlay.checkupIgnored.map(
      (key) => replaceEntityId({ value: key, from, to }) as string,
    ),
    entitySorting: renameSortingEntity({ memory: overlay.entitySorting, from, to }),
  };
}
