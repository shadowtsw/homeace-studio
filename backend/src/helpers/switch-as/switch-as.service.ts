import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { ENTITY_ID_PATTERN } from "src/common/utils/entity-ids";
import { MESSAGE_ID, type MessageId } from "src/messages/message-ids";
import { CATEGORY_SCOPE } from "../../categories/categories.constants";
import { CategoriesService } from "../../categories/categories.service";
import { removeExtras } from "../../entries/entry-extras";
import { HaRestError } from "../../ha/ha-rest.service";
import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import { OVERLAY_REPOSITORY } from "../../overlay/overlay.constants";
import type { OverlayRepository } from "../../overlay/repositories/overlay.repository";
import { FLOW_ID_PATTERN, type FlowStep } from "../config-flow/ha-config-flows";
import { ownEntryIdOf } from "../config-flow/own-entity";
import {
  ENTITY_LOOKUP_ATTEMPTS,
  ENTITY_LOOKUP_DELAY_MS,
  ENTITY_LOOKUP_WAIT,
} from "../helpers.constants";
import {
  buildSwitchAsCreate,
  readSwitchAsForm,
  SWITCH_ID_PATTERN,
  SwitchAsFormError,
  switchAsKindOf,
  switchAsLinkOf,
} from "./switch-as-form";
import { isSwitchAsKind, SWITCH_AS_INTEGRATION, type SwitchAsKind } from "./switch-as-kinds";
import { SWITCH_AS_REPOSITORY, type SwitchAsRepository } from "./switch-as.repository";

const STEP_CREATE_ENTRY = "create_entry";
const HTTP_SERVER_ERROR = 500;

export type CreateSwitchAsOptions = {
  switchId: string;
  kind: string;
  invert: boolean;
  /** Folder for the new helper, e.g. the switch's; omitted or null for none. */
  categoryPath?: string | null;
};

/** A "Schalter als …" helper that passed every check. */
type CheckedSwitchAs = { entityId: string; entryId: string; categoryId: string | null };

const badRequest = (
  message: MessageId,
  params: Record<string, string | number> = {},
): BadRequestException => new BadRequestException(apiError({ message, details: { params } }));

const notFound = (entityId: string): NotFoundException =>
  new NotFoundException(
    apiError({ message: MESSAGE_ID.entryNotFound, details: { params: { entityId } } }),
  );

/**
 * "Schalter als Licht, Abdeckung …": HA's helper `switch_as_x`, created and deleted through HA's own
 * dialog. HA hides the switch when it creates the helper and shows it again when the helper is
 * deleted; references to the switch stay as they are, like in HA.
 *
 * HA's dialog checks little, so everything is checked here first: only a switch HA has and that is
 * enabled, only one of the six kinds this HA offers, "Umkehren" only as a boolean and only where HA
 * uses it; the answer is built fresh. Delete touches only a config entry of `switch_as_x` that belongs
 * to exactly this entity. One write at a time.
 */
@Injectable()
export class SwitchAsService {
  private readonly logger = new Logger(SwitchAsService.name);
  private writing: Promise<unknown> = Promise.resolve();

  constructor(
    @Inject(SWITCH_AS_REPOSITORY) private readonly switchAs: SwitchAsRepository,
    private readonly categories: CategoriesService,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    @Inject(ENTITY_LOOKUP_WAIT) private readonly pause: (milliseconds: number) => Promise<void>,
  ) {}

  /**
   * Shows a switch as a light, cover … : HA creates a new entity and hides the switch, which keeps
   * switching.
   *
   * @returns The entity ID of the new helper, e.g. "light.outlet_1"; null when HA was too slow to
   *   show it (the helper is there, without its folder; never a guessed ID, review 0.17 R2-F3).
   * @throws BadRequestException `SWITCH_AS_NOT_A_SWITCH`, `SWITCH_AS_ALREADY`,
   *   `SWITCH_AS_KIND_UNKNOWN`, `SWITCH_AS_NO_INVERT`, `SWITCH_AS_REFUSED`.
   */
  create(options: CreateSwitchAsOptions): Promise<{ entityId: string | null }> {
    return this.exclusive(() => this.createHelper(options));
  }

