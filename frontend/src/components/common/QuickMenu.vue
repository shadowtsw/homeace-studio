<template>
  <div
    ref="root"
    class="quick-menu"
    role="menu"
    data-own-scroll
    :style="style"
    :aria-label="title"
    @keydown="onKeydown"
  >
    <div class="quick-menu__head">
      <div class="quick-menu__title" :title="title">{{ title }}</div>
      <PopoverClose @close="emit('close')" />
    </div>
    <template v-for="(item, index) in items" :key="item.id">
      <div
        v-if="item.heading"
        class="quick-menu__heading"
        :class="{ 'quick-menu__heading--first': index === 0 }"
        role="presentation"
      >
        {{ item.heading }}
      </div>
      <div v-if="item.isNote" class="quick-menu__note">
        <span v-if="item.icon" class="mdi" :class="item.icon" />
        <span>{{ item.label }}</span>
      </div>
      <button
        v-else
        type="button"
        role="menuitem"
        class="quick-menu__item"
        :class="{ 'quick-menu__item--danger': item.isDanger }"
        :style="{ '--depth': item.depth ?? 0 }"
        :disabled="item.isDisabled"
        @click="emit('pick', item.id)"
      >
        <span v-if="item.icon" class="mdi" :class="item.icon" />
        <span class="quick-menu__text">
          {{ item.label }}
          <small v-if="item.sub">{{ item.sub }}</small>
        </span>
      </button>
    </template>
    <div v-if="items.length === 0 && emptyText" class="quick-menu__empty">{{ emptyText }}</div>
    <div v-if="footer" class="quick-menu__foot">{{ footer }}</div>
  </div>
</template>

<script setup lang="ts">
import { onClickOutside, onKeyStroke, useEventListener } from "@vueuse/core";
import { nextTick, onMounted, ref, useTemplateRef } from "vue";

import PopoverClose from "@/components/common/PopoverClose.vue";
import { usePlainEntityDrag } from "@/composables/dragDrop/usePlainEntityDrag";
import { useCloseWhenAnchorMoves } from "@/composables/panels/useCloseWhenAnchorMoves";
import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";

/** One line of the menu; a note explains why something is not offered. */
export type QuickMenuItem = {
  id: string;
  label: string;
  sub?: string;
  icon?: string;
  /** Indentation for nested targets (a branch inside "Dann"). */
  depth?: number;
  isNote?: boolean;
  /** A heading above this line: a new group starts here. */
  heading?: string;
  /** Shown but not possible now; `sub` says why. */
  isDisabled?: boolean;
  /** Deletes something: in the error color. */
  isDanger?: boolean;
};

const props = defineProps<{
  anchor: HTMLElement;
  title: string;
  items: QuickMenuItem[];
  /** Where a right click or a long press happened; without it the menu opens at the anchor. */
  point?: { x: number; y: number } | null;
  /** Opened from the keyboard: the first line gets the focus, so arrows and Enter work at once. */
  isKeyboard?: boolean;
  /** Said instead of an empty menu ("Für dieses Element gibt es hier nichts."). */
  emptyText?: string;
  /** A quiet line at the bottom (how to reach the browser's own menu). */
  footer?: string;
}>();

const emit = defineEmits<{ pick: [id: string]; close: [] }>();

/** Width of the menu and its distance to the anchor and the window edges. */
const MENU = { width: 320, gap: 6, margin: 12 };

const root = useTemplateRef("root");
const style = ref<Record<string, string>>({});
const drag = usePlainEntityDrag();

/**
 * At the pointer (right click, long press) or below the anchor, above when there is more room;
 * always inside the window.
 */
function place(): void {
  const width = Math.min(MENU.width, window.innerWidth - 2 * MENU.margin);
  // Measured at its final width: narrower, long words wrap into more lines and the menu grows past
  // the window's edge (0.16.3, Russian menu 2 px below the window)
  if (root.value) root.value.style.width = `${width}px`;
  const height = root.value?.offsetHeight ?? 0;
  const maxLeft = window.innerWidth - width - MENU.margin;
  const maxTop = window.innerHeight - height - MENU.margin;

  if (props.point) {
    const { x, y } = props.point;
    const top = y + height > window.innerHeight - MENU.margin ? y - height : y;
    style.value = {
      left: `${Math.min(Math.max(MENU.margin, x), maxLeft)}px`,
      top: `${Math.min(Math.max(MENU.margin, top), maxTop)}px`,
      width: `${width}px`,
    };
    return;
  }

  // Room around the anchor
  const box = props.anchor.getBoundingClientRect();
  const below = window.innerHeight - box.bottom - MENU.gap - MENU.margin;
  const opensUp = height > below && box.top > below;

  // Left edge kept inside the window
  const left = Math.min(Math.max(MENU.margin, box.left), maxLeft);
  const top = opensUp ? box.top - height - MENU.gap : box.bottom + MENU.gap;

  // Neither side has the room (a phone): it stays inside the window and may cover the anchor
  const inside = Math.max(MENU.margin, Math.min(top, maxTop));
  style.value = { left: `${left}px`, top: `${inside}px`, width: `${width}px` };
}

