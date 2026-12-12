// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMoveProgressStore } from "@/stores/moveProgressStore";
import type { Entry } from "@/types/entry";

import { useEntryDropTarget, type UseEntryDropTargetOptions } from "../useEntryDropTarget";
import { DRAG_KIND, DROP_READY, type Drag, type DragKind } from "../useDragSession";

function setUp(options: Partial<UseEntryDropTargetOptions> = {}) {
  let target!: ReturnType<typeof useEntryDropTarget>;
  mount(
    defineComponent({
      setup() {
        target = useEntryDropTarget({
          text: (count) => `Loslassen: ${count}`,
          onEntryDropped: vi.fn<(id: string) => void>(),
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
  ] as unknown as Entry[];

  return target.zone;
}

const drag = (kind: DragKind, ids: string[]): Drag =>
  ({ kind, id: ids[0], ids, look: {} }) as unknown as Drag;

const haus = { path: () => "Haus", name: () => "Haus" };

beforeEach(() => setActivePinia(createPinia()));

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
    expect(setUp({ folder: haus }).ready(drag(DRAG_KIND.folder, ["Keller"]))).toBe(DROP_READY.none);
  });
});
