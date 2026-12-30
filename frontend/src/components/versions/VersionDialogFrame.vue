<template>
  <Teleport to="body">
    <div class="version-dialog" role="presentation" v-bind="backdrop">
      <section
        v-bind="$attrs"
        class="version-dialog__panel"
        role="dialog"
        aria-modal="true"
        :aria-label="title"
      >
        <header class="version-dialog__head">
          <h2>{{ title }}</h2>
          <p><HintedText :text="subtitle" :hint="subtitleHint" /></p>
          <button
            class="icon-btn version-dialog__x"
            type="button"
            :aria-label="t('versions.compare.close')"
            @click="emit('close')"
          >
            <span class="mdi mdi-close" />
          </button>
        </header>

        <div class="version-dialog__bar">
          <SegmentedControl
            v-model="show"
            :options="showOptions"
            :label="t('versions.compare.showLabel')"
          />
          <span class="version-dialog__legend">{{ t("versions.compare.legend") }}</span>
          <span class="version-dialog__spacer" />
          <span>{{ t("versions.compare.diffs", { count: diffCount }, diffCount) }}</span>
        </div>

        <slot name="above" />

        <div class="version-dialog__body" data-own-scroll>
          <slot />
        </div>

        <footer class="version-dialog__foot">
          <slot name="foot" />
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import HintedText from "@/components/common/HintedText.vue";
import type { TextHint } from "@/types/textHint";
import { onKeyStroke } from "@vueuse/core";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import SegmentedControl from "@/components/common/SegmentedControl.vue";
import { useBackdropClose } from "@/composables/panels/useBackdropClose";
import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";
import type { SegmentedOption } from "@/types/segmented";
import { COMPARE_SHOWS, type CompareShow } from "@/utils/versions/compareLines";

/**
 * The frame both compare dialogs share (automations and own blueprints): fixed size, head with
 * title and close, the bar "Nebeneinander / Nur Änderungen" with the count, a scrolling body and
 * the footer. Above the body the dialog puts its picker and sides; body and footer are its own.
 */
defineOptions({ inheritAttrs: false });

defineProps<{
  title: string;
  subtitle: string;
  /** Why a word of the subtitle stands there, on hover. */
  subtitleHint?: TextHint;
  diffCount: number;
}>();
const emit = defineEmits<{ close: [] }>();
// Only a press that began on the backdrop closes: marking text and letting go outside stays open
const backdrop = useBackdropClose(() => emit("close"));
const show = defineModel<CompareShow>("show", { required: true });

const { t } = useI18n();
const showOptions = computed<SegmentedOption<CompareShow>[]>(() =>
  COMPARE_SHOWS.map((option) => ({ value: option, label: t(`versions.compare.${option}`) })),
);
onKeyStroke("Escape", () => emit("close"));
// Scrolling inside stays inside: the page behind stands still (0.17-Fund 6, usePageScrollLock)
usePageScrollLock();
</script>

<style scoped>
.version-dialog {
  position: fixed;
  inset: 0;
  z-index: var(--layer-110);
  display: grid;
  place-items: center;
  padding: 20px max(16px, env(safe-area-inset-right, 0px)) 20px
    max(16px, env(safe-area-inset-left, 0px));
  background: var(--scrim);
}

/* Fixed size (owner rule): switching views never resizes it; the body scrolls, the footer stays. */
.version-dialog__panel {
  display: flex;
  flex-direction: column;
  width: min(920px, 100%);
  height: min(640px, 100%);
  overflow: hidden;
  padding: 20px 22px 0;
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.version-dialog__head {
  position: relative;
  flex: none;
}

.version-dialog__head h2 {
  margin: 0 32px 4px 0;
  font: 700 var(--font-size-19)/1.25 var(--font-display);
}

.version-dialog__head p,
.version-dialog__bar {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.version-dialog__x {
  position: absolute;
  top: -4px;
  right: -6px;
}

.version-dialog__bar {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin: 12px 0 10px;
}

.version-dialog__spacer,
:slotted(.version-dialog__spacer) {
  flex: 1;
}

.version-dialog__body {
  display: grid;
  flex: 1;
  /* Rows as high as their content: a child that clips (the compare rows' round corners) would
     otherwise shrink to the body, which then has nothing to scroll (0.18, Fund 200) */
  grid-auto-rows: max-content;
  align-content: start;
  gap: 10px;
  min-height: 0;
  overflow: auto;
}

/* Notes in the body ("Gleich wie jetzt", "Wird geladen …") read like the bar */
:slotted(.version-dialog__same),
:slotted(.version-dialog__keep) {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.version-dialog__foot {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 -22px;
  padding: 12px 22px 16px;
  border-top: 1px solid var(--line);
}
</style>
