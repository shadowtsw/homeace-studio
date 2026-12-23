import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { refuseIfChangedInHa } from "src/common/api/save-guard";
import { MESSAGE_ID, type MessageId } from "src/messages/message-ids";
import { CATEGORY_SCOPE } from "../../categories/categories.constants";
import { CategoriesService } from "../../categories/categories.service";
import { removeExtras } from "../../entries/entry-extras";
import { HaRestError } from "../../ha/ha-rest.service";
import type { HaEntityRegistryEntry, HaState } from "../../ha/ha.types";
import { OVERLAY_REPOSITORY } from "../../overlay/overlay.constants";
import type { OverlayRepository } from "../../overlay/repositories/overlay.repository";
import {
  ENTITY_LOOKUP_ATTEMPTS,
  ENTITY_LOOKUP_DELAY_MS,
  ENTITY_LOOKUP_WAIT,
} from "../helpers.constants";
import { checkCircle, type GroupGraph } from "./group-circle";
import {
  buildGroupCreate,
  buildGroupOptions,
  GroupSettingsError,
  groupSettingsOf,
  MAX_GROUP_MEMBERS,
  readGroupForm,
  sensorTypesOf,
  type GroupForm,
  type GroupSettings,
} from "./group-form";
import { hiddenRepairs, type HiddenBy } from "./group-hidden";
import {
  isGroupKind,
  offeredKinds,
  offeredSensorTypes,
  type GroupKind,
  type SensorGroupType,
} from "./group-kinds";
import { createdEntryId } from "../config-flow/ha-config-flows";
import { GROUPS_REPOSITORY, type FlowStep, type GroupsRepository } from "./groups.repository";
import { FLOW_ID_PATTERN } from "./ha-groups.repository";
import { ENTITY_ID } from "../../core/entityId";

const ENTITY_ID_SEPARATOR = ".";
/** The integration behind group helpers (and groups from YAML). */
export const GROUP_PLATFORM = "group";
const STEP_TYPE = { form: "form", menu: "menu", createEntry: "create_entry" } as const;
const HTTP_SERVER_ERROR = 500;
const PATH_ARROW = " → ";

/** Registry ID → entity ID; older demo data has entries without an ID. */
function entityIdsByRegistryId(registry: HaEntityRegistryEntry[]): Map<string, string> {
  return new Map(
    registry.flatMap((entry): [string, string][] =>
      entry.id ? [[entry.id, entry.entity_id]] : [],
    ),
  );
}
/** HA sets who hid the members while it reloads the group; it is done after this. */
export const GROUP_SETTLE_MS = 500;

/** A group helper that passed every check: one of HA's group config entries and its entity. */
type CheckedGroup = {
  entityId: string;
  entryId: string;
  kind: GroupKind;
  categoryId: string | null;
};

type OpenedForm = { flowId: string; form: GroupForm };

/** What HA has right now, read once per request. */
type Home = { registry: HaEntityRegistryEntry[]; states: HaState[] };

/** A group helper as HomeAce Studio shows it. */
export type GroupView = {
  kind: GroupKind;
  settings: GroupSettings;
  /** Members HA does not have (any more); they stay in the group until removed. */
  missing: string[];
};

export type CreateGroupOptions = {
  name: string;
  kind: string;
  settings: Record<string, unknown>;
  categoryPath?: string | null;
};

export type CopyGroupOptions = {
  entityId: string;
  name: string;
  categoryPath?: string | null;
};

export type CopiedGroup = {
  entityId: string;
  /** How many members HA does not have; they are not in the copy. */
  leftOutMembers: number;
};

export type RenameMemberOptions = {
  /** The group helper. */
  entityId: string;
  /** The member's old and new entity ID. */
  from: string;
  to: string;
};

export type UpdateGroupOptions = {
  entityId: string;
  /** The settings to save; left out ones keep what HA has. */
  settings: Record<string, unknown>;
  /** Members taken out of a hiding group that should be seen again. */
  showAgain?: string[];
  /**
   * The settings the edits started from (what the tab showed as HA's). When HA's differ, someone
   * else changed the group meanwhile and the save is refused. Without it the save overwrites.
   */
  base?: Record<string, unknown>;
};

const notFound = (entityId: string): NotFoundException =>
  new NotFoundException(
    apiError({ message: MESSAGE_ID.entryNotFound, details: { params: { entityId } } }),
  );

const badRequest = (
  message: MessageId,
  params: Record<string, string | number> = {},
): BadRequestException => new BadRequestException(apiError({ message, details: { params } }));

