import { BadRequestException, Inject, Injectable, Logger } from "@nestjs/common";

import { CategoriesService } from "../categories/categories.service";
import { apiError } from "../common/api/api-response";
import { refuseIfChangedInHa } from "../common/api/save-guard";
import { logError } from "../common/utils/log-text";
import { isRecord } from "../common/utils/record";
import type { HaState } from "../ha/ha.types";
import { hiddenInRecordsOf, isHiddenNow, type HiddenInRecords } from "../hidden-texts/hidden-text";
import {
  openedSceneEntities,
  refuseOpenValues,
  sealIn,
  shownSceneValue,
} from "../hidden-texts/scene-values";
import { sealValue } from "../hidden-texts/sealed-value";
import { MESSAGE_ID } from "../messages/message-ids";
import { removeExtras } from "../entries/entry-extras";
import { OVERLAY_REPOSITORY } from "../overlay/overlay.constants";
import type { OverlayRepository } from "../overlay/repositories/overlay.repository";
import type { VersionUser } from "../versions/versions.model";
import { VersionsService } from "../versions/versions.service";
import { checkedSceneBase, checkedSceneEntities } from "./scene-entities";
import { SCENE_REPOSITORY } from "./scenes.constants";
import type { SceneDevice, SceneDeviceNow, SceneValue, SceneView } from "./scene.model";
import type { SceneRepository } from "./repositories/scene.repository";
import { valueOf } from "./trials/device-records";

const DOMAIN_SEPARATOR = ".";
/** Shown when HA's temperature unit cannot be read; HA's own default. */
const FALLBACK_TEMPERATURE_UNIT = "°C";
/** HA's metadata for a device added to a scene on its own, not with its whole device. */
const ENTITY_ONLY = { entity_only: true };

export type SaveOptions = {
  entityId: string;
  entities: Record<string, SceneValue>;
  /**
   * What the scene set in HA when the edits started. When HA's differs, someone else changed the
   * scene meanwhile and the save is refused. Without it the save overwrites, as before 0.17.0.
   */
  base?: Record<string, SceneValue>;
  /** Who saved, for the version list; missing outside HA's ingress. */
  user?: VersionUser;
};

/**
 * Scenes edited without switching anything: the values go straight into scenes.yaml through HA's
 * config API (HA's own editor "photographs" the devices instead, so it switches them).
 * Showing a scene on the devices on purpose: trials/scene-trials.service.ts.
 */
@Injectable()
export class ScenesService {
  private readonly logger = new Logger(ScenesService.name);

  constructor(
    @Inject(SCENE_REPOSITORY) private readonly scenes: SceneRepository,
    private readonly versions: VersionsService,
    private readonly categories: CategoriesService,
    @Inject(OVERLAY_REPOSITORY) private readonly overlay: OverlayRepository,
  ) {}

  /**
   * Deletes a scene from scenes.yaml like an automation or script: its last config goes into the
   * trash first (30 days, with its versions), then its own extras and its folder if that became empty.
   *
   * @throws BadRequestException `SCENE_NOT_EDITABLE` for scenes outside scenes.yaml (from packages
   *   or integrations; those are removed where they come from).
   */
  async delete(entityId: string): Promise<void> {
    const found = await this.findConfig(entityId);
    if (!found) throw notEditable(entityId);

    const categoryId = await this.scenes.loadCategoryId(entityId);
    // Keeps the last config first, so the trash can bring the scene back; without it nothing is deleted
    const versionRef = await this.versions.prepareDelete(entityId);
    await this.scenes.deleteConfig(found.id);
    await this.versions.markDeleted({ ref: versionRef, where: "homeace" });
    await this.overlay.update((overlay) => removeExtras({ overlay, entityId }));
    if (categoryId) await this.categories.cleanUp({ scope: "scene", categoryId });

    this.logger.log(`Deleted scene ${entityId}`);
  }

