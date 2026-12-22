import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { refuseIfChangedInHa } from "src/common/api/save-guard";
import { MESSAGE_ID, type MessageId } from "src/messages/message-ids";
import { CATEGORY_SCOPE } from "../categories/categories.constants";
import { SCHEDULE_PROBLEM, type ScheduleProblemCode } from "../core/schedules/scheduleCheck";
import {
  SCHEDULE_MAX_BLOCKS_PER_DAY,
  SCHEDULE_MAX_DATA_KEYS,
} from "../core/schedules/scheduleFormat";
import { CategoriesService } from "../categories/categories.service";
import { removeExtras } from "../entries/entry-extras";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import type { CreateHelperDto } from "./dto/create-helper.dto";
import { GROUP_PLATFORM, GroupHelpersService } from "./groups/group-helpers.service";
import {
  buildCopyPayload,
  buildHelperPayload,
  buildUpdatePayload,
  helperSettingsOf,
  HelperSettingsError,
  ScheduleSettingsError,
  type HelperSettings,
} from "./helper-payload";
import {
  ENTITY_LOOKUP_ATTEMPTS,
  ENTITY_LOOKUP_DELAY_MS,
  ENTITY_LOOKUP_WAIT,
  HELPER_REPOSITORY,
  HELPER_TYPE,
  HELPER_TYPES,
  type HelperType,
} from "./helpers.constants";
import type { HelperRepository } from "./repositories/helper.repository";
import { SWITCH_AS_INTEGRATION } from "./switch-as/switch-as-kinds";
import { SwitchAsService } from "./switch-as/switch-as.service";
import { TemplateHelpersService } from "./templates/template-helpers.service";
import { TEMPLATE_INTEGRATION } from "./templates/template-kinds";

const ENTITY_ID_SEPARATOR = ".";

/** The message for each problem of a schedule week (core/schedules/scheduleCheck.ts). */
const SCHEDULE_MESSAGES: Record<ScheduleProblemCode, MessageId> = {
  [SCHEDULE_PROBLEM.shape]: MESSAGE_ID.scheduleShape,
  [SCHEDULE_PROBLEM.time]: MESSAGE_ID.scheduleTime,
  [SCHEDULE_PROBLEM.order]: MESSAGE_ID.scheduleTime,
  [SCHEDULE_PROBLEM.overlap]: MESSAGE_ID.scheduleOverlap,
  [SCHEDULE_PROBLEM.tooManyBlocks]: MESSAGE_ID.scheduleTooMany,
  [SCHEDULE_PROBLEM.tooManyData]: MESSAGE_ID.scheduleTooMany,
  [SCHEDULE_PROBLEM.dataKey]: MESSAGE_ID.scheduleExtraInvalid,
  [SCHEDULE_PROBLEM.dataKeyReserved]: MESSAGE_ID.scheduleExtraInvalid,
  [SCHEDULE_PROBLEM.dataValue]: MESSAGE_ID.scheduleExtraInvalid,
  [SCHEDULE_PROBLEM.dataText]: MESSAGE_ID.scheduleExtraInvalid,
};

/** A helper HA keeps in one of its storage collections, with what it stores about it. */
type StorageHelper = {
  type: HelperType;
  helperId: string;
  categoryId: string | null;
  stored: Record<string, unknown>;
};

/** The settings of a storage helper as the form shows them. */
export type HelperSettingsView = {
  type: HelperType;
  settings: HelperSettings;
  /** A schedule: HA's time zone, so "now" in the week editor is HA's time, not the browser's. */
  timeZone?: string;
};

export type UpdateSettingsOptions = {
  entityId: string;
  settings: HelperSettings;
  /**
   * The settings the edits started from (what the form showed as HA's). When HA's differ, someone
   * else changed the helper meanwhile and the save is refused. Without it the save overwrites.
   */
  base?: Record<string, unknown>;
};

export type CopyOptions = {
  entityId: string;
  name: string;
  categoryPath: string | null;
};

export type CopyResult = {
  entityId: string;
  /** Group helpers: how many members HA does not have; the copy leaves them out. */
  leftOutMembers?: number;
};

@Injectable()
export class HelpersService {
  private readonly logger = new Logger(HelpersService.name);

  constructor(
    @Inject(HELPER_REPOSITORY) private readonly helpers: HelperRepository,
    private readonly categories: CategoriesService,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    @Inject(ENTITY_LOOKUP_WAIT) private readonly pause: (milliseconds: number) => Promise<void>,
    private readonly groupHelpers: GroupHelpersService,
    private readonly switchAs: SwitchAsService,
    private readonly templateHelpers: TemplateHelpersService,
  ) {}

