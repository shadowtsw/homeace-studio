import { BadRequestException, Inject, Injectable, Logger } from "@nestjs/common";

import { hasUnsafeInteger } from "../../common/utils/unsafe-integer";
import { EDITOR_REPOSITORY } from "../../editor/editor.constants";
import { EditorService } from "../../editor/editor.service";
import type { EditorRepository } from "../../editor/repositories/editor.repository";
import { buildCopyPayload } from "../../helpers/helper-payload/stored-helper";
import { HELPER_REPOSITORY, HELPER_TYPES } from "../../helpers/helpers.constants";
import type { HelperRepository } from "../../helpers/repositories/helper.repository";
import type { SceneRepository } from "../../scenes/repositories/scene.repository";
import { SCENE_REPOSITORY } from "../../scenes/scenes.constants";
import { VersionsService } from "../../versions/versions.service";
import { ENTRY_KIND, type Entry } from "../entry.model";

/**
 * What became of the name in the entry's own config: `written`, `same` (it was the name already),
 * `kept` (HA does not let HomeAce change it there: YAML outside automations.yaml / scripts.yaml /
 * scenes.yaml, a number HomeAce could only save rounded) or `none` (the entry keeps no name of its
 * own beside HA's display name: config-entry helpers, scenes of integrations).
 */
export type NameInFile = "written" | "same" | "kept" | "none";

type WriteOptions = {
  entry: Pick<Entry, "entityId" | "kind" | "isIntegrationScene">;
  name: string;
};

/**
 * Renaming writes the name where it stands (Fund 104, owner 21.12.: "beim Umbenennen erwarte ich als
 * User, dass es an allen Stellen angepasst wird"): HA's display name (the registry, by
 * `EntriesService.update`) and the name in the entry's own config, so HA's editor, its list of
 * actions and every copy say the same. `alias` of automations and scripts, `name` of scenes and
 * stored helpers. The entity ID stays.
 */
@Injectable()
export class NameInFileService {
  private readonly logger = new Logger(NameInFileService.name);

  constructor(
    private readonly flows: EditorService,
    @Inject(EDITOR_REPOSITORY) private readonly editor: EditorRepository,
    @Inject(SCENE_REPOSITORY) private readonly scenes: SceneRepository,
    @Inject(HELPER_REPOSITORY) private readonly helpers: HelperRepository,
    private readonly versions: VersionsService,
  ) {}

  /** Writes `name` into the entry's own config; HA reloads the entry like after any save there. */
  async write({ entry, name }: WriteOptions): Promise<NameInFile> {
    if (entry.kind === ENTRY_KIND.automation || entry.kind === ENTRY_KIND.script) {
      return this.writeFlow({ entityId: entry.entityId, name });
    }
    if (entry.kind === ENTRY_KIND.scene) {
      return entry.isIntegrationScene
        ? "none"
        : this.writeScene({ entityId: entry.entityId, name });
    }
    return this.writeHelper({ entityId: entry.entityId, name });
  }

  private async writeFlow({
    entityId,
    name,
  }: {
    entityId: string;
    name: string;
  }): Promise<NameInFile> {
    let found: Awaited<ReturnType<EditorService["requireStoredFlow"]>>;
    try {
      found = await this.flows.requireStoredFlow(entityId);
    } catch (error) {
      // Outside automations.yaml / scripts.yaml: HA keeps the alias of the YAML file
      if (error instanceof BadRequestException) return "kept";
      throw error;
    }
    const { kind, key, stored } = found;
    if (stored.alias === name) return "same";
    // Saved again, a number would come back rounded (the flow is read-only for the same reason)
    if (hasUnsafeInteger(stored)) return "kept";

    await this.editor.saveConfig({ kind, key, config: { ...stored, alias: name } });
    this.logger.log(`Wrote the new name into ${entityId}`);
    // The versions tab shows HomeAce's change, with the version before it (never throws)
    await this.versions.recordSaved({ entityId });
    return "written";
  }

  /** A scene of scenes.yaml; one from a package keeps its name there. */
  private async writeScene({
    entityId,
    name,
  }: {
    entityId: string;
    name: string;
  }): Promise<NameInFile> {
    const id = await this.scenes.findStorageId(entityId);
    const config = id ? await this.scenes.loadConfig(id) : null;
    if (!id || !config) return "kept";
    if (config.name === name) return "same";

    await this.scenes.saveConfig({ id, config: { ...config, name } });
    this.logger.log(`Wrote the new name into ${entityId}`);
    await this.versions.recordSaved({ entityId });
    return "written";
  }

  /** A stored helper (input_*, counter, timer, schedule); config-entry helpers have none. */
  private async writeHelper({
    entityId,
    name,
  }: {
    entityId: string;
    name: string;
  }): Promise<NameInFile> {
    const registration = await this.helpers.findRegistration(entityId);
    const type = HELPER_TYPES.find((helperType) => helperType === registration?.platform);
    if (!registration || !type) return "none";

    const stored = await this.helpers.findStored({ type, helperId: registration.uniqueId });
    // A helper from YAML: HA keeps the name of the file
    if (!stored) return "kept";
    if (stored.name === name) return "same";

    // HA replaces the stored helper: everything else goes along unchanged, as for a copy
    const payload = buildCopyPayload({ stored, name });
    await this.helpers.update({ type, helperId: registration.uniqueId, payload });
    this.logger.log(`Wrote the new name into ${entityId}`);
    return "written";
  }
}
