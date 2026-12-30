import { BadRequestException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import { isRecord } from "../common/utils/record";
import { isPossibleEntityId } from "../core/entityId";
import { HIDDEN_STATE_FIELD } from "../core/helpers/hiddenText";
import { MESSAGE_ID } from "../messages/message-ids";
import type { SceneValue } from "./scene.model";
import { SCENE_MAX_DEVICES } from "./scenes.constants";

/**
 * HA turns `state` into text itself (a boolean from YAML's `on` becomes "on") and refuses what it
 * cannot; null passes on, so a scene HomeAce loaded as it was can be saved as before.
 */
function isPlainState(state: unknown): boolean {
  if (state === undefined || state === null) return true;
  if (typeof state === "number") return Number.isFinite(state);
  return typeof state === "string" || typeof state === "boolean";
}

/** A hidden value stands sealed in the place of `state` (hidden-texts/scene-values.ts), never beside it. */
function hasPlainOrSealedState(value: Record<string, unknown>): boolean {
  if (!(HIDDEN_STATE_FIELD in value)) return isPlainState(value.state);
  return typeof value[HIDDEN_STATE_FIELD] === "string" && !("state" in value);
}

/**
 * What a scene sets, checked and copied before it goes to HA (scenes.yaml or `scene.apply`): at
 * most SCENE_MAX_DEVICES devices, each key an entity ID HA can have, each value an object whose
 * `state`, if any, is a plain value. Attributes stay as they are: HA keeps any, the body limit
 * bounds their size. The result is built fresh, never the request's own object.
 *
 * Scenes HomeAce loads always pass: loading makes a plain state into `{ state }`.
 *
 * @throws BadRequestException `SCENE_TOO_MANY_DEVICES` (params `max`) or `SCENE_VALUES_INVALID`,
 *   which repeats no value from the request.
 * @example checkedSceneEntities({ "light.kitchen": { state: "on", brightness: 120 } })
 */
export function checkedSceneEntities(raw: unknown): Record<string, SceneValue> {
  if (isRecord(raw) && Object.keys(raw).length > SCENE_MAX_DEVICES) {
    throw new BadRequestException(
      apiError({
        message: MESSAGE_ID.sceneTooManyDevices,
        details: { params: { max: SCENE_MAX_DEVICES } },
      }),
    );
  }

  return checkedSceneBase(raw);
}

/**
 * The scene as the editor loaded it from HA (a save's `base`), checked and copied like
 * checkedSceneEntities but without the device limit: a scene from scenes.yaml or HA's editor can
 * have more devices, and saving it smaller must stay possible. It is only compared with what HA
 * has, never written or switched; the body limit bounds its size.
 *
 * @throws BadRequestException `SCENE_VALUES_INVALID`, which repeats no value from the request.
 */
export function checkedSceneBase(raw: unknown): Record<string, SceneValue> {
  if (!isRecord(raw)) throw invalid();

  return Object.fromEntries(
    Object.entries(raw).map(([entityId, value]) => {
      if (!isPossibleEntityId(entityId) || !isRecord(value) || !hasPlainOrSealedState(value)) {
        throw invalid();
      }
      return [entityId, structuredClone(value)];
    }),
  );
}

function invalid(): BadRequestException {
  return new BadRequestException(apiError({ message: MESSAGE_ID.sceneValuesInvalid }));
}
