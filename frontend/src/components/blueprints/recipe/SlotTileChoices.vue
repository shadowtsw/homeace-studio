<template>
  <!-- The place's choices at its tile ("Ausführen" …); nothing of the flow needs to be shown -->
  <ChipEditorPopover
    v-if="openEdit"
    :key="openEdit.key"
    :edit="openEdit.edit"
    :anchor="openEdit.anchor"
    :is-technical-details-visible="false"
    :used-ids="[]"
    :area-id="null"
    @apply="(value, path) => apply({ value, path })"
    @close="close"
  />
</template>

<script setup lang="ts">
import { inject, nextTick, onBeforeUnmount, ref } from "vue";

import ChipEditorPopover from "@/components/flow/ChipEditorPopover.vue";
import { SLOT_STEPS } from "@/composables/blueprints/recipeMarks";
import { useLaneFlow } from "@/composables/blueprints/useLaneFlow";
import { useEntityChoices } from "@/composables/dragDrop/useEntityChoices";
import { useFlowPopover } from "@/composables/flow/useFlowPopover";
import { useBlueprintFillStore } from "@/stores/blueprintFillStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { flashElement } from "@/utils/flash";
import { dropKey } from "@/utils/flow/dropTargets";

/**
 * The tile of a place for own steps as the end of its place (0.17.0, Fund 36, owner 17.12.: „das nervt
 * wenn man vieles nacheinander befüllen will und es scrollt ständig weg“). A row let go on the
 * tile goes to the end of the place's own steps the way its lane does it (the same choices, the
 * same change of the place's value, `useEntityChoices`), but here: the menu opens at the tile and
 * the tile flashes with its new count. The flow stays as it is, folded or not, and nothing
 * scrolls; the lane, where it is shown, takes the new step from the value. A click on a row of the
 * place's list comes here too while the flow is folded and has no lane (Fund 37, `slotEnds`).
 */
const props = defineProps<{
  slotKey: string;
  /** The tile itself: the menu opens there, and it flashes once the step is in. */
  tile: HTMLElement | null;
}>();

const { catalog, displayFlow, add, blockId, setSteps } = useLaneFlow({
  slotKey: () => props.slotKey,
  slots: inject(SLOT_STEPS, null),
});
const { openEdit, openMenu, closeAndEmit, close, apply } = useFlowPopover({
  catalog,
  isTechnicalDetailsVisible: ref(false),
  // Only ever a step at the end: no other step moves, so no kept fold of the lane has to follow
  onChange: setSteps,
});

const choices = useEntityChoices({
  flow: displayFlow,
  catalog,
  openMenu,
  emitChange: closeAndEmit,
  isLane: true,
  blockId,
  showNew: () => void nextTick(() => flashElement(props.tile)),
});

const lookups = useLookupsStore();
const forgetEnd = useBlueprintFillStore().registerTileEnd(props.slotKey, (entityId) => {
  const entity = lookups.entities.find((item) => item.entityId === entityId);
  if (!entity || !add.value || !props.tile) return;
  choices.appendTo({ entity, listKey: dropKey(add.value), anchor: props.tile });
});
onBeforeUnmount(forgetEnd);
</script>