  /**
   * Deletes a "Schalter als …" helper; HA shows the switch again (unless the user hid it), then its
   * own extras and empty folder go.
   */
  delete(entityId: string): Promise<void> {
    return this.exclusive(async () => {
      const helper = await this.requireSwitchAs(entityId);

      // Checked once more right before: only this entry, of the integration "switch_as_x"
      await this.requireSwitchAs(entityId);
      await this.switchAs.deleteEntry(helper.entryId);
      await this.overlay.update((overlay) => removeExtras({ overlay, entityId }));

      if (helper.categoryId) {
        await this.categories.cleanUp({
          scope: CATEGORY_SCOPE.helpers,
          categoryId: helper.categoryId,
        });
      }
      this.logger.log(`Deleted ${entityId}; HA shows its switch again`);
    });
  }

  /** Whether this is a "Schalter als …" helper that passes every check. */
  async isSwitchAs(entityId: string): Promise<boolean> {
    try {
      await this.requireSwitchAs(entityId);
      return true;
    } catch {
      return false;
    }
  }

  // ---- create ----------------------------------------------------------------------------

  private async createHelper({
    switchId,
    kind,
    invert,
    categoryPath,
  }: CreateSwitchAsOptions): Promise<{ entityId: string | null }> {
    if (!isSwitchAsKind(kind)) throw badRequest(MESSAGE_ID.switchAsKindUnknown, { kind });
    if (typeof invert !== "boolean") throw badRequest(MESSAGE_ID.switchAsNoInvert, { kind });

    await this.requireFreeSwitch(switchId);
    const entryId = await this.runDialog({ switchId, kind, invert });
    const entityId = await this.waitForEntityId({ entryId, kind });

    if (entityId === null) {
      // HA made the helper; only the folder could not be set. No guess: HA adds "_2" when the
      // name is taken, so a guessed ID could be another entity (the list fills by live updates)
      this.logger.warn(`Entity of new switch_as_x entry ${entryId} not found; category not set`);
      return { entityId: null };
    }

    if (typeof categoryPath === "string" && categoryPath !== "") {
      await this.categories.assign({
        entityId,
        scope: CATEGORY_SCOPE.helpers,
        currentCategoryId: null,
        targetPath: categoryPath,
      });
    }
    this.logger.log(`Created ${entityId} for ${switchId}`);

    return { entityId };
  }

  /**
   * A switch HA has in its registry, enabled, and not shown as something else already.
   *
   * @throws BadRequestException `SWITCH_AS_NOT_A_SWITCH`, `SWITCH_AS_ALREADY`.
   */
  private async requireFreeSwitch(switchId: string): Promise<void> {
    const notSwitch = (): BadRequestException =>
      badRequest(MESSAGE_ID.switchAsNotASwitch, { entityId: switchId });
    if (typeof switchId !== "string" || !SWITCH_ID_PATTERN.test(switchId)) throw notSwitch();

    const registry = await this.switchAs.registry();
    const entry = registry.find((item) => item.entity_id === switchId);
    if (!entry || entry.disabled_by !== null) throw notSwitch();

    const wrapper = registry.find((item) => switchAsLinkOf(item)?.switchId === switchId);
    if (wrapper) {
      throw badRequest(MESSAGE_ID.switchAsAlready, {
        entityId: switchId,
        helper: wrapper.entity_id,
      });
    }
  }

  /** HA's dialog: open, check the form, send the fresh answer; always closed unless finished. */
  private async runDialog({
    switchId,
    kind,
    invert,
  }: {
    switchId: string;
    kind: SwitchAsKind;
    invert: boolean;
  }): Promise<string> {
    const step = await this.switchAs.startCreate();
    const flowId = this.flowIdOf(step);
    let isFinished = false;

    try {
      if (step.handler !== SWITCH_AS_INTEGRATION) throw badRequest(MESSAGE_ID.switchAsRefused);
      const body = this.checked(kind, () =>
        buildSwitchAsCreate({ form: readSwitchAsForm(step), switchId, kind, invert }),
      );
      const created = await this.submitted(() => this.switchAs.continueCreate({ flowId, body }));
      isFinished = true;

      const result = created.result as { entry_id?: unknown } | undefined;
      if (typeof result?.entry_id !== "string") throw badRequest(MESSAGE_ID.switchAsRefused);

      return result.entry_id;
    } finally {
      if (!isFinished) await this.switchAs.closeCreate(flowId);
    }
  }

