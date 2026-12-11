import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { refuseIfChangedInHa } from "src/common/api/save-guard";
import { ENTITY_ID_PATTERN } from "src/common/utils/entity-ids";
import { MESSAGE_ID, type MessageId } from "src/messages/message-ids";
import { CATEGORY_SCOPE } from "../../categories/categories.constants";
import { CategoriesService } from "../../categories/categories.service";
import { CATALOG_LANGUAGES } from "../../editor/editor.constants";
import { removeExtras } from "../../entries/entry-extras";
import { HaRestError } from "../../ha/ha-rest.service";
import { OVERLAY_REPOSITORY } from "../../overlay/overlay.constants";
import type { OverlayRepository } from "../../overlay/repositories/overlay.repository";
import { readFlowForm, type FlowForm } from "../config-flow/flow-form";
import { ownEntryIdOf } from "../config-flow/own-entity";
import { FLOW_ID_PATTERN, type FlowStep } from "../config-flow/ha-config-flows";
import {
  ENTITY_LOOKUP_ATTEMPTS,
  ENTITY_LOOKUP_DELAY_MS,
  ENTITY_LOOKUP_WAIT,
} from "../helpers.constants";
import {
  buildTemplateCreate,
  buildTemplateOptions,
  checkLockedSettings,
  checkTemplateSettings,
  deviceOf,
  keptValuesOf,
  lockedSettingsOf,
  registryDeviceClassOf,
  storedTemplatesOf,
  TemplateSettingsError,
  templateSettingsOf,
  type LockableSetting,
  type StoredTemplate,
  type TemplateSettings,
} from "./template-form";
import {
  TEMPLATE_HELPERS_REPOSITORY,
  type TemplateHelpersRepository,
} from "./template-helpers.repository";
import {
  isEditableTemplateKind,
  isTemplateKind,
  TEMPLATE_INTEGRATION,
  type EditableTemplateKind,
} from "./template-kinds";
import { templateWordsOf, type TemplateWords } from "./template-words";

const ENTITY_ID_SEPARATOR = ".";
const STEP_TYPE = { menu: "menu", createEntry: "create_entry" } as const;
const HTTP_SERVER_ERROR = 500;
/** The integrations whose words the form needs. */
const WORD_INTEGRATIONS = {
  config: [TEMPLATE_INTEGRATION],
  entity_component: ["sensor", "binary_sensor"],
} as const;
/** Words change with HA's version only; asked again after this. */
const WORDS_CACHE_MS = 60 * 60 * 1000;

/** A template helper that passed every check: one of HA's template config entries and its entity. */
type CheckedTemplate = {
  entityId: string;
  entryId: string;
  /** The entity's domain, which is the helper's kind ("sensor", "switch" …). */
  kind: string;
  categoryId: string | null;
};

/** A template helper as HomeAce Studio shows it. */
export type TemplateView = {
  kind: string;
  /** Sensor and binary sensor: HomeAce Studio changes them; the others are changed in HA. */
  isEditable: boolean;
  /** The settings of an editable kind; null for the others. */
  settings: TemplateSettings | null;
  /**
   * Settings this HA version does not let change after the helper was created (binary sensor's
   * device class before HA 2026.5): shown locked, a change is refused. Empty for the other kinds.
   */
  lockedSettings: LockableSetting[];
  /** Every template HA has stored, for any kind (read only). */
  templates: StoredTemplate[];
  /** The device HA links it to, with its name; null for none. */
  device: { id: string; name: string } | null;
};

export type CreateTemplateOptions = {
  name: string;
  kind: string;
  settings: Record<string, unknown>;
  categoryPath?: string | null;
};

export type CopyTemplateOptions = {
  entityId: string;
  name: string;
  categoryPath?: string | null;
};

