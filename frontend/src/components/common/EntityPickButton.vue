<template>
  <div ref="root" class="entity-pick">
    <button ref="button" class="btn" type="button" :disabled="disabled" @click="toggle">
      <span class="mdi" :class="icon" /> {{ label }}
    </button>
    <div v-if="isOpen" ref="panel" class="entity-pick__panel" :style="panelStyle" data-own-scroll>
      <div class="entity-pick__head">
        <span class="entity-pick__title">{{ title }}</span>
        <PopoverClose @close="isOpen = false" />
      </div>
      <!-- Search covers every folder and area; entities already chosen keep their tick. -->
      <EntityPicker
        :entities="lookups.entities"
        :selected="selected"
        :domains="domains"
        :used-ids="[]"
        :area-id="null"
        :can-pick-area="false"
        :is-technical-details-visible="isTechnicalDetailsVisible"
        @pick="pick"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { onClickOutside, useEventListener } from "@vueuse/core";
import { effectScope, onBeforeUnmount, ref, useTemplateRef, watch, type EffectScope } from "vue";

import PopoverClose from "@/components/common/PopoverClose.vue";
import EntityPicker from "@/components/flow/EntityPicker.vue";
import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";
import { useLookupsStore } from "@/stores/lookupsStore";

/**
 * A button that opens the app's entity picker below it, like "+ Gerät hinzufügen": "+ Mitglied" of a
 * group, the entity of the formula window (0.17 #7). Picking closes it.
 */
withDefaults(
  defineProps<{
    /** The button's text. */
    label: string;
    /** Above the picker. */
    title: string;
    /** The mdi icon in front of the text. */
    icon?: string;
    /** Entities already chosen (ticked in the list). */
    selected: string[];
    /** What fits; empty for everything. */
    domains: string[];
    isTechnicalDetailsVisible: boolean;
    disabled?: boolean;
  }>(),
  { icon: "mdi-plus", disabled: false },
);

const emit = defineEmits<{ pick: [entityId: string] }>();

/** Size of the picker and its distance to the button and the window edges (as SceneDevicePicker). */
const PANEL = { width: 460, height: 460, gap: 6, margin: 12 };

const lookups = useLookupsStore();

const isOpen = ref(false);
const panelStyle = ref<Record<string, string>>({});
const root = useTemplateRef("root");
const button = useTemplateRef("button");
const panel = useTemplateRef("panel");

onClickOutside(root, () => (isOpen.value = false));

// Only while the picker is open, the page behind does not scroll; its list does (0.17 find 6)
let lock: EffectScope | null = null;
watch(isOpen, (isNowOpen) => {
  lock?.stop();
  lock = null;
  if (!isNowOpen) return;
  lock = effectScope();
  lock.run(usePageScrollLock);
});
onBeforeUnmount(() => lock?.stop());

/** Below the button when it fits there, otherwise on the side with more room; a fixed height. */
function place(): void {
  const box = button.value?.getBoundingClientRect();
  if (!box) return;

  const below = window.innerHeight - box.bottom - PANEL.gap - PANEL.margin;
  const above = box.top - PANEL.gap - PANEL.margin;
  const opensUp = below < PANEL.height && above > below;

  const width = Math.min(PANEL.width, window.innerWidth - 2 * PANEL.margin);
  const rightmostLeft = window.innerWidth - width - PANEL.margin;
  const left = Math.min(Math.max(PANEL.margin, box.left), rightmostLeft);

  panelStyle.value = {
    left: `${left}px`,
    width: `${width}px`,
    height: `${Math.min(PANEL.height, opensUp ? above : below)}px`,
    ...(opensUp
      ? { bottom: `${window.innerHeight - box.top + PANEL.gap}px` }
      : { top: `${box.bottom + PANEL.gap}px` }),
  };
}

async function toggle(): Promise<void> {
  isOpen.value = !isOpen.value;
  if (!isOpen.value) return;

  place();
  await lookups.loadEntities();
}

function pick(entityId: string): void {
  isOpen.value = false;
  emit("pick", entityId);
}

// The picker stays at its place in the window: it closes when the page scrolls or the window
// changes size (scrolling inside the picker itself is fine).
useEventListener(
  document,
  "scroll",
  (event: Event) => {
    const isInsidePanel = panel.value?.contains(event.target as Node) ?? false;
    if (isOpen.value && !isInsidePanel) isOpen.value = false;
  },
  { capture: true, passive: true },
);
useEventListener(window, "resize", () => (isOpen.value = false));
</script>

<style scoped>
.entity-pick {
  position: relative;
}

/* Fixed in the window; place() sets where and how big. Above the popover or dialog it opens from. */
.entity-pick__panel {
  position: fixed;
  z-index: 130;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 8px;
  border-radius: 12px;
  border: 1px solid var(--line-strong);
  background: var(--surface);
  box-shadow: var(--shadow);
}

.entity-pick__head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 2px 2px 6px;
}

.entity-pick__title {
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}
</style>
