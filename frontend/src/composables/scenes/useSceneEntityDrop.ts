import { computed, nextTick, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { flashElement } from "@/utils/flash";
import { sceneMisfit } from "@/utils/flow/entityBlocks";

import type { DropSign } from "../dragDrop/useFlowEntityDrop";
import { usePlainEntityDrag } from "../dragDrop/usePlainEntityDrag";
import { useSignZone } from "../dragDrop/useSignZone";

type SceneEntityDropOptions = {
  isEditable: Ref<boolean>;
  /** The devices in the scene now. */
  deviceIds: Ref<string[]>;
  /** Adds a device with its current state, like "+ Gerät hinzufügen" (switches nothing). */
  add: (entityId: string) => Promise<void>;
};

/**
 * Dropping a plain entity from the list onto a scene's devices: it joins with its current state,
 * like "+ Gerät hinzufügen". One already in the scene lights up instead of a second row; sensors
 * and measured values say why they cannot.
 */
export function useSceneEntityDrop({ isEditable, deviceIds, add }: SceneEntityDropOptions) {
  const { t } = useI18n();
  const drag = usePlainEntityDrag();

  /** While an entity is dragged: what a drop does here, or why it cannot. */
  const sign = computed((): DropSign | null => {
    const entity = drag.dragged.value;
    if (!entity || !isEditable.value) return null;

    const misfit = sceneMisfit(entity);
    if (misfit) return { text: t(`flow.drop.why.${misfit}`), isOk: false };

    const isAlreadyIn = deviceIds.value.includes(entity.entityId);
    return { text: isAlreadyIn ? t("scene.drop.already") : t("scene.drop.add"), isOk: true };
  });

  async function drop(): Promise<void> {
    const entity = drag.dragged.value;
    drag.markDrop();
    if (!entity) return;

    // A new device joins; one already there is shown instead
    if (!deviceIds.value.includes(entity.entityId)) await add(entity.entityId);
    await nextTick();
    const row = document.querySelector<HTMLElement>(
      `[data-scene-device="${CSS.escape(entity.entityId)}"]`,
    );
    row?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    flashElement(row);
  }

  const { isDropOver, isPointerOver, zone } = useSignZone({ sign, drop });

  return { sign, isDropOver, isPointerOver, zone };
}
