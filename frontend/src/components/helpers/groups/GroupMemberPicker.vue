<template>
  <div ref="root" class="group-member-picker">
    <button ref="button" class="btn" type="button" :disabled="disabled" @click="toggle">
      <span class="mdi mdi-plus" /> {{ t("group.addMember") }}
    </button>
    <div v-if="isOpen" ref="panel" class="group-member-picker__panel" :style="panelStyle">
      <div class="group-member-picker__head">
        <span class="group-member-picker__title">{{ t("group.pickTitle") }}</span>
        <PopoverClose @close="isOpen = false" />
      </div>
      <!-- Search covers every folder and area; members already in the group keep their tick. -->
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
import { ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import PopoverClose from "@/components/common/PopoverClose.vue";
import EntityPicker from "@/components/flow/EntityPicker.vue";
import { useLookupsStore } from "@/stores/lookupsStore";

/** "+ Mitglied": the app's entity picker, limited to what fits the group, like "+ Gerät hinzufügen". */
defineProps<{
  /** The members already in the group. */
  selected: string[];
  /** What fits: the kind's domains, or those of every kind while a new group has none yet. */
  domains: string[];
  isTechnicalDetailsVisible: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{ pick: [entityId: string] }>();

/** Size of the picker and its distance to the button and the window edges (as SceneDevicePicker). */
const PANEL = { width: 460, height: 460, gap: 6, margin: 12 };

const { t } = useI18n();
const lookups = useLookupsStore();

const isOpen = ref(false);
const panelStyle = ref<Record<string, string>>({});
const root = useTemplateRef("root");
const button = useTemplateRef("button");
const panel = useTemplateRef("panel");

onClickOutside(root, () => (isOpen.value = false));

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
.group-member-picker {
  position: relative;
}

/* Fixed in the window; place() sets where and how big. */
.group-member-picker__panel {
  position: fixed;
  z-index: 120;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 8px;
  border-radius: 12px;
  border: 1px solid var(--line-strong);
  background: var(--surface);
  box-shadow: var(--shadow);
}

.group-member-picker__head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 2px 2px 6px;
}

.group-member-picker__title {
  color: var(--faint);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}
</style>