export type UpdateTemplateOptions = {
  entityId: string;
  /** The settings to save; left out ones keep what HA has. */
  settings: Record<string, unknown>;
  /**
   * The settings the edits started from (what the tab showed as HA's). When HA's differ, someone
   * else changed the helper meanwhile and the save is refused. Without it the save overwrites.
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
function settingsError(error: TemplateSettingsError): BadRequestException {
  if (error.reason === "onlyInHa") {
    return badRequest(MESSAGE_ID.templateOnlyInHa, { field: error.field });
  }
  if (error.reason === "locked") {
    return badRequest(MESSAGE_ID.templateSettingLocked, { field: error.field });
  }
  return badRequest(MESSAGE_ID.helperSettingsInvalid, { field: error.field, reason: error.reason });
}

/**
 * Template helpers: config entries of HA's integration `template`, read, created, changed and deleted
 * through HA's own dialogs, like group helpers. HA's dialogs work on any config entry they are given,
 * so only the entity ID comes from outside, and only a config entry of the integration `template`
 * that belongs to exactly this entity is touched. Sensor and binary sensor are written here (0.17.0);
 * every other kind is only read. Template helpers are written one at a time.
 */
@Injectable()
export class TemplateHelpersService {
  private readonly logger = new Logger(TemplateHelpersService.name);
  private writing: Promise<unknown> = Promise.resolve();
  private readonly words = new Map<string, { at: number; words: TemplateWords }>();

  constructor(
    @Inject(TEMPLATE_HELPERS_REPOSITORY) private readonly templates: TemplateHelpersRepository,
    private readonly categories: CategoriesService,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
    @Inject(ENTITY_LOOKUP_WAIT) private readonly pause: (milliseconds: number) => Promise<void>,
  ) {}

  /** HA's words for the form in one of the UI languages (German for anything else). */
  async wordsIn(language: string | undefined, now = Date.now()): Promise<TemplateWords> {
    const code = CATALOG_LANGUAGES.find((item) => item === language) ?? CATALOG_LANGUAGES[0];
    const cached = this.words.get(code);
    if (cached && now - cached.at < WORDS_CACHE_MS) return cached.words;

    const [config, components] = await Promise.all([
      this.templates.translations({
        language: code,
        category: "config",
        integrations: [...WORD_INTEGRATIONS.config],
      }),
      this.templates.translations({
        language: code,
        category: "entity_component",
        integrations: [...WORD_INTEGRATIONS.entity_component],
      }),
    ]);
    const words = templateWordsOf({ ...config, ...components });
    this.words.set(code, { at: now, words });

    return words;
  }

  /** A template helper as HA has it: its settings (sensor, binary sensor) and every template. */
  async settings(entityId: string): Promise<TemplateView> {
    const helper = await this.requireTemplate(entityId);
    const form = await this.withForm(helper, ({ form: read }) => Promise.resolve(read));

    return this.viewOf({ helper, form });
  }

  /**
   * Creates a sensor or binary sensor template helper with its settings in one step, then puts it
   * into the folder.
   *
   * @returns The entity ID of the new helper.
   */
  create(options: CreateTemplateOptions): Promise<{ entityId: string }> {
    return this.exclusive(() => this.createTemplate({ ...options, kept: {} }));
  }

  /** A new template helper of the same kind with the same settings, device and extra options. */
  copy({ entityId, name, categoryPath }: CopyTemplateOptions): Promise<{ entityId: string }> {
    return this.exclusive(async () => {
      const source = await this.requireTemplate(entityId);
      const kind = this.requireEditable(source);
      const form = await this.withForm(source, ({ form: read }) => Promise.resolve(read));
      // A locked setting comes from HA's own data; HA's form for a new helper has its field
      const { settings } = await this.readSettings({ helper: source, form, kind });

      const copy = await this.createTemplate({
        name,
        kind,
        settings,
        categoryPath,
        kept: keptValuesOf(form),
      });
      this.logger.log(`Copied template helper ${entityId} to ${copy.entityId}`);

      return copy;
    });
  }

  /** Whether HomeAce Studio reads this entity as a template helper (any kind). */
  async isTemplateHelper(entityId: string): Promise<boolean> {
    try {
      await this.requireTemplate(entityId);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Saves the settings of a sensor or binary sensor template helper. Nothing changed: nothing is
   * saved.
   *
   * @returns The helper as HA has it now.
   * @throws ConflictException `FLOW_CHANGED_IN_HA` when HA's settings are no longer `base`;
   *   nothing is written.
   */
  update({ entityId, settings, base }: UpdateTemplateOptions): Promise<TemplateView> {
    return this.exclusive(async () => {
      const helper = await this.requireTemplate(entityId);
      const kind = this.requireEditable(helper);

      await this.withForm(helper, async ({ flowId, form }) => {
        const { settings: current, locked } = await this.readSettings({ helper, form, kind });
        // Someone else changed the helper since the tab loaded it (HA's dialog, another tab)
        refuseIfChangedInHa({ entityId, base, current });
        const wanted = this.checked(() => checkTemplateSettings({ kind, settings, current }));
        this.checked(() => checkLockedSettings({ locked, wanted, current }));
        const options = this.checked(() => buildTemplateOptions({ form, settings: wanted }));
        const before = this.checked(() => buildTemplateOptions({ form, settings: current }));

        if (JSON.stringify(options) === JSON.stringify(before)) return;

        await this.submitted(() => this.templates.submitOptions({ flowId, body: options }));
        this.logger.log(`Saved template helper ${entityId}`);
      });

      return this.settings(entityId);
    });
  }

  /** Deletes a template helper of any kind, then its own extras and its folder if that is empty. */
  delete(entityId: string): Promise<void> {
    return this.exclusive(async () => {
      const helper = await this.requireTemplate(entityId);

      // Checked once more right before: only this entry, of the integration "template"
      await this.requireTemplate(entityId);
      await this.templates.deleteEntry(helper.entryId);
      await this.overlay.update((overlay) => removeExtras({ overlay, entityId }));

      if (helper.categoryId) {
        await this.categories.cleanUp({
          scope: CATEGORY_SCOPE.helpers,
          categoryId: helper.categoryId,
        });
      }
      this.logger.log(`Deleted template helper ${entityId}`);
    });
  }

  // ---- checks ----------------------------------------------------------------------------

  /**
   * The template helper of an entity, after every check (`ownEntryIdOf`, the same as the list): a
   * registry entry of the integration `template` with a config entry, that config entry is one of
   * the integration `template`, and its ID is the entity's unique ID.
   *
   * @throws NotFoundException `ENTRY_NOT_FOUND` when HA does not know the entity.
   * @throws BadRequestException `HELPER_NOT_EDITABLE` for anything else than a template helper.
   */
  private async requireTemplate(entityId: string): Promise<CheckedTemplate> {
    if (!ENTITY_ID_PATTERN.test(entityId)) throw notFound(entityId);

    const registry = await this.templates.registry();
    const entry = registry.find((item) => item.entity_id === entityId);
    if (!entry) throw notFound(entityId);

    const kind = entityId.split(ENTITY_ID_SEPARATOR)[0] ?? "";
    const entries = await this.templates.templateEntries();
    const entryId = ownEntryIdOf({
      registryEntry: entry,
      platform: TEMPLATE_INTEGRATION,
      entryIds: new Set(entries.map((item) => item.entryId)),
      isKind: isTemplateKind,
    });
    if (entryId === null) throw badRequest(MESSAGE_ID.helperNotEditable, { entityId });

    return {
      entityId,
      entryId,
      kind,
      categoryId: entry.categories[CATEGORY_SCOPE.helpers] ?? null,
    };
  }

  /** @throws BadRequestException `HELPER_NOT_EDITABLE` for the kinds that are changed in HA. */
  private requireEditable(helper: CheckedTemplate): EditableTemplateKind {
    if (!isEditableTemplateKind(helper.kind)) {
      throw badRequest(MESSAGE_ID.helperNotEditable, { entityId: helper.entityId });
    }
    return helper.kind;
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
   * Opens the options dialog of a checked template helper, checks that HA answered for exactly this
   * entry and kind, runs `work` and always closes the dialog.
   */
  private async withForm<T>(
    helper: CheckedTemplate,
    work: (opened: { flowId: string; form: FlowForm }) => Promise<T>,
  ): Promise<T> {
    let step: FlowStep;
    try {
      step = await this.templates.openOptions(helper.entryId);
    } catch (error) {
      throw await this.goneOr({ helper, error });
    }
    const flowId = this.flowIdOf(step);

    try {
      const isOwn = step.handler === helper.entryId && step.step_id === helper.kind;
      if (!isOwn) throw badRequest(MESSAGE_ID.helperNotEditable, { entityId: helper.entityId });

      return await work({ flowId, form: readFlowForm(step) });
    } finally {
      await this.templates.closeOptions(flowId);
    }
  }

  /** HA answers 500 for an entry deleted meanwhile; then it is gone. */
  private async goneOr({
    helper,
    error,
  }: {
    helper: CheckedTemplate;
    error: unknown;
  }): Promise<unknown> {
    if (!(error instanceof HaRestError) || error.status !== HTTP_SERVER_ERROR) return error;

    const entries = await this.templates.templateEntries();
    return entries.some((item) => item.entryId === helper.entryId)
      ? error
      : notFound(helper.entityId);
  }

  // ---- create and save ---------------------------------------------------------------------

  /** See {@link create}; runs inside the lock. */
  private async createTemplate({
    name,
    kind,
    settings,
    categoryPath,
    kept,
  }: CreateTemplateOptions & { kept: Record<string, unknown> }): Promise<{ entityId: string }> {
    if (!isEditableTemplateKind(kind)) throw badRequest(MESSAGE_ID.templateKindUnknown, { kind });
    const trimmed = name.trim();
    if (trimmed === "") throw badRequest(MESSAGE_ID.helperSettingsInvalid, { field: "name" });

    const empty: TemplateSettings = { state: "", deviceClass: null };
    const wanted = this.checked(() => checkTemplateSettings({ kind, settings, current: empty }));
    const entryId = await this.createEntry({ name: trimmed, kind, settings: wanted, kept });
    const entityId = await this.waitForEntityId(entryId);

    if (entityId === null) {
      // HA made the entry but no entity (a template it could not set up): nothing is left behind
      await this.templates.deleteEntry(entryId);
      throw badRequest(MESSAGE_ID.templateRefused, { field: "state" });
    }

    if (typeof categoryPath === "string" && categoryPath !== "") {
      await this.categories.assign({
        entityId,
        scope: CATEGORY_SCOPE.helpers,
        currentCategoryId: null,
        targetPath: categoryPath,
      });
    }
    this.logger.log(`Created template helper ${entityId}`);

    return { entityId };
  }

  /** HA's dialog for a new template helper: menu, the kind's form, the fields; the new entry's ID. */
  private async createEntry({
    name,
    kind,
    settings,
    kept,
  }: {
    name: string;
    kind: EditableTemplateKind;
    settings: TemplateSettings;
    kept: Record<string, unknown>;
  }): Promise<string> {
    const menu = await this.templates.startCreate();
    const flowId = this.flowIdOf(menu);
    let isFinished = false;

    try {
      const options = Array.isArray(menu.menu_options) ? menu.menu_options : [];
      if (menu.type !== STEP_TYPE.menu || !options.includes(kind)) {
        throw badRequest(MESSAGE_ID.templateKindUnknown, { kind });
      }

      const formStep = await this.templates.continueCreate({
        flowId,
        body: { next_step_id: kind },
      });
      const form = readFlowForm(formStep);
      if (form.kind !== kind) throw badRequest(MESSAGE_ID.templateKindUnknown, { kind });

      const body = this.checked(() => buildTemplateCreate({ form, name, settings, kept }));
      const created = await this.submitted(() => this.templates.continueCreate({ flowId, body }));
      const result = created.result as { entry_id?: unknown } | undefined;
      isFinished = true;

      if (typeof result?.entry_id !== "string") {
        throw badRequest(MESSAGE_ID.templateRefused, { field: "" });
      }

      return result.entry_id;
    } finally {
      if (!isFinished) await this.templates.closeCreate(flowId);
    }
  }

  /** Sends a step; HA's refusal becomes `TEMPLATE_REFUSED` with the field it named. */
  private async submitted(send: () => Promise<FlowStep>): Promise<FlowStep> {
    let answer: FlowStep;
    try {
      answer = await send();
    } catch (error) {
      if (error instanceof HaRestError && error.status < HTTP_SERVER_ERROR) {
        const [field] = Object.keys(error.errors ?? {});
        throw badRequest(MESSAGE_ID.templateRefused, { field: field ?? "" });
      }
      throw error;
    }

    if (answer.type !== STEP_TYPE.createEntry) {
      const errors = answer.errors && typeof answer.errors === "object" ? answer.errors : {};
      const [field] = Object.keys(errors);
      throw badRequest(MESSAGE_ID.templateRefused, { field: field ?? "" });
    }

    return answer;
  }

  /** Runs a builder; a setting HA must not get becomes the message to show. */
  private checked<T>(build: () => T): T {
    try {
      return build();
    } catch (error) {
      if (error instanceof TemplateSettingsError) throw settingsError(error);
      throw error;
    }
  }

  // ---- what HA has -------------------------------------------------------------------------

  private async viewOf({
    helper,
    form,
  }: {
    helper: CheckedTemplate;
    form: FlowForm;
  }): Promise<TemplateView> {
    const kind = helper.kind;
    const read = isEditableTemplateKind(kind)
      ? await this.readSettings({ helper, form, kind })
      : null;
    const deviceId = deviceOf(form);

    return {
      kind,
      isEditable: read !== null,
      settings: read?.settings ?? null,
      lockedSettings: read?.locked ?? [],
      templates: storedTemplatesOf(form),
      device: deviceId ? await this.deviceNamed(deviceId) : null,
    };
  }

  /**
   * The settings of a sensor or binary sensor as HA has them, and which of them HA's options dialog
   * has no field for (locked). A locked device class is read from HA's entity registry, where HA
   * keeps the one the helper was created with; the dialog would show none.
   */
  private async readSettings({
    helper,
    form,
    kind,
  }: {
    helper: CheckedTemplate;
    form: FlowForm;
    kind: EditableTemplateKind;
  }): Promise<{ settings: TemplateSettings; locked: LockableSetting[] }> {
    const locked = lockedSettingsOf({ form, kind });
    if (!locked.includes("deviceClass")) {
      return { settings: templateSettingsOf({ form, kind }), locked };
    }

    const entry = await this.templates.registryEntry(helper.entityId);
    const deviceClass = registryDeviceClassOf({
      kind,
      originalDeviceClass: entry.original_device_class,
    });

    return { settings: templateSettingsOf({ form, kind, locked: { deviceClass } }), locked };
  }

  /** The device with its name as HA shows it; one HA no longer has keeps its ID as name. */
  private async deviceNamed(deviceId: string): Promise<{ id: string; name: string }> {
    const devices = await this.templates.devices();
    const device = devices.find((item) => item.id === deviceId);

    return { id: deviceId, name: device?.name_by_user ?? device?.name ?? deviceId };
  }

  /** HA registers the entity of a new entry a moment after it; ask a few times. */
  private async waitForEntityId(entryId: string): Promise<string | null> {
    for (let attempt = 0; attempt < ENTITY_LOOKUP_ATTEMPTS; attempt++) {
      const registry = await this.templates.registry();
      const entry = registry.find(
        (item) => item.config_entry_id === entryId && item.platform === TEMPLATE_INTEGRATION,
      );

      if (entry) return entry.entity_id;

      await this.pause(ENTITY_LOOKUP_DELAY_MS);
    }

    return null;
  }

  /** Runs `work` after every template write before it, so they never overlap. */
  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const run = this.writing.then(work, work);
    this.writing = run.catch(() => undefined);

    return run;
  }
}
