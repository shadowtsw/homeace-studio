import { BadRequestException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import { HIDDEN_STATE_FIELD } from "../core/helpers/hiddenText";
import { MESSAGE_ID } from "../messages/message-ids";
import type { SceneValue } from "../scenes/scene.model";
import { isNoValue, type HidesRecord } from "./hidden-text";
import { openSeal, sealValue } from "./sealed-value";

/**
 * Scenes keep the value of a password helper, HA needs it to set it. The browser gets it sealed in
 * the place of `state` and sends it back like that; opened again only here, before HA.
 */

type SceneEntities = Record<string, SceneValue>;

const STATE_FIELD = "state";

/** The seal in the place of a value's state, or undefined for a value that is not hidden. */
export function sealIn(value: SceneValue | undefined): unknown {
  return value?.[HIDDEN_STATE_FIELD];
}

/** The same value with one key called differently and its content replaced; the order stays. */
function withKey({
  value,
  key,
  as,
  content,
}: {
  value: SceneValue;
  key: string;
  as: string;
  content: unknown;
}): SceneValue {
  return Object.fromEntries(
    Object.entries(value).map((entry) => (entry[0] === key ? [as, content] : entry)),
  );
}

/** One device's value of a scene as the browser gets it. */
export function shownSceneValue({
  entityId,
  value,
  hides,
}: {
  entityId: string;
  value: SceneValue;
  hides: HidesRecord;
}): SceneValue {
  const { state } = value;
  if (state === undefined || state === null || isNoValue(state)) return value;
  if (!hides({ entityId, recorded: value })) return value;

  const seal = sealValue({ entityId, value: state });
  return withKey({ value, key: STATE_FIELD, as: HIDDEN_STATE_FIELD, content: seal });
}

export type OpenedSceneEntitiesOptions = {
  /** Checked values from the browser (`checkedSceneEntities`). */
  entities: SceneEntities;
  /** What counts for a seal from before a restart; without it (or when it knows none) it is refused. */
  instead?: (entityId: string) => SceneValue | undefined;
};

/**
 * The scene's values with the hidden ones opened, as HA gets them.
 *
 * @throws BadRequestException `SCENE_HIDDEN_VALUE_LOST` for a seal this process did not make.
 */
export function openedSceneEntities({
  entities,
  instead,
}: OpenedSceneEntitiesOptions): SceneEntities {
  return Object.fromEntries(
    Object.entries(entities).map(([entityId, value]) => {
      const seal = sealIn(value);
      if (typeof seal !== "string") return [entityId, value];

      const opened = openSeal({ entityId, seal });
      if (opened) {
        const content = opened.value;
        return [entityId, withKey({ value, key: HIDDEN_STATE_FIELD, as: STATE_FIELD, content })];
      }
      const other = instead?.(entityId);
      if (!other) throw hiddenValueLost(entityId);
      return [entityId, other];
    }),
  );
}

function hiddenValueLost(entityId: string): BadRequestException {
  return new BadRequestException(
    apiError({ message: MESSAGE_ID.sceneHiddenValueLost, details: { params: { entityId } } }),
  );
}
