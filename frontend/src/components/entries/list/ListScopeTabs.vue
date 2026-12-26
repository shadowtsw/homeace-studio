<template>
  <div
    ref="root"
    class="segmented list-scope-tabs"
    :class="{ 'list-scope-tabs--narrowed': isListNarrowed(scopes) }"
    role="group"
    :aria-label="t('scopeMenu.label')"
  >
    <!-- Filters combine (Strg+Klick): several items can be on, in the look every toggle shares -->
    <button
      v-for="option in LIST_SCOPES"
      :key="option"
      type="button"
      class="segmented__item"
      :aria-pressed="scopes.includes(option)"
      :class="{ 'entry-list__scope--active is-on': scopes.includes(option) }"
      :title="t('scopeMenu.hint', { name: t(`scope.${option}`), key: modifierKey })"
      @click="(event: MouseEvent) => onClick({ event, scope: option })"
      @contextmenu.prevent="(event: MouseEvent) => openMenu({ event, scope: option })"
      @pointerdown="(event: PointerEvent) => startLongPress({ event, scope: option })"
    >
      <span v-if="option === SCOPE_ENTITIES" class="mdi mdi-devices" />
      {{ t(`scope.${option}`)
      }}<span
        class="segmented__count list-scope-tabs__count"
        :title="totals?.[option] === undefined ? undefined : shownHint(option)"
        >{{
          totals?.[option] === undefined ? counts[option] : `${counts[option]}/${totals[option]}`
        }}</span
      >
    </button>

    <div
      v-if="menu"
      class="list-scope-tabs__menu"
      role="menu"
      :style="menu.style"
      data-own-scroll
    >
      <button
        type="button"
        role="menuitem"
        @click="choose({ action: 'select', scope: menu.scope })"
      >
        <span class="mdi mdi-filter-outline" />
        {{ t("scopeMenu.only", { name: t(`scope.${menu.scope}`) }) }}
      </button>
      <button
        type="button"
        role="menuitem"
        @click="choose({ action: 'toggle', scope: menu.scope })"
      >
        <span
          class="mdi"
          :class="
            scopes.includes(menu.scope) ? 'mdi-minus-circle-outline' : 'mdi-plus-circle-outline'
          "
        />
        <span>
          {{
            scopes.includes(menu.scope)
              ? t("scopeMenu.remove", { name: t(`scope.${menu.scope}`) })
              : t("scopeMenu.add", { name: t(`scope.${menu.scope}`) })
          }}
          <small v-if="hasKeyboard">{{ t("scopeMenu.faster", { key: modifierKey }) }}</small>
        </span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onClickOutside, useEventListener } from "@vueuse/core";
import { ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import { usePageScrollLock } from "@/composables/panels/usePageScrollLock";
import { useModifierKey } from "@/composables/useModifierKey";
import { LIST_SCOPES, SCOPE_ENTITIES, type ListScope } from "@/constants/entries";
import { isListNarrowed } from "@/utils/entries/emptyList";

const props = defineProps<{
  scopes: readonly ListScope[];
  /** What each tab would show here. */
  counts: Record<ListScope, number>;
  /** How many a tab holds when a filter hides some ("7/11"); missing where nothing is hidden. */
  totals?: Partial<Record<ListScope, number>>;
}>();

const emit = defineEmits<{
  /** A plain click: only this filter. */
  select: [scope: ListScope];
  /** Strg/⌘+Klick, right-click or long press menu: add or remove it. */
  toggle: [scope: ListScope];
}>();

/** Long enough to tell a long press from a tap. */
const LONG_PRESS_MS = 500;
const { t } = useI18n();
/** On a Mac, Ctrl+click is the right-click; there the Command key adds a filter. */
const modifierKey = useModifierKey();
const hasKeyboard = matchMedia("(hover: hover)").matches;

/** "7 von 11 gezeigt · 4 ausgeblendet": the tooltip of a tab whose filters hide some. */
function shownHint(scope: ListScope): string {
  const shown = props.counts[scope];
  const total = props.totals?.[scope] ?? shown;
  return t("list.countShown", { shown, total, hidden: total - shown });
}

const root = useTemplateRef("root");
const menu = ref<{ scope: ListScope; style: Record<string, string> } | null>(null);
let pressTimer: ReturnType<typeof setTimeout> | undefined;
/** The click after a long press only lifts the finger; it must not choose the filter as well. */
let isPressHandled = false;

function onClick({ event, scope }: { event: MouseEvent; scope: ListScope }): void {
  if (isPressHandled) {
    isPressHandled = false;
    return;
  }

  if (event.ctrlKey || event.metaKey) emit("toggle", scope);
  else emit("select", scope);
}

function openMenu({ event, scope }: { event: MouseEvent | PointerEvent; scope: ListScope }): void {
  // On touch the long press opened it already; the context menu event follows on some phones
  if (menu.value?.scope === scope && isPressHandled) return;

  const button = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const box = root.value?.getBoundingClientRect();
  const left = box ? button.left - box.left : 0;
  const top = box ? button.bottom - box.top + 4 : 0;
  menu.value = { scope, style: { left: `${Math.max(0, left)}px`, top: `${top}px` } };
}

function startLongPress({ event, scope }: { event: PointerEvent; scope: ListScope }): void {
  if (event.pointerType === "mouse") return;

  isPressHandled = false;
  clearTimeout(pressTimer);
  const target = event.currentTarget as HTMLElement;
  pressTimer = setTimeout(() => {
    isPressHandled = true;
    openMenu({ event: { currentTarget: target } as unknown as PointerEvent, scope });
  }, LONG_PRESS_MS);
}

/** The scope is passed in: the menu closes first, and with it `menu`. */
function choose({ action, scope }: { action: "select" | "toggle"; scope: ListScope }): void {
  menu.value = null;
  if (action === "select") emit("select", scope);
  else emit("toggle", scope);
}

// A finger that lifts or moves away is no long press
for (const name of ["pointerup", "pointercancel", "scroll"]) {
  useEventListener(document, name, () => clearTimeout(pressTimer), {
    capture: true,
    passive: true,
  });
}
onClickOutside(root, () => (menu.value = null));
// Scrolling there leaves the page behind still (0.17-Fund 6, usePageScrollLock)
usePageScrollLock(() => menu.value !== null);
</script>

<style scoped>
/* The shared look (base.css .segmented); wraps instead of scrolling, so no filter hides. */
.list-scope-tabs {
  position: relative;
  display: flex;
}

.list-scope-tabs > button {
  flex: 1 1 auto;
  padding: 0 8px;
  user-select: none;
  -webkit-touch-callout: none;
}

/*
 * A filter other than "Alle" hides entries: its number in the accent colour, so an empty list is no
 * surprise (owner 28.11.: no extra frame, "on" looks the same everywhere).
 */
.list-scope-tabs--narrowed > .is-on .list-scope-tabs__count {
  color: var(--accent);
}

.list-scope-tabs__menu {
  position: absolute;
  z-index: var(--layer-40);
  display: grid;
  gap: 1px;
  min-width: 220px;
  padding: 6px;
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.list-scope-tabs__menu button {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 9px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--fg);
  font: inherit;
  font-size: var(--font-size-13);
  text-align: left;
  cursor: pointer;
}

.list-scope-tabs__menu button:hover {
  background: var(--hover);
}

.list-scope-tabs__menu .mdi {
  color: var(--muted);
  font-size: var(--font-size-16);
}

.list-scope-tabs__menu small {
  display: block;
  color: var(--muted);
  font-size: var(--font-size-11-5);
}
</style>