/** A setting HA must not get, as the message the UI shows. */
function settingsError(error: GroupSettingsError): BadRequestException {
  switch (error.reason) {
    case "kind":
      return badRequest(MESSAGE_ID.groupMemberKind, { member: error.value ?? "" });
    case "missing":
      return badRequest(MESSAGE_ID.groupMemberMissing, { member: error.value ?? "" });
    case "tooMany":
      return badRequest(MESSAGE_ID.groupTooManyMembers, { max: MAX_GROUP_MEMBERS });
    case "onlyInHa":
      return badRequest(MESSAGE_ID.groupOnlyInHa, { field: error.field });
    default:
      return badRequest(MESSAGE_ID.helperSettingsInvalid, { field: error.field });
  }
}

/**
 * Group helpers: config entries of HA's integration `group`, created, changed and deleted through
 * HA's own dialogs. HA checks little there and works on any config entry it is given, so every
 * request is checked here first: only the entity ID comes from outside, and only a config entry of
 * the integration `group` that belongs to exactly this entity is touched. Groups are written one at a
 * time.
 */
@Injectable()
export class GroupHelpersService {
  private readonly logger = new Logger(GroupHelpersService.name);
  /** One group written at a time, so two saves cannot together build a group in itself. */
  private writing: Promise<unknown> = Promise.resolve();

  constructor(
    @Inject(GROUPS_REPOSITORY) private readonly groups: GroupsRepository,
    private readonly categories: CategoriesService,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    @Inject(ENTITY_LOOKUP_WAIT) private readonly pause: (milliseconds: number) => Promise<void>,
  ) {}

  /** The kinds of groups this HA offers and HomeAce Studio knows. */
  async kinds(): Promise<GroupKind[]> {
    const menu = await this.groups.startCreate();
    const flowId = this.flowIdOf(menu);

    try {
      return offeredKinds(menu.menu_options);
    } finally {
      await this.groups.closeCreate(flowId);
    }
  }

  /**
   * The types of a sensor group this HA offers and HomeAce Studio knows, read from HA's own form
   * like the kinds, so an older HA never gets one it lacks. Opens the dialog up to the sensor's form
   * and closes it again; none when this HA has no sensor groups.
   */
  async sensorTypes(): Promise<SensorGroupType[]> {
    const menu = await this.groups.startCreate();
    const flowId = this.flowIdOf(menu);

    try {
      if (menu.type !== STEP_TYPE.menu || !offeredKinds(menu.menu_options).includes("sensor")) {
        return [];
      }
      const step = await this.groups.continueCreate({ flowId, body: { next_step_id: "sensor" } });

      return offeredSensorTypes(sensorTypesOf(readGroupForm(step)));
    } finally {
      await this.groups.closeCreate(flowId);
    }
  }

  /** The settings of a group helper as HA has them, with the members HA does not have. */
  async settings(entityId: string): Promise<GroupView> {
    const group = await this.requireGroup(entityId);
    const [home, haVersion] = await Promise.all([this.home(), this.groups.haVersion()]);
    const { form } = await this.withForm(group, (opened) => Promise.resolve(opened));

    return this.viewOf({ group, form, home, haVersion });
  }

  /**
   * Creates a group helper in two steps, the same for every kind and version of HA: first empty,
   * then, once its entity ID is known and checked, all its settings. When the second step fails, the
   * new group is deleted again.
   *
   * @returns The entity ID of the new group.
   */
  create(options: CreateGroupOptions): Promise<{ entityId: string }> {
    return this.exclusive(() => this.createGroup(options));
  }

  /**
   * A new group helper of the same kind with the same settings. Members HA does not have can only
   * stay in a group that has them stored already, so the copy leaves them out.
   */
  copy({ entityId, name, categoryPath }: CopyGroupOptions): Promise<CopiedGroup> {
    return this.exclusive(async () => {
      const source = await this.requireGroup(entityId);
      const [home, haVersion] = await Promise.all([this.home(), this.groups.haVersion()]);
      const { form } = await this.withForm(source, (opened) => Promise.resolve(opened));
      const { kind, settings, missing } = this.viewOf({ group: source, form, home, haVersion });
      const members = this.entityIdsOf({
        refs: settings.members.filter((member) => !missing.includes(member)),
        home,
      });

      const copy = await this.createGroup({
        name,
        kind,
        settings: { ...settings, members },
        categoryPath,
      });
      this.logger.log(`Copied group ${entityId} to ${copy.entityId}`);

      return { entityId: copy.entityId, leftOutMembers: missing.length };
    });
  }