  /** The scene's devices with what the scene sets and what they do right now. */
  async get(entityId: string): Promise<SceneView> {
    const [config, states, temperatureUnit] = await Promise.all([
      this.findConfig(entityId),
      this.scenes.loadStates(),
      this.temperatureUnit(),
    ]);
    const now = homeNow(states);

    if (config) {
      const entities = entitiesOf(config.config);
      return {
        entityId,
        isEditable: true,
        devices: Object.entries(entities).map(([id, values]) =>
          device({ entityId: id, values, now }),
        ),
        temperatureUnit,
      };
    }

    // Not in scenes.yaml (e.g. from a package): shown with its members, read-only.
    const members = now.stateOf.get(entityId)?.attributes.entity_id;
    const ids = Array.isArray(members) ? members.filter((id) => typeof id === "string") : [];
    return {
      entityId,
      isEditable: false,
      devices: ids.map((id) => device({ entityId: id, values: null, now })),
      temperatureUnit,
    };
  }

  /** HA's temperature unit; read with every scene, so a change in HA's settings shows at once. */
  private async temperatureUnit(): Promise<string> {
    try {
      return await this.scenes.loadTemperatureUnit();
    } catch (error) {
      this.logger.warn(
        `Temperature unit not read, showing ${FALLBACK_TEMPERATURE_UNIT}: ${logError(error)}`,
      );
      return FALLBACK_TEMPERATURE_UNIT;
    }
  }

  /** One device as it would join a scene: its current state as the starting values. */
  async candidate(deviceId: string): Promise<SceneDevice> {
    const states = await this.scenes.loadStates();
    const now = homeNow(states);
    const state = now.stateOf.get(deviceId);

    return device({ entityId: deviceId, values: state ? valueOf(state) : null, now });
  }

  /**
   * Saves what the scene sets. Name, icon and anything else in its config stay. Devices that stay
   * keep their metadata, devices that left the scene lose it, new ones are added as single
   * entities (like HA does it).
   *
   * HA's own editor writes metadata only for single entities and shows the others under their
   * device; giving those `entity_only` too would move them out of their device there for good.
   *
   * @throws BadRequestException `SCENE_NOT_EDITABLE` for scenes outside scenes.yaml;
   *   `SCENE_TOO_MANY_DEVICES` or `SCENE_VALUES_INVALID` (checkedSceneEntities),
   *   `SCENE_HIDDEN_VALUE_LOST` (openedValues) or `SCENE_HIDDEN_VALUE_OPEN` (refuseOpenValues),
   *   nothing written.
   * @throws ConflictException `FLOW_CHANGED_IN_HA` when HA's devices and values are no longer
   *   `base`; nothing is written. Name and icon do not count: a save keeps HA's.
   */
  async save(options: SaveOptions): Promise<SceneView> {
    const { entityId, user } = options;
    const sent = checkedSceneEntities(options.entities);
    // HA's scene as loaded: it may be bigger, saving it smaller stays possible
    const loaded = options.base === undefined ? undefined : checkedSceneBase(options.base);
    const found = await this.findConfig(entityId);
    if (!found) throw notEditable(entityId);
    const before = entitiesOf(found.config);
    const { entities, base } = openedValues({ sent, loaded, before });
    // Someone else changed the scene since the editor loaded it (HA's editor, another tab)
    refuseIfChangedInHa({ entityId, base, current: before, sent: entities });
    await refuseOpenValues({ sent, kept: before, loadStates: () => this.scenes.loadStates() });

    const metadata = (found.config.metadata ?? {}) as Record<string, unknown>;
    const nextMetadata = Object.fromEntries(
      Object.keys(entities).flatMap((id) => {
        const kept = metadata[id] ?? (id in before ? undefined : ENTITY_ONLY);
        return kept === undefined ? [] : [[id, kept]];
      }),
    );

    await this.scenes.saveConfig({
      id: found.id,
      config: {
        ...found.config,
        entities,
        metadata: nextMetadata,
      },
    });
    this.logger.log(`Saved scene ${entityId}`);
    // Never throws: a missing version must not turn a successful save into an error.
    await this.versions.recordSaved({ entityId, user });

    return this.get(entityId);
  }

