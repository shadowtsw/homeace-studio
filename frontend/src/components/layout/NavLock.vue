<template>
  <!--
    Locked, the content takes no pointer at all: the click lands here. The keyboard still reaches its
    buttons, so what a key would do is held back on the way down.
  -->
  <div
    class="nav-lock"
    :class="{ 'nav-lock--locked': blocked.isBlocked.value }"
    :title="blocked.reason.value ?? undefined"
    :data-nav-locked="blocked.isBlocked.value || null"
    @click.capture="onPress"
    @contextmenu.capture="onPress"
    @keydown.capture="onKeydown"
  >
    <!-- Takes no room and stays at the top while the navigation scrolls: nothing jumps -->
    <div v-if="blocked.shown.value" class="nav-lock__note">
      <div class="nav-lock__card">
        <MissingNote :labels="[]" :reason="blocked.shown.value" data-blocked-reason />
      </div>
    </div>
    <div
      class="nav-lock__content"
      :role="blocked.isBlocked.value ? 'group' : undefined"
      :aria-disabled="blocked.isBlocked.value || undefined"
    >
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { watch } from "vue";

import MissingNote from "@/components/common/MissingNote.vue";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";

/**
 * The navigation while it cannot do anything (0.18, Fund 204): dimmed, and a click says why, after
 * the pattern of "A button that cannot act now". No reason: the content works as always.
 */
const props = defineProps<{ reason: string | null }>();

const blocked = useBlockedReason(() => props.reason);
// Another reason (another ingredient) is told by the next click, not by itself
watch(() => props.reason, blocked.hide);

/** Keys that would press or switch something in the navigation. */
const PRESSING = new Set(["Enter", " ", "ContextMenu", "F10"]);
const SWITCHING = new Set(["ArrowLeft", "ArrowRight"]);

function onPress(event: Event): void {
  if (!blocked.isBlocked.value) return;
  event.preventDefault();
  event.stopPropagation();
  blocked.run(() => undefined);
}

function onKeydown(event: KeyboardEvent): void {
  if (PRESSING.has(event.key)) onPress(event);
  else if (SWITCHING.has(event.key) && blocked.isBlocked.value) {
    event.preventDefault();
    event.stopPropagation();
  }
}
</script>

<style scoped>
.nav-lock--locked {
  cursor: default;
}

.nav-lock--locked .nav-lock__content {
  opacity: 0.5;
  pointer-events: none;
}

.nav-lock__note {
  position: sticky;
  top: 0;
  z-index: 1;
  height: 0;
}

.nav-lock__card {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  padding: 8px 10px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--surface);
  box-shadow: var(--shadow);
}
</style>
