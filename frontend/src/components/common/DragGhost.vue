<template>
  <Teleport to="body">
    <div
      v-if="drag"
      ref="root"
      class="drag-ghost"
      :class="{
        'drag-ghost--ok': status?.isOk,
        'drag-ghost--no': status && !status.isOk,
        'drag-ghost--back': isFlying,
      }"
      :data-drag-status="status ? (status.isOk ? 'ok' : 'no') : 'none'"
      aria-hidden="true"
    >
      <div ref="chip" class="drag-ghost__chip">
        <span class="drag-ghost__who">
          <span
            class="drag-ghost__icon"
            :class="drag.look.tone || 'drag-ghost__icon--plain'"
            :style="drag.look.color ? { color: drag.look.color } : undefined"
          >
            <AppIcon :icon="drag.look.icon" :fallback="drag.look.fallback" />
          </span>
          <!-- Room for the pointer between icon and name -->
          <span class="drag-ghost__grip" />
          <span class="drag-ghost__name">{{ drag.look.name }}</span>
          <span v-if="more > 0" class="drag-ghost__more">+{{ more }}</span>
        </span>
        <span v-if="status" class="drag-ghost__what">
          <span v-if="!status.isOk" class="mdi mdi-cancel" />
          <span class="drag-ghost__text">{{ status.text }}</span>
        </span>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";

import AppIcon from "@/components/common/AppIcon.vue";
import { useDragSession } from "@/composables/dragDrop/useDragSession";

/**
 * The chip at the pointer while something is dragged (owner 05.12.2026, Variante B; two rows since
 * 16.12.2026): row 1 has the icon left of the pointer and the name right of it, row 2 says what
 * letting go does, in green when it fits (row 1 then half see-through), in grey with the reason
 * when not. Moves outside Vue's rendering, so a long list never re-renders per move.
 */

/** Padding + icon + half the grip: the pointer sits between icon and name. */
const POINTER_IN_CHIP = 5 + 26 + 13;
/** Half the height of row 1 (icon 26 + padding 10): the pointer sits at its middle. */
const HALF_HEIGHT = 18;
/** Distance to the window's edge. */
const EDGE = 8;
const FLY_MS = 220;

const session = useDragSession();
const drag = session.active;
const status = session.status;
const root = ref<HTMLElement | null>(null);
const chip = ref<HTMLElement | null>(null);
const isFlying = ref(false);

/** Ticked rows that come along; only where they all go. */
const more = computed(() =>
  drag.value && !status.value?.isSingle ? drag.value.ids.length - 1 : 0,
);

/** Right of the pointer if there is room; else the chip moves left, the pointer stays on it. */
function place(x: number, y: number): void {
  if (!root.value || isFlying.value) return;
  const width = chip.value?.getBoundingClientRect().width ?? 0;
  const room = window.innerWidth - EDGE;
  let left = x - POINTER_IN_CHIP;
  if (left + width > room) left = Math.max(x - width + HALF_HEIGHT, room - width);
  root.value.style.transform = `translate(${Math.round(left)}px, ${Math.round(y - HALF_HEIGHT)}px)`;
}

let flight = 0;

session.bindGhost({
  move: place,
  flyBack: (box, done) => {
    if (!root.value || !box) {
      done();
      return;
    }
    isFlying.value = true;
    root.value.style.transform = `translate(${Math.round(box.left + 30)}px, ${Math.round(box.top + box.height / 2 - HALF_HEIGHT)}px)`;
    flight = window.setTimeout(() => {
      isFlying.value = false;
      done();
    }, FLY_MS);
  },
});

// The chip's width changes with its text: place it again once that is drawn
watch([drag, status], async () => {
  await nextTick();
  const { x, y } = session.pointer();
  place(x, y);
});

onBeforeUnmount(() => {
  window.clearTimeout(flight);
  session.bindGhost(null);
});
</script>

<style scoped>
/* #region Frame */
.drag-ghost {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 1000;
  pointer-events: none;
  will-change: transform;
}

.drag-ghost--back {
  opacity: 0;
  transition:
    transform 0.22s cubic-bezier(0.3, 0.7, 0.4, 1),
    opacity 0.22s;
}

/* Two rows (owner 16.12.2026): who on top, what letting go does below, about 320 px at most. */
.drag-ghost__chip {
  display: flex;
  flex-direction: column;
  width: max-content;
  max-width: min(320px, calc(100vw - 16px));
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--surface);
  box-shadow: var(--shadow-lift, var(--shadow));
  color: var(--fg);
  font-size: 13.5px;
  line-height: 1.3;
}
/* #endregion Frame */

/* #region Row 1: who */
.drag-ghost__who {
  display: flex;
  align-items: center;
  min-width: 0;
  padding: 5px 12px 5px 5px;
  background: var(--surface);
  font-weight: 600;
  white-space: nowrap;
}

.drag-ghost__icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  font-size: 15px;
}

/* Plain entities and folders: grey like their rows in the list. */
.drag-ghost__icon--plain {
  background: var(--sunken);
  color: var(--muted);
}

.drag-ghost__grip {
  flex: none;
  width: 26px;
}

.drag-ghost__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.drag-ghost__more {
  flex: none;
  margin-left: 4px;
  color: var(--accent);
  font-weight: 700;
}
/* #endregion Row 1: who */

/* #region Row 2: what letting go does (wraps instead of being cut off) */
.drag-ghost__what {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 5px 12px 6px;
  border-top: 1px solid var(--line);
  background: var(--surface);
  color: var(--muted);
  font-size: 12.5px;
  font-weight: 600;
}

.drag-ghost__text {
  min-width: 0;
  overflow-wrap: anywhere;
}
/* #endregion Row 2: what letting go does */

/* #region States */
/* Over a fitting target: row 1 lets it show through, row 2 stays fully readable (owner 16.12.2026). */
.drag-ghost--ok .drag-ghost__chip {
  border-color: var(--ok);
  background: transparent;
}

.drag-ghost--ok .drag-ghost__who {
  opacity: 0.5;
}

.drag-ghost--ok .drag-ghost__what {
  border-top-color: var(--ok);
  background: var(--ok-soft);
  color: var(--ok);
}

.drag-ghost--no .drag-ghost__chip {
  opacity: 0.9;
}

.drag-ghost--no .drag-ghost__what {
  color: var(--faint);
  font-weight: 500;
}
/* #endregion States */
</style>
