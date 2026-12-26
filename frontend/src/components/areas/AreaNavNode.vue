<template>
  <li
    v-drop-zone="zone"
    class="area-node"
    :class="{
      'area-node--active': isActive,
      'area-node--empty': count === 0,
      'area-node--drop': isDropOver,
      'area-node--actions': hasActions,
    }"
    :data-ctx="contextKey({ kind: CONTEXT_KIND.area, id: areaId ?? '' })"
    :data-area-id="areaId ?? ''"
  >
    <button type="button" class="area-node__main" @click="emit('select')">
      <AppIcon :icon="icon" :fallback="iconClass" />
      <InlineNameInput
        v-if="isRenaming"
        :value="name"
        :label="t('areas.edit', { name })"
        @save="
          (next) => {
            isRenaming = false;
            emit('renameInline', next);
          }
        "
        @cancel="isRenaming = false"
      />
      <span v-else class="area-node__name" @dblclick.stop="hasActions && (isRenaming = true)">{{
        name
      }}</span>
      <!-- Rows on their way here (0.17.1, Fund 48): a spinner and how many are through, as folders -->
      <MoveProgress
        v-if="moveProgress"
        class="area-node__count area-node__progress"
        :progress="moveProgress"
      />
      <span v-else class="area-node__count">{{ count }}</span>
    </button>
    <span v-if="hasActions" class="area-node__actions">
      <button
        class="icon-btn"
        type="button"
        :title="t('areas.edit', { name })"
        :aria-label="t('areas.edit', { name })"
        @click="emit('edit')"
      >
        <span class="mdi mdi-pencil-outline" />
      </button>
      <button
        class="icon-btn"
        type="button"
        :title="t('areas.delete', { name })"
        :aria-label="t('areas.delete', { name })"
        @click="emit('delete')"
      >
        <span class="mdi mdi-delete-outline" />
      </button>
      <RowMenuButton
        :ctx-key="contextKey({ kind: CONTEXT_KIND.area, id: areaId ?? '' })"
        :name="name"
        is-plain
      />
    </span>
  </li>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import AppIcon from "@/components/common/AppIcon.vue";
import InlineNameInput from "@/components/common/InlineNameInput.vue";
import MoveProgress from "@/components/common/MoveProgress.vue";
import RowMenuButton from "@/components/common/RowMenuButton.vue";

import { vDropZone } from "@/composables/dragDrop/useDragSession";
import { useEntryDropTarget } from "@/composables/dragDrop/useEntryDropTarget";
import { useEntriesStore } from "@/stores/entriesStore";
import { MOVE_KIND, useMoveProgressStore } from "@/stores/moveProgressStore";
import { CONTEXT_KIND, contextKey } from "@/utils/contextMenu";

/** One area in the tree of the area view; entries dropped on it get it as their own area. */
const props = defineProps<{
  /** Null for "Ohne Bereich" (its context menu shows the placeholder). */
  areaId: string | null;
  name: string;
  count: number;
  /** The area's own icon in HA ("mdi:sofa", also from an icon pack); without one, iconClass. */
  icon?: string | null;
  /** MDI class shown without an own icon. */
  iconClass: string;
  isActive: boolean;
  /** Edit and delete; not for "Ohne Bereich". */
  hasActions: boolean;
}>();

const emit = defineEmits<{
  select: [];
  edit: [];
  delete: [];
  dropEntry: [entityId: string];
  /** Double click on the name renamed the area in place. */
  renameInline: [name: string];
}>();

const isRenaming = ref(false);

const { t } = useI18n();
const entriesStore = useEntriesStore();
const moves = useMoveProgressStore();
const moveProgress = computed(() => moves.progressFor(props.areaId, MOVE_KIND.area));
const { isDropOver, zone } = useEntryDropTarget({
  text: (count) => {
    const name = props.name;
    if (props.areaId === null) {
      return count > 1 ? t("drag.noAreaMany", { count }) : t("drag.noArea");
    }
    return count > 1 ? t("drag.areaMany", { name, count }) : t("drag.area", { name });
  },
  onEntryDropped: (entityId) => emit("dropEntry", entityId),
  // Only entries take an area by a drop; the chip says so instead of a silent refusal
  plainRefusal: () => t("drag.why.areaEntity"),
  // "Liegt schon in …" only for the own area: one that is only derived there may be dropped (Fund 48)
  area: {
    id: () => props.areaId,
    name: () => props.name,
    ownAreaOf: (entityId) =>
      entriesStore.entries.find((entry) => entry.entityId === entityId)?.area?.areaId ?? null,
  },
});
</script>

<style scoped>
.area-node {
  position: relative;
  display: flex;
  align-items: center;
  border-radius: var(--radius-sm);
}

.area-node:hover {
  background: var(--hover);
}

.area-node__main {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 9px;
  min-width: 0;
  height: 30px;
  padding: 0 8px;
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.area-node__main .mdi {
  color: var(--faint);
  font-size: var(--font-size-17);
}

.area-node__name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.area-node__count {
  color: var(--faint);
  font-size: var(--font-size-12);
  font-variant-numeric: tabular-nums;
}

.area-node--empty .area-node__name {
  color: var(--faint);
}

.area-node--active,
.area-node--active:hover {
  background: var(--surface);
  box-shadow: inset 0 0 0 1px var(--line-strong);
}

.area-node--active .area-node__main {
  color: var(--fg);
  font-weight: 600;
}

/* From the start of a drag (0.17.0): every fitting place lights up finely dashed, only the one under the
   pointer gets frame, tint and shadow (--drop, shared numbers in styles/dropTarget.css), places that do not
   fit step back. `data-drop` comes from v-drop-zone. */
.area-node[data-drop="ok"],
.area-node[data-drop="ok"]:hover {
  outline: 1px dashed color-mix(in srgb, var(--accent) var(--drop-fit-share), transparent);
  outline-offset: -2px;
}

.area-node[data-drop="no"] {
  opacity: 0.35;
}

.area-node--drop[data-drop],
.area-node--drop[data-drop]:hover {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
  background: color-mix(in srgb, var(--accent) var(--drop-here-tint), transparent);
  box-shadow: var(--drop-here-shadow);
}

/* Same height as a folder row (30 px; the 2 px of air come from the list gap), 38 px on touch */
@media (pointer: coarse) {
  .area-node__main {
    height: 38px;
  }
}

.area-node__actions {
  display: none;
  padding-right: 2px;
}

.area-node__actions .icon-btn,
.area-node__actions .row-menu-button {
  width: 26px;
  height: 26px;
  font-size: var(--font-size-15);
}

.area-node:hover .area-node__actions,
.area-node:focus-within .area-node__actions {
  display: flex;
}

.area-node--actions:hover .area-node__count,
.area-node--actions:focus-within .area-node__count {
  display: none;
}

/* Rows on their way here: the progress stays visible, also while the actions show */
.area-node--actions:hover .area-node__count.area-node__progress,
.area-node--actions:focus-within .area-node__count.area-node__progress {
  display: inline-flex;
}

@media (hover: none) {
  /* Like a folder row, every row with actions shows its count and "⋮" (not only the chosen one). */
  .area-node__actions {
    display: flex;
  }

  /* Edit and delete live in the "⋮" menu; the row keeps the count and "⋮" only. */
  .area-node__actions .icon-btn {
    display: none;
  }

  .area-node--actions:hover .area-node__count,
  .area-node--actions:focus-within .area-node__count {
    display: inline;
  }
}
</style>
