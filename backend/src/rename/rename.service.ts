import { BadRequestException, ConflictException, Inject, Injectable, Logger } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import { hasUnsafeInteger } from "../common/utils/unsafe-integer";
import { EditorService } from "../editor/editor.service";
import { EntriesService } from "../entries/entries.service";
import { renameSortingEntity } from "../entity-sorting/sorting-memory";
import { GroupsService } from "../groups/groups.service";
import { HaConnectionService } from "../ha/ha-connection.service";
import { GroupHelpersService } from "../helpers/groups/group-helpers.service";
import { HA_COMMAND } from "../ha/ha.constants";
import { MESSAGE_ID } from "../messages/message-ids";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { Overlay } from "../overlay/overlay.model";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import {
  HomeSnapshotService,
  withDisabled,
  type HomeSnapshot,
} from "../snapshot/home-snapshot.service";
import { VersionsService } from "../versions/versions.service";
import { ENTITY_ID } from "../core/entityId";
import { countEntityId, replaceEntityId } from "../core/entityIdRefs";
import { FlowReferenceWriter } from "./flow-reference-writer";

/** A flow, scene or group that names the entity, and how often. */
export type EntityReference = {
  entityId: string;
  name: string;
  /** "automation", "script", "scene" or "group". */
  kind: string;
  count: number;
  /** In automations.yaml / scripts.yaml, or a group helper: HomeAce Studio can rewrite it. */
  isEditable: boolean;
};

export type RenameResult = {
  entityId: string;
  /** Flows and group helpers rewritten with the new ID. */
  updated: EntityReference[];
  /**
   * Places that still name the old ID: not editable here, "Verweise" was unticked, or the write
   * did not work (HA refused the config, the flow left its file meanwhile). Never silent.
   */
  skipped: EntityReference[];
};

const FLOW_KINDS = ["automation", "script"];
const GROUP_KIND = "group";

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
    private readonly flows: EditorService,
    private readonly flowReferences: FlowReferenceWriter,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    private readonly versions: VersionsService,
    private readonly groups: GroupsService,
    private readonly groupHelpers: GroupHelpersService,
  ) {}

  /**
   * Where the entity ID appears: flows (with their count) and the members of scenes and groups.
   * Flows disabled in HA count too (0.17.3, Fund 111): HA does not set them up, but their files
   * still name the ID and they run with it again once they are enabled. A flow that names itself
   * counts too (Session 149, Punkt 9: a script that switches itself on again, an automation that
   * switches itself off): HA does not follow an entity ID inside a config, so the old one would stay.
   */
  async references(entityId: string): Promise<EntityReference[]> {
    const snapshot = await this.snapshots.get();
    const nameOf = namesIn(snapshot);
    const references: EntityReference[] = [];

    for (const [flowId, config] of withDisabled(snapshot)) {
      const count = countEntityId({ value: config, entityId });
      if (count === 0) continue;

      references.push({
        entityId: flowId,
        name: nameOf(flowId),
        kind: flowId.split(".")[0] ?? "",
        count,
        isEditable: await this.isEditable(flowId),
      });
    }

    // Scenes and groups list their members in the state; HomeAce Studio does not write them yet.
    for (const state of snapshot.states) {
      const kind = state.entity_id.split(".")[0] ?? "";
      const members = state.attributes.entity_id;
      if (FLOW_KINDS.includes(kind) || !/^(scene|group)$/.test(kind)) continue;
      if (!Array.isArray(members) || !members.includes(entityId)) continue;

      references.push({
        entityId: state.entity_id,
        name: nameOf(state.entity_id),
        kind,
        count: 1,
        isEditable: false,
      });
    }

    // Group helpers keep the old ID when a member is renamed, and so does Home Assistant's own page;
    // HomeAce Studio writes the new one into them. Groups from YAML stay as they are.
    for (const groupId of await this.groups.containing({ entityId, sources: snapshot })) {
      references.push({
        entityId: groupId,
        name: nameOf(groupId),
        kind: GROUP_KIND,
        count: 1,
        isEditable: await this.groupHelpers.isGroupHelper(groupId),
      });
    }

    return references.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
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

    const references = await this.references(entityId);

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

    const updated: EntityReference[] = [];
    const skipped: EntityReference[] = [];

    for (const found of references) {
      // The entry's own flow, when it names itself, has the new ID by now
      const reference = found.entityId === entityId ? { ...found, entityId: newEntityId } : found;
      if (!withReferences || !reference.isEditable) {
        skipped.push(reference);
        continue;
      }
      if (reference.kind === GROUP_KIND) {
        const isRenamed = await this.renameInGroup({
          group: reference.entityId,
          entityId,
          newEntityId,
        });
        (isRenamed ? updated : skipped).push(reference);
        continue;
      }

      const isWritten = await this.flowReferences.rewrite({
        flowId: reference.entityId,
        from: entityId,
        to: newEntityId,
      });
      (isWritten ? updated : skipped).push(reference);
    }

    this.snapshots.invalidate();
    return { entityId: newEntityId, updated, skipped };
  }

  /** The new ID in a group helper; a group that cannot be saved now is left for the user. */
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
      this.logger.warn(`${group} still names ${entityId}: ${(error as Error).message}`);
      return false;
    }
  }

  private async isEditable(flowId: string): Promise<boolean> {
    try {
      const { stored } = await this.flows.requireStoredFlow(flowId);
      return !hasUnsafeInteger(stored);
    } catch {
      return false;
    }
  }
}

/** What an entity is called: an entry by its name, anything else as HA shows it. */
function namesIn(snapshot: HomeSnapshot): (id: string) => string {
  const names = new Map(snapshot.entries.map((entry) => [entry.entityId, entry.name]));
  const friendlyNames = new Map(
    snapshot.states.map((state) => [state.entity_id, state.attributes.friendly_name]),
  );

  return (id) => names.get(id) ?? friendlyNames.get(id) ?? id;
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
