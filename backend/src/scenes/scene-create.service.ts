import { Inject, Injectable, Logger } from "@nestjs/common";

import { CATEGORY_SCOPE } from "../categories/categories.constants";
import { CategoriesService } from "../categories/categories.service";
import { ENTITY_LOOKUP_WAIT } from "../common/utils/wait";
import { FLOW_LOOKUP_ATTEMPTS, FLOW_LOOKUP_DELAY_MS } from "../editor/editor.constants";
import { toFlowError } from "../editor/flow-errors";
import { scriptKeyFor } from "../editor/flow-key";
import type { CreateSceneDto } from "./dto/create-scene.dto";
import type { SceneRepository } from "./repositories/scene.repository";
import { SCENE_CLOCK, SCENE_REPOSITORY } from "./scenes.constants";

const SCENE_PREFIX = "scene.";

/** What a copy takes from the original besides id and name: the keys HA's scenes.yaml knows. */
const COPIED_SCENE_KEYS = ["icon", "entities", "metadata"] as const;

/**
 * A fresh scene config: an empty one, or a copy that takes only the known keys of the original
 * (never other keys of it) with the new id and name.
 */
function configToCreate({
  id,
  name,
  copyOf,
}: {
  id: string;
  name: string;
  copyOf: Record<string, unknown> | undefined;
}): Record<string, unknown> {
  const fresh: Record<string, unknown> = { id, name, entities: {} };
  if (!copyOf) return fresh;

  for (const key of COPIED_SCENE_KEYS) {
    if (copyOf[key] !== undefined) fresh[key] = structuredClone(copyOf[key]);
  }

  return fresh;
}

/** Creates scenes in scenes.yaml: empty ones the scene editor fills, or copies of a scene. */
@Injectable()
export class SceneCreateService {
  private readonly logger = new Logger(SceneCreateService.name);

  constructor(
    @Inject(SCENE_REPOSITORY) private readonly scenes: SceneRepository,
    private readonly categories: CategoriesService,
    @Inject(ENTITY_LOOKUP_WAIT) private readonly pause: (milliseconds: number) => Promise<void>,
    @Inject(SCENE_CLOCK) private readonly now: () => number,
  ) {}

  /**
   * Creates a scene without devices, so activating it switches nothing, then sorts it into the
   * folder. Like HA's own editor, the id is the current time in milliseconds. With `copyOf` the new
   * scene sets the same devices as that scene's config (duplicating); nothing is switched either.
   *
   * @returns The entity ID HA gave the new scene.
   * @throws BadRequestException `FLOW_INVALID` when HA rejects the config.
   */
  async create(
    dto: CreateSceneDto,
    copyOf?: Record<string, unknown>,
  ): Promise<{ entityId: string }> {
    const name = dto.name.trim();
    const id = String(this.now());

    // Write the scene; HA reloads its scenes on its own
    await this.scenes
      .saveConfig({ id, config: configToCreate({ id, name, copyOf }) })
      .catch((error: unknown) => {
        throw toFlowError(error);
      });

    // Wait for HA to register it, then sort it into its folder
    const entityId = await this.waitForEntityId(id);

    if (!entityId) {
      // The scene exists; only the folder could not be set. HA names it after a slug of the name.
      this.logger.warn(`Entity of new scene "${id}" not found; category not set`);
      return { entityId: SCENE_PREFIX + scriptKeyFor(name) };
    }

    if (dto.categoryPath) {
      await this.categories.assign({
        entityId,
        scope: CATEGORY_SCOPE.scene,
        currentCategoryId: null,
        targetPath: dto.categoryPath,
      });
    }

    this.logger.log(`Created ${entityId}`);

    return { entityId };
  }

  private async waitForEntityId(id: string): Promise<string | null> {
    for (let attempt = 0; attempt < FLOW_LOOKUP_ATTEMPTS; attempt++) {
      const entityId = await this.scenes.findEntityId(id);
      if (entityId) return entityId;

      await this.pause(FLOW_LOOKUP_DELAY_MS);
    }

    return null;
  }
}