  /**
   * The scene's config from scenes.yaml, e.g. to copy it.
   *
   * @throws BadRequestException `SCENE_NOT_EDITABLE` for scenes outside scenes.yaml.
   */
  async requireConfig(entityId: string): Promise<Record<string, unknown>> {
    const found = await this.findConfig(entityId);
    if (!found) throw notEditable(entityId);

    return found.config;
  }

  private async findConfig(
    entityId: string,
  ): Promise<{ id: string; config: Record<string, unknown> } | null> {
    const id = await this.scenes.findStorageId(entityId);
    if (!id) return null;

    const config = await this.scenes.loadConfig(id);
    return config ? { id, config } : null;
  }
}

/** scenes.yaml allows a plain state ("on") or an object with state and attributes. */
function entitiesOf(config: Record<string, unknown>): Record<string, SceneValue> {
  const raw = config.entities;
  if (!isRecord(raw)) return {};

  return Object.fromEntries(
    Object.entries(raw).map(([id, value]) => [id, isRecord(value) ? value : { state: value }]),
  );
}

/**
 * What the browser sent, with the hidden values opened. HomeAce restarted since the scene loaded: its
 * old seals open no more. A device still with the seal it was loaded with was not changed here, so
 * what HA has for it counts and stays as it is.
 *
 * @throws BadRequestException `SCENE_HIDDEN_VALUE_LOST` for one that was changed here.
 */
function openedValues({
  sent,
  loaded,
  before,
}: {
  sent: Record<string, SceneValue>;
  loaded: Record<string, SceneValue> | undefined;
  before: Record<string, SceneValue>;
}): { entities: Record<string, SceneValue>; base: Record<string, SceneValue> | undefined } {
  const isUnchanged = (id: string): boolean => sealIn(sent[id]) === sealIn(loaded?.[id]);
  const entities = openedSceneEntities({
    entities: sent,
    instead: (id) => (isUnchanged(id) ? before[id] : undefined),
  });
  if (!loaded) return { entities, base: undefined };

  // Gone from HA's scene meanwhile: an empty value differs from HA's scene, the save is refused
  const base = openedSceneEntities({ entities: loaded, instead: (id) => before[id] ?? {} });
  return { entities, base };
}

/** HA's states by entity, and which values stay hidden by them. */
type HomeNow = HiddenInRecords & { stateOf: Map<string, HaState> };

function homeNow(states: HaState[]): HomeNow {
  const stateOf = new Map(states.map((state) => [state.entity_id, state]));

  return { stateOf, ...hiddenInRecordsOf(states) };
}

/** What a device does right now; a hidden state sealed, so it can still be taken into the scene. */
function shownNow({ entity_id: entityId, state, attributes }: HaState): SceneDeviceNow {
  if (!isHiddenNow({ entityId, now: { state, attributes } })) return { state, attributes };

  // No empty `state` beside it: an older page would take that over as the value
  return { attributes, hiddenState: sealValue({ entityId, value: state }) };
}

function device({
  entityId,
  values,
  now,
}: {
  entityId: string;
  values: SceneValue | null;
  now: HomeNow;
}): SceneDevice {
  const state = now.stateOf.get(entityId);
  const name = state?.attributes.friendly_name;
  const shown = values && shownSceneValue({ entityId, value: values, hides: now.hides });

  return {
    entityId,
    name: typeof name === "string" && name ? name : entityId,
    domain: entityId.split(DOMAIN_SEPARATOR)[0] ?? "",
    values: shown,
    current: state ? shownNow(state) : null,
    ...(shown !== values && now.isGone(entityId) && { isHelperGone: true }),
  };
}

function notEditable(entityId: string): BadRequestException {
  return new BadRequestException(
    apiError({ message: MESSAGE_ID.sceneNotEditable, details: { params: { entityId } } }),
  );
}