  /** Whether HomeAce Studio writes this group: a group helper that passes every check. */
  async isGroupHelper(entityId: string): Promise<boolean> {
    try {
      await this.requireGroup(entityId);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * After a member got a new entity ID: the group names the new ID in the old one's place. HA keeps
   * the old ID in a group helper, so it would miss the member from then on.
   *
   * @returns false when the group does not name the old ID.
   */
  renameMember({ entityId, from, to }: RenameMemberOptions): Promise<boolean> {
    return this.exclusive(async () => {
      const group = await this.requireGroup(entityId);
      const haVersion = await this.groups.haVersion();
      const { members } = await this.withForm(group, ({ form }) =>
        Promise.resolve(groupSettingsOf({ form, haVersion })),
      );
      if (!members.includes(from)) return false;

      const renamed = members.map((member) => (member === from ? to : member));
      await this.save({ group, settings: { members: renamed }, showAgain: [] });

      return true;
    });
  }

  /**
   * Saves the settings of a group helper. Nothing changed: nothing is saved, since every save makes
   * HA show its members again.
   *
   * @returns The group as HA has it now.
   * @throws ConflictException `FLOW_CHANGED_IN_HA` when HA's settings are no longer `base`;
   *   nothing is written.
   */
  update({ entityId, settings, showAgain = [], base }: UpdateGroupOptions): Promise<GroupView> {
    return this.exclusive(async () => {
      const group = await this.requireGroup(entityId);
      await this.save({ group, settings, showAgain, base });

      return this.settings(entityId);
    });
  }

  /** Deletes a group helper, puts back who hid its members, then its own extras and empty folder. */
  delete(entityId: string): Promise<void> {
    return this.exclusive(async () => {
      const group = await this.requireGroup(entityId);
      const [home, haVersion] = await Promise.all([this.home(), this.groups.haVersion()]);
      const { form } = await this.withForm(group, (opened) => Promise.resolve(opened));
      const current = groupSettingsOf({ form, haVersion });
      const { hiding } = await this.graphOf({ home, skip: entityId });
      const members = this.entityIdsOf({ refs: current.members, home });
      const before = this.hiddenOf({ entityIds: members, registry: home.registry });

      // Checked once more right before: only this entry, of the integration "group"
      await this.requireGroup(entityId);
      await this.groups.deleteEntry(group.entryId);
      await this.repairHidden({ before, hidBefore: current.hideMembers, hiding, showAgain: [] });
      await this.overlay.update((overlay) => removeExtras({ overlay, entityId }));

      if (group.categoryId) {
        await this.categories.cleanUp({
          scope: CATEGORY_SCOPE.helpers,
          categoryId: group.categoryId,
        });
      }
      this.logger.log(`Deleted group ${entityId}`);
    });
  }

  // ---- checks ----------------------------------------------------------------------------

  /**
   * The group helper of an entity, after every check: a registry entry of the integration `group`
   * with a config entry, that config entry is one of the integration `group`, and its ID is the
   * entity's unique ID.
   *
   * @throws NotFoundException `ENTRY_NOT_FOUND` when HA does not know the entity.
   * @throws BadRequestException `HELPER_NOT_EDITABLE` for anything else than a group helper.
   */
  private async requireGroup(entityId: string): Promise<CheckedGroup> {
    if (!ENTITY_ID.test(entityId)) throw notFound(entityId);

    const registry = await this.groups.registry();
    const entry = registry.find((item) => item.entity_id === entityId);
    if (!entry) throw notFound(entityId);

    const kind = entityId.split(ENTITY_ID_SEPARATOR)[0];
    const entryId = entry.config_entry_id;
    const isGroupEntity = entry.platform === GROUP_PLATFORM && typeof entryId === "string";
    const notGroup = (): BadRequestException =>
      badRequest(MESSAGE_ID.helperNotEditable, { entityId });

    if (!isGroupEntity || !isGroupKind(kind) || entry.unique_id !== entryId) throw notGroup();

    const entries = await this.groups.groupEntries();
    if (!entries.some((item) => item.entryId === entryId)) throw notGroup();

    return {
      entityId,
      entryId,
      kind,
      categoryId: entry.categories[CATEGORY_SCOPE.helpers] ?? null,
    };
  }

  /** A flow ID from HA's own answer; only those are used. */
  private flowIdOf(step: FlowStep): string {
    const flowId = step.flow_id;

    if (typeof flowId !== "string" || !FLOW_ID_PATTERN.test(flowId)) {
      throw new Error("HA's answer has no flow ID");
    }

    return flowId;
  }

  /**
   * Opens the options dialog of a checked group, checks that HA answered for exactly this group and
   * kind, runs `work` and always closes the dialog.
   */
  private async withForm<T>(
    group: CheckedGroup,
    work: (opened: OpenedForm) => Promise<T>,
  ): Promise<T> {
    let step: FlowStep;
    try {
      step = await this.groups.openOptions(group.entryId);
    } catch (error) {
      throw await this.goneOr({ group, error });
    }
    const flowId = this.flowIdOf(step);

    try {
      const isOwn = step.handler === group.entryId && step.step_id === group.kind;
      if (!isOwn) throw badRequest(MESSAGE_ID.helperNotEditable, { entityId: group.entityId });

      return await work({ flowId, form: readGroupForm(step) });
    } finally {
      await this.groups.closeOptions(flowId);
    }
  }

  /** HA answers 500 for a group deleted meanwhile; then it is gone. */
  private async goneOr({
    group,
    error,
  }: {
    group: CheckedGroup;
    error: unknown;
  }): Promise<unknown> {
    if (!(error instanceof HaRestError) || error.status !== HTTP_SERVER_ERROR) return error;

    const entries = await this.groups.groupEntries();
    return entries.some((item) => item.entryId === group.entryId)
      ? error
      : notFound(group.entityId);
  }

  // ---- create and save ---------------------------------------------------------------------

  /** See {@link create}; runs inside the lock. */
  private async createGroup({
    name,
    kind,
    settings,
    categoryPath,
  }: CreateGroupOptions): Promise<{ entityId: string }> {
    if (!isGroupKind(kind)) throw badRequest(MESSAGE_ID.groupKindUnknown, { kind });

    const entryId = await this.createEmpty({ name, kind, settings });
    const entityId = await this.waitForEntityId(entryId);

    if (!entityId) {
      await this.groups.deleteEntry(entryId);
      throw badRequest(MESSAGE_ID.groupRefused, { field: "name" });
    }

    try {
      const group = await this.requireGroup(entityId);
      await this.save({ group, settings, showAgain: [] });
    } catch (error) {
      await this.groups.deleteEntry(entryId);
      throw error;
    }

    if (categoryPath) {
      await this.categories.assign({
        entityId,
        scope: CATEGORY_SCOPE.helpers,
        currentCategoryId: null,
        targetPath: categoryPath,
      });
    }
    this.logger.log(`Created group ${entityId}`);

    return { entityId };
  }

  /** Step 1: an empty group of this kind with this name; returns its config entry ID. */
  private async createEmpty({
    name,
    kind,
    settings,
  }: {
    name: string;
    kind: GroupKind;
    settings: Record<string, unknown>;
  }): Promise<string> {
    const trimmed = name.trim();
    if (!trimmed) throw badRequest(MESSAGE_ID.helperSettingsInvalid, { field: "name" });

    const menu = await this.groups.startCreate();
    const flowId = this.flowIdOf(menu);
    let isFinished = false;

    try {
      if (menu.type !== STEP_TYPE.menu || !offeredKinds(menu.menu_options).includes(kind)) {
        throw badRequest(MESSAGE_ID.groupKindUnknown, { kind });
      }

      const formStep = await this.groups.continueCreate({ flowId, body: { next_step_id: kind } });
      const form = readGroupForm(formStep);
      if (form.kind !== kind) throw badRequest(MESSAGE_ID.groupKindUnknown, { kind });

      const body = this.checked(() => buildGroupCreate({ form, name: trimmed, settings }));
      const created = await this.submitted(() => this.groups.continueCreate({ flowId, body }));
      const entryId = createdEntryId(created);
      isFinished = true;

      if (entryId === null) throw badRequest(MESSAGE_ID.groupRefused, { field: "name" });

      return entryId;
    } finally {
      if (!isFinished) await this.groups.closeCreate(flowId);
    }
  }

  /**
   * Step 2, and every change: reads what HA has, saves nothing when nothing changed, else checks the
   * members and that the group does not contain itself, sends every field, and puts back who hid its
   * members.
   */
  private async save({
    group,
    settings,
    showAgain,
    base,
  }: {
    group: CheckedGroup;
    settings: Record<string, unknown>;
    showAgain: string[];
    base?: Record<string, unknown>;
  }): Promise<void> {
    const [home, haVersion] = await Promise.all([this.home(), this.groups.haVersion()]);
    const exists = this.existsIn(home);

    await this.withForm(group, async ({ flowId, form }) => {
      const current = groupSettingsOf({ form, haVersion });
      // Someone else changed the group since the tab loaded it (HA's dialog, another tab)
      const wanted = { ...current, ...settings };
      refuseIfChangedInHa({ entityId: group.entityId, base, current, sent: wanted });
      const options = this.checked(() => buildGroupOptions({ form, settings: wanted, exists }));
      const before = buildGroupOptions({ form, settings: current, exists: () => true });

      if (JSON.stringify(options) === JSON.stringify(before) && showAgain.length === 0) return;

      const members = (options.entities as string[] | undefined) ?? [];
      const { graph, hiding } = await this.graphOf({ home, skip: group.entityId });
      const circle = checkCircle({ group: group.entityId, members, graph });

      if (!circle.ok && circle.reason === "circle") {
        throw badRequest(MESSAGE_ID.groupContainsItself, { path: circle.path.join(PATH_ARROW) });
      }
      if (!circle.ok) throw badRequest(MESSAGE_ID.groupUncheckable, { group: circle.group });

      const touched = this.entityIdsOf({ refs: [...current.members, ...members], home });
      const hidden = this.hiddenOf({ entityIds: touched, registry: home.registry });

      await this.submitted(() => this.groups.submitOptions({ flowId, body: options }));
      await this.repairHidden({
        before: hidden,
        hidBefore: current.hideMembers,
        hiding,
        showAgain: showAgain.filter((entityId) => current.members.includes(entityId)),
      });
      this.logger.log(`Saved group ${group.entityId}`);
    });
  }

  /** Sends a step; HA's refusal becomes `GROUP_REFUSED` with the field it named. */
  private async submitted(send: () => Promise<FlowStep>): Promise<FlowStep> {
    let answer: FlowStep;
    try {
      answer = await send();
    } catch (error) {
      if (error instanceof HaRestError && error.status < HTTP_SERVER_ERROR) {
        const [field] = Object.keys(error.errors ?? {});
        throw badRequest(MESSAGE_ID.groupRefused, { field: field ?? "" });
      }
      throw error;
    }

    if (answer.type !== STEP_TYPE.createEntry) {
      const errors = answer.errors && typeof answer.errors === "object" ? answer.errors : {};
      const [field] = Object.keys(errors);
      throw badRequest(MESSAGE_ID.groupRefused, { field: field ?? "" });
    }

    return answer;
  }

  /** Runs a builder; a setting HA must not get becomes the message to show. */
  private checked<T>(build: () => T): T {
    try {
      return build();
    } catch (error) {
      if (error instanceof GroupSettingsError) throw settingsError(error);
      throw error;
    }
  }

  // ---- what HA has -------------------------------------------------------------------------

  private async home(): Promise<Home> {
    const [registry, states] = await Promise.all([this.groups.registry(), this.groups.states()]);

    return { registry, states };
  }

  private existsIn(home: Home): (entityId: string) => boolean {
    const known = new Set([
      ...home.states.map((state) => state.entity_id),
      ...home.registry.map((entry) => entry.entity_id),
    ]);

    return (entityId) => known.has(entityId);
  }

  /** Entity IDs for members stored as entity or registry IDs; those HA does not have are left out. */
  private entityIdsOf({ refs, home }: { refs: string[]; home: Home }): string[] {
    const byRegistryId = entityIdsByRegistryId(home.registry);

    return [
      ...new Set(
        refs.flatMap((ref) => {
          const entityId = ref.includes(ENTITY_ID_SEPARATOR) ? ref : byRegistryId.get(ref);
          return entityId ? [entityId] : [];
        }),
      ),
    ];
  }

  private viewOf({
    group,
    form,
    home,
    haVersion,
  }: {
    group: CheckedGroup;
    form: GroupForm;
    home: Home;
    haVersion: string;
  }): GroupView {
    const settings = groupSettingsOf({ form, haVersion });
    const exists = this.existsIn(home);
    const registryIds = entityIdsByRegistryId(home.registry);
    const missing = settings.members.filter(
      (member) => !exists(member) && !registryIds.has(member),
    );

    return { kind: group.kind, settings, missing };
  }

  /**
   * The groups of the home and their members, to check for a group in itself: group helpers through
   * their dialog (also unavailable ones), YAML groups through their state. `hiding` holds the members
   * of the other group helpers with "hide members" on.
   */
  private async graphOf({
    home,
    skip,
  }: {
    home: Home;
    skip: string;
  }): Promise<{ graph: GroupGraph; hiding: Set<string> }> {
    const members = new Map<string, string[]>();
    const unreadable = new Set<string>();
    const hiding = new Set<string>();
    const statesById = new Map(home.states.map((state) => [state.entity_id, state]));
    const byRegistryId = entityIdsByRegistryId(home.registry);
    const entryIds = new Set((await this.groups.groupEntries()).map((entry) => entry.entryId));
    const inRegistry = new Set(home.registry.map((entry) => entry.entity_id));
    const haVersion = await this.groups.haVersion();

    for (const entry of home.registry.filter((item) => item.platform === GROUP_PLATFORM)) {
      const entityId = entry.entity_id;
      const kind = entityId.split(ENTITY_ID_SEPARATOR)[0];
      if (entityId === skip) continue;

      const entryId = entry.config_entry_id;
      const isHelper =
        typeof entryId === "string" &&
        entryIds.has(entryId) &&
        entry.unique_id === entryId &&
        isGroupKind(kind);

      if (isHelper) {
        try {
          const group = { entityId, entryId, kind, categoryId: null };
          const settings = await this.withForm(group, ({ form }) =>
            Promise.resolve(groupSettingsOf({ form, haVersion })),
          );
          members.set(entityId, settings.members);
          if (settings.hideMembers) settings.members.forEach((member) => hiding.add(member));
        } catch {
          unreadable.add(entityId);
        }
        continue;
      }

      const listed = statesById.get(entityId)?.attributes.entity_id;
      if (Array.isArray(listed))
        members.set(
          entityId,
          listed.filter((item) => typeof item === "string"),
        );
      else unreadable.add(entityId);
    }

    // YAML groups without a unique ID have no registry entry: their state is all there is
    for (const state of home.states) {
      const listed = state.attributes.entity_id;
      if (!inRegistry.has(state.entity_id) && Array.isArray(listed)) {
        members.set(
          state.entity_id,
          listed.filter((item) => typeof item === "string"),
        );
      }
    }

    const graph: GroupGraph = {
      members,
      entityIdOf: (ref) => byRegistryId.get(ref),
      unreadable,
    };

    return { graph, hiding };
  }

  private hiddenOf({
    entityIds,
    registry,
  }: {
    entityIds: string[];
    registry: HaEntityRegistryEntry[];
  }): Map<string, HiddenBy> {
    const byId = new Map(registry.map((entry) => [entry.entity_id, entry]));

    return new Map(
      entityIds.flatMap((entityId): [string, HiddenBy][] => {
        const entry = byId.get(entityId);
        return entry ? [[entityId, (entry.hidden_by as HiddenBy) ?? null]] : [];
      }),
    );
  }

  /** After HA saved or deleted a group: puts back who hid its members (see `hiddenRepairs`). */
  private async repairHidden({
    before,
    hidBefore,
    hiding,
    showAgain,
  }: {
    before: Map<string, HiddenBy>;
    hidBefore: boolean;
    hiding: Set<string>;
    showAgain: string[];
  }): Promise<void> {
    await this.pause(GROUP_SETTLE_MS);

    const after = this.hiddenOf({
      entityIds: [...before.keys()],
      registry: await this.groups.registry(),
    });
    const repairs = hiddenRepairs({
      before,
      after,
      hidBefore,
      hiddenByOthers: hiding,
      showAgain: new Set(showAgain),
    });

    for (const repair of repairs) await this.groups.setHiddenBy(repair);
  }

  /** HA registers the entity of a new entry a moment after it; ask a few times. */
  private async waitForEntityId(entryId: string): Promise<string | null> {
    for (let attempt = 0; attempt < ENTITY_LOOKUP_ATTEMPTS; attempt++) {
      const registry = await this.groups.registry();
      const entry = registry.find(
        (item) => item.config_entry_id === entryId && item.platform === GROUP_PLATFORM,
      );

      if (entry) return entry.entity_id;

      await this.pause(ENTITY_LOOKUP_DELAY_MS);
    }

    return null;
  }

  /** Runs `work` after every group write before it, so they never overlap. */
  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const run = this.writing.then(work, work);
    this.writing = run.catch(() => undefined);

    return run;
  }
}
