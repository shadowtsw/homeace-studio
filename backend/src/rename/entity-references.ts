import { Inject, Injectable } from "@nestjs/common";

import { hasUnsafeInteger } from "../common/utils/unsafe-integer";
import { isRecord } from "../common/utils/record";
import { countEntityId, replaceEntityId } from "../core/entityIdRefs";
import { filledOf } from "../editor/disabled-stored";
import { EDITOR_REPOSITORY } from "../editor/editor.constants";
import type { FlowKind } from "../editor/editor.model";
import { EditorService } from "../editor/editor.service";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import { GroupsService } from "../groups/groups.service";
import { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import { GroupHelpersService } from "../helpers/groups/group-helpers.service";
import { TemplateFormulasService } from "../helpers/templates/template-formulas.service";
import {
  HomeSnapshotService,
  withDisabled,
  type HomeSnapshot,
} from "../snapshot/home-snapshot.service";

/**
 * The blueprint file a flow runs on names the entity ID itself (a fixed entity, or the default of
 * an input the flow leaves alone), `count` times. HomeAce does not rewrite blueprint files for a
 * rename: the place is told with the file's name, for the user to change there.
 */
export type BlueprintPlaces = { path: string; name: string; count: number };

/** A flow, scene, group or template helper that names the entity, and how often. */
export type EntityReference = {
  entityId: string;
  name: string;
  /** "automation", "script", "scene", "group" or "template" (a template helper of any kind). */
  kind: string;
  /**
   * The places HomeAce can rewrite when `isEditable`, else all places. For a flow made from a
   * blueprint these are the places its own values give, counted in what HA runs.
   */
  count: number;
  /** In automations.yaml / scripts.yaml, or a group helper: HomeAce Studio can rewrite it. */
  isEditable: boolean;
  /** Places beyond `count` that stand in the flow's blueprint file; with nothing else, not editable. */
  blueprint?: BlueprintPlaces;
  /**
   * HomeAce could not read this flow (disabled in HA, in no file HA hands out; Fund 116) or this
   * template helper (always `isFailed`): whether it names the ID is not known (`count` 0). Listed
   * so the dialog can say it; never written and never in a rename's result.
   */
  isUnread?: true;
  /** With `isUnread`: HA did not hand its file out this time; without it, no file HA hands out has it. */
  isFailed?: true;
};

const FLOW_KINDS = ["automation", "script"];
export const GROUP_KIND = "group";
export const TEMPLATE_KIND = "template";
/** What HomeAce could not read is listed all the same, so the dialog can say it. */
const NOT_READ = { count: 0, isEditable: false, isUnread: true as const };
const BLUEPRINT_KEY = "use_blueprint";

type Config = Record<string, unknown>;

/**
 * Where an entity ID appears ("Entity-ID ändern" → "Verweise"): flows (with their count), the
 * members of scenes and groups, and the formulas of template helpers. Flows disabled in HA count
 * too (0.17.3, Fund 111): HA does not set them up, but their files still name the ID and they run
 * with it again once they are enabled. A flow that names itself counts too (Session 149, Punkt 9):
 * HA does not follow an entity ID inside a config, so the old one would stay.
 *
 * A flow made from a blueprint is counted in what HA runs (the blueprint filled with its values),
 * but only its own values are written. Places the blueprint file names itself are told apart
 * (`blueprint`), so "angepasst" is never said of a flow nothing was written to (0.17.3,
 * counter-review of Session 149, Fund 1).
 */
@Injectable()
export class EntityReferences {
  constructor(
    private readonly snapshots: HomeSnapshotService,
    private readonly flows: EditorService,
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    private readonly ha: HaConnectionService,
    private readonly groups: GroupsService,
    private readonly groupHelpers: GroupHelpersService,
    private readonly formulas: TemplateFormulasService,
  ) {}

  async of(entityId: string): Promise<EntityReference[]> {
    const snapshot = await this.snapshots.get();
    const nameOf = namesIn(snapshot);
    const references: EntityReference[] = [];

    for (const [flowId, config] of withDisabled(snapshot)) {
      const count = countEntityId({ value: config, entityId });
      if (count === 0) continue;

      const kind = flowId.split(".")[0] ?? "";
      references.push({
        entityId: flowId,
        name: nameOf(flowId),
        kind,
        ...(await this.placesOf({ flowId, kind: kind as FlowKind, entityId, count })),
      });
    }

    // Not read: in no file HA hands out, or HA did not hand the file out this time (`isFailed`).
    // The dialog names them in one line with that reason, like every list of users
    const notRead = [
      ...snapshot.disabledUnread.map((flowId) => ({ flowId })),
      ...snapshot.disabledFailed.map((flowId) => ({ flowId, isFailed: true as const })),
    ];
    for (const { flowId, ...why } of notRead) {
      if (flowId === entityId) continue;
      const kind = flowId.split(".")[0] ?? "";
      references.push({ entityId: flowId, name: nameOf(flowId), kind, ...NOT_READ, ...why });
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

    references.push(...(await this.inTemplateHelpers({ snapshot, entityId, nameOf })));

    return references.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
  }

  /**
   * Template helpers whose formulas or actions name the ID (0.18, Fund 201), also one that names
   * itself. HA does not follow a new ID in there, and HomeAce does not rewrite formulas either: the
   * dialog names them for the user to change.
   */
  private async inTemplateHelpers({
    snapshot,
    entityId,
    nameOf,
  }: {
    snapshot: HomeSnapshot;
    entityId: string;
    nameOf: (id: string) => string;
  }): Promise<EntityReference[]> {
    const { stored, failed } = await this.formulas.of(snapshot.registry);
    const helperOf = (id: string) => ({ entityId: id, name: nameOf(id), kind: TEMPLATE_KIND });
    const naming = [...stored]
      .map(([id, value]) => ({
        ...helperOf(id),
        count: countEntityId({ value, entityId }),
        isEditable: false,
      }))
      .filter((reference) => reference.count > 0);
    const notRead = failed
      .filter((id) => id !== entityId)
      .map((id) => ({ ...helperOf(id), ...NOT_READ, isFailed: true as const }));

    return [...naming, ...notRead];
  }

  /**
   * What of a flow's `count` places HomeAce can write: all of them for a flow in automations.yaml /
   * scripts.yaml, none for one outside. Of a flow made from a blueprint only those its own values
   * give; the rest stands in the blueprint file.
   */
  private async placesOf({
    flowId,
    kind,
    entityId,
    count,
  }: {
    flowId: string;
    kind: FlowKind;
    entityId: string;
    count: number;
  }): Promise<Pick<EntityReference, "count" | "isEditable" | "blueprint">> {
    const stored = await this.storedOf(flowId);
    if (stored === null || hasUnsafeInteger(stored)) return { count, isEditable: false };

    const use = stored[BLUEPRINT_KEY];
    if (!isRecord(use) || typeof use.path !== "string") return { count, isEditable: true };

    const inFile = await this.leftInBlueprint({ kind, stored, entityId, count });
    if (inFile === 0) return { count, isEditable: true };

    const name = await this.blueprintName({ kind, path: use.path });
    const blueprint = { path: use.path, name, count: inFile };
    return inFile >= count
      ? { count, isEditable: false, blueprint }
      : { count: count - inFile, isEditable: true, blueprint };
  }

  /**
   * How many of the places stay on the old ID once the flow's own values have the new one: those
   * the blueprint file names itself. All of them when the stored values do not name the ID at all;
   * else HA fills the blueprint with the changed values, and what still names the ID is counted.
   * When HA cannot fill it, nothing is said of the file (0).
   */
  private async leftInBlueprint({
    kind,
    stored,
    entityId,
    count,
  }: {
    kind: FlowKind;
    stored: Config;
    entityId: string;
    count: number;
  }): Promise<number> {
    if (countEntityId({ value: stored, entityId }) === 0) return count;

    // Any ID no config has: only whether the old one is still there counts
    const elsewhere = `${entityId}_`;
    const changed = replaceEntityId({ value: stored, from: entityId, to: elsewhere }) as Config;
    const filled = await filledOf(this.editor, { kind, stored: changed });
    return filled === null ? 0 : Math.min(count, countEntityId({ value: filled, entityId }));
  }

  /** The blueprint's name as HA lists it; its path when HA does not. */
  private async blueprintName({ kind, path }: { kind: FlowKind; path: string }): Promise<string> {
    try {
      const listed = await this.ha.call<Record<string, unknown>>({
        type: HA_COMMAND.blueprintList,
        payload: { domain: kind },
      });
      const entry = listed[path];
      const metadata = isRecord(entry) ? entry.metadata : null;
      const name = isRecord(metadata) ? metadata.name : null;
      return typeof name === "string" && name !== "" ? name : path;
    } catch {
      return path;
    }
  }

  private async storedOf(flowId: string): Promise<Config | null> {
    try {
      return (await this.flows.requireStoredFlow(flowId)).stored;
    } catch {
      return null;
    }
  }
}

/** What an entity is called: an entry by its name, anything else as HA shows it. */
export function namesIn(snapshot: HomeSnapshot): (id: string) => string {
  const names = new Map(snapshot.entries.map((entry) => [entry.entityId, entry.name]));
  const friendlyNames = new Map(
    snapshot.states.map((state) => [state.entity_id, state.attributes.friendly_name]),
  );

  return (id) => names.get(id) ?? friendlyNames.get(id) ?? id;
}
