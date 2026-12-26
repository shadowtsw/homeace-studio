// Copied from core/scenes/limits.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * The most devices HomeAce Studio saves or shows in one scene. HA's own limit is far higher; a
 * scene with more devices than this is no scene anymore, and its preview would flood HA. Bigger
 * scenes (from scenes.yaml or HA's editor) still open here; they are saved in Home Assistant, or
 * here once they are this small again. The backend refuses more, the editor says it before.
 */
export const SCENE_MAX_DEVICES = 200;
