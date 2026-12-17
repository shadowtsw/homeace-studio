import { BadRequestException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import { isRecord } from "../common/utils/record";
import { isPossibleEntityId } from "../core/entityId";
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
  if (!isRecord(raw)) throw invalid();

  const entries = Object.entries(raw);
  if (entries.length > SCENE_MAX_DEVICES) {
    throw new BadRequestException(
      apiError({
        message: MESSAGE_ID.sceneTooManyDevices,
        details: { params: { max: SCENE_MAX_DEVICES } },
      }),
    );
  }

  return Object.fromEntries(
    entries.map(([entityId, value]) => {
      if (!isPossibleEntityId(entityId) || !isRecord(value) || !isPlainState(value.state)) {
        throw invalid();
      }
      return [entityId, structuredClone(value)];
    }),
  );
}

function invalid(): BadRequestException {
  return new BadRequestException(apiError({ message: MESSAGE_ID.sceneValuesInvalid }));
}
