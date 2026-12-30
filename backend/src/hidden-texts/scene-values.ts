import { BadRequestException } from "@nestjs/common";

import { apiError } from "../common/api/api-response";
import { HIDDEN_STATE_FIELD, HIDDEN_TEXT_DOMAIN } from "../core/helpers/hiddenText";
import type { HaState } from "../ha/ha.types";
import { MESSAGE_ID } from "../messages/message-ids";
import type { SceneValue } from "../scenes/scene.model";
import { hidesRecordOf, isNoValue, type HidesRecord } from "./hidden-text";
import { openSeal, sealValue } from "./sealed-value";

/**
 * Scenes keep the value of a password helper, HA needs it to set it. The browser gets it sealed in
 * the place of `state` and sends it back like that; opened again only here, before HA.
 */

type SceneEntities = Record<string, SceneValue>;

const STATE_FIELD = "state";
const TEXT_HELPER_PREFIX = `${HIDDEN_TEXT_DOMAIN}.`;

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

/** A value with its seal opened; as it came without one, null for a seal this process did not make. */
function openedValue({
  entityId,
  value,
}: {
  entityId: string;
  value: SceneValue;
}): SceneValue | null {
  const seal = sealIn(value);
  if (typeof seal !== "string") return value;

  const opened = openSeal({ entityId, seal });
  return (
    opened && withKey({ value, key: HIDDEN_STATE_FIELD, as: STATE_FIELD, content: opened.value })
  );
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
      const opened = openedValue({ entityId, value }) ?? instead?.(entityId);
      if (!opened) throw hiddenValueLost(entityId);
      return [entityId, opened];
    }),
  );
}

/**
 * For a preview, which writes nothing into the scene: a device whose seal does not open any more is
 * left out instead of refusing the others.
 */
export function readableSceneEntities(entities: SceneEntities): {
  entities: SceneEntities;
  leftOut: string[];
} {
  const opened = Object.entries(entities).map(
    ([entityId, value]) => [entityId, openedValue({ entityId, value })] as const,
  );

  return {
    entities: Object.fromEntries(opened.flatMap(([id, value]) => (value ? [[id, value]] : []))),
    leftOut: opened.flatMap(([id, value]) => (value ? [] : [id])),
  };
}

export type RefuseOpenValuesOptions = {
  /** Checked values from the browser, before their seals are opened. */
  sent: SceneEntities;
  /** What the scene sets in HA; left out where every open value is refused (a preview). */
  kept?: SceneEntities;
  loadStates: () => Promise<HaState[]>;
};

/**
 * What goes out sealed does not come in open: a page from before the update knows no seal and sends
 * an empty value, or none, for "take over the current state"; HA would empty the helper with it. Only
 * what the scene in HA has anyway passes, that page sends it back unchanged. HA's states are read
 * only when a text helper comes with another open value.
 *
 * @throws BadRequestException `SCENE_HIDDEN_VALUE_OPEN`; nothing may be written or switched then.
 */
export async function refuseOpenValues({
  sent,
  kept = {},
  loadStates,
}: RefuseOpenValuesOptions): Promise<void> {
  const isOpenText = ([entityId, value]: [string, SceneValue]): boolean =>
    entityId.startsWith(TEXT_HELPER_PREFIX) &&
    sealIn(value) === undefined &&
    !isNoValue(value.state) &&
    !(entityId in kept && kept[entityId]?.state === value.state);
  const open = Object.entries(sent).filter(isOpenText);
  if (open.length === 0) return;

  const hides = hidesRecordOf(await loadStates());
  const refused = open.find(([entityId, value]) => hides({ entityId, recorded: value }));
  if (refused) throw hiddenValueOpen(refused[0]);
}

function hiddenValueOpen(entityId: string): BadRequestException {
  return new BadRequestException(
    apiError({ message: MESSAGE_ID.sceneHiddenValueOpen, details: { params: { entityId } } }),
  );
}

function hiddenValueLost(entityId: string): BadRequestException {
  return new BadRequestException(
    apiError({ message: MESSAGE_ID.sceneHiddenValueLost, details: { params: { entityId } } }),
  );
}
