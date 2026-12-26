// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { EntityOption } from "@/types/editor";

import { DRAG_KIND, DROP_READY, type Drag, type DropPoint } from "../useDragSession";
import { useEntryDropTarget } from "../useEntryDropTarget";
import { useFlowEntityDrop } from "../useFlowEntityDrop";
import { usePlainEntityDrag } from "../usePlainEntityDrag";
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

const look = { icon: null, fallback: "mdi-devices", tone: "", name: "Pixel 8" };
const deviceDrag: Drag = { kind: DRAG_KIND.device, id: "pixel", ids: ["pixel"], look };
const entityDrag: Drag = {
  kind: DRAG_KIND.entity,
  id: "light.hall",
  ids: ["light.hall"],
  look: { ...look, name: "Hall" },
};
const point = (): DropPoint => {
  const element = document.createElement("div");
  return { element, zone: element, x: 0, y: 0 };
};
const REFUSAL = "Ein Gerät passt nur in eine Kachel";

describe("a tile of an own blueprint (DRAG_KIND.place)", () => {
  it("is refused on the flow with the reason and the way that works (0.17.0, Fund 43)", () => {
    const openMenu = vi.fn<(options: unknown) => void>();
    const emitChange = vi.fn<(change: unknown) => void>();
    const { zone } = within(() =>
      useFlowEntityDrop({
        flow: ref(null),
        selfId: ref(""),
        isEditable: ref(true),
        catalog: ref(null),
        openMenu,
        emitChange,
      }),
    );
    const tile: Drag = { kind: DRAG_KIND.place, id: "in:bad", ids: ["in:bad"], look };

    expect(zone.ready(tile)).toBe(DROP_READY.no);
    expect(zone.over(tile, point())).toEqual({
      text: "Kacheln gehen nur in eine Gruppe oben. In den Ablauf kommt eine Zutat über „+“.",
      isOk: false,
      isSingle: true,
    });
    zone.drop(tile, point());
    expect(openMenu).not.toHaveBeenCalled();
    expect(emitChange).not.toHaveBeenCalled();
  });
});

describe("a device of the fill list (DRAG_KIND.device)", () => {
  it("is refused by name on an area or folder, and a drop there calls nothing", () => {
    const onEntryDropped = vi.fn<(entityId: string) => void>();
    const onPlainEntityDropped = vi.fn<(entityId: string) => void>();
    const { zone } = within(() =>
      useEntryDropTarget({ text: () => "Loslassen: …", onEntryDropped, onPlainEntityDropped }),
    );

    expect(zone.over(deviceDrag, point())).toEqual({ text: REFUSAL, isOk: false, isSingle: true });
    zone.drop(deviceDrag, point());
    expect(onPlainEntityDropped).not.toHaveBeenCalled();
    expect(onEntryDropped).not.toHaveBeenCalled();

    // The same place takes an entity: the refusal is the device's, not the place's
    zone.drop(entityDrag, point());
    expect(onPlainEntityDropped).toHaveBeenCalledWith("light.hall");
  });

  it("is refused by name on a flow, and a drop there opens nothing and changes nothing", () => {
    const openMenu = vi.fn<(options: unknown) => void>();
    const emitChange = vi.fn<(change: unknown) => void>();
    const plain = usePlainEntityDrag();
    // Even with an entity left over from an earlier drag
    plain.start({ entityId: "light.hall", name: "Hall", domain: "light" } as EntityOption);
    const { zone } = within(() =>
      useFlowEntityDrop({
        flow: ref(null),
        selfId: ref("automation.x"),
        isEditable: ref(true),
        catalog: ref(null),
        openMenu,
        emitChange,
      }),
    );

    expect(zone.over(deviceDrag, point())).toEqual({ text: REFUSAL, isOk: false, isSingle: true });
    zone.drop(deviceDrag, point());
    expect(openMenu).not.toHaveBeenCalled();
    expect(emitChange).not.toHaveBeenCalled();
    plain.end();
  });

  it("is refused by name on a scene's devices or a group's members, and never dropped there", () => {
    const drop = vi.fn<() => void>();
    const { zone } = within(() =>
      useSignZone({ sign: ref({ text: "Loslassen: hinzufügen", isOk: true }), drop }),
    );

    expect(zone.over(deviceDrag, point())).toEqual({ text: REFUSAL, isOk: false, isSingle: true });
    zone.drop(deviceDrag, point());
    expect(drop).not.toHaveBeenCalled();

    zone.drop(entityDrag, point());
    expect(drop).toHaveBeenCalledOnce();
  });
});