  /** Sends the form; HA's refusal becomes `SWITCH_AS_REFUSED`, nothing was created then. */
  private async submitted(send: () => Promise<FlowStep>): Promise<FlowStep> {
    let answer: FlowStep;
    try {
      answer = await send();
    } catch (error) {
      if (error instanceof HaRestError && error.status < HTTP_SERVER_ERROR) {
        throw badRequest(MESSAGE_ID.switchAsRefused);
      }
      throw error;
    }
    if (answer.type !== STEP_CREATE_ENTRY) throw badRequest(MESSAGE_ID.switchAsRefused);

    return answer;
  }

  /** Runs a builder; why the answer cannot go to HA becomes the message to show. */
  private checked<T>(kind: SwitchAsKind, build: () => T): T {
    try {
      return build();
    } catch (error) {
      if (!(error instanceof SwitchAsFormError)) throw error;
      if (error.reason === "kind") throw badRequest(MESSAGE_ID.switchAsKindUnknown, { kind });
      if (error.reason === "invert") throw badRequest(MESSAGE_ID.switchAsNoInvert, { kind });
      throw badRequest(MESSAGE_ID.switchAsRefused);
    }
  }

  /** A flow ID from HA's own answer; only those are used. */
  private flowIdOf(step: FlowStep): string {
    const flowId = step.flow_id;
    if (typeof flowId !== "string" || !FLOW_ID_PATTERN.test(flowId)) {
      throw new Error("HA's answer has no flow ID");
    }

    return flowId;
  }

  /** HA registers the entity of a new entry a moment after it; ask a few times. */
  private async waitForEntityId({
    entryId,
    kind,
  }: {
    entryId: string;
    kind: SwitchAsKind;
  }): Promise<string | null> {
    for (let attempt = 0; attempt < ENTITY_LOOKUP_ATTEMPTS; attempt++) {
      const registry = await this.switchAs.registry();
      const entry = registry.find(
        (item) => item.config_entry_id === entryId && item.platform === SWITCH_AS_INTEGRATION,
      );
      if (entry && switchAsKindOf(entry.entity_id) === kind) return entry.entity_id;

      await this.pause(ENTITY_LOOKUP_DELAY_MS);
    }

    return null;
  }

  // ---- checks ----------------------------------------------------------------------------

  /**
   * The helper of an entity, after every check (`ownEntryIdOf`, the same as the list): a registry
   * entry of `switch_as_x` with a config entry, its unique ID is that entry's ID, and the entry is
   * one of `switch_as_x`.
   *
   * @throws NotFoundException `ENTRY_NOT_FOUND` when HA does not know the entity.
   * @throws BadRequestException `HELPER_NOT_DELETABLE` for anything else.
   */
  private async requireSwitchAs(entityId: string): Promise<CheckedSwitchAs> {
    if (!ENTITY_ID_PATTERN.test(entityId)) throw notFound(entityId);

    const registry = await this.switchAs.registry();
    const entry: HaEntityRegistryEntry | undefined = registry.find(
      (item) => item.entity_id === entityId,
    );
    if (!entry) throw notFound(entityId);

    const ownEntryIds = await this.switchAs.entryIds();
    const entryId = ownEntryIdOf({
      registryEntry: entry,
      platform: SWITCH_AS_INTEGRATION,
      entryIds: new Set(ownEntryIds),
      isKind: isSwitchAsKind,
    });
    if (entryId === null) throw badRequest(MESSAGE_ID.helperNotDeletable, { entityId });

    return { entityId, entryId, categoryId: entry.categories[CATEGORY_SCOPE.helpers] ?? null };
  }

  /** Runs `work` after every write before it, so they never overlap. */
  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const run = this.writing.then(work, work);
    this.writing = run.catch(() => undefined);

    return run;
  }
}
