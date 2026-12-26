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
      <!-- The handle: its middle sits on the pointer -->
      <span
        class="drag-ghost__icon"
        :class="drag.look.tone || 'drag-ghost__icon--plain'"
        :style="drag.look.color ? { color: drag.look.color } : undefined"
      >
        <AppIcon :icon="drag.look.icon" :fallback="drag.look.fallback" />
      </span>
      <!-- The card hangs at the handle: below and right of the pointer, or flipped at the edges -->
      <div ref="chip" class="drag-ghost__chip">
        <span class="drag-ghost__who">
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
 * The chip at the pointer while something is dragged (owner 05.12.2026, Variante B; handle and card
 * since 16.12.2026): the round icon is the handle and sits with its middle on the pointer; the card
 * (row 1 the name, row 2 what letting go does, green when it fits, grey with the reason when not)
 * hangs at the handle, below and right of the pointer so the row under the pointer stays free. At
 * the window's edge the card hangs left or up instead; the handle never leaves the pointer. Always
 * opaque. Moves outside Vue's rendering, so a long list never re-renders per move.
 */

/** Half the handle (26 px): the ghost's own box is the handle, so its corner is this far from the pointer. */
const HANDLE_HALF = 13;
/** How far past the pointer the card's corner hangs, both ways (keep in step with the style: 13 + 8 = 21 px). */
const HANG = 8;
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

/** The handle on the pointer; the card hangs right and down, or left and up where the window ends. */
function place(x: number, y: number): void {
  if (!root.value || isFlying.value) return;
  const box = chip.value?.getBoundingClientRect();
  const width = box?.width ?? 0;
  const height = box?.height ?? 0;
  root.value.dataset.hangX = x + HANG + width > window.innerWidth - EDGE ? "left" : "right";
  root.value.dataset.hangY = y + HANG + height > window.innerHeight - EDGE ? "up" : "down";
  root.value.style.transform = `translate(${Math.round(x - HANDLE_HALF)}px, ${Math.round(y - HANDLE_HALF)}px)`;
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
    // The handle flies to the row's icon, the card with it
    root.value.style.transform = `translate(${Math.round(box.left + 36)}px, ${Math.round(box.top + box.height / 2 - HANDLE_HALF)}px)`;
    flight = window.setTimeout(() => {
      isFlying.value = false;
      done();
    }, FLY_MS);
  },
});

// The card's size changes with its text: place it again once that is drawn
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
/* The ghost's own box is the handle; the card hangs at it (absolute), so the pointer is its middle. */
.drag-ghost {
  position: fixed;
  top: 0;
  left: 0;
  z-index: var(--layer-1000);
  width: 26px;
  height: 26px;
  pointer-events: none;
  will-change: transform;
}

.drag-ghost--back {
  opacity: 0;
  transition:
    transform 0.22s cubic-bezier(0.3, 0.7, 0.4, 1),
    opacity 0.22s;
}
/* #endregion Frame */

/* #region Handle */
.drag-ghost__icon {
  position: absolute;
  z-index: 1;
  top: 0;
  left: 0;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  box-shadow:
    0 0 0 2px var(--surface),
    var(--shadow-lift, var(--shadow));
  font-size: var(--font-size-15);
}

/* Opaque ground under the tone of the row's icon, which may be see-through */
.drag-ghost__icon::before {
  position: absolute;
  z-index: -1;
  inset: 0;
  border-radius: 50%;
  background: var(--surface);
  content: "";
}

/* Plain entities and folders: grey like their rows in the list. */
.drag-ghost__icon--plain {
  background-color: var(--sunken);
  color: var(--muted);
}
/* #endregion Handle */

/* #region Card */
/* Two rows (owner 16.12.2026): the name on top, what letting go does below, about 320 px at most. The
   corner sits 21 px from the box's corner = 8 px past the pointer, under the handle's rim. */
.drag-ghost__chip {
  position: absolute;
  top: 21px;
  left: 21px;
  display: flex;
  flex-direction: column;
  width: max-content;
  max-width: min(320px, calc(100vw - 16px));
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-lift, var(--shadow));
  color: var(--fg);
  font-size: var(--font-size-13-5);
  line-height: 1.3;
}

/* Edges: left of the pointer when the right is full, above it when the bottom is full */
.drag-ghost[data-hang-x="left"] .drag-ghost__chip {
  right: 21px;
  left: auto;
}

.drag-ghost[data-hang-y="up"] .drag-ghost__chip {
  top: auto;
  bottom: 21px;
}

.drag-ghost__who {
  display: flex;
  align-items: center;
  min-width: 0;
  padding: 6px 12px;
  font-weight: 600;
  white-space: nowrap;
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

/* What letting go does: wraps instead of being cut off */
.drag-ghost__what {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 5px 12px 6px;
  border-top: 1px solid var(--line);
  background: var(--surface);
  color: var(--muted);
  font-size: var(--font-size-12-5);
  font-weight: 600;
}

.drag-ghost__text {
  min-width: 0;
  overflow-wrap: anywhere;
}
/* #endregion Card */

/* #region States */
.drag-ghost--ok .drag-ghost__chip {
  border-color: var(--ok);
}

.drag-ghost--ok .drag-ghost__what {
  border-top-color: var(--ok);
  background: var(--ok-soft);
  color: var(--ok);
}

.drag-ghost--no .drag-ghost__what {
  color: var(--faint);
  font-weight: 500;
}
/* #endregion States */
</style>
