// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, type EffectScope } from "vue";

import {
  useContextMenuTriggers,
  type ContextMenuResolver,
} from "@/composables/contextMenu/useContextMenuTriggers";
import { SAME_PRESS_MS, useContextMenuStore } from "@/stores/contextMenuStore";

/** A row with a name, a field and a "⋮" button, like the list's rows. */
function row(): {
  host: HTMLElement;
  name: HTMLElement;
  field: HTMLInputElement;
  button: HTMLElement;
} {
  document.body.innerHTML = `
    <div data-ctx="entity:light.kitchen" tabindex="0">
      <span class="name">Kitchen</span>
      <input class="field" />
      <button data-ctx-button="entity:light.kitchen">⋮</button>
    </div>
    <div class="outside">nothing</div>`;
  return {
    host: document.querySelector("[data-ctx]")!,
    name: document.querySelector(".name")!,
    field: document.querySelector(".field")!,
    button: document.querySelector("[data-ctx-button]")!,
  };
}

function rightClick(target: Element, init: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    clientX: 40,
    clientY: 50,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

describe("useContextMenuTriggers", () => {
  let scope: EffectScope;
  const resolve = vi.fn<ContextMenuResolver>((key) => ({
    title: key,
    items: [],
    onPick: vi.fn<(id: string) => void>(),
  }));

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    resolve.mockClear();
    scope = effectScope();
    scope.run(() => useContextMenuTriggers(resolve));
  });

  afterEach(() => {
    scope.stop();
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("opens the element's menu at the pointer on a right click", () => {
    const { name, host } = row();
    const event = rightClick(name);
    const menu = useContextMenuStore().current;

    expect(event.defaultPrevented).toBe(true);
    expect(resolve).toHaveBeenCalledWith("entity:light.kitchen");
    expect(menu).toMatchObject({
      key: "entity:light.kitchen",
      anchor: host,
      point: { x: 40, y: 50 },
    });
  });

  it("leaves the browser's menu with Shift, in fields and outside elements", () => {
    const { name, field } = row();
    expect(rightClick(name, { shiftKey: true }).defaultPrevented).toBe(false);
    expect(rightClick(field).defaultPrevented).toBe(false);
    expect(rightClick(document.querySelector(".outside")!).defaultPrevented).toBe(false);
    expect(useContextMenuStore().current).toBeNull();
  });

  it("lets a second right click through to the browser and closes its own menu", () => {
    const { name } = row();
    rightClick(name);
    vi.advanceTimersByTime(SAME_PRESS_MS + 10);

    expect(rightClick(name).defaultPrevented).toBe(false);
    expect(useContextMenuStore().current).toBeNull();
  });

  it("swallows the same press once more (Android's long press sends contextmenu too)", () => {
    const { name } = row();
    rightClick(name);
    expect(rightClick(name).defaultPrevented).toBe(true);
    expect(useContextMenuStore().current).not.toBeNull();
  });

  it("opens from the menu key or Shift+F10 on a focused row, with the keyboard flag", () => {
    const { host } = row();
    host.focus();
    host.dispatchEvent(new KeyboardEvent("keydown", { key: "F10", shiftKey: true, bubbles: true }));

    expect(useContextMenuStore().current).toMatchObject({ point: null, isKeyboard: true });
  });

  it("toggles with '⋮' and never lets its click reach the row", () => {
    const { host, button } = row();
    const rowClick = vi.fn<() => void>();
    host.addEventListener("click", rowClick);

    button.click();
    expect(useContextMenuStore().current).toMatchObject({ anchor: button, point: null });
    button.click();
    expect(useContextMenuStore().current).toBeNull();
    expect(rowClick).not.toHaveBeenCalled();
  });
});
