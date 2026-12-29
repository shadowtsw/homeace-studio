// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useMoveProgressStore } from "@/stores/moveProgressStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useEntryDropTarget, type UseEntryDropTargetOptions } from "../useEntryDropTarget";
import { DRAG_KIND, DROP_READY, type Drag, type DragKind } from "../useDragSession";

const onEntryDropped = vi.fn<(id: string) => void>();

function setUp(options: Partial<UseEntryDropTargetOptions> = {}) {
  let target!: ReturnType<typeof useEntryDropTarget>;
  mount(
    defineComponent({
      setup() {
        target = useEntryDropTarget({
          text: (count) => `Loslassen: ${count}`,
          onEntryDropped,
          ...options,
        });
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  useEntriesStore().entries = [
    { entityId: "automation.a", name: "A", categoryPath: "Haus" },
    { entityId: "automation.b", name: "B", categoryPath: null },
    { entityId: "automation.yaml", name: "C", categoryPath: null, isInRegistry: false },
  ] as unknown as Entry[];

  return target.zone;
}

const drag = (kind: DragKind, ids: string[]): Drag =>
  ({ kind, id: ids[0], ids, look: {} }) as unknown as Drag;

const haus = { path: () => "Haus", name: () => "Haus" };

beforeEach(() => {
  setActivePinia(createPinia());
  onEntryDropped.mockClear();
});

describe("useEntryDropTarget: ready from the start of a drag (0.17.0)", () => {
  it("an entry that can go there: ready, and the same answer under the pointer", () => {
    const zone = setUp({ folder: haus });
    const dragged = drag(DRAG_KIND.entry, ["automation.b"]);

    expect(zone.ready(dragged)).toBe(DROP_READY.ok);
    expect(zone.over(dragged, {} as never)?.isOk).toBe(true);
  });

  it("rows that all lie there already: refused with the reason (F5b)", () => {
    const zone = setUp({ folder: haus });
    const dragged = drag(DRAG_KIND.entry, ["automation.a"]);

    expect(zone.ready(dragged)).toBe(DROP_READY.no);
    expect(zone.over(dragged, {} as never)).toEqual({
      text: "Liegt schon in „Haus“",
      isOk: false,
    });
  });

  it("one of several elsewhere: the folder still takes them", () => {
    const zone = setUp({ folder: haus });

    expect(zone.ready(drag(DRAG_KIND.entry, ["automation.a", "automation.b"]))).toBe(DROP_READY.ok);
  });

  it("while a move runs, every folder waits with its reason (F3)", () => {
    const zone = setUp({ folder: haus });
    useMoveProgressStore().start({ target: "Keller", ids: ["automation.x"] });
    const dragged = drag(DRAG_KIND.entry, ["automation.b"]);

    expect(zone.ready(dragged)).toBe(DROP_READY.no);
    expect(zone.over(dragged, {} as never)?.text).toBe(de.drag.why.moving);
  });

  it("a plain entity where none is taken: refused when there is a reason, else left alone", () => {
    const area = setUp({ plainRefusal: () => "Nur Einträge" });
    const plain = setUp();
    const dragged = drag(DRAG_KIND.entity, ["light.flur"]);

    expect(area.ready(dragged)).toBe(DROP_READY.no);
    expect(plain.ready(dragged)).toBe(DROP_READY.none);
  });

  it("a folder being sorted is no business of this target", () => {
    const zone = setUp({ folder: haus });
    const dragged = drag(DRAG_KIND.folder, ["Keller"]);

    expect(zone.ready(dragged)).toBe(DROP_READY.none);
    expect(zone.over(dragged, {} as never)).toBeNull();
  });
});

/** YAML without an `id`: HA has no registry entry, so nowhere to keep a folder or an area. */
describe("useEntryDropTarget: a row HA has no registry entry for (0.18)", () => {
  const keller = { id: () => "keller", name: () => "Keller", ownAreaOf: () => null };
  const none = { ...keller, id: () => null, name: () => "Ohne Bereich" };
  const outside = { path: () => null, name: () => "Ohne Kategorie" };

  it.each<[string, Partial<UseEntryDropTargetOptions>, string]>([
    ["a folder", { folder: haus }, de.drag.why.yamlNoFolder],
    ["an area", { area: keller }, de.drag.why.yamlNoArea],
    ['"Ohne Kategorie", where it is', { folder: outside }, "Liegt schon in „Ohne Kategorie“"],
    ['"Ohne Bereich"', { area: none }, "Hat keinen eigenen Bereich"],
  ])("%s refuses it in grey and says why", (_name, options, text) => {
    const zone = setUp(options);
    const dragged = drag(DRAG_KIND.entry, ["automation.yaml"]);

    expect(zone.ready(dragged)).toBe(DROP_READY.no);
    expect(zone.over(dragged, {} as never)).toEqual({ text, isOk: false });
  });

  it("a plain entity gets the same answer from a folder", () => {
    const onPlainEntityDropped = vi.fn<(id: string) => void>();
    const zone = setUp({ folder: haus, onPlainEntityDropped });
    useLookupsStore().entities = [
      { entityId: "light.yaml", categoryPath: null, isInRegistry: false } as EntityOption,
    ];

    expect(zone.over(drag(DRAG_KIND.entity, ["light.yaml"]), {} as never)).toEqual({
      text: de.drag.why.yamlNoFolder,
      isOk: false,
    });
  });
});

describe("useEntryDropTarget: a tile of an own blueprint (0.17.3)", () => {
  const buero = { id: () => "buero", name: () => "Büro", ownAreaOf: () => null };
  const places: [string, Partial<UseEntryDropTargetOptions>][] = [
    ["a folder", { folder: haus }],
    ['"Ohne Kategorie"', { folder: { path: () => null, name: () => "Ohne Kategorie" } }],
    ["an area", { area: buero }],
    ['"Ohne Bereich"', { area: { ...buero, id: () => null, name: () => "Ohne Bereich" } }],
  ];

  it.each(places)("%s steps back from the start and says in grey why", (_name, options) => {
    const onPlainEntityDropped = vi.fn<(id: string) => void>();
    const onDropped = vi.fn<(key: string) => void>();
    const zone = setUp({
      ...options,
      onPlainEntityDropped,
      blueprint: { text: () => "Loslassen: ausfüllen", onDropped },
    });
    const dragged = drag(DRAG_KIND.place, ["in:motion"]);

    expect(zone.ready(dragged)).toBe(DROP_READY.no);
    expect(zone.over(dragged, {} as never)).toEqual({
      text: "Eine Kachel geht nur in eine Gruppe ihrer Blueprint",
      isOk: false,
      isSingle: true,
    });
    // Let go anyway: the ID of a tile never reaches a move, a folder or the filling of a blueprint
    zone.drop(dragged, {} as never);
    expect(onEntryDropped).not.toHaveBeenCalled();
    expect(onPlainEntityDropped).not.toHaveBeenCalled();
    expect(onDropped).not.toHaveBeenCalled();
  });

  it("says so also while a move runs: the tile is the reason, not the wait", () => {
    const zone = setUp({ folder: haus });
    useMoveProgressStore().start({ target: "Keller", ids: ["automation.x"] });

    expect(zone.over(drag(DRAG_KIND.place, ["in:motion"]), {} as never)?.text).toBe(
      de.drag.why.tileOnlyGroup,
    );
  });
});

describe("useEntryDropTarget: areas (0.17.1, Fund 48)", () => {
  const own: Record<string, string | null> = { "automation.a": "buero", "automation.b": null };
  const buero = {
    id: () => "buero",
    name: () => "Büro",
    ownAreaOf: (entityId: string) => own[entityId] ?? null,
  };
  const none = { ...buero, id: () => null, name: () => "Ohne Bereich" };

  it('"Liegt schon in …" only for the own area: one that stands there only derived may drop', () => {
    const zone = setUp({ area: buero });

    expect(zone.over(drag(DRAG_KIND.entry, ["automation.a"]), {} as never)).toEqual({
      text: "Liegt schon in „Büro“",
      isOk: false,
    });
    expect(zone.ready(drag(DRAG_KIND.entry, ["automation.b"]))).toBe(DROP_READY.ok);
    expect(zone.ready(drag(DRAG_KIND.entry, ["automation.a", "automation.b"]))).toBe(DROP_READY.ok);
  });

  it('on "Ohne Bereich" without an own area: a sign of its own, in the plural for several', () => {
    const zone = setUp({ area: none });

    expect(zone.over(drag(DRAG_KIND.entry, ["automation.b"]), {} as never)?.text).toBe(
      "Hat keinen eigenen Bereich",
    );
    own["automation.c"] = null;
    expect(zone.over(drag(DRAG_KIND.entry, ["automation.b", "automation.c"]), {} as never)).toEqual(
      {
        text: "Keiner der 2 hat einen eigenen Bereich",
        isOk: false,
      },
    );
    expect(zone.ready(drag(DRAG_KIND.entry, ["automation.a"]))).toBe(DROP_READY.ok);
  });

  it("while a folder or an area run goes, areas wait with the reason too", () => {
    const zone = setUp({ area: buero });
    useMoveProgressStore().start({ target: "kueche", ids: ["automation.x"], kind: "area" });

    expect(zone.over(drag(DRAG_KIND.entry, ["automation.b"]), {} as never)?.text).toBe(
      de.drag.why.moving,
    );
  });
});
