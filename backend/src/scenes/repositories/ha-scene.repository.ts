import { Injectable } from "@nestjs/common";

import { HaCommandError } from "../../ha/ha-command.error";
import { HaConnectionService } from "../../ha/ha-connection.service";
import { HaRestService } from "../../ha/ha-rest.service";
import { HA_COMMAND, HA_ERROR_CODE, HA_REST_PATH } from "../../ha/ha.constants";
import type { HaEntityRegistryEntry, HaServiceAnswer, HaState } from "../../ha/ha.types";
import type { SceneValue } from "../scene.model";
import type { SceneRepository, SaveConfigOptions } from "./scene.repository";

const SCENE_DOMAIN = "scene";
const APPLY_SERVICE = "apply";
/** HA's own default when its config names no temperature unit. */
const DEFAULT_TEMPERATURE_UNIT = "°C";

/** The part of HA's `get_config` answer used here. */
type HaCoreConfig = { unit_system?: { temperature?: string } };

@Injectable()
export class HaSceneRepository implements SceneRepository {
  constructor(
    private readonly ha: HaConnectionService,
    private readonly rest: HaRestService,
  ) {}

  async findStorageId(entityId: string): Promise<string | null> {
    try {
      const entry = await this.ha.call<HaEntityRegistryEntry>({
        type: HA_COMMAND.entityRegistryGet,
        payload: {
          entity_id: entityId,
        },
      });
      return entry.unique_id || null;
    } catch (error) {
      if (error instanceof HaCommandError && error.code === HA_ERROR_CODE.notFound) return null;
      throw error;
    }
  }

  async findEntityId(id: string): Promise<string | null> {
    const entries = await this.ha.call<HaEntityRegistryEntry[]>({
      type: HA_COMMAND.entityRegistryList,
    });
    const prefix = SCENE_DOMAIN + ".";
    // Scenes from scenes.yaml: the id there is the unique_id
    const match = entries.find(
      (entry) => entry.entity_id.startsWith(prefix) && entry.unique_id === id,
    );

    return match?.entity_id ?? null;
  }

  loadConfig(id: string): Promise<Record<string, unknown> | null> {
    return this.rest.get<Record<string, unknown>>(this.path(id));
  }

  async saveConfig({ id, config }: SaveConfigOptions): Promise<void> {
    await this.rest.post({ path: this.path(id), body: config });
  }

  async deleteConfig(id: string): Promise<void> {
    await this.rest.delete(this.path(id));
  }

  async loadCategoryId(entityId: string): Promise<string | null> {
    try {
      const entry = await this.ha.call<HaEntityRegistryEntry>({
        type: HA_COMMAND.entityRegistryGet,
        payload: { entity_id: entityId },
      });
      return entry.categories[SCENE_DOMAIN] ?? null;
    } catch {
      return null;
    }
  }

  loadStates(): Promise<HaState[]> {
    return this.ha.call<HaState[]>({ type: HA_COMMAND.getStates });
  }

  async loadTemperatureUnit(): Promise<string> {
    const config = await this.ha.call<HaCoreConfig>({ type: HA_COMMAND.getConfig });

    return config.unit_system?.temperature || DEFAULT_TEMPERATURE_UNIT;
  }

  async apply(entities: Record<string, SceneValue>): Promise<string | null> {
    const answer = await this.ha.call<HaServiceAnswer | null>({
      type: HA_COMMAND.callService,
      payload: {
        domain: SCENE_DOMAIN,
        service: APPLY_SERVICE,
        service_data: { entities },
      },
    });

    return answer?.context?.id ?? null;
  }

  private path(id: string): string {
    return HA_REST_PATH.sceneConfig + encodeURIComponent(id);
  }
}
