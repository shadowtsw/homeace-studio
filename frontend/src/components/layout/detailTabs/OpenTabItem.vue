<template>
  <!-- An entry dragged onto it takes the place of what it shows -->
  <div
    v-drop-zone="drop.zone"
    class="open-tab"
    :class="{ 'open-tab--active': isActive, 'open-tab--drop': drop.sign.value?.isOk }"
    role="presentation"
  >
    <!-- Keyboard: one stop for all tabs; the arrow keys go from tab to tab (OpenTabsRow) -->
    <button
      :id="openTabId(tabKey)"
      type="button"
      role="tab"
      class="open-tab__pick"
      :aria-selected="isActive"
      :aria-controls="OPEN_TAB_PANEL_ID"
      :tabindex="isActive ? 0 : -1"
      :title="look.title"
      @click="emit('pick')"
    >
      <span class="open-tab__icon" :class="look.tone">
        <AppIcon :icon="look.icon" :fallback="look.fallback" />
      </span>
      <span class="open-tab__name">{{ look.name }}</span>
      <span
        v-if="isUnsaved"
        class="open-tab__unsaved"
        role="img"
        :title="t('flow.unsaved')"
        :aria-label="t('flow.unsaved')"
      />
    </button>
    <button
      type="button"
      class="icon-btn open-tab__close"
      :title="t('openTabs.close')"
      :aria-label="t('openTabs.closeNamed', { name: look.name })"
      @click="emit('close')"
    >
      <span class="mdi mdi-close" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import AppIcon from "@/components/common/AppIcon.vue";
import type { OpenTabLook } from "@/composables/detailTabs/useOpenTabLook";
import { useTabDrop } from "@/composables/detailTabs/useTabDrop";
import { vDropZone } from "@/composables/dragDrop/useDragSession";
import { OPEN_TAB_PANEL_ID, openTabId } from "@/constants/detailTabs";
import { useDetailTabsStore } from "@/stores/detailTabsStore";

/** One open tab above the details: what it shows, whether something is unsaved there, and "x". */
const props = defineProps<{
  tabKey: number;
  look: OpenTabLook;
  isActive: boolean;
  isUnsaved: boolean;
}>();

const emit = defineEmits<{ pick: []; close: [] }>();

const { t } = useI18n();
const detailTabs = useDetailTabsStore();
// Closed meanwhile (gone in HA during the drag): it takes nothing
const drop = useTabDrop(() => detailTabs.tabs.find((tab) => tab.key === props.tabKey) ?? null);
</script>

<style scoped>
/* All tabs share the row and get narrower together; none is hidden, nothing scrolls sideways. */
.open-tab {
  --tab-ground: var(--surface);
  container: open-tab / inline-size;
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  width: 190px;
  min-width: 50px;
  height: 30px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--tab-ground);
  color: var(--muted);
}

.open-tab:not(.open-tab--active):hover {
  background: var(--sunken);
  color: var(--fg);
}

/* The one that is shown keeps room for a piece of its name */
.open-tab--active {
  --tab-ground: var(--accent-soft);
  min-width: 96px;
  border-color: var(--accent);
  color: var(--fg);
}

/* Drop target (docs/ui/layout.md); an outline takes no width, so no tab moves during a drag */
.open-tab[data-drop="ok"] {
  outline: 1px dashed color-mix(in srgb, var(--accent) var(--drop-fit-share), transparent);
}

.open-tab[data-drop="no"] {
  opacity: 0.35;
}

.open-tab--drop[data-drop],
.open-tab--drop[data-drop]:hover {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
  background: color-mix(in srgb, var(--accent) var(--drop-here-tint), var(--tab-ground));
  box-shadow: var(--drop-here-shadow);
}

.open-tab__pick {
  display: flex;
  position: relative;
  flex: 1 1 0;
  align-items: center;
  gap: 7px;
  min-width: 0;
  height: 100%;
  padding: 0 2px 0 5px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: inherit;
  font-size: var(--font-size-13);
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.open-tab__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  font-size: var(--font-size-13);
}

/* Plain entities and an empty tab have no color of a kind */
.open-tab__icon:not([class*="kind-"]) {
  background: var(--sunken);
  color: var(--muted);
}

.open-tab__name {
  overflow: hidden;
  min-width: 0;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.open-tab__unsaved {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--warn);
}

.open-tab__close {
  flex: none;
  width: 22px;
  height: 22px;
  margin-right: 3px;
  border-radius: 6px;
  font-size: var(--font-size-14);
}

/* Too narrow for a name: icon and "x"; the name stays in the tooltip and for screen readers */
@container open-tab (max-width: 84px) {
  .open-tab__pick {
    padding: 0 0 0 2px;
  }

  .open-tab__name {
    position: absolute;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
  }

  .open-tab__unsaved {
    position: absolute;
    top: 3px;
    left: 18px;
  }

  .open-tab__close {
    margin-right: 1px;
  }
}
</style>
