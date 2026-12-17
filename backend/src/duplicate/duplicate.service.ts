import { Inject, Injectable, NotFoundException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import { EDITOR_REPOSITORY } from "../editor/editor.constants";
import { FLOW_KIND } from "../editor/editor.model";
import { EditorService } from "../editor/editor.service";
import { FlowsService } from "../editor/flows.service";
import type { EditorRepository } from "../editor/repositories/editor.repository";
import { EntriesService } from "../entries/entries.service";
import { ENTRY_ACTION, type Entry } from "../entries/entry.model";
import { isGroupKind } from "../helpers/groups/group-kinds";
import { HELPER_TYPES } from "../helpers/helpers.constants";
import { isEditableTemplateKind } from "../helpers/templates/template-kinds";
import { HelpersService, type CopyResult } from "../helpers/helpers.service";
import { MESSAGE_ID } from "../messages/message-ids";
import { SceneCreateService } from "../scenes/scene-create.service";
import { ScenesService } from "../scenes/scenes.service";

const DOMAIN_SEPARATOR = ".";
const SCENE_DOMAIN = "scene";

export type DuplicateOptions = {
  entityId: string;
  /** Name of the copy, e.g. "Terrace light (Kopie)"; the UI words it in its language. */
  name: string;
};

/**
 * Copies an automation, script, scene, storage, group or template helper (sensor, binary sensor) with
 * what HA's own "duplicate" leaves out: folder, labels and area. An automation copy starts switched off,
 * so original and copy do not both react to the same triggers; a helper copy keeps its settings and
 * starts with a fresh value. A scene copy needs nothing like that: a scene only switches when it is
 * activated.
 */
@Injectable()
export class DuplicateService {
  constructor(
    private readonly flows: FlowsService,
    private readonly flowEditor: EditorService,
    private readonly entries: EntriesService,
    private readonly helpers: HelpersService,
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    private readonly scenes: ScenesService,
    private readonly sceneCreate: SceneCreateService,
  ) {}

  /**
   * @throws BadRequestException `FLOW_UNSUPPORTED` / `FLOW_NOT_EDITABLE` like the flow editor,
   *   `SCENE_NOT_EDITABLE` for a scene outside scenes.yaml.
   */
  async duplicate({ entityId, name }: DuplicateOptions): Promise<CopyResult> {
    if (HELPER_TYPES.some((type) => entityId.startsWith(type + DOMAIN_SEPARATOR))) {
      return this.duplicateHelper({ entityId, name });
    }
    const domain = entityId.split(DOMAIN_SEPARATOR)[0];
    if (domain === SCENE_DOMAIN) return this.duplicateScene({ entityId, name });
    if (isGroupKind(domain) && (await this.helpers.isGroupHelper(entityId))) {
      return this.duplicateHelper({ entityId, name });
    }
    if (isEditableTemplateKind(domain ?? "")) {
      const isTemplateHelper = await this.helpers.isTemplateHelper(entityId);
      if (isTemplateHelper) return this.duplicateHelper({ entityId, name });
    }

    const { kind, key } = await this.flowEditor.requireStoredFlow(entityId);
    const source = await this.editor.loadStoredConfig({ kind, key });
    const entry = (await this.entries.findAll()).find((item) => item.entityId === entityId);

    if (!source || !entry) {
      throw new NotFoundException(
        apiError({ message: MESSAGE_ID.entryNotFound, details: { params: { entityId } } }),
      );
    }

    const created = await this.flows.create({
      dto: { kind, name, categoryPath: entry.categoryPath ?? undefined },
      copyOf: source,
    });

    await this.placeLikeOriginal({ copyId: created.entityId, original: entry });
    if (kind === FLOW_KIND.automation) {
      await this.entries.runAction({ entityId: created.entityId, action: ENTRY_ACTION.turnOff });
    }

    return created;
  }

  /**
   * @throws BadRequestException `HELPER_NOT_EDITABLE` for other config-entry helpers (template …).
   */
  private async duplicateHelper({
    entityId,
    name,
  }: {
    entityId: string;
    name: string;
  }): Promise<CopyResult> {
    const entry = await this.requireEntry(entityId);
    const copy = await this.helpers.copy({ entityId, name, categoryPath: entry.categoryPath });
    const copyId = copy.entityId;

    await this.placeLikeOriginal({ copyId, original: entry });

    return copy;
  }

  /** A scene from scenes.yaml: the same devices and values, a new id, its folder, labels and area. */
  private async duplicateScene({
    entityId,
    name,
  }: {
    entityId: string;
    name: string;
  }): Promise<CopyResult> {
    // Refuses scenes from packages or integrations before anything is written
    const source = await this.scenes.requireConfig(entityId);
    const entry = await this.requireEntry(entityId);
    const copy = await this.sceneCreate.create(
      { name, categoryPath: entry.categoryPath ?? undefined },
      source,
    );

    await this.placeLikeOriginal({ copyId: copy.entityId, original: entry });

    return copy;
  }

  /**
   * Gives the copy the original's labels and area, and no name of its own: it is named by its config
   * ("Licht (Kopie)"). HA keeps the settings of a deleted entity and hands them to the next entity with
   * the same key, the name given in HomeAce among them. A script's key and a stored helper's id come
   * from the name, so a copy named like an earlier, renamed and deleted one would show that name.
   */
  private async placeLikeOriginal({
    copyId,
    original,
  }: {
    copyId: string;
    original: Entry;
  }): Promise<void> {
    await this.entries.update({
      entityId: copyId,
      changes: {
        name: null,
        labelIds: original.labels.map((label) => label.labelId),
        areaId: original.area?.areaId ?? null,
      },
    });
  }

  private async requireEntry(entityId: string): Promise<Entry> {
    const entry = (await this.entries.findAll()).find((item) => item.entityId === entityId);

    if (!entry) {
      throw new NotFoundException(
        apiError({ message: MESSAGE_ID.entryNotFound, details: { params: { entityId } } }),
      );
    }

    return entry;
  }
}
