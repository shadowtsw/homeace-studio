import { isRecord } from "../common/utils/record";
import { MAX_ERROR_LENGTH, MAX_RESULT_LENGTH, MAX_WATCHED } from "./templates.constants";
import type { RenderAnswer } from "./templates.repository";

/** An entity ID as HA writes it; anything else in HA's listeners is left out. */
const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const TAB = 9;
const LINE_FEED = 10;
const CARRIAGE_RETURN = 13;
const SPACE = 32;
const DELETE = 127;
const HIGH_SURROGATE_FIRST = 0xd800;
const HIGH_SURROGATE_LAST = 0xdbff;

/** Characters that never belong into a line of text on the page (tab and line breaks may stay). */
const isControl = (character: string): boolean => {
  const code = character.charCodeAt(0);
  if (code === TAB || code === LINE_FEED || code === CARRIAGE_RETURN) return false;
  return code < SPACE || code === DELETE;
};

/** HA's text, one or two lines, without control characters and cut to a sane length. */
export function plainError(value: unknown): string {
  const text = typeof value === "string" ? value : "";
  const clean = [...text]
    .filter((character) => !isControl(character))
    .join("")
    .trim();
  return clean.length > MAX_ERROR_LENGTH ? `${clean.slice(0, MAX_ERROR_LENGTH - 1)}…` : clean;
}

/** The text cut to the limit, never in the middle of a character pair. */
function cutText(text: string): string {
  const cut = text.slice(0, MAX_RESULT_LENGTH);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= HIGH_SURROGATE_FIRST && last <= HIGH_SURROGATE_LAST ? cut.slice(0, -1) : cut;
}

/**
 * HA's result, at most {@link MAX_RESULT_LENGTH} characters: a longer text is cut, a longer list or
 * object becomes its JSON text, cut. Numbers, true/false and null pass as they are.
 *
 * @example limitResult("x".repeat(5000)) // { result: "xx…" (2,000), isCut: true }
 */
export function limitResult(value: unknown): { result: unknown; isCut: boolean } {
  if (typeof value === "string") {
    return value.length > MAX_RESULT_LENGTH
      ? { result: cutText(value), isCut: true }
      : { result: value, isCut: false };
  }
  if (value === null || typeof value !== "object") return { result: value ?? null, isCut: false };

  const json = JSON.stringify(value);
  return json.length > MAX_RESULT_LENGTH
    ? { result: cutText(json), isCut: true }
    : { result: value, isCut: false };
}

/**
 * HA's first event of `render_template` (`{ result, listeners }`, or `{ error, level }` with
 * `report_errors`). Only fields HomeAce knows are taken, each checked; the rest is dropped.
 *
 * @example renderAnswerOf({ result: 21.5, listeners: { entities: ["sensor.x"], all: false } })
 *   // { result: 21.5, isCut: false, entities: ["sensor.x"], watchesAll: false }
 */
export function renderAnswerOf(event: unknown): RenderAnswer {
  if (!isRecord(event)) return { error: "" };

  if ("error" in event) {
    const message = plainError(event.error);
    if (event.level === "WARNING")
      return { result: null, isCut: false, entities: [], watchesAll: false, warning: message };
    return { error: message };
  }

  const listeners = isRecord(event.listeners) ? event.listeners : {};
  const entities = Array.isArray(listeners.entities)
    ? listeners.entities
        .filter((id): id is string => typeof id === "string" && ENTITY_ID.test(id))
        .slice(0, MAX_WATCHED)
    : [];

  return {
    ...limitResult("result" in event ? event.result : null),
    entities,
    watchesAll: listeners.all === true,
  };
}