  /**
   * Creates a helper in HA and, if a folder is given, sorts it in right away.
   *
   * @returns The entity ID of the new helper, e.g. "input_boolean.gaestemodus".
   */
  async create(dto: CreateHelperDto): Promise<{ entityId: string }> {
    const payload = this.toPayload(dto);
    const helperId = await this.helpers.create({ type: dto.type, payload });
    const entityId = await this.waitForEntityId({ type: dto.type, helperId });

    if (!entityId) {
      // The helper exists; only the folder could not be set. Fall back to HA's usual ID scheme.
      this.logger.warn(`Entity of new ${dto.type} "${helperId}" not found; category not set`);
      return { entityId: dto.type + ENTITY_ID_SEPARATOR + helperId };
    }

    if (dto.categoryPath) {
      await this.categories.assign({
        entityId,
        scope: CATEGORY_SCOPE.helpers,
        currentCategoryId: null,
        targetPath: dto.categoryPath,
      });
    }

    this.logger.log(`Created ${entityId}`);

    return { entityId };
  }

  /**
   * Deletes a helper in HA, then its own extras and its category if that became empty.
   *
   * Group, template and "Schalter als …" helpers go through their own checks
   * ({@link GroupHelpersService.delete}, {@link TemplateHelpersService.delete},
   * {@link SwitchAsService.delete}).
   *
   * @throws BadRequestException `HELPER_NOT_DELETABLE` for other helpers that are config entries
   *   (utility meter, …); those have their own delete flow in HA.
   */
  async delete(entityId: string): Promise<void> {
    const registration = await this.helpers.findRegistration(entityId);

    if (!registration) {
      throw new NotFoundException(
        apiError({ message: MESSAGE_ID.entryNotFound, details: { params: { entityId } } }),
      );
    }

    if (registration.platform === GROUP_PLATFORM) {
      await this.groupHelpers.delete(entityId);
      return;
    }
    if (registration.platform === TEMPLATE_INTEGRATION) {
      await this.templateHelpers.delete(entityId);
      return;
    }

    if (registration.platform === SWITCH_AS_INTEGRATION) {
      await this.switchAs.delete(entityId);
      return;
    }

    const type = HELPER_TYPES.find((helperType) => helperType === registration.platform);

    if (!type) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.helperNotDeletable, details: { params: { entityId } } }),
      );
    }

    await this.helpers.remove({ type, helperId: registration.uniqueId });
    await this.overlay.update((overlay) => removeExtras({ overlay, entityId }));

    if (registration.categoryId) {
      await this.categories.cleanUp({
        scope: CATEGORY_SCOPE.helpers,
        categoryId: registration.categoryId,
      });
    }

    this.logger.log(`Deleted ${entityId}`);
  }

  /**
   * The settings of a storage helper (input_*, counter, timer), as the form shows them.
   *
   * @throws BadRequestException `HELPER_NOT_EDITABLE` for config-entry helpers (template, group …).
   */
  async settings(entityId: string): Promise<HelperSettingsView> {
    const helper = await this.requireStorageHelper(entityId);
    const settings = helperSettingsOf({ type: helper.type, item: helper.stored });

    if (helper.type !== HELPER_TYPE.schedule) return { type: helper.type, settings };

    return { type: helper.type, settings, timeZone: await this.helpers.findTimeZone() };
  }

  /**
   * Saves new settings of a storage helper. Name, icon and fields the form does not show stay as
   * they are; HA replaces the stored helper, so they are sent along unchanged.
   *
   * @returns The settings as HA now has them.
   * @throws BadRequestException `HELPER_SETTINGS_INVALID` naming the first invalid setting.
   * @throws ConflictException `FLOW_CHANGED_IN_HA` when HA's settings are no longer `base`;
   *   nothing is written.
   */
  async updateSettings({
    entityId,
    settings,
    base,
  }: UpdateSettingsOptions): Promise<HelperSettingsView> {
    const helper = await this.requireStorageHelper(entityId);
    // Someone else changed the helper since the form loaded it (HA's dialog, another tab)
    const current = helperSettingsOf({ type: helper.type, item: helper.stored });
    refuseIfChangedInHa({ entityId, base, current, sent: { ...current, ...settings } });
    const payload = this.checked(() =>
      buildUpdatePayload({ type: helper.type, stored: helper.stored, settings }),
    );

    await this.helpers.update({ type: helper.type, helperId: helper.helperId, payload });
    this.logger.log(`Saved the settings of ${entityId}`);

    return this.settings(entityId);
  }

  /**
   * Creates a copy of a storage helper with all its settings and puts it into `categoryPath`.
   * HA starts its value fresh, like for any new helper. A group helper is copied by
   * {@link GroupHelpersService.copy}, which leaves out the members HA does not have.
   *
   * @returns The entity ID of the copy; for a group also how many members were left out.
   */
  async copy({ entityId, name, categoryPath }: CopyOptions): Promise<CopyResult> {
    const registration = await this.helpers.findRegistration(entityId);
    if (registration?.platform === GROUP_PLATFORM) {
      return this.groupHelpers.copy({ entityId, name, categoryPath });
    }
    if (registration?.platform === TEMPLATE_INTEGRATION) {
      return this.templateHelpers.copy({ entityId, name, categoryPath });
    }

    const helper = await this.requireStorageHelper(entityId);
    const helperId = await this.helpers.create({
      type: helper.type,
      payload: buildCopyPayload({ stored: helper.stored, name }),
    });
    const copyId = await this.waitForEntityId({ type: helper.type, helperId });

    if (!copyId) {
      this.logger.warn(`Entity of the copy of ${entityId} not found; category not set`);
      return { entityId: helper.type + ENTITY_ID_SEPARATOR + helperId };
    }

    if (categoryPath) {
      await this.categories.assign({
        entityId: copyId,
        scope: CATEGORY_SCOPE.helpers,
        currentCategoryId: null,
        targetPath: categoryPath,
      });
    }
    this.logger.log(`Copied ${entityId} to ${copyId}`);

    return { entityId: copyId };
  }

  /** Whether this is a group helper HomeAce Studio writes (see {@link GroupHelpersService}). */
  isGroupHelper(entityId: string): Promise<boolean> {
    return this.groupHelpers.isGroupHelper(entityId);
  }

  /** Whether this is a template helper HomeAce Studio reads (see {@link TemplateHelpersService}). */
  isTemplateHelper(entityId: string): Promise<boolean> {
    return this.templateHelpers.isTemplateHelper(entityId);
  }

  /**
   * @throws NotFoundException `ENTRY_NOT_FOUND` when HA does not know the entity or its stored helper.
   * @throws BadRequestException `HELPER_NOT_EDITABLE` for helpers that are config entries.
   */
  private async requireStorageHelper(entityId: string): Promise<StorageHelper> {
    const registration = await this.helpers.findRegistration(entityId);
    const notFound = (): NotFoundException =>
      new NotFoundException(
        apiError({ message: MESSAGE_ID.entryNotFound, details: { params: { entityId } } }),
      );

    if (!registration) throw notFound();

    const type = HELPER_TYPES.find((helperType) => helperType === registration.platform);

    if (!type) {
      throw new BadRequestException(
        apiError({ message: MESSAGE_ID.helperNotEditable, details: { params: { entityId } } }),
      );
    }

    const stored = await this.helpers.findStored({ type, helperId: registration.uniqueId });

    if (!stored) throw notFound();

    return { type, helperId: registration.uniqueId, categoryId: registration.categoryId, stored };
  }

  private toPayload(dto: CreateHelperDto): Record<string, unknown> {
    return this.checked(() =>
      buildHelperPayload({
        type: dto.type,
        name: dto.name.trim(),
        icon: dto.icon?.trim(),
        settings: dto.settings ?? {},
      }),
    );
  }

  /**
   * Runs a payload builder; an invalid setting becomes `HELPER_SETTINGS_INVALID` with its field, a
   * schedule week that breaks a rule `SCHEDULE_*` with the problem (code, day, block, extra).
   */
  private checked(build: () => Record<string, unknown>): Record<string, unknown> {
    try {
      return build();
    } catch (error) {
      if (error instanceof ScheduleSettingsError) {
        throw new BadRequestException(
          apiError({
            message: SCHEDULE_MESSAGES[error.problem.code],
            details: {
              params: {
                ...Object.fromEntries(
                  Object.entries(error.problem).filter(([, value]) => value !== undefined),
                ),
                maxBlocks: SCHEDULE_MAX_BLOCKS_PER_DAY,
                maxData: SCHEDULE_MAX_DATA_KEYS,
              },
            },
          }),
        );
      }
      if (error instanceof HelperSettingsError) {
        throw new BadRequestException(
          apiError({
            message: MESSAGE_ID.helperSettingsInvalid,
            details: { params: { field: error.field } },
          }),
        );
      }

      throw error;
    }
  }

  /** HA registers the entity a moment after the helper; ask a few times. */
  private async waitForEntityId({
    type,
    helperId,
  }: {
    type: HelperType;
    helperId: string;
  }): Promise<string | null> {
    for (let attempt = 0; attempt < ENTITY_LOOKUP_ATTEMPTS; attempt++) {
      const entityId = await this.helpers.findEntityId({ type, helperId });

      if (entityId) return entityId;

      await this.pause(ENTITY_LOOKUP_DELAY_MS);
    }

    return null;
  }
}
