import { useEventListener } from "@vueuse/core";

import { useContextMenuStore, type ContextMenuModel } from "@/stores/contextMenuStore";
import {
  CTX_ATTR,
  CTX_BUTTON_ATTR,
  isMenuKey,
  keepsBrowserMenu,
  LONG_PRESS,
} from "@/utils/contextMenu";
import { isTypingPlace } from "@/utils/keyboard";

type Point = { x: number; y: number };

/** Builds the menu of an element from its key (`entity:light.kitchen`); null: no menu at all. */
export type ContextMenuResolver = (key: string) => ContextMenuModel | null;

/** A touch screen without a mouse: no right click there, so no hint about the browser's menu. */
const isTouchScreen = (): boolean => window.matchMedia?.("(hover: none)").matches ?? false;

/**
 * Opens the one context menu, once for the whole page (StudioView): right click, long press on touch,
 * "⋮" of a row, the menu key or Shift+F10 on a focused row. Elements say what they are with
 * `data-ctx` (see utils/contextMenu.ts). The browser's own menu stays in fields and on selected text,
 * comes with Shift+right click, and a second right click while the menu is open lets it through.
 */
export function useContextMenuTriggers(resolve: ContextMenuResolver): void {
  const store = useContextMenuStore();
  let press: { x: number; y: number; timer: number } | null = null;
  /** After a long press the finger's click must not also open the row. */
  let swallowClickUntil = 0;

  function open({
    host,
    key,
    point,
    isKeyboard,
    isTouch,
  }: {
    host: HTMLElement;
    key: string;
    point: Point | null;
    isKeyboard: boolean;
    isTouch: boolean;
  }): void {
    const model = resolve(key);
    if (!model) return;
    store.show({ ...model, key, anchor: host, point, isKeyboard, isTouch, resolve });
  }

  const hostOf = (target: EventTarget | null): HTMLElement | null =>
    target instanceof Element ? target.closest<HTMLElement>(`[${CTX_ATTR}]`) : null;

  useEventListener(document, "contextmenu", (event: MouseEvent) => {
    // The same press once more (Android sends "contextmenu" on a long press, too)
    if (store.isSamePress()) {
      event.preventDefault();
      return;
    }
    // Someone else's menu (the filter bar), or Shift: the browser's menu directly
    if (event.defaultPrevented || event.shiftKey) return;
    // A second right click lets the browser's menu through
    if (store.current) {
      store.close();
      return;
    }
    const target = event.target;
    if (!(target instanceof Element)) return;
    const selectedText = window.getSelection()?.toString() ?? "";
    if (keepsBrowserMenu({ target, selectedText })) return;
    const host = hostOf(target);
    const key = host?.getAttribute(CTX_ATTR);
    if (!host || !key) return;

    event.preventDefault();
    const isTouch = (event as PointerEvent).pointerType === "touch";
    open({ host, key, point: { x: event.clientX, y: event.clientY }, isKeyboard: false, isTouch });
  });

  // Long press on touch (iOS sends no "contextmenu" for it)
  const cancelPress = (): void => {
    if (!press) return;
    window.clearTimeout(press.timer);
    press = null;
  };
  useEventListener(
    document,
    "pointerdown",
    (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(`input, textarea, [${CTX_BUTTON_ATTR}], .quick-menu`)) return;
      const host = hostOf(target);
      const key = host?.getAttribute(CTX_ATTR);
      if (!host || !key) return;

      cancelPress();
      const point = { x: event.clientX, y: event.clientY };
      press = {
        ...point,
        timer: window.setTimeout(() => {
          press = null;
          if (store.current) return;
          swallowClickUntil = Date.now() + 700;
          open({ host, key, point, isKeyboard: false, isTouch: true });
        }, LONG_PRESS.ms),
      };
    },
    { capture: true, passive: true },
  );
  useEventListener(document, "pointerup", cancelPress, { capture: true, passive: true });
  useEventListener(document, "pointercancel", cancelPress, { capture: true, passive: true });
  useEventListener(document, "dragstart", cancelPress, { capture: true, passive: true });
  useEventListener(
    document,
    "pointermove",
    (event: PointerEvent) => {
      if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > LONG_PRESS.slop)
        cancelPress();
    },
    { capture: true, passive: true },
  );

  useEventListener(
    document,
    "click",
    (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (Date.now() < swallowClickUntil && !target.closest(".quick-menu")) {
        swallowClickUntil = 0;
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      // "⋮": opens at the button, a second click closes it (a click outside already did)
      const button = target.closest<HTMLElement>(`[${CTX_BUTTON_ATTR}]`);
      const key = button?.getAttribute(CTX_BUTTON_ATTR);
      if (!button || !key) return;
      event.preventDefault();
      event.stopPropagation();
      if (store.current?.key === key) store.close();
      else if (!store.wasJustClosed(key))
        open({
          host: button,
          key,
          point: null,
          isKeyboard: event.detail === 0,
          isTouch: (event as PointerEvent).pointerType === "touch" || isTouchScreen(),
        });
    },
    { capture: true },
  );

  useEventListener(document, "keydown", (event: KeyboardEvent) => {
    if (!isMenuKey(event)) return;
    const active = document.activeElement;
    // In fields and the code editor the key stays the browser's (Fund 108)
    if (!(active instanceof HTMLElement) || isTypingPlace(active)) return;
    const host = hostOf(active);
    const key = host?.getAttribute(CTX_ATTR);
    if (!host || !key) return;

    event.preventDefault();
    open({ host, key, point: null, isKeyboard: true, isTouch: false });
  });
}