/** The lines the arrow keys reach: the enabled items, then the close button. */
function reachable(): HTMLElement[] {
  const menu = root.value;
  if (!menu) return [];
  const items = [...menu.querySelectorAll<HTMLElement>(".quick-menu__item:not(:disabled)")];
  const close = menu.querySelector<HTMLElement>(".quick-menu__head button");
  return close ? [...items, close] : items;
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Tab") {
    emit("close");
    return;
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  const lines = reachable();
  if (lines.length === 0) return;
  const at = lines.indexOf(document.activeElement as HTMLElement);
  const next =
    event.key === "ArrowDown"
      ? (at + 1) % lines.length
      : (Math.max(at, 0) + lines.length - 1) % lines.length;
  lines[next]?.focus();
}

onMounted(() => {
  place();
  if (props.isKeyboard) void nextTick(() => reachable()[0]?.focus());
});
onClickOutside(root, () => emit("close"));
onKeyStroke("Escape", () => emit("close"));
// Scrolling inside stays inside: the page behind stands still (0.17-Fund 6, usePageScrollLock)
usePageScrollLock();
useEventListener(window, "resize", () => emit("close"));
// It sits fixed in the window, so it closes when a scroll moved its anchor away; a scroll that
// began before the click and arrives late does not (0.17.3). Not right after a drop either.
useCloseWhenAnchorMoves({
  anchor: () => props.anchor,
  isIgnored: (event) => Boolean(root.value?.contains(event.target as Node)) || drag.isSettling(),
  onClose: () => emit("close"),
});
</script>

<style scoped>
.quick-menu {
  position: fixed;
  z-index: var(--layer-120);
  display: grid;
  /* One column as wide as the menu: a long title or line never makes it wider (no sideways scroll) */
  grid-template-columns: minmax(0, 1fr);
  gap: 1px;
  /* Scrolls only when it does not fit into the window (12px margin above and below) */
  max-height: calc(100vh - 24px);
  overflow-x: hidden;
  overflow-y: auto;
  padding: 6px;
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.quick-menu__head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.quick-menu__title {
  flex: 1;
  min-width: 0;
  padding: 6px 8px 8px;
  overflow: hidden;
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}

.quick-menu__item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 9px 8px calc(9px + var(--depth) * 18px);
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--fg);
  font: inherit;
  font-size: var(--font-size-13-5);
  text-align: left;
  cursor: pointer;
}

.quick-menu__item:hover:not(:disabled),
.quick-menu__item:focus-visible {
  background: var(--hover);
}

.quick-menu__item:disabled {
  color: var(--faint);
  cursor: not-allowed;
}

.quick-menu__item .mdi,
.quick-menu__note .mdi {
  color: var(--muted);
  font-size: var(--font-size-17);
}

.quick-menu__item--danger,
.quick-menu__item--danger .mdi {
  color: var(--err);
}

/* Long names and words (ru) wrap inside the menu */
.quick-menu__text,
.quick-menu__note,
.quick-menu__heading {
  min-width: 0;
  overflow-wrap: anywhere;
}

.quick-menu__text small {
  display: block;
  color: var(--muted);
  font-size: var(--font-size-12);
}

.quick-menu__heading {
  margin-top: 5px;
  padding: 9px 9px 3px;
  border-top: 1px solid var(--line);
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 700;
  letter-spacing: 0.05em;
}

.quick-menu__heading--first {
  margin-top: 0;
  padding-top: 2px;
  border-top: 0;
}

.quick-menu__note {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 9px;
  color: var(--muted);
  font-size: var(--font-size-12-5);
  line-height: 1.4;
}

.quick-menu__empty {
  padding: 10px 9px 12px;
  color: var(--muted);
  font-size: var(--font-size-13);
}

.quick-menu__foot {
  margin-top: 5px;
  padding: 8px 9px 3px;
  border-top: 1px solid var(--line);
  color: var(--faint);
  font-size: var(--font-size-11-5);
  line-height: 1.4;
}
</style>
