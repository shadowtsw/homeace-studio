<template>
  <div ref="row" class="open-tabs">
    <div class="open-tabs__list" role="tablist" :aria-label="t('openTabs.list')" @keydown="onKey">
      <OpenTabItem
        v-for="tab in detailTabs.tabs"
        :key="tab.key"
        :tab-key="tab.key"
        :look="lookOf(tab.entityId)"
        :is-active="tab.key === detailTabs.active.key"
        :is-unsaved="tab.entityId !== null && unsavedIds.has(tab.entityId)"
        @pick="detailTabs.activate(tab.key)"
        @close="close(tab.key)"
      />
    </div>
    <!-- Entries dragged onto "+" or the free space get a tab of their own -->
    <div
      v-drop-zone="drop.zone"
      class="open-tabs__new"
      :class="{ 'open-tabs__new--drop': drop.sign.value?.isOk }"
    >
      <button
        ref="addButton"
        type="button"
        class="btn open-tabs__add"
        :class="{ 'btn--dimmed': full.isBlocked.value }"
        :aria-disabled="full.isBlocked.value || undefined"
        :title="full.reason.value ?? t('openTabs.add')"
        :aria-label="t('openTabs.add')"
        @click="full.run(detailTabs.add)"
      >
        <span class="mdi mdi-plus" />
      </button>
      <!-- Beside "+" where there is room, else below the row: the tabs never change their width -->
      <div class="open-tabs__rest">
        <div v-if="full.shown.value" class="open-tabs__why">
          <MissingNote :labels="[]" :reason="full.shown.value" data-blocked-reason />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onClickOutside } from "@vueuse/core";
import { nextTick, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import MissingNote from "@/components/common/MissingNote.vue";
import { useOpenTabLook } from "@/composables/detailTabs/useOpenTabLook";
import { NEW_TAB, useTabDrop } from "@/composables/detailTabs/useTabDrop";
import { vDropZone } from "@/composables/dragDrop/useDragSession";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { useUnsavedWork } from "@/composables/studio/useUnsavedWork";
import { MAX_OPEN_TABS } from "@/constants/detailTabs";
import { useDetailTabsStore } from "@/stores/detailTabsStore";

import OpenTabItem from "./OpenTabItem.vue";

/** The open tabs above the details: switch, close, "+" for an empty one (owner, dummy version 96). */
const { t } = useI18n();
const detailTabs = useDetailTabsStore();
const { lookOf } = useOpenTabLook();
const { unsavedIds } = useUnsavedWork();

const drop = useTabDrop(() => NEW_TAB);

const row = useTemplateRef("row");
const full = useBlockedReason(() =>
  detailTabs.tabs.length >= MAX_OPEN_TABS ? t("openTabs.full", { max: MAX_OPEN_TABS }) : null,
);
onClickOutside(useTemplateRef("addButton"), full.hide);

/** The keyboard goes on from the tab that is shown now. */
async function focusActive(): Promise<void> {
  await nextTick();
  row.value?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
}

function close(key: number): void {
  detailTabs.close(key);
  void focusActive();
}

/** Arrow keys go round from tab to tab and show it, Home and End go to the first and the last. */
function onKey(event: KeyboardEvent): void {
  const { key, target } = event;
  const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
  if (!isPlain || !(target instanceof Element) || !target.closest('[role="tab"]')) return;

  const { tabs, active } = detailTabs;
  const index = tabs.findIndex((tab) => tab.key === active.key);
  const targets: Record<string, number> = {
    ArrowLeft: index - 1,
    ArrowRight: (index + 1) % tabs.length,
    Home: 0,
    End: -1,
  };
  const next = targets[key];
  const tab = next === undefined ? undefined : tabs.at(next);
  if (!tab) return;

  event.preventDefault();
  if (tab.key !== active.key) detailTabs.activate(tab.key);
  void focusActive();
}
</script>

<style scoped>
.open-tabs {
  display: flex;
  position: relative;
  /* The reason below the row lies over the header of the details (5) */
  z-index: 6;
  flex: none;
  align-items: center;
  gap: 6px;
  height: 40px;
  padding: 0 4px 0 16px;
  border-bottom: 1px solid var(--line);
  background: var(--surface-2);
}

.open-tabs__list {
  display: flex;
  flex: 0 1 auto;
  gap: 4px;
  min-width: 0;
}

/* Up to the end of the row, as a drop target too */
.open-tabs__new {
  display: flex;
  flex: 1 0 auto;
  align-items: center;
  align-self: stretch;
  gap: 6px;
  margin-block: 4px;
  padding-right: 8px;
  border-radius: 8px;
}

.open-tabs__new[data-drop="ok"] {
  outline: 1px dashed color-mix(in srgb, var(--accent) var(--drop-fit-share), transparent);
}

.open-tabs__new[data-drop="no"] {
  opacity: 0.35;
}

.open-tabs__new--drop[data-drop] {
  outline: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) var(--drop-here-tint), transparent);
  box-shadow: var(--drop-here-shadow);
}

.open-tabs__add {
  flex: none;
  justify-content: center;
  width: 32px;
  height: 30px;
  padding: 0;
  font-size: var(--font-size-16);
}

.open-tabs__rest {
  container: open-tabs-rest / inline-size;
  position: relative;
  flex: 1 1 0;
  align-self: stretch;
  min-width: 0;
}

.open-tabs__why {
  display: flex;
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  width: max-content;
  max-width: 350px;
  padding: 8px 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--surface-raised);
  box-shadow: var(--shadow);
}

@container open-tabs-rest (min-width: 440px) {
  .open-tabs__why {
    top: 0;
    right: auto;
    left: 4px;
    align-items: center;
    height: 100%;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
  }
}
</style>
