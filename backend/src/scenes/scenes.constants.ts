export const SCENE_REPOSITORY = Symbol("SCENE_REPOSITORY");
/** The time in ms that becomes the id of a new scene (like HA's editor); replaceable in tests. */
export const SCENE_CLOCK = Symbol("SCENE_CLOCK");

/** Shared with the editor, which says the limit before the click (core/scenes/limits.ts). */
export { SCENE_MAX_DEVICES } from "../core/scenes/limits";