describe("a blueprint of the list (DRAG_KIND.blueprint, 0.17-Fund 4)", () => {
  const blueprintDrag: Drag = {
    kind: DRAG_KIND.blueprint,
    id: "automation:homeassistant/motion_light.yaml",
    ids: ["automation:homeassistant/motion_light.yaml"],
    look: { ...look, name: "Motion light" },
  };
  const ONLY_FOLDER = "Eine Blueprint geht nur auf einen Ordner";

  it("is filled in on a folder, and never moved there as an entry", () => {
    const onEntryDropped = vi.fn<(entityId: string) => void>();
    const onDropped = vi.fn<(key: string) => void>();
    const { zone } = within(() =>
      useEntryDropTarget({
        text: () => "Loslassen: kommt nach „Haus“",
        onEntryDropped,
        blueprint: { text: () => "Loslassen: in „Haus“ ausfüllen", onDropped },
      }),
    );

    expect(zone.over(blueprintDrag, point())).toEqual({
      text: "Loslassen: in „Haus“ ausfüllen",
      isOk: true,
      isSingle: true,
    });
    zone.drop(blueprintDrag, point());
    expect(onDropped).toHaveBeenCalledWith("automation:homeassistant/motion_light.yaml");
    expect(onEntryDropped).not.toHaveBeenCalled();
  });

  it("is refused by name on an area, and a drop there moves nothing", () => {
    const onEntryDropped = vi.fn<(entityId: string) => void>();
    const { zone } = within(() =>
      useEntryDropTarget({ text: () => "Loslassen: kommt in „Küche“", onEntryDropped }),
    );

    expect(zone.over(blueprintDrag, point())).toEqual({
      text: ONLY_FOLDER,
      isOk: false,
      isSingle: true,
    });
    zone.drop(blueprintDrag, point());
    expect(onEntryDropped).not.toHaveBeenCalled();
  });

  it("is refused by name on a flow and on a scene, and changes nothing there", () => {
    const openMenu = vi.fn<(options: unknown) => void>();
    const emitChange = vi.fn<(change: unknown) => void>();
    const flow = within(() =>
      useFlowEntityDrop({
        flow: ref(null),
        selfId: ref("automation.x"),
        isEditable: ref(true),
        catalog: ref(null),
        openMenu,
        emitChange,
      }),
    );
    const drop = vi.fn<() => void>();
    const scene = within(() =>
      useSignZone({ sign: ref({ text: "Loslassen: hinzufügen", isOk: true }), drop }),
    );

    for (const { zone } of [flow, scene]) {
      expect(zone.over(blueprintDrag, point())).toEqual({
        text: ONLY_FOLDER,
        isOk: false,
        isSingle: true,
      });
      zone.drop(blueprintDrag, point());
    }
    expect(openMenu).not.toHaveBeenCalled();
    expect(emitChange).not.toHaveBeenCalled();
    expect(drop).not.toHaveBeenCalled();
  });
});

describe("an area of the fill list (DRAG_KIND.area, 0.17.3, Fund 59)", () => {
  const areaDrag: Drag = { kind: DRAG_KIND.area, id: "kitchen", ids: ["kitchen"], look };
  const ONLY_TILE = "Ein Bereich passt nur in eine Kachel";

  it("is refused by name on an area, a folder, a flow and a scene, and changes nothing there", () => {
    const onEntryDropped = vi.fn<(entityId: string) => void>();
    const onPlainEntityDropped = vi.fn<(entityId: string) => void>();
    const folder = within(() =>
      useEntryDropTarget({ text: () => "Loslassen: …", onEntryDropped, onPlainEntityDropped }),
    );
    const openMenu = vi.fn<(options: unknown) => void>();
    const emitChange = vi.fn<(change: unknown) => void>();
    const flow = within(() =>
      useFlowEntityDrop({
        flow: ref(null),
        selfId: ref("automation.x"),
        isEditable: ref(true),
        catalog: ref(null),
        openMenu,
        emitChange,
      }),
    );
    const drop = vi.fn<() => void>();
    const scene = within(() =>
      useSignZone({ sign: ref({ text: "Loslassen: hinzufügen", isOk: true }), drop }),
    );

    for (const { zone } of [folder, flow, scene]) {
      expect(zone.ready(areaDrag)).toBe(DROP_READY.no);
      expect(zone.over(areaDrag, point())).toEqual({
        text: ONLY_TILE,
        isOk: false,
        isSingle: true,
      });
      zone.drop(areaDrag, point());
    }
    expect(onEntryDropped).not.toHaveBeenCalled();
    expect(onPlainEntityDropped).not.toHaveBeenCalled();
    expect(openMenu).not.toHaveBeenCalled();
    expect(emitChange).not.toHaveBeenCalled();
    expect(drop).not.toHaveBeenCalled();
  });
});
