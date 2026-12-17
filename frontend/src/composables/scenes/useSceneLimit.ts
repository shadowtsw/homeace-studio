import { computed, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { SCENE_MAX_DEVICES } from "@/core/scenes/limits";

/**
 * The most devices HomeAce Studio saves in one scene (the backend refuses more), said before the
 * click: at the limit "+ Gerät hinzufügen" and dropping a new device say why not; a scene opened
 * with more (scenes.yaml, HA's editor) cannot be saved, auto-saved or previewed here as it is, and
 * the save line says so as soon as it opens, with the ways out.
 */
export function useSceneLimit(deviceIds: Ref<string[]>) {
  const { t } = useI18n();
  const count = computed(() => deviceIds.value.length);
  const reason = computed(() => t("scene.limit.reason", { max: SCENE_MAX_DEVICES }));

  /** More devices than HomeAce saves: no save, no automatic save, no preview of the whole scene. */
  const isTooBig = computed(() => count.value > SCENE_MAX_DEVICES);

  return {
    isTooBig,
    /** Why no further device can join, or null. */
    addBlocked: computed(() => (count.value >= SCENE_MAX_DEVICES ? reason.value : null)),
    /** Why the scene cannot be saved or previewed as it is, or null. */
    tooBig: computed(() => (isTooBig.value ? reason.value : null)),
    /** The save line's note while too big: how many devices, and the ways out. */
    note: computed(() =>
      isTooBig.value ? t("scene.limit.note", { count: count.value, max: SCENE_MAX_DEVICES }) : null,
    ),
  };
}
