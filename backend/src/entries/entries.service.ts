import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import type { HaList } from "src/common/api/ha-list";
import { MESSAGE_ID } from "src/messages/message-ids";
import { CategoriesService } from "../categories/categories.service";
import { requireNewNamesPlain } from "../common/pipes/is-plain-name";
import { FLOW_KIND } from "../editor/editor.model";
import { FlowSetUp } from "../editor/flow-set-up";
import { FlowWriteGate } from "../editor/flow-write-gate";
import { HaCommandError } from "../ha/ha-command.error";
import { HA_ERROR_CODE } from "../ha/ha.constants";
import { requireLabelsFit } from "../labels/max-labels";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import {
  CATEGORY_SCOPE_BY_KIND,
  ENTRY_REPOSITORY,
  RUN_KINDS,
  SERVICE_BY_ACTION,
} from "./entries.constants";
import { applyExtras, byName, withExtras } from "./entry-extras";
import {
  ENTRY_ACTION,
  type Entry,
  type EntryAction,
  type EntryChanges,
  type EntryDetails,
} from "./entry.model";
import type { NameInFileState } from "./names/name-in-file";
import { NameInFileService } from "./names/name-in-file.service";
import { hasChanges, normalizeChanges, refused, withoutAreaRule } from "./registry-changes";
import type { EntryRepository } from "./repositories/entry.repository";
import { FlowRunsService } from "./runs/flow-runs.service";

export type EntryExtras = { isFavorite?: boolean; note?: string | null };

export type MoveToCategoryOptions = {
  entityId: string;
  /** Target folder like "Haus/Pool"; null removes the category. */
  categoryPath: string | null;
};

export type UpdateOptions = {
  entityId: string;
  changes: EntryChanges;
};

export type PlaceCopyOptions = {
  entityId: string;
  labelIds: string[];
  areaId: string | null;
};

export type RunActionOptions = {
  entityId: string;
  action: EntryAction;
};

export type UpdateExtrasOptions = {
  entityId: string;
  extras: EntryExtras;
};

function notFound(entityId: string): NotFoundException {
  return new NotFoundException(
    apiError({ message: MESSAGE_ID.entryNotFound, details: { params: { entityId } } }),
  );
}

@Injectable()
export class EntriesService {
  constructor(
    @Inject(ENTRY_REPOSITORY) private readonly entries: EntryRepository,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    private readonly categories: CategoriesService,
    private readonly flowRuns: FlowRunsService,
    private readonly names: NameInFileService,
    private readonly flowWrites: FlowWriteGate,
    private readonly flowSetUp: FlowSetUp,
  ) {}

  /** All automations, scripts, scenes and helpers with the user's extras, sorted by name. */
  async findAll(): Promise<Entry[]> {
    return (await this.findList()).items;
  }

  /** The same, with whether HA is still starting and may be missing some. */
  async findList(): Promise<HaList<Entry>> {
    const [list, overlay] = await Promise.all([this.entries.findList(), this.overlay.read()]);
    return list.with(withExtras({ entries: list.items, overlay }).sort(byName));
  }

  /**
   * Moves an entry into a folder, written straight to HA's entity registry.
   */
  async moveToCategory({ entityId, categoryPath }: MoveToCategoryOptions): Promise<void> {
    const entry = await this.requireRegistered(entityId);

    await this.categories.assign({
      entityId,
      scope: CATEGORY_SCOPE_BY_KIND[entry.kind],
      currentCategoryId: entry.categoryId,
      targetPath: categoryPath,
    });
  }

