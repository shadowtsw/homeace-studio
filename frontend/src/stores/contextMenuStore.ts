import { defineStore } from "pinia";
import { ref } from "vue";

import type { QuickMenuItem } from "@/types/quickMenu";

/** What the one context menu shows and does; built per element by `useStudioContextMenu`. */
export type ContextMenuModel = {
  title: string;
  items: QuickMenuItem[];
  /** Runs the picked line; the menu is closed before, unless the pick opens a next step. */
  onPick: (id: string) => void;
};

export type OpenContextMenu = ContextMenuModel & {
  /** `kind:id` of the element (`entity:light.kitchen`), so "⋮" on the same row closes it again. */
  key: string;
  anchor: HTMLElement;
  /** Right click or long press: the menu opens there; "⋮" and the keyboard open it at the anchor. */
  point: { x: number; y: number } | null;
  isKeyboard: boolean;
  /** Opened by touch: no hint about the browser's menu (phones have no right click). */
  isTouch: boolean;
  /** Builds the menu again for a key: its entry got a new entity ID while it is open (useHeldRows). */
  resolve?: (key: string) => ContextMenuModel | null;
};

/** Time in which a second "contextmenu" event still belongs to the same press (long press, menu key). */
export const SAME_PRESS_MS = 800;

/**
 * The one context menu of the studio (0.16): entries, entities, folders and areas open the same
 * menu, built like `QuickMenu`. Also the entity menu's second step ("Bewegung erkannt" …) shows here.
 */
export const useContextMenuStore = defineStore("contextMenu", () => {
  const current = ref<OpenContextMenu | null>(null);
  let openedAt = 0;
  let closed: { key: string; at: number } | null = null;

  function show(menu: OpenContextMenu): void {
    current.value = menu;
    openedAt = Date.now();
  }

  /** The next step of the same menu (same place), e.g. what an entity does in the flow. */
  function replace(model: ContextMenuModel): void {
    if (current.value) current.value = { ...current.value, ...model, isKeyboard: false };
  }

  function close({ refocus = false }: { refocus?: boolean } = {}): void {
    const menu = current.value;
    if (!menu) return;
    current.value = null;
    closed = { key: menu.key, at: Date.now() };
    if (refocus && menu.anchor.isConnected) focusIn(menu.anchor);
  }

  function pick(id: string): void {
    const menu = current.value;
    if (!menu) return;
    menu.onPick(id);
  }

  return {
    current,
    show,
    replace,
    close,
    pick,
    /** A second right click right after opening belongs to the same press (Android's long press). */
    isSamePress: (): boolean => current.value !== null && Date.now() - openedAt < SAME_PRESS_MS,
    /** "⋮" of the row whose menu a click outside just closed: it stays closed (a toggle). */
    wasJustClosed: (key: string): boolean =>
      closed !== null && closed.key === key && Date.now() - closed.at < 400,
  };
});

/** Back to the row after Escape: the row itself when it takes the focus, else its first button. */
function focusIn(element: HTMLElement): void {
  const target = element.matches("button, [tabindex]")
    ? element
    : element.querySelector<HTMLElement>("button, [tabindex]");
  target?.focus();
}
