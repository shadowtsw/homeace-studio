// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";

import { DRAG_KIND, type Drag, type DropPoint } from "../useDragSession";
import type { DropSign } from "../useFlowEntityDrop";
import { useSignZone } from "../useSignZone";

/** Runs a composable inside a component, as it runs on the page. */
function within<T>(use: () => T): T {
  let result!: T;
  mount(
    defineComponent({
      setup() {
        result = use();
        return () => null;
      },
    }),
    {
      global: {
        plugins: [createPinia(), createI18n({ legacy: false, locale: "de", messages: { de } })],
      },
    },
  );
  return result;
}

const entityDrag: Drag = {
  kind: DRAG_KIND.entity,
  id: "light.hall",
  ids: ["light.hall"],
  look: { icon: null, fallback: "mdi-help", tone: "", name: "Hall" },
};
const point = (): DropPoint => {
  const element = document.createElement("div");
  return { element, zone: element, x: 0, y: 0 };
};

/**
 * The sign at the head of a scene's devices and of a group's members shows only while the pointer
 * is over the place (`isPointerOver`, the templates' `v-if`); the card at the pointer says the
 * same words in the same colour (0.17.3).
 */
describe("the sign of a scene's devices and a group's members (useSignZone)", () => {
  const fits: DropSign = { text: "Loslassen: hinzufügen", isOk: true };
  const refused: DropSign = { text: "Ist schon Mitglied", isOk: false };

  it("shows no sign at the start of the drag, only under the pointer, and takes it back", () => {
    const { zone, isPointerOver, isDropOver } = within(() =>
      useSignZone({ sign: ref<DropSign | null>(fits), drop: vi.fn<() => void>() }),
    );

    expect(isPointerOver.value).toBe(false);
    expect(isDropOver.value).toBe(false);

    zone.over(entityDrag, point());
    expect(isPointerOver.value).toBe(true);
    expect(isDropOver.value).toBe(true);

    zone.leave?.();
    expect(isPointerOver.value).toBe(false);
    expect(isDropOver.value).toBe(false);
  });

  it("gives the card the sign's words and colour: coloured where it fits", () => {
    const { zone } = within(() =>
      useSignZone({ sign: ref<DropSign | null>(fits), drop: vi.fn<() => void>() }),
    );

    expect(zone.over(entityDrag, point())).toEqual({ ...fits, isSingle: true });
  });

  it("is grey with the reason where it does not fit, and the outline stays thin", () => {
    const drop = vi.fn<() => void>();
    const { zone, isPointerOver, isDropOver } = within(() =>
      useSignZone({ sign: ref<DropSign | null>(refused), drop }),
    );

    expect(zone.over(entityDrag, point())).toEqual({ ...refused, isSingle: true });
    expect(isPointerOver.value).toBe(true);
    expect(isDropOver.value).toBe(false);
  });

  it("shows nothing while there is no sign", () => {
    const { zone, isPointerOver } = within(() =>
      useSignZone({ sign: ref<DropSign | null>(null), drop: vi.fn<() => void>() }),
    );

    expect(zone.over(entityDrag, point())).toBeNull();
    expect(isPointerOver.value).toBe(false);
  });
});