  /**
   * Aliases of an entry. Asks HA for this one registry entry only: checking it against the full list
   * (the whole entity registry and every state) on each opened entry cost noticeable CPU, in HA too.
   *
   * @throws BadRequestException `ENTRY_NOT_IN_REGISTRY` when HA has no registry entry for it.
   */
  async details(entityId: string): Promise<EntryDetails> {
    const details = await this.entries.findDetails(entityId);

    if (!details) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.entryNotInRegistry, details: { params: { entityId } } }),
      );
    }

    return details;
  }

  /**
   * Whether the name in the entry's own file differs from its name and whether HomeAce may write it
   * (0.17.3, questions 4 and 5): "Angleichen" and the hints of the name field ask here.
   */
  async nameInFile(entityId: string): Promise<NameInFileState> {
    const entry = await this.requireRegistered(entityId);
    return this.names.read({ ...entry, ...(await this.entries.findNames(entityId)) });
  }

  /**
   * Changes name, icon, area, labels, aliases, hidden or disabled in HA. A new name goes into the
   * entry's own config too (`alias`, Fund 104; see {@link NameInFileService}); a name taken away
   * (null: HA's default) leaves the config as it is. An automation or script that was disabled and
   * is enabled here is set up at once: HA reloads for it (Fund 112, {@link FlowSetUp}).
   * @returns The entry as HA now has it; `flowSetUp` says what the reload came to.
   * @throws NotFoundException `AREA_NOT_FOUND`; older HA versions would keep an area that is gone.
   * @throws BadRequestException `ENTRY_AREA_NEEDS_NAME` (`…_REST_SAVED` when the other changes went
   *   through) for an area of its own without a name of its own; `ENTRY_UPDATE_REFUSED` with HA's reason;
   *   `TOO_MANY_LABELS` for more than 50 labels and more than it has now (`requireLabelsFit`);
   *   `ENTRY_NAME_CHARACTERS` for a new alias with a control character (`requireNewNamesPlain`).
   */
  async update({ entityId, changes }: UpdateOptions): Promise<Entry> {
    const entry = await this.requireRegistered(entityId);
    const wanted = normalizeChanges(changes);

    await this.requireArea(wanted.areaId);
    // Before anything is written: one with more labels from HA may lose some, never grow
    if (wanted.labelIds) {
      requireLabelsFit({
        next: wanted.labelIds,
        current: entry.labels.map((label) => label.labelId),
      });
    }
    if (wanted.aliases) {
      const inHa = await this.entries.findDetails(entityId);
      requireNewNamesPlain({ next: wanted.aliases, current: inHa?.aliases });
    }

    const write = async (): Promise<void> => {
      // The config first: refused there, nothing has changed yet
      if (typeof wanted.name === "string") await this.names.write({ entry, name: wanted.name });
      await this.save({ entityId, changes: wanted });
    };
    // A new name of a flow on an own blueprint waits for a version being saved, which moves the flow
    // with the config it read before (Fund 99); both steps, so nothing comes between them either
    const isFlowName = typeof wanted.name === "string" && RUN_KINDS.has(entry.kind);
    await (isFlowName ? this.flowWrites.run(entityId, write) : write());

    // Whether it is disabled stands in the registry, no live state: nothing here hangs on on or off
    const isEnabledNow = entry.isDisabled && wanted.isDisabled === false;
    const flowSetUp = isEnabledNow ? await this.flowSetUp.afterEnabled(entityId) : null;
    const saved = await this.requireEntry(entityId);

    return flowSetUp ? { ...saved, flowSetUp } : saved;
  }

  /**
   * Gives a copy HomeAce has just made its labels and area, and takes away a name HA remembered for
   * its key. Asks HA for this one registry entry only: {@link update} loads the whole list before and
   * after, which a duplicate does not need.
   *
   * @throws NotFoundException `ENTRY_NOT_FOUND`, `AREA_NOT_FOUND`.
   * @throws BadRequestException like {@link update}.
   */
  async placeCopy({ entityId, labelIds, areaId }: PlaceCopyOptions): Promise<void> {
    if (!(await this.entries.findDetails(entityId))) throw notFound(entityId);

    const changes = normalizeChanges({ name: null, labelIds, areaId });
    await this.requireArea(changes.areaId);
    await this.save({ entityId, changes });
  }

  /** Switches off an automation copy {@link placeCopy} has just found, without loading the list. */
  async switchOffCopy(entityId: string): Promise<void> {
    const domain = FLOW_KIND.automation;
    const service = SERVICE_BY_ACTION[ENTRY_ACTION.turnOff][domain] as string;

    await this.entries.callService({ domain, service, entityId });
  }

  /**
   * Runs an action, e.g. switches an automation off or runs a script. Running an automation or script
   * answers once it has started and throws when HA refused it ({@link FlowRunsService.start}).
   *
   * @throws BadRequestException `ENTRY_ACTION_UNSUPPORTED` when the domain has no such action.
   */
  async runAction({ entityId, action }: RunActionOptions): Promise<void> {
    const entry = await this.requireEntry(entityId);
    if (action === ENTRY_ACTION.run && RUN_KINDS.has(entry.kind)) {
      return this.flowRuns.start(entry);
    }

    const service = SERVICE_BY_ACTION[action][entry.domain];

    if (!service) {
      throw new BadRequestException(
        apiError({
          message: MESSAGE_ID.entryActionUnsupported,
          details: { params: { entityId, action } },
        }),
      );
    }

    await this.entries.callService({ domain: entry.domain, service, entityId });
  }

  /** Saves favorite and note (overlay only). */
  async updateExtras({ entityId, extras }: UpdateExtrasOptions): Promise<void> {
    await this.requireEntry(entityId);
    await this.overlay.update((overlay) => applyExtras({ overlay, entityId, extras }));
  }

  /**
   * HA (2026.11 and newer) takes an area of its own only with a name of its own, and refuses
   * everything in the same call with it. So the rest is saved without the part it refuses.
   */
  private async save({ entityId, changes }: UpdateOptions): Promise<void> {
    try {
      await this.entries.update({ entityId, changes });
    } catch (error) {
      if (!(error instanceof HaCommandError)) throw error;

      const rest = withoutAreaRule(changes);
      const isAreaRule = error.code === HA_ERROR_CODE.invalidInfo && rest !== null;
      if (!isAreaRule) throw refused(error);

      const hasRest = hasChanges(rest);
      if (hasRest) await this.saveRest({ entityId, changes: rest });

      throw new BadRequestException(
        apiError({
          message: hasRest ? MESSAGE_ID.entryAreaNeedsNameRestSaved : MESSAGE_ID.entryAreaNeedsName,
        }),
      );
    }
  }

  private async saveRest({ entityId, changes }: UpdateOptions): Promise<void> {
    try {
      await this.entries.update({ entityId, changes });
    } catch (error) {
      throw error instanceof HaCommandError ? refused(error) : error;
    }
  }

  private async requireArea(areaId: string | null | undefined): Promise<void> {
    if (areaId && !(await this.entries.hasArea(areaId))) {
      throw new NotFoundException(apiError({ message: MESSAGE_ID.areaNotFound }));
    }
  }

  private async requireEntry(entityId: string): Promise<Entry> {
    const entry = await this.entries.findOne(entityId);

    if (!entry) throw notFound(entityId);

    const [withOverlay] = withExtras({ entries: [entry], overlay: await this.overlay.read() });

    return withOverlay ?? entry;
  }

  /** Category, name, icon, area and labels need a registry entry; YAML-only entities have none. */
  private async requireRegistered(entityId: string): Promise<Entry> {
    const entry = await this.requireEntry(entityId);

    if (!entry.isInRegistry) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.entryNotInRegistry, details: { params: { entityId } } }),
      );
    }

    return entry;
  }
}
