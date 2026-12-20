import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import {
  blueprintPathInvalid,
  blueprintRefused,
  blueprintVersionInvalid,
} from "../blueprint-errors";
import { MESSAGE_ID } from "src/messages/message-ids";
import { checkAdopt } from "../../core/blueprints/recipe/adopt";
import { GATE_PROBLEM, type BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import { requireDescriptions, requirePlaceDescriptions } from "../../editor/descriptions";
import { EditorService } from "../../editor/editor.service";
import type { VersionUser } from "../../versions/versions.model";
import { BlueprintFlowsService, type ValueWarning } from "../blueprint-flows.service";
import { freePathFor, frozenPathFor, isOwnPath, ownPathFor } from "../blueprint-paths";
import type { BlueprintSummary } from "../blueprints.model";
import { BlueprintsService, requireAccepted } from "../blueprints.service";
import { BlueprintCheckerService } from "../check/blueprint-checker.service";
import type { BlueprintRef } from "../repositories/blueprint.repository";
import { HomeSnapshotService } from "../../snapshot/home-snapshot.service";
import {
  OWN_HISTORY_REPOSITORY,
  type OwnHistoryRepository,
} from "../repositories/own-history.repository";
import { frozenRecipe, type CopyLanguage } from "./frozen-copy";
import { cleanNote, planFor, plannedHistory, requireOwnSourceUrl } from "./own-plan";
import { lockKey, OwnLock } from "./own-lock";
import { requireStayOn } from "./own-stay-on";
import { requireNotInUse, standingStillOn } from "./own-in-use";
import { BlueprintStandStillService } from "../stand-still.service";
import {
  OWN_VERSION_SOURCE,
  UNKNOWN_FILE_HASH,
  addOwnVersion,
  withoutVersions,
  emptyOwnHistory,
  latestVersion,
  versionOfPath,
  withCopy,
  withoutCopy,
  writtenHash,
  type OwnHistory,
  type OwnVersion,
  type OwnVersionSource,
} from "./own-history";

/** One version as the tab "Versionen" lists it (E3 a). */
export type OwnVersionRow = {
  number: number;
  at: string;
  note: string;
  user?: VersionUser;
  /** The file in HA that holds it: the main file for the newest, else its frozen copy, else null. */
  path: string | null;
  /** Automations and scripts running on it, by entity ID. */
  users: string[];
  /** "outside": the main file as found, changed outside HomeAce. */
  source?: OwnVersionSource;
};

export type OwnVersionsView = {
  domain: BlueprintDomain;
  path: string;
  versions: OwnVersionRow[];
  /** Older versions dropped out because all together grew too large. */
  isTrimmedForSize: boolean;
  /** The main file as HomeAce wrote it last: what a draft stands on that was just saved. */
  fileHash: string | null;
};

/** A new own blueprint: its list row, and the file as written (see `OwnVersionsView`). */
export type OwnCreated = BlueprintSummary & Pick<OwnVersionsView, "fileHash">;

/**
 * What saving the next version means (dialog "Für welche Automationen soll Version N gelten?" and
 * the save line), before anything is saved.
 */
export type UpdatePlan = {
  /** One row per automation on the main file. */
  rows: UpdatePlanRow[];
  /** The number the change will get. */
  next: number;
  /**
   * The main file was changed outside HomeAce: it is kept first as this version (`next` - 1), and
   * automations staying on the version so far keep this one. Null when it is as HomeAce wrote it.
   */
  outside: number | null;
  /** Versions that drop out because all together would grow too large, oldest first. */
  dropping: number[];
  /**
   * The version the main file holds now: `outside` when it was changed outside, else the newest
   * saved one. Automations staying on the version so far keep this one (R36-2: a second tab may
   * have saved meanwhile).
   */
  current: number;
  /** The recipe the main file holds now, for "Was sich ändert" against it (R36-1). */
  currentRecipe: Recipe | null;
  /**
   * The hash of the main file now, as `GET /blueprints/read` hands it out: a draft read at another
   * hash is based on an older state, and saving it overwrites what changed since.
   */
  fileHash: string | null;
  /** Changed outside HomeAce so that it cannot be read: saving overwrites it, kept as no version. */
  isUnreadable: boolean;
};

type MainNow = { outside: Recipe | null; hash: string | null; isUnreadable: boolean };

/** What saving a new version means for one automation on the main file (dialog "Version N"). */
export type UpdatePlanRow = {
  entityId: string;
  /** Required ingredients of the new version it has no value for: it would stand still. */
  missing: string[];
  /** Own values for ingredients the new version no longer has: they lose their effect. */
  unused: string[];
};

/** An automation on an older version: what moving it onto the newest would mean (E3 c). */
export type BehindRow = UpdatePlanRow & {
  /** The version it runs on now. */
  number: number;
};

export type CreateOwnOptions = {
  recipe: unknown;
  note?: string;
  /** The automation or script it was made from; only that one may be switched onto it. */
  fromEntityId?: string;
  user?: VersionUser;
};

export type UpdateOwnOptions = BlueprintRef & {
  recipe: unknown;
  note?: string;
  /** Automations that stay on the version so far; they move onto its frozen copy first. */
  stayOn: string[];
  /** Versions `plan` announced to drop for the size; no other one may. */
  allowDrop: number[];
  /** The plan said the main file cannot be read and saving overwrites it (`isUnreadable`). */
  allowUnreadable?: boolean;
  language: CopyLanguage;
  user?: VersionUser;
};

export type MoveFlowOptions = {
  entityId: string;
  /** A newer version than the one it runs on. */
  number: number;
  values: unknown;
  user?: VersionUser;
};

export type AdoptFlowOptions = BlueprintRef & {
  entityId: string;
  values: unknown;
  /** Confirmed on purpose that it runs differently from now. */
  allowDifferent: boolean;
  user?: VersionUser;
};

export type AdoptedFlow = {
  warnings: ValueWarning[];
  /** It runs exactly as before. */
  isSame: boolean;
};

export type MovedFlow = {
  warnings: ValueWarning[];
  /** The frozen copy it left when no automation uses it any more: offer to remove it (E3 d). */
  unusedCopy: string | null;
};

/**
 * Own blueprints (`homeace/…`) and their versions (scenes B, E3). HA only ever runs files: the main
 * file holds the newest version, frozen copies hold older ones automations stay on. Without HomeAce
 * all of them keep running; HA then just shows the copies as blueprints of their own.
 */
@Injectable()
export class OwnBlueprintsService {
  private readonly logger = new Logger(OwnBlueprintsService.name);
  /** One write at a time per own blueprint (review 16.12., finding 19). */
  private readonly locks = new OwnLock();

  constructor(
    private readonly blueprints: BlueprintsService,
    private readonly checker: BlueprintCheckerService,
    private readonly blueprintFlows: BlueprintFlowsService,
    private readonly editor: EditorService,
    @Inject(OWN_HISTORY_REPOSITORY) private readonly histories: OwnHistoryRepository,
    private readonly snapshots: HomeSnapshotService,
    private readonly standStill: BlueprintStandStillService,
  ) {}

  /**
   * A new own blueprint from a recipe (scene B): checked again in the worker, saved at a free path
   * in `homeace/` (never over another file), version 1.
   *
   * @throws UnprocessableEntityException `BLUEPRINT_REFUSED`; ConflictException `BLUEPRINT_EXISTS` when
   *   no free name is left.
   */
  async create({ recipe, note = "", fromEntityId, user }: CreateOwnOptions): Promise<OwnCreated> {
    const check = await this.checker.check({ recipe });
    const checked = requireAccepted(check);
    requireOwnSourceUrl(recipe);
    // Descriptions of blocks (Fund 17): those of the automation it was made from stay as they are
    const source = fromEntityId
      ? await Promise.resolve()
          .then(() => this.editor.getFlow(fromEntityId))
          .then(
            (flow) => flow.config,
            () => null,
          )
      : null;
    requireDescriptions({ config: checked.recipe.flow, before: source, prefix: "recipe.flow" });
    const { domain } = checked.recipe;
    if (fromEntityId !== undefined && !fromEntityId.startsWith(`${domain}.`)) {
      throw new BadRequestException(
        apiError({
          message: MESSAGE_ID.validationFailed,
          details: { fields: [{ field: "fromEntityId", message: MESSAGE_ID.invalidValue }] },
        }),
      );
    }
    const taken = await this.takenPaths(domain);
    const path = freePathFor({ path: ownPathFor(checked.recipe.name), taken });
    // A name like a copy of a blueprint with a broken history: refused before HA gets a file (G9)
    await this.histories.requireNoBrokenMain({ domain, path });
    await this.blueprints.save({ domain, path, yaml: checked.yaml, allowOverride: false });
    const fileHash = await this.fileHashOf({ domain, path });
    // A history left from a file removed outside HomeAce does not belong to this one
    await this.histories.update({
      domain,
      path,
      change: () =>
        addOwnVersion({
          history: {
            ...emptyOwnHistory({ domain, path }),
            ...(fromEntityId ? { fromEntityId } : {}),
            fileHash,
          },
          recipe: checked.recipe,
          note: cleanNote(note),
          at: this.now(),
          user,
        }),
    });
    this.logger.log(`Created own blueprint ${domain}/${path}`);

    const summary = await this.blueprints.summary({ domain, path });
    return { ...summary, fileHash: writtenHash({ fileHash }) };
  }

  /** The versions of an own blueprint with the files and automations on each. */
  async versions(ref: BlueprintRef): Promise<OwnVersionsView> {
    const history = await this.requireMainHistory(ref);
    return this.view(history);
  }

  /**
   * The recipe of one version, for comparing and bringing it back (a draft the user saves as a new
   * version).
   *
   * @throws NotFoundException `VERSION_NOT_FOUND`.
   */
  async version({ number, ...ref }: BlueprintRef & { number: number }): Promise<Recipe> {
    const history = await this.requireMainHistory(ref);
    return this.requireVersion(history, number).recipe;
  }

  /**
   * Before saving a new version: what it means for each automation on the main file, whether the
   * file was changed outside HomeAce (kept as a version of its own first), and which versions drop
   * out because all together would grow too large. Saving drops no other one.
   */
  async plan({
    recipe,
    note = "",
    user,
    ...ref
  }: BlueprintRef & { recipe: unknown; note?: string; user?: VersionUser }): Promise<UpdatePlan> {
    const history = await this.requireMainHistory(ref);
    const next = await this.checkedFor(ref.domain, recipe);
    const { outside, hash, isUnreadable } = await this.mainNow(ref, history);
    const users = await this.blueprints.users(ref);

    const rows = await Promise.all(
      users.map(async (entityId): Promise<UpdatePlanRow> => {
        const { input } = await this.editor.getBlueprintUse(entityId);
        return { entityId, ...planFor(next.recipe, input) };
      }),
    );
    const planned = plannedHistory({
      maxLength: this.histories.maxLength,
      history,
      outside,
      recipe: next.recipe,
      note: cleanNote(note),
      user,
      at: this.now(),
    });
    const latest = latestVersion(history);
    return {
      rows,
      next: planned.next,
      outside: planned.outside,
      dropping: planned.dropped,
      current: planned.outside ?? latest?.number ?? 1,
      currentRecipe: outside ?? latest?.recipe ?? null,
      fileHash: hash,
      isUnreadable,
    };
  }

  /**
   * Automations on older versions (frozen copies) and what moving each onto the newest means: the
   * same `missing` / `unused` as {@link plan}, against the newest version as saved.
   */
  async behind(ref: BlueprintRef): Promise<BehindRow[]> {
    const history = await this.requireMainHistory(ref);
    const latest = latestVersion(history);
    if (!latest) return [];

    const rows: BehindRow[] = [];
    for (const version of history.versions) {
      if (version === latest || !version.copyPath) continue;
      const users = await this.usersOf({ domain: history.domain, path: version.copyPath });
      for (const entityId of users) {
        const { input } = await this.editor.getBlueprintUse(entityId);
        rows.push({ entityId, number: version.number, ...planFor(latest.recipe, input) });
      }
    }
    return rows;
  }

  /**
   * Saves the next version into the main file. Automations in `stayOn` keep the version so far: its
   * frozen copy is written first and they move onto it, then the main file is overwritten. All
   * others run the new version from then on.
   *
   * A main file changed outside HomeAce is kept first as a version of its own (S14-1), and that
   * version is what automations in `stayOn` keep. Versions drop out for the size only as `plan`
   * announced them (`allowDrop`).
   *
   * @throws BadRequestException `BLUEPRINT_PATH_INVALID` for a path outside `homeace/` or a copy,
   *   `BLUEPRINT_NOT_USED` for an entity in `stayOn` that does not run on it; ConflictException
   *   `BLUEPRINT_ON_OTHER_VERSION`, `BLUEPRINT_GOES_ALONG_MISSING` (see `requireStayOn`);
   *   UnprocessableEntityException `BLUEPRINT_REFUSED`; ConflictException
   *   `BLUEPRINT_VERSIONS_DROP_CHANGED` when saving would drop a version `plan` did not name,
   *   `BLUEPRINT_OUTSIDE_UNREADABLE` for a main file broken outside without `allowUnreadable`.
   */
  async update({
    recipe,
    note = "",
    stayOn,
    allowDrop,
    allowUnreadable = false,
    language,
    user,
    ...ref
  }: UpdateOwnOptions): Promise<OwnVersionsView> {
    return this.locks.run(lockKey(ref), async () => {
      let history = await this.requireMainHistory(ref);
      const checked = await this.checkedFor(ref.domain, recipe);
      // Who stays must run on it, who goes along must have every required value (review 16.12., 5)
      await requireStayOn({
        recipe: checked.recipe,
        users: await this.blueprints.users(ref),
        stayOn,
        copyPaths: history.versions.flatMap((item) => (item.copyPath ? [item.copyPath] : [])),
        useOf: (entityId) => this.editor.getBlueprintUse(entityId),
      });
      // Each one staying is read before anything is written: one HomeAce cannot move (a YAML package,
      // FLOW_NOT_EDITABLE) refuses the whole save, never halfway (review 16.12., finding 17)
      const stayUses = await Promise.all(stayOn.map((id) => this.editor.getBlueprintUse(id)));

      const { outside, hash, isUnreadable } = await this.mainNow(ref, history);
      if (isUnreadable && !allowUnreadable) {
        throw new ConflictException(apiError({ message: MESSAGE_ID.blueprintOutsideUnreadable }));
      }
      // Descriptions of blocks (Fund 17): those of earlier versions or of the file stay as they are
      requireDescriptions({
        config: checked.recipe.flow,
        before: [...history.versions.map((version) => version.recipe.flow), outside?.flow ?? null],
        prefix: "recipe.flow",
      });
      const at = this.now();
      const cleanText = cleanNote(note);
      const planned = plannedHistory({
        maxLength: this.histories.maxLength,
        history,
        outside,
        recipe: checked.recipe,
        note: cleanText,
        user,
        at,
      });
      const unannounced = planned.dropped.filter((number) => !allowDrop.includes(number));
      if (unannounced.length > 0) {
        throw new ConflictException(
          apiError({
            message: MESSAGE_ID.blueprintVersionsDropChanged,
            details: { params: { numbers: unannounced.join(", ") } },
          }),
        );
      }

      if (outside) {
        history = await this.histories.update({
          ...ref,
          // With the hash it was read at: a retry after a failure below keeps it once (finding 17)
          change: (stored) => ({
            ...addOwnVersion({
              history: stored,
              recipe: outside,
              note: "",
              at,
              source: OWN_VERSION_SOURCE.outside,
            }),
            ...(hash ? { fileHash: hash } : {}),
          }),
        });
        this.logger.log(`Kept ${ref.domain}/${ref.path} as changed outside HomeAce`);
      }

      if (stayOn.length > 0) {
        const copyPath = await this.freeze({ history, language });
        for (const [index, entityId] of stayOn.entries()) {
          const input = stayUses[index]?.input ?? {};
          await this.editor.moveToBlueprint({ entityId, path: copyPath, input, user });
        }
      }

      await this.blueprints.save({ ...ref, yaml: checked.yaml, allowOverride: true });
      const fileHash = await this.fileHashOf(ref);
      const changed = await this.histories.update({
        ...ref,
        change: (stored) => {
          const next = withoutVersions({
            history: addOwnVersion({
              history: stored,
              recipe: checked.recipe,
              note: cleanText,
              at,
              user,
            }),
            numbers: planned.dropped,
          });
          // An unknown hash is kept as such: the next plan asks (finding 17, counter-review G8)
          return { ...next, fileHash };
        },
      });
      this.logger.log(
        `Saved version ${latestVersion(changed)?.number} of ${ref.domain}/${ref.path}`,
      );
      // Which file each flow runs on changed without a state change in HA: the check-up reads again
      this.snapshots.invalidate();

      return this.view(changed);
    });
  }

  /**
   * "Auf Version N umstellen" (E3 c): only forward. The values are checked against that version
   * like new ones; the automation's state before is kept as a version first.
   *
   * @throws BadRequestException `BLUEPRINT_VERSION_INVALID` for the same or an older version, or
   *   one no file holds any more; NotFoundException `VERSION_NOT_FOUND`.
   */
  async moveFlow({ entityId, number, values, user }: MoveFlowOptions): Promise<MovedFlow> {
    return this.locks.run(await this.flowLockKey(entityId), async () => {
      const use = await this.editor.getBlueprintUse(entityId);
      let history: OwnHistory | null = null;
      if (isOwnPath(use.path)) history = await this.historyOfFile(use.kind, use.path);
      const from = history ? versionOfPath(history, use.path) : null;

      if (!history || !from) {
        throw blueprintVersionInvalid(number);
      }

      const target = this.requireVersion(history, number);
      const targetPath = target === latestVersion(history) ? history.path : target.copyPath;

      if (target.number <= from.number || !targetPath) {
        throw blueprintVersionInvalid(number);
      }

      const checked = await this.blueprintFlows.checkValues({
        domain: use.kind,
        path: targetPath,
        values,
      });
      // Own steps of a place: new descriptions checked like a flow's, the stored ones stay (finding 11)
      requirePlaceDescriptions({
        recipe: checked.recipe,
        values: checked.values,
        before: use.input,
      });
      await this.editor.moveToBlueprint({
        entityId,
        path: targetPath,
        input: checked.values,
        user,
      });

      this.snapshots.invalidate();
      const isCopy = use.path !== history.path;
      let isLeft = false;
      if (isCopy) {
        const copyUsers = await this.blueprints.users({ domain: use.kind, path: use.path });
        isLeft = copyUsers.length === 0;
      }
      return { warnings: checked.warnings, unusedCopy: isLeft ? use.path : null };
    });
  }

  /**
   * "Automation auf die Blueprint umstellen" (scene B, owner 08.12. "nur A"): a plain automation or
   * script runs from the main file of an own blueprint with these values afterwards. The values are
   * checked like new ones; what the blueprint makes with them is compared with the flow as it is, and
   * a different one needs `allowDifferent`. The state before is kept as a version first.
   *
   * @throws BadRequestException `BLUEPRINT_PATH_INVALID` for a path outside `homeace/`, a copy or
   *   another domain, `BLUEPRINT_ALREADY_USED`, `BLUEPRINT_ADOPT_NOT_ORIGIN` for another flow than
   *   the one it was made from; ConflictException `BLUEPRINT_ADOPT_DIFFERS`;
   *   UnprocessableEntityException `BLUEPRINT_VALUES_MISSING`.
   */
  async adoptFlow({
    entityId,
    values,
    allowDifferent,
    user,
    ...ref
  }: AdoptFlowOptions): Promise<AdoptedFlow> {
    const history = await this.requireMainHistory(ref);
    // Only the automation the blueprint was made from (owner 08.12., "nur A"); one made outside
    // HomeAce or before 0.17.0 names none, so none may
    if (history.fromEntityId !== entityId) {
      throw new BadRequestException(
        apiError({
          message: MESSAGE_ID.blueprintAdoptNotOrigin,
          details: { params: { entityId } },
        }),
      );
    }
    const { kind, stored } = await this.editor.requireStoredFlow(entityId);

    if (kind !== ref.domain) {
      throw blueprintPathInvalid(ref.path);
    }
    if (stored.use_blueprint !== undefined) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.blueprintAlreadyUsed, details: { params: { entityId } } }),
      );
    }

    const checked = await this.blueprintFlows.checkValues({ ...ref, values });
    requirePlaceDescriptions({ recipe: checked.recipe, values: checked.values, before: stored });
    const recipe = await this.blueprintFlows.recipeOf(ref);
    const { isSame } = checkAdopt({ recipe, values: checked.values, config: stored });

    if (!isSame && !allowDifferent) {
      throw new ConflictException(
        apiError({ message: MESSAGE_ID.blueprintAdoptDiffers, details: { params: { entityId } } }),
      );
    }

    await this.editor.adoptBlueprint({ entityId, path: ref.path, input: checked.values, user });
    this.logger.log(`Put ${entityId} onto own blueprint ${ref.domain}/${ref.path}`);
    this.snapshots.invalidate();
    return { warnings: checked.warnings, isSame };
  }

  /**
   * Deletes an own blueprint file. A frozen copy keeps its version in the list (without a file):
   * "Datei entfernen", refused while a flow runs or stands still on it. The main file takes everything of HomeAce along (review finding R36-12,
   * small footprint): its frozen copies and its versions. Refused as a whole while an automation or
   * script runs on the main file or on any copy, before anything is deleted.
   *
   * @throws ConflictException `BLUEPRINT_IN_USE` with the path and how many use it.
   */
  async delete(ref: BlueprintRef): Promise<void> {
    return this.locks.run(await this.mainLockKey(ref), async () => {
      const history = await this.historyOfFile(ref.domain, ref.path);
      if (history && ref.path !== history.path) {
        // Flows standing still on a copy deleted outside HomeAce keep it (counter-review G4)
        const gone = standingStillOn(await this.standStill.find(), {
          domain: ref.domain,
          paths: [ref.path],
        });
        requireNotInUse({ path: ref.path, count: (await this.usersOf(ref)).length + gone.length });
        // Else a copy deleted outside HomeAce is gone already: its version just keeps no file
        await this.deleteIfThere(ref);
        this.snapshots.invalidate();
        await this.histories.update({
          domain: ref.domain,
          path: history.path,
          change: (stored) => withoutCopy({ history: stored, copyPath: ref.path }),
        });
        return;
      }

      const copies = (history?.versions ?? []).flatMap((item) =>
        item.copyPath ? [item.copyPath] : [],
      );
      const paths = [ref.path, ...copies];
      const users = await Promise.all(
        paths.map((path) => this.usersOf({ domain: ref.domain, path })),
      );
      // Flows on a file deleted outside HomeAce stand still and HA counts them no more; deleting would
      // drop the recipe they could be written again from (review 16.12., finding 18)
      const gone = standingStillOn(await this.standStill.find(), { domain: ref.domain, paths });
      requireNotInUse({ path: ref.path, count: users.flat().length + gone.length });
      // Copies first, the history following each: whatever stops halfway leaves nothing behind unknown
      for (const copyPath of copies) {
        await this.deleteIfThere({ domain: ref.domain, path: copyPath });
        await this.histories.update({
          domain: ref.domain,
          path: ref.path,
          change: (stored) => withoutCopy({ history: stored, copyPath }),
        });
      }
      await this.blueprints.delete(ref);
      this.snapshots.invalidate();
      if (history) await this.histories.remove(ref);
      this.logger.log(
        `Deleted own blueprint ${ref.domain}/${ref.path} with ${copies.length} copies`,
      );
    });
  }

  /** The lock of the main file a file belongs to: a frozen copy locks its main file. */
  private async mainLockKey(ref: BlueprintRef): Promise<string> {
    const history = await this.historyOfFile(ref.domain, ref.path);
    return lockKey({ domain: ref.domain, path: history?.path ?? ref.path });
  }

  /** The lock of the own blueprint a flow runs on. */
  private async flowLockKey(entityId: string): Promise<string> {
    const use = await this.editor.getBlueprintUse(entityId);
    return this.mainLockKey({ domain: use.kind, path: use.path });
  }

  /** Deletes a file unless it is gone already. */
  private async deleteIfThere(ref: BlueprintRef): Promise<void> {
    try {
      await this.blueprints.delete(ref);
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
  }

  /**
   * The history of an own main file. One made outside HomeAce, or before it kept versions, starts
   * with its current content as version 1, written here: the GETs `/own/versions`, `/own/version`
   * and `/own/behind` write the history file on their first call (docs/api.md, review 0.17 9b).
   *
   * @throws BadRequestException `BLUEPRINT_PATH_INVALID` for a path outside `homeace/` or a copy;
   *   NotFoundException `BLUEPRINT_NOT_FOUND`; UnprocessableEntityException `BLUEPRINT_REFUSED`.
   */
  private async requireMainHistory(ref: BlueprintRef): Promise<OwnHistory> {
    let history: OwnHistory | null = null;
    if (isOwnPath(ref.path)) history = await this.historyOfFile(ref.domain, ref.path);
    if (!isOwnPath(ref.path) || (history && history.path !== ref.path)) {
      throw blueprintPathInvalid(ref.path);
    }
    if (history) {
      await this.blueprints.requireEntry(ref);
      return history;
    }

    const { view, hash } = await this.blueprints.readFile(ref);
    const { checked } = view;
    if (!checked.isOk) throw blueprintRefused(checked.problems);
    return this.histories.update({
      ...ref,
      change: (stored) =>
        stored.versions.length > 0
          ? stored
          : addOwnVersion({
              history: hash ? { ...stored, fileHash: hash } : stored,
              recipe: checked.recipe,
              note: "",
              at: this.now(),
            }),
    });
  }

  /** The history a file belongs to: as its main file or as one of its frozen copies. */
  private async historyOfFile(domain: BlueprintDomain, path: string): Promise<OwnHistory | null> {
    const own = await this.histories.read({ domain, path });
    if (own && own.versions.length > 0) return own;
    const all = await this.histories.list(domain);
    const main = all.find((index) => index.versions.some((item) => item.copyPath === path));
    return main ? this.histories.read({ domain, path: main.path }) : null;
  }

  /**
   * The main file now and its hash. `outside`: its recipe when it was changed outside HomeAce since
   * HomeAce last wrote it (the hash differs), else null; a history without a hash (before 0.17.0)
   * cannot tell. `isUnreadable`: changed outside so that HA or the gate refuses it; it cannot be kept
   * as a version, saving overwrites it only when confirmed (review 16.12., finding 16).
   */
  private async mainNow(ref: BlueprintRef, history: OwnHistory): Promise<MainNow> {
    const { view, hash } = await this.blueprints.readFile(ref);
    const isChanged = Boolean(history.fileHash) && hash !== history.fileHash;
    if (!view.checked.isOk) return { outside: null, hash, isUnreadable: isChanged };
    return {
      outside: isChanged && hash !== null ? view.checked.recipe : null,
      hash,
      isUnreadable: false,
    };
  }

  /**
   * The hash of the file as HA hands it back now, asked twice (the check may be busy, 429
   * `BLUEPRINT_BUSY`); `UNKNOWN_FILE_HASH` when it cannot be read.
   */
  private async fileHashOf(ref: BlueprintRef): Promise<string> {
    for (const attempt of [1, 2]) {
      try {
        return (await this.blueprints.readFile(ref)).hash ?? UNKNOWN_FILE_HASH;
      } catch (error) {
        this.logger.warn(
          `Could not read ${ref.domain}/${ref.path} back (${attempt}): ${String(error)}`,
        );
      }
    }
    return UNKNOWN_FILE_HASH;
  }

  /** Writes the frozen copy of the newest version once; answers its path. */
  private async freeze({
    history,
    language,
  }: {
    history: OwnHistory;
    language: CopyLanguage;
  }): Promise<string> {
    const current = latestVersion(history);
    if (!current) throw new Error(`Empty history of ${history.path}`);
    return this.writeCopy({ history, version: current, language });
  }

  /**
   * "Rückgängig" after "Datei entfernen" (review finding R36-14): the frozen copy of version
   * `number` written again from the stored version, under its old name when that is free. Nothing
   * runs on it, so nothing is switched. Answers its path.
   *
   * @throws BadRequestException `BLUEPRINT_PATH_INVALID` for a path outside `homeace/` or a copy,
   *   `BLUEPRINT_VERSION_INVALID` for the newest version (the main file holds it);
   *   NotFoundException `VERSION_NOT_FOUND` for a version the history does not have.
   */
  async restoreCopy({
    domain,
    path,
    number,
    language,
  }: BlueprintRef & { number: number; language: CopyLanguage }): Promise<string> {
    return this.locks.run(lockKey({ domain, path }), async () => {
      const history = await this.requireMainHistory({ domain, path });
      const version = this.requireVersion(history, number);
      if (version === latestVersion(history)) {
        // The main file holds the newest version; a copy of it would be a second file of the same
        throw blueprintVersionInvalid(number);
      }
      const copyPath = await this.writeCopy({ history, version, language });
      this.snapshots.invalidate();
      return copyPath;
    });
  }

  /** Writes the frozen copy of one version once (none yet), keeps its path in the history. */
  private async writeCopy({
    history,
    version: current,
    language,
  }: {
    history: OwnHistory;
    version: OwnVersion;
    language: CopyLanguage;
  }): Promise<string> {
    if (current.copyPath) return current.copyPath;

    const { domain } = history;
    const taken = await this.takenPaths(domain);
    const copyPath = freePathFor({
      path: frozenPathFor({ path: history.path, version: current.number }),
      taken,
    });
    const check = await this.checker.check({
      recipe: frozenRecipe({ recipe: current.recipe, number: current.number, language }),
    });
    const frozen = requireAccepted(check);

    await this.blueprints.save({ domain, path: copyPath, yaml: frozen.yaml, allowOverride: false });
    await this.histories.update({
      domain,
      path: history.path,
      change: (stored) => withCopy({ history: stored, number: current.number, copyPath }),
    });
    this.logger.log(`Froze version ${current.number} of ${domain}/${history.path} as ${copyPath}`);
    return copyPath;
  }

  /** A recipe for this domain, checked in the worker. */
  private async checkedFor(domain: BlueprintDomain, recipe: unknown) {
    const check = await this.checker.check({ recipe });
    const checked = requireAccepted(check);
    requireOwnSourceUrl(recipe);
    if (checked.recipe.domain !== domain) {
      throw blueprintRefused([{ code: GATE_PROBLEM.unsupportedDomain, path: "blueprint.domain" }]);
    }
    return checked;
  }

  private async view(history: OwnHistory): Promise<OwnVersionsView> {
    const latest = latestVersion(history);
    // A copy deleted outside HomeAce counts the flows standing still on it (counter-review G4)
    const standing = await this.standStill.find();
    const versions = await Promise.all(
      history.versions.map(async (version): Promise<OwnVersionRow> => {
        const path = version === latest ? history.path : (version.copyPath ?? null);
        let users: string[] = [];
        if (path !== null) {
          const gone = standingStillOn(standing, { domain: history.domain, paths: [path] });
          users = [...(await this.usersOf({ domain: history.domain, path })), ...gone];
        }
        const { number, at, note } = version;
        const row: OwnVersionRow = { number, at, note, path, users };
        if (version.user) row.user = version.user;
        if (version.source) row.source = version.source;
        return row;
      }),
    );
    return {
      domain: history.domain,
      path: history.path,
      versions,
      isTrimmedForSize: history.isTrimmedForSize === true,
      fileHash: writtenHash(history),
    };
  }

  /** Users of a file; none when it is gone (a copy removed outside HomeAce). */
  private async usersOf(ref: BlueprintRef): Promise<string[]> {
    try {
      return await this.blueprints.users(ref);
    } catch (error) {
      if (error instanceof NotFoundException) return [];
      throw error;
    }
  }

  private requireVersion(history: OwnHistory, number: number): OwnVersion {
    const version = history.versions.find((item) => item.number === number);
    if (!version) {
      throw new NotFoundException(apiError({ message: MESSAGE_ID.versionNotFound }));
    }
    return version;
  }

  /** Paths a new file must not take: every listed file and every frozen copy on record. */
  private async takenPaths(domain: BlueprintDomain): Promise<Set<string>> {
    const [taken, histories] = await Promise.all([
      this.blueprints.paths(domain),
      this.histories.list(domain),
    ]);
    for (const history of histories) {
      taken.add(history.path);
      for (const version of history.versions) if (version.copyPath) taken.add(version.copyPath);
    }
    return taken;
  }

  private now(): string {
    return new Date().toISOString();
  }
}
